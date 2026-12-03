import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure backend/.env is loaded reliably regardless of current working directory
const backendEnvPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else {
  // Check project root as fallback
  const rootEnvPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath });
  }
}

/**
 * Returns true if Supabase URL and server-side secret key are configured.
 */
export const isSupabaseConfigured = () => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  return Boolean(url && key);
};

let cachedAdminClient = null;

/**
 * Returns a trusted Supabase client initialized with the service role key.
 * Used exclusively for server-side trusted operations (e.g. user verification, system tasks).
 * Throws a sanitized diagnostic error if credentials are not configured.
 */
export const getSupabaseAdmin = () => {
  const url = process.env.SUPABASE_URL;
  // Supports standard service role key and newer secret key formats
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new Error(
      'Supabase server-side configuration missing. Please define SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) in backend/.env'
    );
  }

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
  }

  return cachedAdminClient;
};

/**
 * Proxy wrapper around Supabase Admin client.
 * Allows importing `supabaseAdmin` directly without crashing upon module load
 * if environment variables are not yet populated.
 */
export const supabaseAdmin = new Proxy({}, {
  get(target, prop) {
    const client = getSupabaseAdmin();
    const value = client[prop];
    return typeof value === 'function' ? value.bind(client) : value;
  }
});

export default supabaseAdmin;
