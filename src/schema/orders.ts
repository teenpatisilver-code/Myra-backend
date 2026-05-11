import { pgTable, text, serial, integer, numeric, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const ordersTable = pgTable("orders", {
 id: serial("id").primaryKey(),
 userId: integer("user_id"),
 customerName: text("customer_name").notNull(),
 customerPhone: text("customer_phone"),
 orderType: text("order_type").notNull(), // pickup | gym_upstairs | delivery
 deliveryAddress: text("delivery_address"),
 deliveryFee: numeric("delivery_fee", { precision: 10, scale: 2 }).notNull().default("0"),
 subtotal: numeric("subtotal", { precision: 10, scale: 2 }).notNull(),
 total: numeric("total", { precision: 10, scale: 2 }).notNull(),
 pointsUsed: integer("points_used").notNull().default(0),
 pointsEarned: integer("points_earned").notNull().default(0),
 status: text("status").notNull().default("pending"), // pending | accepted | preparing | completed | cancelled
 notes: text("notes"),
 deletedAt: timestamp("deleted_at", { withTimezone: true }),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
 updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const orderItemsTable = pgTable("order_items", {
 id: serial("id").primaryKey(),
 orderId: integer("order_id").notNull(),
 drinkId: integer("drink_id").notNull(),
 drinkName: text("drink_name").notNull(),
 drinkImageUrl: text("drink_image_url"),
 quantity: integer("quantity").notNull(),
 unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
 sugarLevel: text("sugar_level"),
 iceLevel: text("ice_level"),
 toppings: text("toppings"),
 notes: text("notes"),
});

export const insertOrderSchema = createInsertSchema(ordersTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertOrderItemSchema = createInsertSchema(orderItemsTable).omit({ id: true });
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type InsertOrderItem = z.infer<typeof insertOrderItemSchema>;
export type Order = typeof ordersTable.$inferSelect;
export type OrderItem = typeof orderItemsTable.$inferSelect;
