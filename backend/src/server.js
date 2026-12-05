import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import logger from './config/logger.js';
import { createApp } from './app.js';
import { startDailyNotificationJob, stopDailyNotificationJob } from './jobs/dailyNotificationJob.js';

async function startServer() {
  try {
    const env = loadEnv(true);
    await connectDB(env.MONGODB_URI);

    const app = createApp();
    if (env.ENABLE_CRON_JOBS) {
      startDailyNotificationJob();
    }

    const server = app.listen(env.PORT, () => {
      logger.info(`Pharmacy API server listening on port ${env.PORT} (${env.NODE_ENV})`);
      logger.info(`Swagger documentation available at http://localhost:${env.PORT}/api/docs`);
    });

    const shutdown = async (signal) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      stopDailyNotificationJob();
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    console.error('Failed to start Pharmacy API server:', err.message);
    process.exit(1);
  }
}

startServer();
