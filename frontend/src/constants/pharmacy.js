export const DOSAGE_FORMS = [
  'Tablet',
  'Capsule',
  'Syrup',
  'Suspension',
  'Injection',
  'Ointment',
  'Cream',
  'Gel',
  'Drops',
  'Inhaler',
  'Powder',
  'Spray',
  'Patch',
  'Suppository',
  'Solution',
  'Other',
];

export const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'OTHER', label: 'Other' },
];

export const ADJUSTMENT_TYPES = [
  { value: 'PHYSICAL_VERIFICATION', label: 'Physical Verification' },
  { value: 'DAMAGED', label: 'Damaged Stock' },
  { value: 'MISSING', label: 'Missing Stock' },
  { value: 'EXPIRED', label: 'Expired Stock' },
  { value: 'MANUAL_CORRECTION', label: 'Manual Correction' },
  { value: 'OPENING_STOCK', label: 'Opening Stock' },
];

export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'PHARMACIST',
  'INVENTORY_MANAGER',
  'BILLING_STAFF',
  'VIEWER',
];
