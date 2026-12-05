import cron from 'node-cron';
import logger from '../config/logger.js';
import { runNotificationChecksForAllClinics } from '../services/notificationService.js';

let scheduledTask = null;

export function startDailyNotificationJob() {
  if (scheduledTask) return scheduledTask;

  // Run every day at 06:00 AM server time
  scheduledTask = cron.schedule('0 6 * * *', async () => {
    logger.info('Running daily pharmacy expiry & low-stock notification job...');
    try {
      const result = await runNotificationChecksForAllClinics();
      logger.info(
        `Daily notification check finished: ${result.clinicsChecked} clinics, ${result.totalCreated} new alerts`
      );
    } catch (err) {
      logger.error(`Daily notification job failed: ${err.message}`);
    }
  });

  logger.info('Daily notification cron job scheduled (0 6 * * *)');
  return scheduledTask;
}

export function stopDailyNotificationJob() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
