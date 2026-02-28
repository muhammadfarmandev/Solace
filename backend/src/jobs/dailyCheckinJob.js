import { runDailyCheckinJob } from "./notificationJobs.js";

export async function runDailyCheckin() {
  return runDailyCheckinJob();
}
