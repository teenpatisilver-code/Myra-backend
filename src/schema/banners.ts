import { pgTable, text, serial, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const bannersTable = pgTable("banners", {
 id: serial("id").primaryKey(),
 title: text("title").notNull(),
 subtitle: text("subtitle"),
 imageUrl: text("image_url").notNull(),
 linkUrl: text("link_url"),
 isActive: boolean("is_active").notNull().default(true),
 sortOrder: integer("sort_order").notNull().default(0),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertBannerSchema = createInsertSchema(bannersTable).omit({ id: true, createdAt: true });
export type InsertBanner = z.infer<typeof insertBannerSchema>;
export type Banner = typeof bannersTable.$inferSelect;
