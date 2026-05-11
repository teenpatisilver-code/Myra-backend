import { Router, type IRouter } from "express";
import { eq, desc, sql, and, isNull } from "drizzle-orm";
import { db, ordersTable, orderItemsTable, drinksTable, usersTable, loyaltyTransactionsTable } from "../lib/db.js";
import {
  CreateOrderBody,
  GetOrderParams,
  UpdateOrderStatusParams,
  UpdateOrderStatusBody,
  ListOrdersQueryParams,
} from "../lib/schemas.js";
const router: IRouter = Router();

function mapOrder(order: Record<string, unknown>) {
  return {
    id: order.id,
    userId: order.userId ?? null,
    customerName: order.customerName,
    customerPhone: order.customerPhone ?? null,
    orderType: order.orderType,
    deliveryAddress: order.deliveryAddress ?? null,
    deliveryFee: Number(order.deliveryFee),
    subtotal: Number(order.subtotal),
    total: Number(order.total),
    pointsUsed: order.pointsUsed,
    pointsEarned: order.pointsEarned,
    status: order.status,
    notes: order.notes ?? null,
    createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : order.createdAt,
    updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : order.updatedAt,
  };
}

// Loyalty economy: Rs 100 spent = 1 pt; 100 pts = Rs 20 discount
const POINTS_PER_100 = 1;
const POINTS_REDEEM_VALUE = 20;

router.get("/orders/stats/summary", async (_req, res): Promise<void> => {
  const [totals] = await db
    .select({
      totalOrders: sql<number>`CAST(COUNT(*) AS INTEGER)`,
      pendingOrders: sql<number>`CAST(COUNT(*) FILTER (WHERE ${ordersTable.status} = 'pending') AS INTEGER)`,
      todayOrders: sql<number>`CAST(COUNT(*) FILTER (WHERE DATE(${ordersTable.createdAt}) = CURRENT_DATE) AS INTEGER)`,
      todayRevenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)) FILTER (WHERE DATE(${ordersTable.createdAt}) = CURRENT_DATE), 0)`,
      totalRevenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
      avgOrderValue: sql<number>`COALESCE(AVG(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
    })
    .from(ordersTable)
    .where(isNull(ordersTable.deletedAt));

  res.json({
    totalOrders: Number(totals?.totalOrders) || 0,
    pendingOrders: Number(totals?.pendingOrders) || 0,
    todayOrders: Number(totals?.todayOrders) || 0,
    todayRevenue: Number(totals?.todayRevenue) || 0,
    totalRevenue: Number(totals?.totalRevenue) || 0,
    avgOrderValue: Number(totals?.avgOrderValue) || 0,
  });
});

router.get("/orders/stats/daily", async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      date: sql<string>`TO_CHAR(DATE(${ordersTable.createdAt}), 'YYYY-MM-DD')`,
      orders: sql<number>`CAST(COUNT(*) AS INTEGER)`,
      revenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
    })
    .from(ordersTable)
    .where(and(
      sql`${ordersTable.createdAt} >= NOW() - INTERVAL '30 days'`,
      isNull(ordersTable.deletedAt),
    ))
    .groupBy(sql`DATE(${ordersTable.createdAt})`)
    .orderBy(sql`DATE(${ordersTable.createdAt})`);

  res.json(rows.map((r) => ({ date: r.date, orders: Number(r.orders), revenue: Number(r.revenue) })));
});

router.get("/orders", async (req, res): Promise<void> => {
  const qp = ListOrdersQueryParams.safeParse(req.query);
  const userId = qp.success && qp.data.userId != null ? Number(qp.data.userId) : null;
  const status = qp.success ? qp.data.status : null;

  let query = db.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)).$dynamic();
  const baseWhere = isNull(ordersTable.deletedAt);

  if (userId != null && status != null) {
    query = query.where(and(baseWhere, eq(ordersTable.userId, userId), eq(ordersTable.status, status)));
  } else if (userId != null) {
    query = query.where(and(baseWhere, eq(ordersTable.userId, userId)));
  } else if (status != null) {
    query = query.where(and(baseWhere, eq(ordersTable.status, status)));
  } else {
    query = query.where(baseWhere);
  }

  const rows = await query;
  res.json(rows.map((r) => mapOrder(r as unknown as Record<string, unknown>)));
});

router.post("/orders", async (req, res): Promise<void> => {
  const parsed = CreateOrderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { userId, customerName, customerPhone, orderType, deliveryAddress, notes, pointsToUse, items } = parsed.data;
  const deliveryFee = orderType === "delivery" ? 100 : 0;

  let subtotal = 0;
  const orderItems: Array<{
    drinkId: number; drinkName: string; drinkImageUrl: string | null;
    quantity: number; unitPrice: number; sugarLevel: string | null;
    iceLevel: string | null; toppings: string | null; notes: string | null;
  }> = [];

  for (const item of items) {
    const [drink] = await db.select().from(drinksTable).where(eq(drinksTable.id, item.drinkId));
    if (!drink) { res.status(400).json({ error: `Drink ${item.drinkId} not found` }); return; }
    const basePrice = Number(drink.price);
    let finalPrice = basePrice;
    if (drink.discountFixed != null && Number(drink.discountFixed) > 0) {
      finalPrice = Math.max(0, basePrice - Number(drink.discountFixed));
    } else if (drink.discountPercent != null && Number(drink.discountPercent) > 0) {
      finalPrice = basePrice * (1 - Number(drink.discountPercent) / 100);
    }
    subtotal += finalPrice * item.quantity;
    orderItems.push({
      drinkId: drink.id, drinkName: drink.name, drinkImageUrl: drink.imageUrl ?? null,
      quantity: item.quantity, unitPrice: finalPrice,
      sugarLevel: item.sugarLevel ?? null, iceLevel: item.iceLevel ?? null,
      toppings: item.toppings ?? null, notes: item.notes ?? null,
    });
  }

  const pointsUsed = pointsToUse ?? 0;
  const pointsDiscount = pointsUsed > 0 ? Math.floor(pointsUsed / 100) * POINTS_REDEEM_VALUE : 0;
  const total = Math.max(0, subtotal + deliveryFee - pointsDiscount);
  const pointsEarned = Math.floor(total / 100) * POINTS_PER_100;

  const [order] = await db.insert(ordersTable).values({
    userId: userId ?? null, customerName, customerPhone: customerPhone ?? null,
    orderType, deliveryAddress: deliveryAddress ?? null,
    deliveryFee: String(deliveryFee), subtotal: String(subtotal), total: String(total),
    pointsUsed, pointsEarned, status: "pending", notes: notes ?? null,
  }).returning();

  for (const item of orderItems) {
    await db.insert(orderItemsTable).values({ orderId: order.id, ...item, unitPrice: String(item.unitPrice) });
  }

  if (userId != null) {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (user) {
      await db.update(usersTable).set({ loyaltyPoints: user.loyaltyPoints - pointsUsed + pointsEarned }).where(eq(usersTable.id, userId));
      if (pointsEarned > 0) {
        await db.insert(loyaltyTransactionsTable).values({ userId, points: pointsEarned, type: "earn", description: `Earned from order #${order.id}` });
      }
      if (pointsUsed > 0) {
        await db.insert(loyaltyTransactionsTable).values({ userId, points: -pointsUsed, type: "redeem", description: `Redeemed on order #${order.id}` });
      }
    }
  }

  res.status(201).json(mapOrder(order as unknown as Record<string, unknown>));
});

router.get("/orders/:id", async (req, res): Promise<void> => {
  const params = GetOrderParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const [order] = await db.select().from(ordersTable).where(
    and(eq(ordersTable.id, params.data.id), isNull(ordersTable.deletedAt))
  );
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }
  const items = await db.select().from(orderItemsTable).where(eq(orderItemsTable.orderId, order.id));
  res.json({
    ...mapOrder(order as unknown as Record<string, unknown>),
    items: items.map((item) => ({
      id: item.id, drinkId: item.drinkId, drinkName: item.drinkName,
      drinkImageUrl: item.drinkImageUrl ?? null, quantity: item.quantity,
      unitPrice: Number(item.unitPrice), sugarLevel: item.sugarLevel ?? null,
      iceLevel: item.iceLevel ?? null, toppings: item.toppings ?? null, notes: item.notes ?? null,
    })),
  });
});

router.patch("/orders/:id/status", async (req, res): Promise<void> => {
  const params = UpdateOrderStatusParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const parsed = UpdateOrderStatusBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const [order] = await db.update(ordersTable)
    .set({ status: parsed.data.status })
    .where(and(eq(ordersTable.id, params.data.id), isNull(ordersTable.deletedAt)))
    .returning();
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }
  res.json(mapOrder(order as unknown as Record<string, unknown>));
});

router.delete("/orders/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id) || id <= 0) { res.status(400).json({ error: "Invalid id" }); return; }
  const [order] = await db.update(ordersTable)
    .set({ deletedAt: new Date() })
    .where(and(eq(ordersTable.id, id), isNull(ordersTable.deletedAt)))
    .returning();
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }
  res.sendStatus(204);
});

export default router;
