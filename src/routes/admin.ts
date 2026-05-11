import { Router, type IRouter } from "express";
import { and, desc, sql, isNull } from "drizzle-orm";
import { db, ordersTable, orderItemsTable, usersTable, drinksTable, inventoryTable, loyaltyTransactionsTable, bannersTable } from "../lib/db.js";

const router: IRouter = Router();

router.get("/admin/dashboard", async (_req, res): Promise<void> => {
  const [orderStats] = await db
    .select({
      totalOrders: sql<number>`CAST(COUNT(*) AS INTEGER)`,
      pendingOrders: sql<number>`CAST(COUNT(*) FILTER (WHERE ${ordersTable.status} = 'pending') AS INTEGER)`,
      todayRevenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)) FILTER (WHERE DATE(${ordersTable.createdAt}) = CURRENT_DATE), 0)`,
      totalRevenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
    })
    .from(ordersTable)
    .where(isNull(ordersTable.deletedAt));

  const [userStats] = await db.select({ totalUsers: sql<number>`CAST(COUNT(*) AS INTEGER)` }).from(usersTable);
  const [drinkStats] = await db.select({ totalDrinks: sql<number>`CAST(COUNT(*) AS INTEGER)` }).from(drinksTable);
  const [lowStockResult] = await db
    .select({ lowStockCount: sql<number>`CAST(COUNT(*) AS INTEGER)` })
    .from(inventoryTable)
    .where(sql`CAST(${inventoryTable.currentStock} AS NUMERIC) <= CAST(${inventoryTable.minStock} AS NUMERIC)`);

  const [loyaltyStats] = await db
    .select({ totalPointsIssued: sql<number>`COALESCE(SUM(${loyaltyTransactionsTable.points}) FILTER (WHERE ${loyaltyTransactionsTable.points} > 0), 0)` })
    .from(loyaltyTransactionsTable);

  const recentOrders = await db
    .select()
    .from(ordersTable)
    .where(isNull(ordersTable.deletedAt))
    .orderBy(sql`${ordersTable.createdAt} DESC`)
    .limit(10);

  res.json({
    totalOrders: Number(orderStats?.totalOrders) || 0,
    pendingOrders: Number(orderStats?.pendingOrders) || 0,
    todayRevenue: Number(orderStats?.todayRevenue) || 0,
    totalRevenue: Number(orderStats?.totalRevenue) || 0,
    totalUsers: Number(userStats?.totalUsers) || 0,
    totalDrinks: Number(drinkStats?.totalDrinks) || 0,
    lowStockCount: Number(lowStockResult?.lowStockCount) || 0,
    totalLoyaltyPointsIssued: Number(loyaltyStats?.totalPointsIssued) || 0,
    recentOrders: recentOrders.map((o) => ({
      id: o.id, userId: o.userId ?? null, customerName: o.customerName,
      customerPhone: o.customerPhone ?? null, orderType: o.orderType,
      deliveryAddress: o.deliveryAddress ?? null, deliveryFee: Number(o.deliveryFee),
      subtotal: Number(o.subtotal), total: Number(o.total),
      pointsUsed: o.pointsUsed, pointsEarned: o.pointsEarned, status: o.status,
      notes: o.notes ?? null,
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : o.createdAt,
      updatedAt: o.updatedAt instanceof Date ? o.updatedAt.toISOString() : o.updatedAt,
    })),
  });
});

router.get("/admin/analytics", async (_req, res): Promise<void> => {
  const weekRevenue = await db.select({
    revenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
  }).from(ordersTable).where(and(sql`${ordersTable.createdAt} >= NOW() - INTERVAL '7 days'`, isNull(ordersTable.deletedAt)));

  const lastWeekRevenue = await db.select({
    revenue: sql<number>`COALESCE(SUM(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
  }).from(ordersTable).where(and(
    sql`${ordersTable.createdAt} >= NOW() - INTERVAL '14 days'`,
    sql`${ordersTable.createdAt} < NOW() - INTERVAL '7 days'`,
    isNull(ordersTable.deletedAt),
  ));

  const avgOrderResult = await db.select({
    avg: sql<number>`COALESCE(AVG(CAST(${ordersTable.total} AS NUMERIC)), 0)`,
  }).from(ordersTable).where(isNull(ordersTable.deletedAt));

  const topDrinks = await db.select({
    drinkId: orderItemsTable.drinkId,
    name: orderItemsTable.drinkName,
    imageUrl: orderItemsTable.drinkImageUrl,
    totalSold: sql<number>`CAST(SUM(${orderItemsTable.quantity}) AS INTEGER)`,
    totalRevenue: sql<number>`SUM(${orderItemsTable.quantity} * CAST(${orderItemsTable.unitPrice} AS NUMERIC))`,
  }).from(orderItemsTable)
    .groupBy(orderItemsTable.drinkId, orderItemsTable.drinkName, orderItemsTable.drinkImageUrl)
    .orderBy(desc(sql`SUM(${orderItemsTable.quantity})`))
    .limit(5);

  const lowStockItems = await db.select().from(inventoryTable)
    .where(sql`CAST(${inventoryTable.currentStock} AS NUMERIC) <= CAST(${inventoryTable.minStock} AS NUMERIC)`);

  const wRev = Number(weekRevenue[0]?.revenue) || 0;
  const lwRev = Number(lastWeekRevenue[0]?.revenue) || 0;
  const avgOrder = Number(avgOrderResult[0]?.avg) || 0;

  const insights: Array<{ type: string; message: string; trend?: string; value?: string }> = [];

  if (wRev > 0 && lwRev > 0) {
    const pct = ((wRev - lwRev) / lwRev) * 100;
    if (pct > 0) {
      insights.push({ type: "revenue", message: `Revenue is up ${pct.toFixed(0)}% compared to last week.`, trend: "up", value: `Rs ${Math.round(wRev)}` });
    } else {
      insights.push({ type: "revenue", message: `Revenue is down ${Math.abs(pct).toFixed(0)}% vs last week. Consider running a promo.`, trend: "down", value: `Rs ${Math.round(wRev)}` });
    }
  } else if (wRev > 0) {
    insights.push({ type: "revenue", message: `This week's revenue is Rs ${Math.round(wRev)}.`, trend: "neutral", value: `Rs ${Math.round(wRev)}` });
  }

  if (topDrinks.length > 0) {
    const top = topDrinks[0];
    insights.push({ type: "bestseller", message: `${top.name} is your best seller with ${top.totalSold} units sold.`, trend: "up", value: String(top.totalSold) });
  }

  for (const item of lowStockItems.slice(0, 3)) {
    if (Number(item.currentStock) === 0) {
      insights.push({ type: "inventory", message: `${item.name} is out of stock. Reorder immediately.`, trend: "down", value: "0 " + item.unit });
    } else {
      insights.push({ type: "inventory", message: `${item.name} is running low (${item.currentStock} ${item.unit} left).`, trend: "down", value: `${item.currentStock} ${item.unit}` });
    }
  }

  if (avgOrder > 0) {
    insights.push({ type: "avg_order", message: `Average order value is Rs ${Math.round(avgOrder)}.`, trend: "neutral", value: `Rs ${Math.round(avgOrder)}` });
  }

  res.json({
    insights,
    topDrinks: topDrinks.map((d) => ({ drinkId: d.drinkId, name: d.name, imageUrl: d.imageUrl ?? null, totalSold: Number(d.totalSold) || 0, totalRevenue: Number(d.totalRevenue) || 0 })),
    weekRevenue: wRev,
    lastWeekRevenue: lwRev,
    peakHour: null,
    avgOrderValue: avgOrder,
  });
});

router.get("/admin/banners", async (_req, res): Promise<void> => {
  const rows = await db.select().from(bannersTable).orderBy(bannersTable.sortOrder);
  res.json(rows);
});

export default router;
