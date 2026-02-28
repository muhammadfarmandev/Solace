import { Router } from "express";
import { getHumeAccessToken } from "../services/hume.js";

const router = Router();

router.get("/hume-token", async (req, res) => {
  try {
    const token = await getHumeAccessToken();
    res.json({ token });
  } catch (err) {
    res.status(500).json({
      error: err.message || "Failed to get Hume token",
      code: "HUME_TOKEN_ERROR",
    });
  }
});

export default router;
