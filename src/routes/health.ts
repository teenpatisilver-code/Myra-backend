import { Router } from "express";
import { HealthCheckResponse } from "../lib/schemas.js";

const router = Router();

router.get("/healthz", (_req, res) => {
  try {
    const data = HealthCheckResponse.parse({
      status: "ok",
    });

    res.json(data);
  } catch (error) {
    console.error("Health check error:", error);

    res.status(500).json({
      error: "Internal server error",
    });
  }
});

export default router;