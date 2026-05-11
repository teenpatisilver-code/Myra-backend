import { Router, type Request, type Response } from "express";
import { eq, sql } from "drizzle-orm";

import {
  db,
  usersTable,
  loyaltyTransactionsTable,
  referralsTable,
} from "../lib/db.js";

import {
  GetLoyaltyPointsParams,
  GetLoyaltyHistoryParams,
  RedeemLoyaltyPointsParams,
  RedeemLoyaltyPointsBody,
  AdminAdjustPointsBody,
} from "../lib/schemas.js";

const router = Router();


// -------------------------
// ADMIN ADJUST
// -------------------------
router.get(
  "/loyalty/admin/adjust",
  async (_req: Request, res: Response): Promise<void> => {
    res.json({
      message: "Use POST to adjust points",
    });
  }
);

router.post(
  "/loyalty/admin/adjust",
  async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = AdminAdjustPointsBody.safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.message,
        });
        return;
      }

      const { userId, points, description } = parsed.data;

      const [user] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, userId));

      if (!user) {
        res.status(404).json({
          error: "User not found",
        });
        return;
      }

      const newPoints = user.loyaltyPoints + points;

      await db
        .update(usersTable)
        .set({
          loyaltyPoints: newPoints,
        })
        .where(eq(usersTable.id, userId));

      await db.insert(loyaltyTransactionsTable).values({
        userId,
        points,
        type: "admin",
        description,
      });

      const [lifetimeTotals] = await db
        .select({
          lifetimePoints: sql<number>`
            COALESCE(
              SUM(${loyaltyTransactionsTable.points})
              FILTER (WHERE ${loyaltyTransactionsTable.points} > 0),
              0
            )
          `,
          redeemedPoints: sql<number>`
            COALESCE(
              ABS(
                SUM(${loyaltyTransactionsTable.points})
                FILTER (WHERE ${loyaltyTransactionsTable.points} < 0)
              ),
              0
            )
          `,
        })
        .from(loyaltyTransactionsTable)
        .where(eq(loyaltyTransactionsTable.userId, userId));

      res.json({
        userId,
        totalPoints: newPoints,
        lifetimePoints: Number(lifetimeTotals?.lifetimePoints) || 0,
        redeemedPoints: Number(lifetimeTotals?.redeemedPoints) || 0,
      });

      return;
    } catch (error) {
      console.error("Admin adjust error:", error);

      res.status(500).json({
        error: "Internal server error",
      });

      return;
    }
  }
);


// -------------------------
// GET USER LOYALTY
// -------------------------
router.get(
  "/loyalty/:userId",
  async (req: Request, res: Response): Promise<void> => {
    try {
      const params = GetLoyaltyPointsParams.safeParse(req.params);

      if (!params.success) {
        res.status(400).json({
          error: params.error.message,
        });
        return;
      }

      const [user] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, params.data.userId));

      if (!user) {
        res.status(404).json({
          error: "User not found",
        });
        return;
      }

      const [totals] = await db
        .select({
          lifetimePoints: sql<number>`
            COALESCE(
              SUM(${loyaltyTransactionsTable.points})
              FILTER (WHERE ${loyaltyTransactionsTable.points} > 0),
              0
            )
          `,
          redeemedPoints: sql<number>`
            COALESCE(
              ABS(
                SUM(${loyaltyTransactionsTable.points})
                FILTER (WHERE ${loyaltyTransactionsTable.points} < 0)
              ),
              0
            )
          `,
        })
        .from(loyaltyTransactionsTable)
        .where(eq(loyaltyTransactionsTable.userId, params.data.userId));

      res.json({
        userId: user.id,
        totalPoints: user.loyaltyPoints,
        lifetimePoints: Number(totals?.lifetimePoints) || 0,
        redeemedPoints: Number(totals?.redeemedPoints) || 0,
      });

      return;
    } catch (error) {
      console.error("Get loyalty error:", error);

      res.status(500).json({
        error: "Internal server error",
      });

      return;
    }
  }
);


// -------------------------
// LOYALTY HISTORY
// -------------------------
router.get(
  "/loyalty/:userId/history",
  async (req: Request, res: Response): Promise<void> => {
    try {
      const params = GetLoyaltyHistoryParams.safeParse(req.params);

      if (!params.success) {
        res.status(400).json({
          error: params.error.message,
        });
        return;
      }

      const rows = await db
        .select()
        .from(loyaltyTransactionsTable)
        .where(eq(loyaltyTransactionsTable.userId, params.data.userId))
        .orderBy(loyaltyTransactionsTable.createdAt);

      res.json(
        rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          points: r.points,
          type: r.type,
          description: r.description,
          createdAt:
            r.createdAt instanceof Date
              ? r.createdAt.toISOString()
              : r.createdAt,
        }))
      );

      return;
    } catch (error) {
      console.error("History error:", error);

      res.status(500).json({
        error: "Internal server error",
      });

      return;
    }
  }
);


// -------------------------
// REDEEM POINTS
// -------------------------
router.post(
  "/loyalty/:userId/redeem",
  async (req: Request, res: Response): Promise<void> => {
    try {
      const params = RedeemLoyaltyPointsParams.safeParse(req.params);

      if (!params.success) {
        res.status(400).json({
          error: params.error.message,
        });
        return;
      }

      const parsed = RedeemLoyaltyPointsBody.safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.message,
        });
        return;
      }

      const [user] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, params.data.userId));

      if (!user) {
        res.status(404).json({
          error: "User not found",
        });
        return;
      }

      if (user.loyaltyPoints < parsed.data.points) {
        res.status(400).json({
          error: "Insufficient points",
        });
        return;
      }

      const newPoints = user.loyaltyPoints - parsed.data.points;

      await db
        .update(usersTable)
        .set({
          loyaltyPoints: newPoints,
        })
        .where(eq(usersTable.id, user.id));

      await db.insert(loyaltyTransactionsTable).values({
        userId: user.id,
        points: -parsed.data.points,
        type: "redeem",
        description: parsed.data.description,
      });

      res.json({
        userId: user.id,
        totalPoints: newPoints,
        lifetimePoints: 0,
        redeemedPoints: parsed.data.points,
      });

      return;
    } catch (error) {
      console.error("Redeem error:", error);

      res.status(500).json({
        error: "Internal server error",
      });

      return;
    }
  }
);


// -------------------------
// REFERRALS LIST
// -------------------------
router.get(
  "/referrals/list",
  async (_req: Request, res: Response): Promise<void> => {
    try {
      const rows = await db
        .select({
          id: referralsTable.id,
          referrerId: referralsTable.referrerId,
          referrerName: usersTable.name,
          referredId: referralsTable.referredId,
          pointsAwarded: referralsTable.pointsAwarded,
          createdAt: referralsTable.createdAt,
        })
        .from(referralsTable)
        .leftJoin(
          usersTable,
          eq(referralsTable.referrerId, usersTable.id)
        );

      res.json(
        rows.map((r) => ({
          id: r.id,
          referrerId: r.referrerId,
          referrerName: r.referrerName ?? "Unknown",
          referredId: r.referredId,
          referredName: "User #" + r.referredId,
          pointsAwarded: r.pointsAwarded,
          createdAt:
            r.createdAt instanceof Date
              ? r.createdAt.toISOString()
              : r.createdAt,
        }))
      );

      return;
    } catch (error) {
      console.error("Referral list error:", error);

      res.status(500).json({
        error: "Internal server error",
      });

      return;
    }
  }
);

export default router;