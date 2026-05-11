import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const loyaltyTransactionsTable = pgTable("loyalty_transactions", {
 id: serial("id").primaryKey(),
 userId: integer("user_id").notNull(),
 points: integer("points").notNull(),
 type: text("type").notNull(), // earn | redeem | bonus | admin
 description: text("description").notNull(),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const referralsTable = pgTable("referrals", {
 id: serial("id").primaryKey(),
 referrerId: integer("referrer_id").notNull(),
 referredId: integer("referred_id").notNull(),
 pointsAwarded: integer("points_awarded").notNull().default(50),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertLoyaltyTransactionSchema = createInsertSchema(loyaltyTransactionsTable).omit({ id: true, createdAt: true });
export const insertReferralSchema = createInsertSchema(referralsTable).omit({ id: true, createdAt: true });
export type InsertLoyaltyTransaction = z.infer<typeof insertLoyaltyTransactionSchema>;
export type InsertReferral = z.infer<typeof insertReferralSchema>;
export type LoyaltyTransaction = typeof loyaltyTransactionsTable.$inferSelect;
export type Referral = typeof referralsTable.$inferSelect;
