import { pgTable, text, serial, numeric, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const expensesTable = pgTable("expenses", {
 id: serial("id").primaryKey(),
 category: text("category").notNull(),
 description: text("description").notNull(),
 amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
 date: text("date").notNull(),
 createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertExpenseSchema = createInsertSchema(expensesTable).omit({ id: true, createdAt: true });
export type InsertExpense = z.infer<typeof insertExpenseSchema>;
export type Expense = typeof expensesTable.$inferSelect;
