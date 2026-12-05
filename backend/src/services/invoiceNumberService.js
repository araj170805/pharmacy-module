import { Counter } from '../models/Counter.js';

export async function getNextSequenceNumber(clinicId, key, prefix, session = null) {
  const year = new Date().getFullYear();
  const scopedKey = `${key}_${year}`;

  const counter = await Counter.findOneAndUpdate(
    { clinicId, key: scopedKey },
    { $inc: { seq: 1 } },
    {
      new: true,
      upsert: true,
      session: session || undefined,
    }
  );

  const padded = String(counter.seq).padStart(6, '0');
  return `${prefix}-${year}-${padded}`;
}
