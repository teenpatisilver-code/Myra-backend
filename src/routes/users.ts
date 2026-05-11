import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable, loyaltyTransactionsTable, referralsTable } from "../lib/db.js";
import {
  RegisterUserBody,
  LoginUserBody,
  GetUserParams,
  UpdateUserParams,
  UpdateUserBody,
  UseReferralCodeBody,
} from "../lib/schemas.js";
import crypto from "crypto";

const router: IRouter = Router();

function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password + "myra_salt").digest("hex");
}

function generateReferralCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

router.get("/users", async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      phone: usersTable.phone,
      address: usersTable.address,
      role: usersTable.role,
      referralCode: usersTable.referralCode,
      loyaltyPoints: usersTable.loyaltyPoints,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .orderBy(usersTable.createdAt);
  res.json(rows);
});

router.post("/users/register", async (req, res): Promise<void> => {
  const parsed = RegisterUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { name, email, password, phone } = parsed.data;

  const existing = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (existing.length > 0) {
    res.status(400).json({ error: "Email already registered" });
    return;
  }

  const referralCode = generateReferralCode();
  const passwordHash = hashPassword(password);

  const [user] = await db
    .insert(usersTable)
    .values({ name, email, passwordHash, phone: phone ?? null, referralCode })
    .returning({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      phone: usersTable.phone,
      address: usersTable.address,
      role: usersTable.role,
      referralCode: usersTable.referralCode,
      loyaltyPoints: usersTable.loyaltyPoints,
      createdAt: usersTable.createdAt,
    });

  res.status(201).json(user);
});

router.post("/users/login", async (req, res): Promise<void> => {
  const parsed = LoginUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { email, password } = parsed.data;
  const passwordHash = hashPassword(password);

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, email));

  if (!user || user.passwordHash !== passwordHash) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const userPublic = {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    address: user.address,
    role: user.role,
    referralCode: user.referralCode,
    loyaltyPoints: user.loyaltyPoints,
    createdAt: user.createdAt,
  };

  res.json({ user: userPublic, token: `session_${user.id}_${Date.now()}` });
});

router.get("/users/:id", async (req, res): Promise<void> => {
  const params = GetUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [user] = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      phone: usersTable.phone,
      address: usersTable.address,
      role: usersTable.role,
      referralCode: usersTable.referralCode,
      loyaltyPoints: usersTable.loyaltyPoints,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .where(eq(usersTable.id, params.data.id));

  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(user);
});

router.patch("/users/:id", async (req, res): Promise<void> => {
  const params = UpdateUserParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const updateData: Record<string, unknown> = {};
  if (parsed.data.name != null) updateData.name = parsed.data.name;
  if (parsed.data.phone != null) updateData.phone = parsed.data.phone;
  if (parsed.data.address != null) updateData.address = parsed.data.address;

  const [user] = await db
    .update(usersTable)
    .set(updateData)
    .where(eq(usersTable.id, params.data.id))
    .returning({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      phone: usersTable.phone,
      address: usersTable.address,
      role: usersTable.role,
      referralCode: usersTable.referralCode,
      loyaltyPoints: usersTable.loyaltyPoints,
      createdAt: usersTable.createdAt,
    });

  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(user);
});

router.post("/referrals/use", async (req, res): Promise<void> => {
  const parsed = UseReferralCodeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { referralCode, newUserId } = parsed.data;

  const [referrer] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.referralCode, referralCode));

  if (!referrer) {
    res.json({ success: false, message: "Invalid referral code", bonusPoints: 0 });
    return;
  }

  if (referrer.id === newUserId) {
    res.json({ success: false, message: "Cannot use your own referral code", bonusPoints: 0 });
    return;
  }

  const bonusPoints = 50;

  await db.insert(referralsTable).values({
    referrerId: referrer.id,
    referredId: newUserId,
    pointsAwarded: bonusPoints,
  });

  await db
    .update(usersTable)
    .set({ loyaltyPoints: referrer.loyaltyPoints + bonusPoints })
    .where(eq(usersTable.id, referrer.id));

  await db.insert(loyaltyTransactionsTable).values({
    userId: referrer.id,
    points: bonusPoints,
    type: "bonus",
    description: "Referral bonus",
  });

  await db
    .update(usersTable)
    .set({ loyaltyPoints: 25 })
    .where(eq(usersTable.id, newUserId));

  await db.insert(loyaltyTransactionsTable).values({
    userId: newUserId,
    points: 25,
    type: "bonus",
    description: "New user referral discount",
  });

  res.json({ success: true, message: "Referral applied successfully!", bonusPoints });
});

export default router;
