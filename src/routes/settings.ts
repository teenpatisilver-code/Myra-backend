import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, settingsTable } from "../lib/db.js";
const router: IRouter = Router();

const DEFAULT_SETTINGS: Record<string, string> = {
  social_instagram: "",
  social_tiktok: "",
  social_facebook: "",
  social_whatsapp: "",
  social_youtube: "",
  loyalty_points_per_100: "1",
  loyalty_points_value: "20",
  loyalty_referrer_bonus: "50",
  loyalty_referee_bonus: "25",
  delivery_fee: "100",
  notification_sound_enabled: "false",
  notification_sound_url: "",
  notification_volume: "0.7",
  cloudinary_cloud_name: "",
  cloudinary_upload_preset: "",
};

async function ensureDefaults() {
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await db.select().from(settingsTable).where(eq(settingsTable.key, key)).limit(1);
    if (existing.length === 0) {
      await db.insert(settingsTable).values({ key, value });
    }
  }
}

router.get("/settings", async (_req, res): Promise<void> => {
  await ensureDefaults();
  const rows = await db.select().from(settingsTable).orderBy(settingsTable.key);
  res.json(rows.map((r) => ({
    id: r.id,
    key: r.key,
    value: r.value,
    updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : r.updatedAt,
  })));
});

router.put("/settings/:key", async (req, res): Promise<void> => {
  const key = req.params.key;
  if (typeof req.body?.value !== "string") {
    res.status(400).json({ error: "value must be a string" });
    return;
  }
  const parsed = { data: { value: req.body.value as string } };

  const existing = await db.select().from(settingsTable).where(eq(settingsTable.key, key)).limit(1);
  let row;
  if (existing.length === 0) {
    [row] = await db.insert(settingsTable).values({ key, value: parsed.data.value }).returning();
  } else {
    [row] = await db.update(settingsTable).set({ value: parsed.data.value }).where(eq(settingsTable.key, key)).returning();
  }
  res.json({
    id: row.id,
    key: row.key,
    value: row.value,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
  });
});

export default router;
