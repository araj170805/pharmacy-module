import { asyncHandler } from '../../utils/asyncHandler.js';
import * as settingsService from './settings.service.js';

export const getSettings = asyncHandler(async (req, res) => {
  const settings = await settingsService.getClinicSettings(req.clinicId);
  res.json({ success: true, data: settings });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await settingsService.updateClinicSettings(
    req.clinicId,
    req.user,
    req.body,
    req
  );
  res.json({ success: true, data: settings });
});

export const exportBackup = asyncHandler(async (req, res) => {
  const backup = await settingsService.exportClinicBackup(req.clinicId, req.user, req);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="pharmacy-backup-${new Date().toISOString().slice(0, 10)}.json"`
  );
  res.send(JSON.stringify(backup, null, 2));
});

export const restoreBackup = asyncHandler(async (req, res) => {
  const result = await settingsService.validateAndRestoreBackup(
    req.clinicId,
    req.user,
    req.body,
    req
  );
  res.json({ success: true, data: result });
});
