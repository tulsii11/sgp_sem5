/**
 * In-memory bounded sliding-window rate limiter for single-process development protection.
 * Note: State is local to this Node.js process and resets on restart; production multi-instance
 * deployments require external shared state (e.g. Redis) or edge/gateway rate limiting.
 */

export const extractClientIp = (req) => {
  if (req?.ip) return String(req.ip);
  const remoteAddr = req?.socket?.remoteAddress || req?.connection?.remoteAddress;
  return remoteAddr ? String(remoteAddr) : 'unknown';
};

/**
 * Creates a bounded sliding-window Express rate-limiting middleware.
 *
 * @param {object} [options={}]
 * @param {number} [options.windowMs=900000] - Window size in milliseconds (default 15 minutes)
 * @param {number} [options.maxRequests=20] - Maximum requests per key within window
 * @param {string} [options.keyPrefix='rl'] - Namespace prefix for key isolation
 * @param {string} [options.message] - Error message returned on HTTP 429
 * @param {(req: import('express').Request) => string} [options.keyGenerator] - Custom rate-limit key extractor
 * @param {number} [options.maxEntries=10000] - Upper bound on tracked keys to prevent unbounded memory growth
 * @param {() => number} [options.nowFn] - Clock function (overridable in tests)
 */
export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  maxRequests = 20,
  keyPrefix = 'rl',
  message = 'Too many requests. Please wait before trying again.',
  keyGenerator = (req) => extractClientIp(req),
  maxEntries = 10000,
  nowFn = () => Date.now()
} = {}) => {
  const buckets = new Map();

  const pruneStale = (now) => {
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  };

  const enforceCapacity = (now) => {
    if (buckets.size < maxEntries) return;
    pruneStale(now);
    while (buckets.size >= maxEntries) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  };

  const middleware = (req, res, next) => {
    const now = nowFn();
    const rawKey = keyGenerator(req) || 'unknown';
    const key = `${keyPrefix}:${rawKey}`;

    const existing = buckets.get(key) || [];
    const activeTimestamps = existing.filter((ts) => now - ts < windowMs);

    if (activeTimestamps.length >= maxRequests) {
      const oldestInWindow = activeTimestamps[0];
      const retryAfterMs = Math.max(windowMs - (now - oldestInWindow), 1000);
      const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);

      res.setHeader('RateLimit-Limit', String(maxRequests));
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('RateLimit-Reset', String(Math.ceil((oldestInWindow + windowMs) / 1000)));
      res.setHeader('Retry-After', String(retryAfterSeconds));

      return res.status(429).json({
        success: false,
        code: 'RATE_LIMIT_EXCEEDED',
        error: message,
        retryAfterSeconds
      });
    }

    if (!buckets.has(key)) {
      enforceCapacity(now);
    }

    activeTimestamps.push(now);
    // Refresh insertion order for FIFO/LRU-like bounded eviction
    buckets.delete(key);
    buckets.set(key, activeTimestamps);

    const remaining = Math.max(maxRequests - activeTimestamps.length, 0);
    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((activeTimestamps[0] + windowMs) / 1000)));

    return next();
  };

  middleware.reset = () => {
    buckets.clear();
  };

  middleware.size = () => buckets.size;

  return middleware;
};

// Pre-configured auth limiters ready for Phase 1A.2 endpoints
export const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'auth_register_ip',
  message: 'Too many registration attempts from this network. Please wait before trying again.'
});

export const loginVerifyRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'auth_login_verify',
  message: 'Too many login verification attempts. Please wait before trying again.'
});

export const passwordChangeRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'auth_change_password',
  message: 'Too many password change attempts. Please wait before trying again.'
});

export const resendVerificationRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyPrefix: 'auth_resend_verification',
  message: 'Too many verification email requests. Please wait before trying again.'
});

export const forgotPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyPrefix: 'auth_forgot_password',
  message: 'Too many password reset requests. Please wait before trying again.'
});

export default {
  extractClientIp,
  createRateLimiter,
  registerRateLimiter,
  loginVerifyRateLimiter,
  passwordChangeRateLimiter,
  resendVerificationRateLimiter,
  forgotPasswordRateLimiter
};
