import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { PORT, LOCAL_LLM_URL } from './config.js';
import { logger } from './utils/logger.js';
import { checkDbConnection } from './utils/db.js';
import { initBenchmarkRegistry } from './services/seed-database.js';

import modelRoutes from './routes/model-routes.js';
import testSuiteRoutes from './routes/test-suite-routes.js';
import benchmarkRoutes from './routes/benchmark-routes.js';
import recommendationRoutes from './routes/recommendation-routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../public')));

// Mount API routes
app.use('/api/models', modelRoutes);
app.use('/api/suites', testSuiteRoutes);
app.use('/api/benchmarks', benchmarkRoutes);
app.use('/api/recommendations', recommendationRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    lmStudioUrl: LOCAL_LLM_URL
  });
});

// Single Page App fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

async function startServer() {
  logger.info('🚀 Starting LocalModelMatrix Server...');

  // Check DB connection
  const dbConnected = await checkDbConnection();
  if (dbConnected) {
    logger.success('PostgreSQL Database Connected Successfully.');
  } else {
    logger.info('Running in Local Standalone Mode with In-Memory Storage Cache.');
  }

  // Initialize benchmark registry (suites & test cases)
  await initBenchmarkRegistry();

  app.listen(PORT, '0.0.0.0', () => {
    logger.success(`LocalModelMatrix Server running at http://localhost:${PORT}`);
    logger.info(`LM Studio Endpoint Target: ${LOCAL_LLM_URL}`);
  });
}

startServer().catch(err => {
  logger.error('Failed to start server:', err);
  process.exit(1);
});
