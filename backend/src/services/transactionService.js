import mongoose from 'mongoose';
import { getReplicaSetStatus } from '../config/db.js';

export async function withTransaction(work) {
  if (!getReplicaSetStatus()) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
