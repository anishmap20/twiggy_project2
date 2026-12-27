import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import crypto from "node:crypto";
import { z } from "zod";
import {
  AllergenSchema,
  CitySchema,
  DietSchema,
  SpiceLevelSchema,
  type UserProfile,
} from "@twiggy/shared";
import { getDb } from "./db.js";
import { seedDatabase } from "./seed.js";
import {
  createToken,
  getUserByEmail,
  getUserByToken,
  hashPassword,
  listDemoAccounts,
  verifyPassword,
} from "./auth.js";
import {
  TwiggyApiError,
  addToCart,
  advanceOrder,
  cancelOrder,
  clearCart,
  getCart,
  getDishDetails,
  getOrder,
  getRestaurantWithMenu,
  listCitiesSummary,
  listOrders,
  placeOrder,
  searchDishes,
  searchRestaurants,
  updateCartItem,
  updateUserPreferences,
} from "./service.js";
import { orderEvents } from "./simulator.js";

// Ensure DB initialized & seeded automatically on startup
getDb();
seedDatabase();

const app = express();
app.use(cors());
app.use(express.json());

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
    }
  }
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  const queryToken = req.query.token;
  if (typeof queryToken === "string" && queryToken.length > 0) {
    return queryToken;
  }
  return null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Missing Bearer token." });
    return;
  }
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: "INVALID_TOKEN", message: "Invalid or expired Bearer token." });
    return;
  }
  req.user = user;
  next();
}

function wrap(fn: (req: Request, res: Response) => Promise<void> | void) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

// Health & metadata
app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "twiggy-commerce-api", cities: listCitiesSummary().length });
});

app.get("/api/cities", (_req, res) => {
  res.json({ cities: listCitiesSummary() });
});

// Auth endpoints
app.get("/api/auth/demo-accounts", (_req, res) => {
  res.json({ accounts: listDemoAccounts() });
});

app.post(
  "/api/auth/login",
  wrap((req, res) => {
    const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
    const parsed = schema.parse(req.body);
    const found = getUserByEmail(parsed.email);
    if (!found || !verifyPassword(parsed.password, found.passwordHash)) {
      throw new TwiggyApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    const token = createToken(found.user.id, "Web/MCP Login");
    res.json({ user: found.user, token });
  })
);

app.post(
  "/api/auth/register",
  wrap((req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
      city: CitySchema.default("Bengaluru"),
      diet: DietSchema.default("vegetarian"),
      allergies: z.array(AllergenSchema).default([]),
      preferredSpice: SpiceLevelSchema.default("medium"),
    });
    const parsed = schema.parse(req.body);
    if (getUserByEmail(parsed.email)) {
      throw new TwiggyApiError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }
    const db = getDb();
    const userId = `usr_${crypto.randomBytes(6).toString("hex")}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users
         (id, name, email, password_hash, city, diet, allergies_json, avoid_traces, preferred_spice, default_budget_inr, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 350, ?)`
    ).run(
      userId,
      parsed.name,
      parsed.email,
      hashPassword(parsed.password),
      parsed.city,
      parsed.diet,
      JSON.stringify(parsed.allergies),
      parsed.preferredSpice,
      now
    );
    db.prepare(
      `INSERT INTO addresses (id, user_id, label, line1, area, city, pincode, is_default)
       VALUES (?, ?, 'Home', '12 MG Road', 'Central', ?, '560001', 1)`
    ).run(`addr_${crypto.randomBytes(4).toString("hex")}`, userId, parsed.city);

    const token = createToken(userId, "Registration");
    const user = getUserByToken(token)!;
    res.status(201).json({ user, token });
  })
);

// Authenticated profile
app.get("/api/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.patch(
  "/api/me/preferences",
  requireAuth,
  wrap((req, res) => {
    const schema = z.object({
      city: CitySchema.optional(),
      diet: DietSchema.optional(),
      allergies: z.array(AllergenSchema).optional(),
      avoidTraces: z.boolean().optional(),
      preferredSpice: SpiceLevelSchema.optional(),
      defaultBudgetInr: z.number().positive().optional(),
    });
    const parsed = schema.parse(req.body);
    const updated = updateUserPreferences(req.user!, parsed);
    res.json({ user: updated });
  })
);

// Catalogue (public read or user-scoped safety audit)
app.get("/api/restaurants", (req, res) => {
  const results = searchRestaurants({
    city: typeof req.query.city === "string" ? req.query.city : undefined,
    query: typeof req.query.query === "string" ? req.query.query : undefined,
    cuisine: typeof req.query.cuisine === "string" ? req.query.cuisine : undefined,
    vegOnly: req.query.vegOnly === "true",
    openOnly: req.query.openOnly === "true",
    maxEtaMin: req.query.maxEtaMin ? Number(req.query.maxEtaMin) : undefined,
    minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
  });
  res.json({ restaurants: results });
});

app.get(
  "/api/restaurants/:id/menu",
  requireAuth,
  wrap((req, res) => {
    const data = getRestaurantWithMenu(req.params.id, req.user!);
    res.json(data);
  })
);

app.get(
  "/api/dishes/search",
  requireAuth,
  wrap((req, res) => {
    const excludeAllergens =
      typeof req.query.excludeAllergens === "string" && req.query.excludeAllergens.length > 0
        ? (req.query.excludeAllergens.split(",").map((s) => s.trim()) as Array<z.infer<typeof AllergenSchema>>)
        : undefined;

    const results = searchDishes(req.user!, {
      city: typeof req.query.city === "string" ? req.query.city : undefined,
      query: typeof req.query.query === "string" ? req.query.query : undefined,
      diet: typeof req.query.diet === "string" ? (req.query.diet as z.infer<typeof DietSchema>) : undefined,
      excludeAllergens,
      avoidTraces: req.query.avoidTraces === undefined ? undefined : req.query.avoidTraces === "true",
      minSpiceLevel:
        typeof req.query.minSpiceLevel === "string"
          ? (req.query.minSpiceLevel as z.infer<typeof SpiceLevelSchema>)
          : undefined,
      maxPriceInr: req.query.maxPriceInr ? Number(req.query.maxPriceInr) : undefined,
      maxTotalInr: req.query.maxTotalInr ? Number(req.query.maxTotalInr) : undefined,
      maxEtaMin: req.query.maxEtaMin ? Number(req.query.maxEtaMin) : undefined,
      includeUnsafe: req.query.includeUnsafe === "true",
      limit: req.query.limit ? Number(req.query.limit) : 20,
    });
    res.json(results);
  })
);

app.get(
  "/api/dishes/:id",
  requireAuth,
  wrap((req, res) => {
    res.json({ dish: getDishDetails(req.params.id, req.user!) });
  })
);

// Cart endpoints
app.get("/api/cart", requireAuth, (req, res) => {
  res.json({ cart: getCart(req.user!) });
});

app.post(
  "/api/cart/items",
  requireAuth,
  wrap((req, res) => {
    const schema = z.object({
      dishId: z.string(),
      quantity: z.number().int().min(1).max(20).default(1),
      specialInstructions: z.string().max(240).optional(),
      replaceCartIfDifferentRestaurant: z.boolean().optional(),
      acknowledgeTraceWarning: z.boolean().optional(),
      constraints: z
        .object({
          diet: DietSchema.optional(),
          excludeAllergens: z.array(AllergenSchema).optional(),
          avoidTraces: z.boolean().optional(),
          minSpiceLevel: SpiceLevelSchema.optional(),
          maxPriceInr: z.number().positive().optional(),
          maxTotalInr: z.number().positive().optional(),
          maxEtaMin: z.number().positive().optional(),
        })
        .optional(),
    });
    const parsed = schema.parse(req.body);
    const cart = addToCart(req.user!, parsed);
    res.json({ cart });
  })
);

app.patch(
  "/api/cart/items/:id",
  requireAuth,
  wrap((req, res) => {
    const schema = z.object({ quantity: z.number().int().min(0).max(20) });
    const parsed = schema.parse(req.body);
    const cart = updateCartItem(req.user!, req.params.id, parsed.quantity);
    res.json({ cart });
  })
);

app.delete("/api/cart", requireAuth, (req, res) => {
  res.json({ cart: clearCart(req.user!) });
});

// Orders endpoints
app.post(
  "/api/orders",
  requireAuth,
  wrap((req, res) => {
    const schema = z.object({
      confirm: z.boolean(),
      idempotencyKey: z.string().max(120).optional(),
      addressId: z.string().optional(),
      maxTotalInr: z.number().positive().optional(),
      maxEtaMin: z.number().positive().optional(),
      acceptWarnings: z.boolean().optional(),
    });
    const parsed = schema.parse(req.body);
    const result = placeOrder(req.user!, parsed);
    res.status(result.replayed ? 200 : 201).json(result);
  })
);

app.get("/api/orders", requireAuth, (req, res) => {
  res.json({ orders: listOrders(req.user!) });
});

app.get(
  "/api/orders/:id",
  requireAuth,
  wrap((req, res) => {
    res.json({ order: getOrder(req.user!, req.params.id) });
  })
);

app.post(
  "/api/orders/:id/advance",
  requireAuth,
  wrap((req, res) => {
    res.json({ order: advanceOrder(req.user!, req.params.id) });
  })
);

app.post(
  "/api/orders/:id/cancel",
  requireAuth,
  wrap((req, res) => {
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "Cancelled by user";
    res.json({ order: cancelOrder(req.user!, req.params.id, reason) });
  })
);

// SSE live order tracking stream
app.get("/api/orders/:id/stream", requireAuth, (req, res) => {
  let current;
  try {
    current = getOrder(req.user!, req.params.id);
  } catch {
    res.status(404).json({ error: "ORDER_NOT_FOUND" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (order: unknown) => {
    res.write(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
  };
  send(current);

  const listener = (updated: unknown) => send(updated);
  orderEvents.on(`order:${req.params.id}`, listener);

  req.on("close", () => {
    orderEvents.off(`order:${req.params.id}`, listener);
  });
});

// Error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof TwiggyApiError) {
    res.status(err.status).json({
      error: err.code,
      message: err.message,
      details: err.details,
    });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Invalid request payload.",
      details: err.errors,
    });
    return;
  }
  console.error("[Twiggy API Error]", err);
  res.status(500).json({ error: "INTERNAL_ERROR", message: "Unexpected server error." });
});

const PORT = Number(process.env.API_PORT ?? 3001);
app.listen(PORT, () => {
  console.log(`[Twiggy Commerce API] Listening on http://localhost:${PORT}`);
});
