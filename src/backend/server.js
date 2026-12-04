import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import placementRoutes from './routes/placementRoutes.js';
import { checkDatabaseConnection } from './db/pool.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// API Routes
app.use('/api', placementRoutes);

// Health Check Endpoint
app.get('/', async (req, res) => {
  const db = await checkDatabaseConnection();
  res.json({
    status: 'online',
    message: 'CampusHire Backend API Server is running',
    database: db,
    timestamp: new Date().toISOString(),
  });
});

// Start Server
app.listen(PORT, async () => {
  const db = await checkDatabaseConnection();
  console.log(`\n==================================================`);
  console.log(`🚀 CampusHire Backend API running on http://localhost:${PORT}`);
  if (db.connected) {
    console.log(`🐘 PostgreSQL connected (${db.database})`);
  } else {
    console.warn(`⚠️  PostgreSQL not connected: ${db.error}`);
  }
  console.log(`==================================================\n`);
});
