import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pg from 'pg';
import { pool } from './pool.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ensureDatabaseExists = async () => {
  const targetUrl =
    process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/campushire';
  const parsed = new URL(targetUrl);
  const dbName = parsed.pathname.replace(/^\//, '') || 'campushire';

  parsed.pathname = '/postgres';
  const adminClient = new pg.Client({ connectionString: parsed.toString() });

  try {
    await adminClient.connect();
    const existsRes = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );
    if (existsRes.rowCount === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
        throw new Error(`Invalid database name: ${dbName}`);
      }
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      console.log(`✅ Created PostgreSQL database "${dbName}".`);
    }
  } finally {
    await adminClient.end().catch(() => {});
  }
};

export const initDatabase = async () => {
  await ensureDatabaseExists();
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf-8');
  await pool.query(schemaSql);
  console.log('✅ PostgreSQL schema initialized successfully.');
};

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  initDatabase()
    .then(() => pool.end())
    .catch((err) => {
      console.error('❌ Database initialization failed:', err.message);
      process.exit(1);
    });
}
