import dns from 'dns';
import mongoose from 'mongoose';
import logger from './logger.js';

let isReplicaSetSupported = false;

export async function connectDB(uri) {
  if (uri && uri.startsWith('mongodb+srv://')) {
    try {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    } catch {
      // Ignore if environment disallows overriding DNS servers
    }
  }
  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB connection lost. Mongoose will attempt automatic reconnection.');
  });
  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB connection restored');
  });
  mongoose.connection.on('error', (err) => {
    logger.error(`MongoDB connection error: ${err.message}`);
  });

  const conn = await mongoose.connect(uri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 20000,
    socketTimeoutMS: 30000,
    heartbeatFrequencyMS: 10000,
    family: 4,
  });

  try {
    const admin = conn.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    isReplicaSetSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
    if (!isReplicaSetSupported) {
      logger.warn(
        'MongoDB is running as a standalone instance without a replica set. Multi-document ACID transactions require a replica set (e.g., rs0 in docker-compose.yml).'
      );
    } else {
      logger.info(`Connected to MongoDB replica set (${hello.setName || 'mongos'})`);
    }
  } catch (err) {
    logger.warn(`Could not verify MongoDB replica set status: ${err.message}`);
  }

  logger.info(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
}

export function getReplicaSetStatus() {
  return isReplicaSetSupported;
}

export function setReplicaSetStatus(status) {
  isReplicaSetSupported = Boolean(status);
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
