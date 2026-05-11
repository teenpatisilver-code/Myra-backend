import { Router, type IRouter } from "express";
import { eq, desc, sql } from "drizzle-orm";
import { db, drinksTable, categoriesTable, orderItemsTable } from "../lib/db.js";
import {
  CreateDrinkBody,
  UpdateDrinkBody,
  UpdateDrinkParams,
  GetDrinkParams,
  DeleteDrinkParams,
  ListDrinksQueryParams,
} from "../lib/schemas.js";

const router: IRouter = Router();

function mapDrink(drink: Record<string, unknown>, categoryName?: string | null) {
  return {
    id: drink.id,
    name: drink.name,
    description: drink.description ?? null,
    categoryId: drink.categoryId,
    categoryName: categoryName ?? null,
    imageUrl: drink.imageUrl ?? null,
    price: Number(drink.price),
    discountPercent: drink.discountPercent != null ? Number(drink.discountPercent) : null,
    discountFixed: drink.discountFixed != null ? Number(drink.discountFixed) : null,
    calories: drink.calories ?? null,
    protein: drink.protein != null ? Number(drink.protein) : null,
    isFeatured: drink.isFeatured,
    isAvailable: drink.isAvailable,
    sortOrder: drink.sortOrder,
    createdAt: drink.createdAt instanceof Date ? drink.createdAt.toISOString() : drink.createdAt,
  };
}

const drinkSelect = {
  id: drinksTable.id,
  name: drinksTable.name,
  description: drinksTable.description,
  categoryId: drinksTable.categoryId,
  categoryName: categoriesTable.name,
  imageUrl: drinksTable.imageUrl,
  price: drinksTable.price,
  discountPercent: drinksTable.discountPercent,
  discountFixed: drinksTable.discountFixed,
  calories: drinksTable.calories,
  protein: drinksTable.protein,
  isFeatured: drinksTable.isFeatured,
  isAvailable: drinksTable.isAvailable,
  sortOrder: drinksTable.sortOrder,
  createdAt: drinksTable.createdAt,
};

router.get("/drinks/featured", async (_req, res): Promise<void> => {
  const rows = await db.select(drinkSelect).from(drinksTable)
    .leftJoin(categoriesTable, eq(drinksTable.categoryId, categoriesTable.id))
    .where(eq(drinksTable.isFeatured, true))
    .orderBy(drinksTable.sortOrder);
  res.json(rows.map((r) => mapDrink(r as Record<string, unknown>, r.categoryName)));
});

router.get("/drinks/top", async (_req, res): Promise<void> => {
  const rows = await db.select({
    drinkId: orderItemsTable.drinkId,
    name: orderItemsTable.drinkName,
    imageUrl: orderItemsTable.drinkImageUrl,
    totalSold: sql<number>`CAST(SUM(${orderItemsTable.quantity}) AS INTEGER)`,
    totalRevenue: sql<number>`SUM(${orderItemsTable.quantity} * CAST(${orderItemsTable.unitPrice} AS NUMERIC))`,
  }).from(orderItemsTable)
    .groupBy(orderItemsTable.drinkId, orderItemsTable.drinkName, orderItemsTable.drinkImageUrl)
    .orderBy(desc(sql`SUM(${orderItemsTable.quantity})`))
    .limit(10);
  res.json(rows.map((r) => ({
    drinkId: r.drinkId, name: r.name, imageUrl: r.imageUrl ?? null,
    totalSold: Number(r.totalSold) || 0, totalRevenue: Number(r.totalRevenue) || 0,
  })));
});

router.get("/drinks", async (req, res): Promise<void> => {
  const qp = ListDrinksQueryParams.safeParse(req.query);
  const categoryId = qp.success && qp.data.categoryId != null ? Number(qp.data.categoryId) : null;

  const base = db.select(drinkSelect).from(drinksTable)
    .leftJoin(categoriesTable, eq(drinksTable.categoryId, categoriesTable.id));

  const rows = categoryId != null
    ? await base.where(eq(drinksTable.categoryId, categoryId)).orderBy(drinksTable.sortOrder)
    : await base.orderBy(drinksTable.sortOrder);

  res.json(rows.map((r) => mapDrink(r as Record<string, unknown>, r.categoryName)));
});

router.post("/drinks", async (req, res): Promise<void> => {
  const parsed = CreateDrinkBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [drink] = await db.insert(drinksTable).values({
    ...parsed.data,
    price: String(parsed.data.price),
    discountPercent: parsed.data.discountPercent != null ? String(parsed.data.discountPercent) : null,
    discountFixed: parsed.data.discountFixed != null ? String(parsed.data.discountFixed) : null,
    protein: parsed.data.protein != null ? String(parsed.data.protein) : null,
  }).returning();
  res.status(201).json(mapDrink(drink as unknown as Record<string, unknown>));
});

router.get("/drinks/:id", async (req, res): Promise<void> => {
  const params = GetDrinkParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const [row] = await db.select(drinkSelect).from(drinksTable)
    .leftJoin(categoriesTable, eq(drinksTable.categoryId, categoriesTable.id))
    .where(eq(drinksTable.id, params.data.id));
  if (!row) { res.status(404).json({ error: "Drink not found" }); return; }
  res.json(mapDrink(row as unknown as Record<string, unknown>, row.categoryName));
});

router.patch("/drinks/:id", async (req, res): Promise<void> => {
  const params = UpdateDrinkParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const parsed = UpdateDrinkBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updateData: Record<string, unknown> = {};
  if (parsed.data.name != null) updateData.name = parsed.data.name;
  if (parsed.data.description !== undefined) updateData.description = parsed.data.description;
  if (parsed.data.categoryId != null) updateData.categoryId = parsed.data.categoryId;
  if (parsed.data.imageUrl !== undefined) updateData.imageUrl = parsed.data.imageUrl;
  if (parsed.data.price != null) updateData.price = String(parsed.data.price);
  if (parsed.data.discountPercent !== undefined) updateData.discountPercent = parsed.data.discountPercent != null ? String(parsed.data.discountPercent) : null;
  if (parsed.data.discountFixed !== undefined) updateData.discountFixed = parsed.data.discountFixed != null ? String(parsed.data.discountFixed) : null;
  if (parsed.data.calories !== undefined) updateData.calories = parsed.data.calories;
  if (parsed.data.protein !== undefined) updateData.protein = parsed.data.protein != null ? String(parsed.data.protein) : null;
  if (parsed.data.isFeatured != null) updateData.isFeatured = parsed.data.isFeatured;
  if (parsed.data.isAvailable != null) updateData.isAvailable = parsed.data.isAvailable;
  if (parsed.data.sortOrder != null) updateData.sortOrder = parsed.data.sortOrder;

  const [drink] = await db.update(drinksTable).set(updateData).where(eq(drinksTable.id, params.data.id)).returning();
  if (!drink) { res.status(404).json({ error: "Drink not found" }); return; }
  res.json(mapDrink(drink as unknown as Record<string, unknown>));
});

router.delete("/drinks/:id", async (req, res): Promise<void> => {
  const params = DeleteDrinkParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const [drink] = await db.delete(drinksTable).where(eq(drinksTable.id, params.data.id)).returning();
  if (!drink) { res.status(404).json({ error: "Drink not found" }); return; }
  res.sendStatus(204);
});

export default router;
