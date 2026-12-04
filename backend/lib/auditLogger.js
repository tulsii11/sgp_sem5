import { isSupabaseConfigured, getSupabaseAdmin } from './supabaseAdmin.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SENSITIVE_KEY_PATTERN = /(password|passwd|secret|token|authorization|apikey|api_key|service_role|jwt|cookie|credential)/i;

/**
 * Recursively clones and redacts sensitive fields from audit JSON payloads
 * so secrets, tokens, or passwords are never persisted to audit_logs.
 *
 * @param {any} value
 * @param {number} [depth=0]
 * @returns {any}
 */
export const sanitizeAuditValue = (value, depth = 0) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (depth > 5) {
    return '[TRUNCATED]';
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditValue(item, depth + 1));
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const cleaned = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        cleaned[key] = '[REDACTED]';
      } else {
        cleaned[key] = sanitizeAuditValue(val, depth + 1);
      }
    }
    return cleaned;
  }
  if (typeof value === 'string' && value.startsWith('Bearer ')) {
    return 'Bearer [REDACTED]';
  }
  return value;
};

const normalizeNullableUuid = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
};

/**
 * Creates a server-side audit logger writing to public.audit_logs via supabaseAdmin.
 * Live schema:
 * - action_type (text, NOT NULL)
 * - entity_type (text, NOT NULL)
 * - actor_profile_id (uuid, nullable, FK -> profiles.id)
 * - entity_id (uuid, nullable)
 * - old_values (jsonb, nullable)
 * - new_values (jsonb, nullable)
 * - metadata (jsonb, nullable)
 *
 * @param {object} [deps={}]
 * @param {() => import('@supabase/supabase-js').SupabaseClient} [deps.getAdmin]
 * @param {() => boolean} [deps.isConfigured]
 */
export const createAuditLogger = ({
  getAdmin = getSupabaseAdmin,
  isConfigured = isSupabaseConfigured
} = {}) => {
  /**
   * Inserts an audit trail record cleanly without throwing unhandled errors.
   * Caller must pass `actorProfileId: null` when no verified public.profiles row exists.
   *
   * @param {object} params
   * @param {string | null} [params.actorProfileId=null]
   * @param {string} params.actionType
   * @param {string} params.entityType
   * @param {string | null} [params.entityId=null]
   * @param {object | null} [params.oldValues=null]
   * @param {object | null} [params.newValues=null]
   * @param {object | null} [params.metadata=null]
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  const logAuditEvent = async ({
    actorProfileId = null,
    actionType,
    entityType,
    entityId = null,
    oldValues = null,
    newValues = null,
    metadata = null
  }) => {
    if (!actionType || typeof actionType !== 'string' || !actionType.trim()) {
      return { ok: false, error: 'Audit actionType is required.' };
    }
    if (!entityType || typeof entityType !== 'string' || !entityType.trim()) {
      return { ok: false, error: 'Audit entityType is required.' };
    }

    if (!isConfigured()) {
      return { ok: false, error: 'Supabase admin client is not configured for audit logging.' };
    }

    const row = {
      actor_profile_id: normalizeNullableUuid(actorProfileId),
      action_type: actionType.trim(),
      entity_type: entityType.trim(),
      entity_id: normalizeNullableUuid(entityId),
      old_values: oldValues !== null && oldValues !== undefined ? sanitizeAuditValue(oldValues) : null,
      new_values: newValues !== null && newValues !== undefined ? sanitizeAuditValue(newValues) : null,
      metadata: metadata !== null && metadata !== undefined ? sanitizeAuditValue(metadata) : null
    };

    try {
      const admin = getAdmin();
      const { error } = await admin.from('audit_logs').insert(row);
      if (error) {
        return { ok: false, error: error.message || 'Database rejected audit_logs insert.' };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Unexpected audit logger failure.' };
    }
  };

  return { logAuditEvent };
};

const defaultAuditLogger = createAuditLogger();

export const logAuditEvent = defaultAuditLogger.logAuditEvent;

export default defaultAuditLogger;
