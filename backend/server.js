import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import placementRoutes from './routes/placementRoutes.js';
import authRoutes from './routes/authRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure backend/.env is loaded reliably regardless of current working directory
const backendEnvPath = path.resolve(__dirname, '.env');
if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else {
  const rootEnvPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath });
  } else {
    dotenv.config();
  }
}

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api', placementRoutes);

// Health Check Endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    message: 'CampusHire Backend API Server is running simultaneously 🚀',
    timestamp: new Date().toISOString()
  });
});

// Express Error Handler (prevents HTML error responses or unhandled body-parser crashes)
app.use((err, _req, res, _next) => {
  const status = err?.status || err?.statusCode || 500;
  return res.status(status).json({
    success: false,
    code: err?.type === 'entity.parse.failed' ? 'INVALID_JSON' : 'SERVER_ERROR',
    error: status === 400 ? 'Invalid JSON request payload.' : 'Internal server error.'
  });
});

// Start Server
app.listen(PORT, () => {
  console.log(`\n==================================================`);
  console.log(`🚀 CampusHire Backend API running on http://localhost:${PORT}`);
  console.log(`==================================================\n`);
});
