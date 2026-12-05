import { MedicineBatch } from '../models/MedicineBatch.js';
import { BATCH_STATUS } from '../constants/pharmacy.js';
import { ValidationError, NotFoundError } from '../utils/errors.js';

export async function getEligibleFefoBatches(clinicId, medicineId, session = null) {
  const now = new Date();
  return MedicineBatch.find({
    clinicId,
    medicineId,
    batchStatus: BATCH_STATUS.ACTIVE,
    availableQuantity: { $gt: 0 },
    expiryDate: { $gt: now },
  })
    .sort({ expiryDate: 1, createdAt: 1 })
    .session(session || null);
}

export async function allocateFefoBatches({
  clinicId,
  medicineId,
  requestedQuantity,
  overrideBatchId = null,
  overrideReason = '',
  allowOverride = true,
  session = null,
}) {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
    throw new ValidationError('Requested quantity must be a positive integer');
  }

  const now = new Date();
  const eligibleBatches = await getEligibleFefoBatches(clinicId, medicineId, session);

  if (eligibleBatches.length === 0) {
    throw new ValidationError('No eligible active, non-expired stock batches available for this medicine');
  }

  const earliestFefoBatch = eligibleBatches[0];

  if (overrideBatchId) {
    if (!allowOverride) {
      throw new ValidationError('Batch override is disabled in pharmacy settings');
    }
    if (!overrideReason || String(overrideReason).trim().length < 3) {
      throw new ValidationError('A reason is required when overriding the FEFO-suggested batch');
    }

    const chosenBatch = await MedicineBatch.findOne({
      _id: overrideBatchId,
      clinicId,
      medicineId,
    }).session(session || null);

    if (!chosenBatch) {
      throw new NotFoundError('Selected override batch not found for this medicine');
    }
    if (chosenBatch.expiryDate <= now) {
      throw new ValidationError(`Batch ${chosenBatch.batchNumber} is expired and cannot be sold`);
    }
    if (chosenBatch.batchStatus !== BATCH_STATUS.ACTIVE) {
      throw new ValidationError(
        `Batch ${chosenBatch.batchNumber} is ${chosenBatch.batchStatus} and cannot be sold`
      );
    }
    if (chosenBatch.availableQuantity < requestedQuantity) {
      throw new ValidationError(
        `Selected batch ${chosenBatch.batchNumber} only has ${chosenBatch.availableQuantity} units available`
      );
    }

    const isSameAsSuggested = String(chosenBatch._id) === String(earliestFefoBatch._id);

    return {
      allocations: [
        {
          batch: chosenBatch,
          quantity: requestedQuantity,
          wasFefoSuggested: isSameAsSuggested,
          batchOverrideReason: isSameAsSuggested ? '' : String(overrideReason).trim(),
        },
      ],
      suggestedBatchId: earliestFefoBatch._id,
    };
  }

  const totalAvailable = eligibleBatches.reduce((sum, b) => sum + b.availableQuantity, 0);
  if (totalAvailable < requestedQuantity) {
    throw new ValidationError(
      `Insufficient usable stock. Available across eligible batches: ${totalAvailable}, Requested: ${requestedQuantity}`
    );
  }

  let remaining = requestedQuantity;
  const allocations = [];

  for (const batch of eligibleBatches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, batch.availableQuantity);
    allocations.push({
      batch,
      quantity: take,
      wasFefoSuggested: true,
      batchOverrideReason: '',
    });
    remaining -= take;
  }

  return {
    allocations,
    suggestedBatchId: earliestFefoBatch._id,
  };
}
