import cron from "node-cron";
import { runDailyCheckinJob, runWeeklySummaryJob } from "./notificationJobs.js";

let started = false;

export function startScheduler() {
  if (started) return;
  started = true;

  // Every hour: evaluate daily check-in eligibility by timezone.
  cron.schedule("0 * * * *", async () => {
    try {
      const result = await runDailyCheckinJob();
      console.log("[jobs/daily] ok", JSON.stringify(result));
    } catch (err) {
      console.error("[jobs/daily] error", err.message || err);
    }
  });

  // Sundays hourly: eligibility check + weekly dedupe avoids duplicates.
  cron.schedule("0 * * * 0", async () => {
    try {
      const result = await runWeeklySummaryJob();
      console.log("[jobs/weekly] ok", JSON.stringify(result));
    } catch (err) {
      console.error("[jobs/weekly] error", err.message || err);
    }
  });

  console.log("[jobs] scheduler started");
}
