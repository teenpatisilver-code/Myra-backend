import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import categoriesRouter from "./categories.js";
import drinksRouter from "./drinks.js";
import bannersRouter from "./banners.js";
import usersRouter from "./users.js";
import ordersRouter from "./orders.js";
import loyaltyRouter from "./loyalty.js";
import inventoryRouter from "./inventory.js";
import expensesRouter from "./expenses.js";
import adminRouter from "./admin.js";
import settingsRouter from "./settings.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(categoriesRouter);
router.use(drinksRouter);
router.use(bannersRouter);
router.use(usersRouter);
router.use(ordersRouter);
router.use(loyaltyRouter);
router.use(inventoryRouter);
router.use(expensesRouter);
router.use(adminRouter);
router.use(settingsRouter);

export default router;
