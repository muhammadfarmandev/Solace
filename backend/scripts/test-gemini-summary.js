/**
 * Standalone test for Gemini summarization (no Hume / server).
 * Loads backend/.env and calls the same summarizeTranscript used after a call.
 *
 * Run from project root:
 *   node backend/scripts/test-gemini-summary.js
 * Or from backend directory:
 *   node scripts/test-gemini-summary.js
 */
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, "..", ".env");
dotenv.config({ path: envPath });

const sampleTranscript = `user: I've been feeling a bit stressed lately.
assistant: I hear you. Stress can be really overwhelming. What's been going on?
user: Just work and family stuff.`;

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error("FAIL: GEMINI_API_KEY is not set in", envPath);
    process.exit(1);
  }
  console.log("Using GEMINI_API_KEY from .env (key length:", process.env.GEMINI_API_KEY.length, ")");
  console.log("Calling Gemini with sample transcript...\n");

  const { summarizeTranscript } = await import("../src/services/gemini.js");

  try {
    const summary = await summarizeTranscript(sampleTranscript);
    console.log("SUCCESS! Summary:\n", summary);
  } catch (err) {
    console.error("FAILED:", err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
  }
}

main();
