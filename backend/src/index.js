import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { requireAuth } from "./middleware/auth.js";
import apiRoutes from "./routes/index.js";
import { startScheduler } from "./jobs/scheduler.js";
import stripeWebhookRoutes from "./routes/stripeWebhook.js";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      process.env.FRONTEND_URL || "",
    ].filter(Boolean),
    credentials: true,
  })
);

// Stripe webhooks require raw body for signature verification.
app.use("/api/stripe", stripeWebhookRoutes);

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api", requireAuth, apiRoutes);

app.listen(PORT, () => {
  console.log(`Solace API listening on port ${PORT}`);
  if (process.env.ENABLE_JOBS === "true") {
    startScheduler();
  } else {
    console.log("[jobs] scheduler disabled (set ENABLE_JOBS=true to enable)");
  }
});
