import { loadEnv } from '../config/env.js';
import { connectDB, disconnectDB, getReplicaSetStatus } from '../config/db.js';
import { Clinic } from '../models/Clinic.js';
import { User } from '../models/User.js';
import { ensureClinicDefaults } from '../modules/auth/auth.service.js';
import { ROLES } from '../constants/roles.js';
import { recordAuditLog } from '../services/auditLogService.js';

async function run() {
  const env = loadEnv(true);
  await connectDB(env.MONGODB_URI);

  console.log(`MongoDB connected. Replica set supported: ${getReplicaSetStatus()}`);
  console.log(`Configured CLINIC_ID: ${env.CLINIC_ID}`);

  let clinic = await Clinic.findOne({ code: env.CLINIC_ID });
  if (!clinic) {
    clinic = await Clinic.create({
      code: env.CLINIC_ID,
      name: 'Clinqo Pharmacy Clinic',
      isActive: true,
    });
    console.log(`Created Clinic: ${clinic.code} (${clinic._id})`);
  } else {
    console.log(`Verified existing Clinic: ${clinic.code} (${clinic._id})`);
  }

  await ensureClinicDefaults(clinic._id, clinic.name);

  let admin = await User.findOne({
    clinicId: clinic._id,
    $or: [{ username: 'clinqo' }, { email: 'clinqo@pharmacy.local' }],
  }).select('+passwordHash');

  if (admin) {
    const pwMatches = await admin.comparePassword('123456');
    let updated = false;
    if (!admin.username) {
      admin.username = 'clinqo';
      updated = true;
    }
    if (admin.role !== ROLES.SUPER_ADMIN) {
      admin.role = ROLES.SUPER_ADMIN;
      updated = true;
    }
    if (!admin.isActive) {
      admin.isActive = true;
      updated = true;
    }
    if (!pwMatches) {
      admin.passwordHash = await User.hashPassword('123456');
      updated = true;
    }
    if (updated) {
      await admin.save();
      console.log(`Verified & updated existing SUPER_ADMIN account: ${admin.username} (${admin._id})`);
    } else {
      console.log(`Verified existing SUPER_ADMIN account: ${admin.username} (${admin._id}), password valid: true`);
    }
  } else {
    const passwordHash = await User.hashPassword('123456');
    admin = await User.create({
      clinicId: clinic._id,
      name: 'Clinqo Super Admin',
      username: 'clinqo',
      email: 'clinqo@pharmacy.local',
      passwordHash,
      role: ROLES.SUPER_ADMIN,
      isActive: true,
    });

    await recordAuditLog({
      clinicId: clinic._id,
      user: admin,
      action: 'INITIAL_SETUP',
      module: 'AUTH',
      entityType: 'User',
      entityId: admin._id,
      description: 'Initial SUPER_ADMIN account "clinqo" created',
    });

    console.log(`Created initial SUPER_ADMIN account: username="clinqo" (${admin._id})`);
  }

  await disconnectDB();
}

run().catch(async (err) => {
  console.error('Seed admin failed:', err);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
