import {
  Router,
  type IRouter,
  type Request,
  type Response,
} from "express";
import { eq, lte, sql } from "drizzle-orm";
import { db, inventoryTable } from "../lib/db.js";
import {
  CreateInventoryItemBody,
  UpdateInventoryItemParams,
  UpdateInventoryItemBody,
} from "../lib/schemas.js";

const router: IRouter = Router();

function mapInventory(item: Record<string, unknown>) {
  return {
    id: item.id,
    name: item.name,
    unit: item.unit,
    currentStock: Number(item.currentStock),
    minStock: Number(item.minStock),
    costPerUnit: Number(item.costPerUnit),
    updatedAt:
      item.updatedAt instanceof Date
        ? item.updatedAt.toISOString()
        : item.updatedAt,
  };
}

router.get(
  "/inventory/alerts/low-stock",
  async (_req: Request, res: Response): Promise<void> => {
    const rows = await db
      .select()
      .from(inventoryTable)
      .where(
        lte(
          sql`CAST(${inventoryTable.currentStock} AS NUMERIC)`,
          sql`CAST(${inventoryTable.minStock} AS NUMERIC)`
        )
      );

    res.json(
      rows.map((r) =>
        mapInventory(r as unknown as Record<string, unknown>)
      )
    );
  }
);

router.get(
  "/inventory",
  async (_req: Request, res: Response): Promise<void> => {
    const rows = await db
      .select()
      .from(inventoryTable)
      .orderBy(inventoryTable.name);

    res.json(
      rows.map((r) =>
        mapInventory(r as unknown as Record<string, unknown>)
      )
    );
  }
);

router.post(
  "/inventory",
  async (req: Request, res: Response): Promise<void> => {
    const parsed = CreateInventoryItemBody.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.message,
      });
      return;
    }

    const [row] = await db
      .insert(inventoryTable)
      .values({
        ...parsed.data,
        currentStock: String(parsed.data.currentStock),
        minStock: String(parsed.data.minStock),
        costPerUnit: String(parsed.data.costPerUnit),
      })
      .returning();

    res
      .status(201)
      .json(mapInventory(row as unknown as Record<string, unknown>));
  }
);

router.patch(
  "/inventory/:id",
  async (req: Request, res: Response): Promise<void> => {
    const params = UpdateInventoryItemParams.safeParse(req.params);

    if (!params.success) {
      res.status(400).json({
        error: params.error.message,
      });
      return;
    }

    const parsed = UpdateInventoryItemBody.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.message,
      });
      return;
    }

    const updateData: Partial<typeof inventoryTable.$inferInsert> = {};

    if (parsed.data.name != null) {
      updateData.name = parsed.data.name;
    }

    if (parsed.data.unit != null) {
      updateData.unit = parsed.data.unit;
    }

    if (parsed.data.currentStock != null) {
      updateData.currentStock = String(parsed.data.currentStock);
    }

    if (parsed.data.minStock != null) {
      updateData.minStock = String(parsed.data.minStock);
    }

    if (parsed.data.costPerUnit != null) {
      updateData.costPerUnit = String(parsed.data.costPerUnit);
    }

    const [row] = await db
      .update(inventoryTable)
      .set(updateData)
      .where(eq(inventoryTable.id, params.data.id))
      .returning();

    if (!row) {
      res.status(404).json({
        error: "Inventory item not found",
      });
      return;
    }

    res.json(
      mapInventory(row as unknown as Record<string, unknown>)
    );
  }
);

router.delete(
  "/inventory/:id",
  async (req: Request, res: Response): Promise<void> => {
    const id = parseInt(req.params.id as string, 10);

    if (isNaN(id) || id <= 0) {
      res.status(400).json({
        error: "Invalid id",
      });
      return;
    }

    const [row] = await db
      .delete(inventoryTable)
      .where(eq(inventoryTable.id, id))
      .returning();

    if (!row) {
      res.status(404).json({
        error: "Inventory item not found",
      });
      return;
    }

    res.sendStatus(204);
  }
);

export default router;