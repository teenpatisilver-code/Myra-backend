import { pgTable, text, serial, integer, numeric, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const drinksTable = pgTable("drinks", {
 id: serial("id").primaryKey(),
 name: text("name").notNull(),
 description: text("description"),
 categoryId: integer("category_id").notNull(),
 imageUrl: text("image_url"),
 price: numeric("price", { precision: 10, scale: 2 }).notNull(),
 discountPercent: numeric("discount_percent", { precision: 5, scale: 2 }),
 discountFixed: numeric("discount_fixed", { precision: 10, scale: 2 }),
 calories: integer("calories"),
 protein: numeric("protein", { precision: 5, scale: 1 }),
 isFeatured: boolean("is_featured").notNull().default(false),
 isAvailable: boolean("is_available").notNull().default(true),
 sortOrder: integer("sort_order").notNull().default(0),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
 updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertDrinkSchema = createInsertSchema(drinksTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertDrink = z.infer<typeof insertDrinkSchema>;
export type Drink = typeof drinksTable.$inferSelect;
