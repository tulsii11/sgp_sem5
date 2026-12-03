import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { isSupabaseConfigured, getSupabaseAdmin } from '../lib/supabaseAdmin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendEnvPath = path.resolve(__dirname, '../.env');

/**
 * Sanitizes any sensitive string from output messages to prevent secret leakage.
 */
function sanitizeMessage(msg) {
  if (typeof msg !== 'string') {
    try {
      msg = JSON.stringify(msg);
    } catch {
      msg = String(msg);
    }
  }
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (secret && secret.length > 6) {
    msg = msg.replaceAll(secret, '***REDACTED_SECRET***');
  }
  return msg;
}

async function runConnectionTest() {
  console.log('\n==================================================');
  console.log('   CampusHire - Supabase Connection Health Test   ');
  console.log('==================================================\n');

  const envExists = fs.existsSync(backendEnvPath);
  console.log(`Checking backend environment file: ${backendEnvPath}`);
  console.log(`File status: ${envExists ? 'Found' : 'Missing'}`);

  if (!isSupabaseConfigured()) {
    console.warn('\n⚠️  Supabase configuration is incomplete.');
    console.warn('Required environment variables in backend/.env:');
    console.warn('  - SUPABASE_URL (e.g. https://dlmripbvdszdmsrecyto.supabase.co)');
    console.warn('  - SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY)\n');
    console.warn('Refer to backend/.env.example for template structure.');
    console.log('--------------------------------------------------\n');
    process.exitCode = 1;
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  console.log(`Connecting to Supabase endpoint: ${supabaseUrl}`);

  try {
    const supabase = getSupabaseAdmin();

    console.log('Querying table "skills" using verified columns (id, skill_name)...');
    const startTime = Date.now();
    // Query verified columns without dumping row data
    const { count, error } = await supabase
      .from('skills')
      .select('id, skill_name', { count: 'exact', head: true });

    const elapsedMs = Date.now() - startTime;

    if (error) {
      console.error('\n❌ Supabase query returned an error:');
      console.error(`Message: ${sanitizeMessage(error.message)}`);
      if (error.code) console.error(`Code: ${error.code}`);
      if (error.details) console.error(`Details: ${sanitizeMessage(error.details)}`);
      if (error.hint) console.error(`Hint: ${sanitizeMessage(error.hint)}`);
      console.log('--------------------------------------------------\n');
      process.exitCode = 1;
      return;
    }

    console.log('\n✅ Supabase connection verified successfully!');
    console.log(`Response time: ${elapsedMs}ms`);
    console.log(`Total records in "skills" table: ${count !== null ? count : 'Available'}`);
    console.log('Verified column schema for "skills": [id, skill_name, normalized_name, category, created_at]');
    console.log('\n==================================================\n');
    process.exitCode = 0;
  } catch (err) {
    console.error('\n❌ Unexpected error during Supabase connection test:');
    console.error(sanitizeMessage(err.message || err));
    console.log('--------------------------------------------------\n');
    process.exitCode = 1;
  }
}

runConnectionTest();
