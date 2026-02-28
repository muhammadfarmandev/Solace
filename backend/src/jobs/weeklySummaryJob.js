import { runWeeklySummaryJob } from "./notificationJobs.js";

export async function runWeeklySummary() {
  return runWeeklySummaryJob();
}
