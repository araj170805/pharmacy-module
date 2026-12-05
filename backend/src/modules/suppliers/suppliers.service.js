import { Supplier } from '../../models/Supplier.js';
import { Purchase } from '../../models/Purchase.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { buildPaginatedResponse, parsePagination } from '../../utils/pagination.js';
import { recordAuditLog } from '../../services/auditLogService.js';

export async function listSuppliers(clinicId, query = {}) {
  const { page, limit, skip, sort } = parsePagination(query, { sortBy: 'supplierName' });
  const filter = { clinicId };

  if (query.isActive !== undefined && query.isActive !== '') {
    filter.isActive = query.isActive === 'true' || query.isActive === true;
  }
  if (query.search) {
    const regex = new RegExp(query.search.trim(), 'i');
    filter.$or = [
      { supplierName: regex },
      { contactPerson: regex },
      { phone: regex },
      { gstin: regex },
    ];
  }

  const [items, total] = await Promise.all([
    Supplier.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Supplier.countDocuments(filter),
  ]);

  return buildPaginatedResponse(items, total, { page, limit });
}

export async function createSupplier(clinicId, actor, data, req) {
  const existing = await Supplier.findOne({
    clinicId,
    supplierName: new RegExp(`^${data.supplierName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
  });
  if (existing) {
    throw new ConflictError(`Supplier "${data.supplierName}" already exists`);
  }

  const supplier = await Supplier.create({
    ...data,
    clinicId,
    createdBy: actor._id,
    updatedBy: actor._id,
  });

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'SUPPLIER_CREATE',
    module: 'SUPPLIERS',
    entityType: 'Supplier',
    entityId: supplier._id,
    description: `Created supplier ${supplier.supplierName}`,
    newData: supplier.toObject(),
    req,
  });

  return supplier;
}

export async function getSupplierDetails(clinicId, supplierId) {
  const supplier = await Supplier.findOne({ _id: supplierId, clinicId }).lean();
  if (!supplier) throw new NotFoundError('Supplier not found');

  const purchases = await Purchase.find({ clinicId, supplierId })
    .sort({ purchaseDate: -1 })
    .limit(50)
    .lean();

  return { supplier, purchases };
}

export async function updateSupplier(clinicId, actor, supplierId, data, req) {
  const supplier = await Supplier.findOne({ _id: supplierId, clinicId });
  if (!supplier) throw new NotFoundError('Supplier not found');

  const prev = supplier.toObject();
  Object.assign(supplier, data);
  supplier.updatedBy = actor._id;
  await supplier.save();

  await recordAuditLog({
    clinicId,
    user: actor,
    action: 'SUPPLIER_UPDATE',
    module: 'SUPPLIERS',
    entityType: 'Supplier',
    entityId: supplier._id,
    description: `Updated supplier ${supplier.supplierName}`,
    previousData: prev,
    newData: supplier.toObject(),
    req,
  });

  return supplier;
}
