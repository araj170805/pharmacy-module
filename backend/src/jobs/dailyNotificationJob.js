import cron from 'node-cron';
import logger from '../config/logger.js';
import { runNotificationChecksForAllClinics } from '../services/notificationService.js';

let scheduledTask = null;
let periodicSweepTask = null;
let isRunning = false;

async function executeNotificationSweep(source) {
  if (isRunning) return null;
  isRunning = true;
  try {
    const result = await runNotificationChecksForAllClinics();
    if (result.totalCreated > 0 || source === 'daily') {
      logger.info(
        `Notification check (${source}) finished: ${result.clinicsChecked} clinics, ${result.totalCreated} new alerts`
      );
    }
    return result;
  } catch (err) {
    logger.error(`Notification job (${source}) failed: ${err.message}`);
    return null;
  } finally {
    isRunning = false;
  }
}

export function startDailyNotificationJob() {
  if (!scheduledTask) {
    // Run full check every day at 06:00 AM server time
    scheduledTask = cron.schedule('0 6 * * *', () => executeNotificationSweep('daily'));
  }

  if (!periodicSweepTask) {
    // Periodic recovery sweep every 15 minutes to catch missed alerts or newly expired batches
    periodicSweepTask = cron.schedule('*/15 * * * *', () => executeNotificationSweep('periodic'));
  }

  logger.info('Pharmacy notification jobs scheduled (daily 06:00 + 15m recovery sweep)');
  return scheduledTask;
}

export function stopDailyNotificationJob() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
  if (periodicSweepTask) {
    periodicSweepTask.stop();
    periodicSweepTask = null;
  }
}
