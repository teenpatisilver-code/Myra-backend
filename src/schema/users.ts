import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const usersTable = pgTable("users", {
 id: serial("id").primaryKey(),
 name: text("name").notNull(),
 email: text("email").notNull().unique(),
 passwordHash: text("password_hash").notNull(),
 phone: text("phone"),
 address: text("address"),
 role: text("role").notNull().default("user"),
 referralCode: text("referral_code").notNull().unique(),
 loyaltyPoints: integer("loyalty_points").notNull().default(0),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
 updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true, updatedAt: true, loyaltyPoints: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
