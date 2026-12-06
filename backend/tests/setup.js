import fs from 'fs';
import path from 'path';
import os from 'os';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { loadEnv } from '../src/config/env.js';
import { setReplicaSetStatus } from '../src/config/db.js';
import { createApp } from '../src/app.js';

let replSet;

export async function setupTestEnv() {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5055';
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-min-32-chars!!';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-min-32-chars!';
  process.env.ACCESS_TOKEN_EXPIRY = '15m';
  process.env.REFRESH_TOKEN_EXPIRY = '7d';
  process.env.FRONTEND_URL =
    'http://localhost:5173,http://127.0.0.1:5173,https://pharmacy-module-eight.vercel.app';
  process.env.UPLOAD_DIR = 'uploads/test';
  process.env.MAX_FILE_SIZE = '10485760';
  process.env.CLINIC_ID = 'test-clinic';
  process.env.ENABLE_CRON_JOBS = 'false';

  const cachedMongod = path.join(
    os.homedir(),
    '.cache',
    'mongodb-binaries',
    'extracted',
    'mongodb-win32-x86_64-windows-7.0.24',
    'bin',
    'mongod.exe'
  );

  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    ...(fs.existsSync(cachedMongod) ? { binary: { systemBinary: cachedMongod } } : {}),
  });
  const uri = replSet.getUri();
  process.env.MONGODB_URI = uri;

  loadEnv(true);
  await mongoose.connect(uri);
  setReplicaSetStatus(true);

  return createApp();
}

export async function clearDatabase() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

export async function teardownTestEnv() {
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
  }
}
