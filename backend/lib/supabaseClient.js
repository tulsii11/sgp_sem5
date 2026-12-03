import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure backend/.env is loaded reliably regardless of working directory
const backendEnvPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else {
  const rootEnvPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath });
  }
}

/**
 * Creates a user-scoped Supabase client that forwards the user's JWT.
 * Uses only the public anon/publishable key (never the service-role key)
 * so all queries execute strictly under the authenticated user's identity and RLS policies.
 *
 * @param {string} accessToken - User's Supabase JWT access token
 * @returns {import('@supabase/supabase-js').SupabaseClient}
 */
export const createUserClient = (accessToken) => {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Supabase user-scoped client configuration missing. Please define SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env'
    );
  }

  return createClient(url, anonKey, {
    global: {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
};

export default createUserClient;
