import express from "express";
import authRoutes from "./auth.js";
import sessionsRoutes from "./sessions.js";
import memoryRoutes from "./memory.js";
import userRoutes from "./user.js";
import personasRoutes from "./personas.js";
import analyticsRoutes from "./analytics.js";
import checkinsRoutes from "./checkins.js";
import notificationsRoutes from "./notifications.js";
import billingRoutes from "./billing.js";

const router = express.Router();

router.use("/auth", authRoutes);
router.use("/sessions", sessionsRoutes);
router.use("/memory", memoryRoutes);
router.use("/user", userRoutes);
router.use("/personas", personasRoutes);
router.use("/analytics", analyticsRoutes);
router.use("/checkins", checkinsRoutes);
router.use("/notifications", notificationsRoutes);
router.use("/billing", billingRoutes);

router.use((_req, res) => {
  res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
});

export default router;
