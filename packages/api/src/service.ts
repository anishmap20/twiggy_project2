import crypto from "node:crypto";
import { getDb } from "./db.js";
import {
  auditMenuItemSafety,
  calculatePriceBreakdown,
  estimateOrderEta,
  estimateSingleItemTotal,
  mergeSafetyConstraints,
  SPICE_RANK,
  type Allergen,
  type CartItem,
  type CartView,
  type City,
  type Diet,
  type DietaryConstraints,
  type MenuItem,
  type Order,
  type OrderItem,
  type Restaurant,
  type SafetyAudit,
  type SafetyViolation,
  type SpiceLevel,
  type UserProfile,
} from "@twiggy/shared";
import {
  advanceOrderToNextStatus,
  clearOrderTimers,
  mapOrderRow,
  scheduleOrderSimulation,
  transitionOrderStatus,
} from "./simulator.js";

export class TwiggyApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function mapRestaurantRow(row: Record<string, unknown>): Restaurant {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city) as City,
    area: String(row.area),
    cuisines: JSON.parse(String(row.cuisines_json)),
    rating: Number(row.rating),
    ratingCount: Number(row.rating_count),
    deliveryTimeMin: Number(row.delivery_time_min),
    deliveryFeeInr: Number(row.delivery_fee_inr),
    packagingFeeInr: Number(row.packaging_fee_inr),
    isPureVeg: Boolean(row.is_pure_veg),
    isOpen: Boolean(row.is_open),
    priceForTwoInr: Number(row.price_for_two_inr),
    imageUrl: String(row.image_url),
    tagline: String(row.tagline),
    kitchenAllergenNote: String(row.kitchen_allergen_note),
  };
}

function mapMenuItemRow(row: Record<string, unknown>): MenuItem {
  return {
    id: String(row.id),
    restaurantId: String(row.restaurant_id),
    restaurantName: row.restaurant_name ? String(row.restaurant_name) : undefined,
    restaurantCity: row.restaurant_city ? (String(row.restaurant_city) as City) : undefined,
    restaurantArea: row.restaurant_area ? String(row.restaurant_area) : undefined,
    restaurantRating: row.restaurant_rating !== undefined ? Number(row.restaurant_rating) : undefined,
    restaurantIsOpen: row.restaurant_is_open !== undefined ? Boolean(row.restaurant_is_open) : undefined,
    restaurantDeliveryTimeMin:
      row.restaurant_delivery_time_min !== undefined
        ? Number(row.restaurant_delivery_time_min)
        : undefined,
    restaurantDeliveryFeeInr:
      row.restaurant_delivery_fee_inr !== undefined
        ? Number(row.restaurant_delivery_fee_inr)
        : undefined,
    restaurantPackagingFeeInr:
      row.restaurant_packaging_fee_inr !== undefined
        ? Number(row.restaurant_packaging_fee_inr)
        : undefined,
    name: String(row.name),
    description: String(row.description),
    category: String(row.category),
    priceInr: Number(row.price_inr),
    prepTimeMin: Number(row.prep_time_min),
    isVeg: Boolean(row.is_veg),
    isVegan: Boolean(row.is_vegan),
    isJain: Boolean(row.is_jain),
    containsEgg: Boolean(row.contains_egg),
    spiceLevel: String(row.spice_level) as SpiceLevel,
    allergens: JSON.parse(String(row.allergens_json)) as Allergen[],
    mayContainTraces: JSON.parse(String(row.may_contain_traces_json)) as Allergen[],
    ingredients: JSON.parse(String(row.ingredients_json)) as string[],
    calories: Number(row.calories),
    proteinGrams: Number(row.protein_grams),
    inStock: Boolean(row.in_stock),
    rating: Number(row.rating),
    isBestseller: Boolean(row.is_bestseller),
    imageUrl: String(row.image_url),
  };
}

export function listCitiesSummary() {
  const db = getDb();
  return db
    .prepare(
      `SELECT r.city,
              COUNT(DISTINCT r.id) AS restaurant_count,
              COUNT(DISTINCT m.id) AS dish_count,
              ROUND(AVG(r.delivery_time_min)) AS avg_delivery_min,
              SUM(CASE WHEN r.is_open = 1 THEN 1 ELSE 0 END) AS open_restaurants
       FROM restaurants r
       LEFT JOIN menu_items m ON m.restaurant_id = r.id
       GROUP BY r.city
       ORDER BY r.city ASC`
    )
    .all()
    .map((r: Record<string, unknown>) => ({
      city: String(r.city) as City,
      restaurantCount: Number(r.restaurant_count),
      dishCount: Number(r.dish_count),
      avgDeliveryMin: Number(r.avg_delivery_min),
      openRestaurants: Number(r.open_restaurants),
    }));
}

export function searchRestaurants(params: {
  city?: string;
  query?: string;
  cuisine?: string;
  vegOnly?: boolean;
  openOnly?: boolean;
  maxEtaMin?: number;
  minRating?: number;
}): Restaurant[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM restaurants ORDER BY rating DESC").all() as Array<
    Record<string, unknown>
  >;

  return rows.map(mapRestaurantRow).filter((r) => {
    if (params.city && r.city.toLowerCase() !== params.city.toLowerCase()) return false;
    if (params.vegOnly && !r.isPureVeg) return false;
    if (params.openOnly && !r.isOpen) return false;
    if (params.maxEtaMin !== undefined && r.deliveryTimeMin > params.maxEtaMin) return false;
    if (params.minRating !== undefined && r.rating < params.minRating) return false;
    if (params.cuisine) {
      const c = params.cuisine.toLowerCase();
      if (!r.cuisines.some((x) => x.toLowerCase().includes(c))) return false;
    }
    if (params.query) {
      const q = params.query.toLowerCase();
      const hay = `${r.name} ${r.area} ${r.cuisines.join(" ")} ${r.tagline}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getRestaurantWithMenu(
  restaurantId: string,
  user: UserProfile,
  filters?: DietaryConstraints
): { restaurant: Restaurant; items: Array<MenuItem & { estimatedTotalInr: number; etaMin: number; safety: SafetyAudit }> } {
  const db = getDb();
  const restRow = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(restaurantId) as
    | Record<string, unknown>
    | undefined;
  if (!restRow) {
    throw new TwiggyApiError(404, "RESTAURANT_NOT_FOUND", `Restaurant '${restaurantId}' not found.`);
  }
  const restaurant = mapRestaurantRow(restRow);

  const itemRows = db
    .prepare(
      `SELECT m.*,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.area AS restaurant_area,
              r.rating AS restaurant_rating,
              r.is_open AS restaurant_is_open,
              r.delivery_time_min AS restaurant_delivery_time_min,
              r.delivery_fee_inr AS restaurant_delivery_fee_inr,
              r.packaging_fee_inr AS restaurant_packaging_fee_inr
       FROM menu_items m
       JOIN restaurants r ON r.id = m.restaurant_id
       WHERE m.restaurant_id = ?
       ORDER BY m.is_bestseller DESC, m.rating DESC`
    )
    .all(restaurantId) as Array<Record<string, unknown>>;

  const constraints = mergeSafetyConstraints(user, filters);
  const items = itemRows.map(mapMenuItemRow).map((item) => ({
    ...item,
    estimatedTotalInr: estimateSingleItemTotal(
      item.priceInr,
      restaurant.deliveryFeeInr,
      restaurant.packagingFeeInr
    ),
    etaMin: estimateOrderEta(restaurant.deliveryTimeMin, item.prepTimeMin),
    safety: auditMenuItemSafety(item, constraints, {
      restaurantIsOpen: restaurant.isOpen,
      baseDeliveryFeeInr: restaurant.deliveryFeeInr,
      packagingFeeInr: restaurant.packagingFeeInr,
      deliveryTimeMin: restaurant.deliveryTimeMin,
    }),
  }));

  return { restaurant, items };
}

export interface EnrichedDish extends MenuItem {
  estimatedTotalInr: number;
  etaMin: number;
  safety: SafetyAudit;
}

export function searchDishes(
  user: UserProfile,
  params: {
    city?: string;
    query?: string;
    diet?: Diet;
    excludeAllergens?: Allergen[];
    avoidTraces?: boolean;
    minSpiceLevel?: SpiceLevel;
    maxPriceInr?: number;
    maxTotalInr?: number;
    maxEtaMin?: number;
    includeUnsafe?: boolean;
    limit?: number;
  }
): {
  appliedConstraints: ReturnType<typeof mergeSafetyConstraints>;
  safeMatches: EnrichedDish[];
  filteredOut: Array<{ id: string; name: string; restaurantName: string; priceInr: number; etaMin: number; reasons: string[] }>;
} {
  const db = getDb();
  const city = params.city || user.city;
  const rows = db
    .prepare(
      `SELECT m.*,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.area AS restaurant_area,
              r.rating AS restaurant_rating,
              r.is_open AS restaurant_is_open,
              r.delivery_time_min AS restaurant_delivery_time_min,
              r.delivery_fee_inr AS restaurant_delivery_fee_inr,
              r.packaging_fee_inr AS restaurant_packaging_fee_inr
       FROM menu_items m
       JOIN restaurants r ON r.id = m.restaurant_id
       WHERE lower(r.city) = lower(?)
       ORDER BY m.is_bestseller DESC, m.rating DESC`
    )
    .all(city) as Array<Record<string, unknown>>;

  const constraints = mergeSafetyConstraints(user, {
    diet: params.diet,
    excludeAllergens: params.excludeAllergens,
    avoidTraces: params.avoidTraces,
    minSpiceLevel: params.minSpiceLevel,
    maxPriceInr: params.maxPriceInr,
    maxTotalInr: params.maxTotalInr,
    maxEtaMin: params.maxEtaMin,
  });

  const safeMatches: EnrichedDish[] = [];
  const filteredOut: Array<{ id: string; name: string; restaurantName: string; priceInr: number; etaMin: number; reasons: string[] }> = [];

  for (const row of rows) {
    const item = mapMenuItemRow(row);
    if (params.query) {
      const q = params.query.toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      const hay = `${item.name} ${item.description} ${item.category} ${item.restaurantName} ${item.ingredients.join(" ")}`.toLowerCase();
      // Match if all meaningful keywords hit OR phrase hits
      const matches = tokens.every((t) => hay.includes(t)) || hay.includes(q);
      if (!matches) continue;
    }

    const etaMin = estimateOrderEta(item.restaurantDeliveryTimeMin ?? 25, item.prepTimeMin);
    const estimatedTotalInr = estimateSingleItemTotal(
      item.priceInr,
      item.restaurantDeliveryFeeInr ?? 25,
      item.restaurantPackagingFeeInr ?? 15
    );
    const safety = auditMenuItemSafety(item, constraints);

    const enriched: EnrichedDish = {
      ...item,
      estimatedTotalInr,
      etaMin,
      safety,
    };

    const spiceOk =
      !constraints.minSpiceLevel ||
      SPICE_RANK[item.spiceLevel] >= SPICE_RANK[constraints.minSpiceLevel];

    if (safety.safe && spiceOk) {
      safeMatches.push(enriched);
    } else if (params.includeUnsafe) {
      safeMatches.push(enriched);
    } else {
      filteredOut.push({
        id: item.id,
        name: item.name,
        restaurantName: item.restaurantName ?? "",
        priceInr: item.priceInr,
        etaMin,
        reasons: safety.violations.map((v) => v.message),
      });
    }
  }

  // Sort safe matches by spice relevance, rating, and ETA
  safeMatches.sort((a, b) => {
    if (a.safety.safe !== b.safety.safe) return a.safety.safe ? -1 : 1;
    if (b.isBestseller !== a.isBestseller) return b.isBestseller ? 1 : -1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.etaMin - b.etaMin;
  });

  const limit = params.limit ?? 20;
  return {
    appliedConstraints: constraints,
    safeMatches: safeMatches.slice(0, limit),
    filteredOut: filteredOut.slice(0, 12),
  };
}

export function getDishDetails(dishId: string, user: UserProfile, constraintsOverride?: DietaryConstraints) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.area AS restaurant_area,
              r.rating AS restaurant_rating,
              r.is_open AS restaurant_is_open,
              r.delivery_time_min AS restaurant_delivery_time_min,
              r.delivery_fee_inr AS restaurant_delivery_fee_inr,
              r.packaging_fee_inr AS restaurant_packaging_fee_inr,
              r.kitchen_allergen_note
       FROM menu_items m
       JOIN restaurants r ON r.id = m.restaurant_id
       WHERE m.id = ?`
    )
    .get(dishId) as Record<string, unknown> | undefined;

  if (!row) {
    throw new TwiggyApiError(404, "DISH_NOT_FOUND", `Dish '${dishId}' not found.`);
  }
  const item = mapMenuItemRow(row);
  const constraints = mergeSafetyConstraints(user, constraintsOverride);
  const safety = auditMenuItemSafety(item, constraints);
  const estimatedTotalInr = estimateSingleItemTotal(
    item.priceInr,
    item.restaurantDeliveryFeeInr ?? 25,
    item.restaurantPackagingFeeInr ?? 15
  );
  const etaMin = estimateOrderEta(item.restaurantDeliveryTimeMin ?? 25, item.prepTimeMin);

  return {
    ...item,
    kitchenAllergenNote: String(row.kitchen_allergen_note),
    estimatedTotalInr,
    etaMin,
    safety,
  };
}

export function getCart(user: UserProfile): CartView {
  const db = getDb();
  const cartRow = db.prepare("SELECT * FROM carts WHERE user_id = ?").get(user.id) as
    | Record<string, unknown>
    | undefined;

  const rows = db
    .prepare(
      `SELECT ci.id AS cart_item_id,
              ci.quantity,
              ci.special_instructions,
              m.*,
              r.name AS restaurant_name,
              r.city AS restaurant_city,
              r.area AS restaurant_area,
              r.is_open AS restaurant_is_open,
              r.delivery_time_min AS restaurant_delivery_time_min,
              r.delivery_fee_inr AS restaurant_delivery_fee_inr,
              r.packaging_fee_inr AS restaurant_packaging_fee_inr
       FROM cart_items ci
       JOIN menu_items m ON m.id = ci.menu_item_id
       JOIN restaurants r ON r.id = ci.restaurant_id
       WHERE ci.user_id = ?
       ORDER BY ci.created_at ASC`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    return {
      userId: user.id,
      restaurantId: null,
      restaurantName: null,
      restaurantCity: null,
      restaurantArea: null,
      etaMin: null,
      items: [],
      itemCount: 0,
      pricing: calculatePriceBreakdown(0, 0, 0),
      safety: {
        safe: true,
        status: "SAFE",
        violations: [],
        checksPassed: ["Cart empty"],
      },
      updatedAt: cartRow ? String(cartRow.updated_at) : new Date().toISOString(),
    };
  }

  const constraints = mergeSafetyConstraints(user);
  const first = rows[0];
  let maxPrep = 0;
  let subtotal = 0;
  const allViolations: SafetyViolation[] = [];
  const allPassed = new Set<string>();

  const items: CartItem[] = rows.map((row) => {
    const menuItem = mapMenuItemRow(row);
    const quantity = Number(row.quantity);
    const safety = auditMenuItemSafety(menuItem, constraints);
    if (menuItem.prepTimeMin > maxPrep) maxPrep = menuItem.prepTimeMin;
    subtotal += menuItem.priceInr * quantity;
    for (const v of safety.violations) allViolations.push(v);
    for (const p of safety.checksPassed) allPassed.add(p);

    return {
      id: String(row.cart_item_id),
      menuItemId: menuItem.id,
      restaurantId: menuItem.restaurantId,
      name: menuItem.name,
      priceInr: menuItem.priceInr,
      quantity,
      specialInstructions: String(row.special_instructions ?? ""),
      isVeg: menuItem.isVeg,
      isVegan: menuItem.isVegan,
      isJain: menuItem.isJain,
      spiceLevel: menuItem.spiceLevel,
      allergens: menuItem.allergens,
      mayContainTraces: menuItem.mayContainTraces,
      lineTotalInr: menuItem.priceInr * quantity,
      imageUrl: menuItem.imageUrl,
      safety,
    };
  });

  const baseDeliveryFee = Number(first.restaurant_delivery_fee_inr ?? 25);
  const packagingFee = Number(first.restaurant_packaging_fee_inr ?? 15);
  const deliveryTime = Number(first.restaurant_delivery_time_min ?? 25);
  const pricing = calculatePriceBreakdown(subtotal, baseDeliveryFee, packagingFee);
  const hasBlock = allViolations.some((v) => v.severity === "block");
  const hasWarn = allViolations.some((v) => v.severity === "warn");

  return {
    userId: user.id,
    restaurantId: String(first.restaurant_id),
    restaurantName: String(first.restaurant_name),
    restaurantCity: String(first.restaurant_city) as City,
    restaurantArea: String(first.restaurant_area),
    etaMin: estimateOrderEta(deliveryTime, maxPrep),
    items,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    pricing,
    safety: {
      safe: !hasBlock,
      status: hasBlock ? "BLOCKED" : hasWarn ? "WARN" : "SAFE",
      violations: allViolations,
      checksPassed: Array.from(allPassed),
    },
    updatedAt: cartRow ? String(cartRow.updated_at) : new Date().toISOString(),
  };
}

export function addToCart(
  user: UserProfile,
  params: {
    dishId: string;
    quantity?: number;
    specialInstructions?: string;
    replaceCartIfDifferentRestaurant?: boolean;
    constraints?: DietaryConstraints;
    acknowledgeTraceWarning?: boolean;
  }
): CartView {
  const db = getDb();
  const quantity = Math.max(1, Math.min(20, params.quantity ?? 1));
  const detail = getDishDetails(params.dishId, user, params.constraints);

  // HARD SERVER-SIDE SAFETY ENFORCEMENT
  const blockingViolations = detail.safety.violations.filter((v) => v.severity === "block");
  if (blockingViolations.length > 0) {
    throw new TwiggyApiError(
      422,
      "SAFETY_BLOCK",
      `Safety guard blocked '${detail.name}' from entering cart: ${blockingViolations.map((v) => v.message).join(" | ")}`,
      { dishId: detail.id, dishName: detail.name, violations: blockingViolations }
    );
  }

  const traceWarnings = detail.safety.violations.filter((v) => v.code === "TRACE_ALLERGEN");
  if (traceWarnings.length > 0 && !params.acknowledgeTraceWarning) {
    throw new TwiggyApiError(
      422,
      "TRACE_CONFIRMATION_REQUIRED",
      `Cross-contamination warning for '${detail.name}': ${traceWarnings[0].message}`,
      { dishId: detail.id, dishName: detail.name, warnings: traceWarnings }
    );
  }

  // Single-restaurant cart rule
  const currentCart = getCart(user);
  if (currentCart.restaurantId && currentCart.restaurantId !== detail.restaurantId) {
    if (!params.replaceCartIfDifferentRestaurant) {
      throw new TwiggyApiError(
        409,
        "RESTAURANT_CONFLICT",
        `Your cart already contains items from '${currentCart.restaurantName}'. Set replaceCartIfDifferentRestaurant=true (or clear cart) to switch to '${detail.restaurantName}'.`,
        {
          currentRestaurantId: currentCart.restaurantId,
          currentRestaurantName: currentCart.restaurantName,
          newRestaurantId: detail.restaurantId,
          newRestaurantName: detail.restaurantName,
        }
      );
    }
    db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(user.id);
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO carts (user_id, restaurant_id, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET restaurant_id = excluded.restaurant_id, updated_at = excluded.updated_at`
  ).run(user.id, detail.restaurantId, now);

  const existing = db
    .prepare("SELECT id, quantity FROM cart_items WHERE user_id = ? AND menu_item_id = ?")
    .get(user.id, detail.id) as { id: string; quantity: number } | undefined;

  if (existing) {
    db.prepare("UPDATE cart_items SET quantity = ?, special_instructions = ? WHERE id = ?").run(
      existing.quantity + quantity,
      params.specialInstructions ?? "",
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO cart_items (id, user_id, menu_item_id, restaurant_id, quantity, special_instructions, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `ci_${crypto.randomBytes(6).toString("hex")}`,
      user.id,
      detail.id,
      detail.restaurantId,
      quantity,
      params.specialInstructions ?? "",
      now
    );
  }

  return getCart(user);
}

export function updateCartItem(user: UserProfile, dishOrCartItemId: string, quantity: number): CartView {
  const db = getDb();
  const item = db
    .prepare(
      "SELECT id FROM cart_items WHERE user_id = ? AND (id = ? OR menu_item_id = ?)"
    )
    .get(user.id, dishOrCartItemId, dishOrCartItemId) as { id: string } | undefined;

  if (!item) {
    throw new TwiggyApiError(404, "CART_ITEM_NOT_FOUND", `Item '${dishOrCartItemId}' not in cart.`);
  }

  if (quantity <= 0) {
    db.prepare("DELETE FROM cart_items WHERE id = ?").run(item.id);
  } else {
    db.prepare("UPDATE cart_items SET quantity = ? WHERE id = ?").run(
      Math.min(20, Math.round(quantity)),
      item.id
    );
  }

  const remaining = db
    .prepare("SELECT COUNT(*) AS cnt FROM cart_items WHERE user_id = ?")
    .get(user.id) as { cnt: number };

  const now = new Date().toISOString();
  if (remaining.cnt === 0) {
    db.prepare("UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE user_id = ?").run(now, user.id);
  } else {
    db.prepare("UPDATE carts SET updated_at = ? WHERE user_id = ?").run(now, user.id);
  }

  return getCart(user);
}

export function clearCart(user: UserProfile): CartView {
  const db = getDb();
  db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(user.id);
  db.prepare(
    `INSERT INTO carts (user_id, restaurant_id, updated_at)
     VALUES (?, NULL, ?)
     ON CONFLICT(user_id) DO UPDATE SET restaurant_id = NULL, updated_at = excluded.updated_at`
  ).run(user.id, new Date().toISOString());
  return getCart(user);
}

export function placeOrder(
  user: UserProfile,
  params: {
    confirm: boolean;
    idempotencyKey?: string;
    addressId?: string;
    maxTotalInr?: number;
    maxEtaMin?: number;
    acceptWarnings?: boolean;
  }
): { order: Order; replayed: boolean } {
  if (!params.confirm) {
    throw new TwiggyApiError(
      400,
      "CONFIRMATION_REQUIRED",
      "Explicit confirmation required (confirm: true) before placing a real order."
    );
  }

  const db = getDb();
  if (params.idempotencyKey) {
    const existing = db
      .prepare("SELECT * FROM orders WHERE idempotency_key = ? AND user_id = ?")
      .get(params.idempotencyKey, user.id) as Record<string, unknown> | undefined;
    if (existing) {
      return { order: mapOrderRow(existing), replayed: true };
    }
  }

  const cart = getCart(user);
  if (cart.items.length === 0 || !cart.restaurantId) {
    throw new TwiggyApiError(400, "CART_EMPTY", "Your cart is empty. Add an item before ordering.");
  }

  // Re-verify hard safety before charging/placing
  if (!cart.safety.safe) {
    throw new TwiggyApiError(
      422,
      "CART_SAFETY_BLOCK",
      `Cannot place order due to safety violation: ${cart.safety.violations
        .filter((v) => v.severity === "block")
        .map((v) => v.message)
        .join(" | ")}`,
      { violations: cart.safety.violations }
    );
  }

  if (params.maxTotalInr !== undefined && cart.pricing.totalInr > params.maxTotalInr) {
    throw new TwiggyApiError(
      422,
      "OVER_BUDGET",
      `Cart total ₹${cart.pricing.totalInr} exceeds your max budget of ₹${params.maxTotalInr}.`
    );
  }

  if (params.maxEtaMin !== undefined && (cart.etaMin ?? 99) > params.maxEtaMin) {
    throw new TwiggyApiError(
      422,
      "OVER_ETA",
      `Cart ETA ${cart.etaMin} min exceeds your requested max of ${params.maxEtaMin} min.`
    );
  }

  const address =
    user.addresses.find((a) => a.id === params.addressId) ??
    user.addresses.find((a) => a.isDefault) ??
    user.addresses[0];

  if (!address) {
    throw new TwiggyApiError(400, "NO_ADDRESS", "No delivery address found on your profile.");
  }

  const orderId = `TWG-${Math.floor(100000 + Math.random() * 900000)}`;
  const now = new Date().toISOString();
  const orderItems: OrderItem[] = cart.items.map((ci) => ({
    menuItemId: ci.menuItemId,
    name: ci.name,
    priceInr: ci.priceInr,
    quantity: ci.quantity,
    specialInstructions: ci.specialInstructions,
    isVeg: ci.isVeg,
    spiceLevel: ci.spiceLevel,
    allergens: ci.allergens,
  }));

  const warningsAccepted = cart.safety.violations
    .filter((v) => v.severity === "warn")
    .map((v) => v.message);

  const safetyAttestation = {
    diet: user.diet,
    excludedAllergens: user.allergies,
    verifiedAt: now,
    allChecksPassed: cart.safety.safe,
    warningsAccepted,
  };

  const timeline = [
    {
      status: "PLACED",
      timestamp: now,
      note: `Order received for ${cart.restaurantName}. Safety checks verified.`,
    },
  ];

  db.prepare(
    `INSERT INTO orders
      (id, idempotency_key, user_id, restaurant_id, restaurant_name, restaurant_city,
       address_json, status, items_json, pricing_json, eta_min, rider_name, rider_phone,
       safety_attestation_json, timeline_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)`
  ).run(
    orderId,
    params.idempotencyKey ?? null,
    user.id,
    cart.restaurantId,
    cart.restaurantName,
    cart.restaurantCity,
    JSON.stringify(address),
    "PLACED",
    JSON.stringify(orderItems),
    JSON.stringify(cart.pricing),
    cart.etaMin ?? 25,
    JSON.stringify(safetyAttestation),
    JSON.stringify(timeline),
    now,
    now
  );

  clearCart(user);
  scheduleOrderSimulation(orderId);

  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as Record<string, unknown>;
  return { order: mapOrderRow(row), replayed: false };
}

export function listOrders(user: UserProfile): Order[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30")
    .all(user.id) as Array<Record<string, unknown>>;
  return rows.map(mapOrderRow);
}

export function getOrder(user: UserProfile, orderId: string): Order {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?")
    .get(orderId, user.id) as Record<string, unknown> | undefined;
  if (!row) {
    throw new TwiggyApiError(404, "ORDER_NOT_FOUND", `Order '${orderId}' not found.`);
  }
  return mapOrderRow(row);
}

export function advanceOrder(user: UserProfile, orderId: string): Order {
  getOrder(user, orderId); // ownership check
  const updated = advanceOrderToNextStatus(orderId);
  if (!updated) throw new TwiggyApiError(404, "ORDER_NOT_FOUND", "Order not found");
  return updated;
}

export function cancelOrder(user: UserProfile, orderId: string, reason = "Cancelled by user"): Order {
  const order = getOrder(user, orderId);
  if (["PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED"].includes(order.status)) {
    throw new TwiggyApiError(
      409,
      "CANNOT_CANCEL",
      `Order ${orderId} cannot be cancelled after status '${order.status}'.`
    );
  }
  if (order.status === "CANCELLED") return order;
  clearOrderTimers(orderId);
  const cancelled = transitionOrderStatus(orderId, "CANCELLED", reason);
  if (!cancelled) throw new TwiggyApiError(500, "CANCEL_FAILED", "Failed to cancel order.");
  return cancelled;
}

export function updateUserPreferences(
  user: UserProfile,
  updates: {
    city?: City;
    diet?: Diet;
    allergies?: Allergen[];
    avoidTraces?: boolean;
    preferredSpice?: SpiceLevel;
    defaultBudgetInr?: number;
  }
): UserProfile {
  const db = getDb();
  const nextCity = updates.city ?? user.city;
  const nextDiet = updates.diet ?? user.diet;
  const nextAllergies = updates.allergies ?? user.allergies;
  const nextAvoidTraces = updates.avoidTraces ?? user.avoidTraces;
  const nextSpice = updates.preferredSpice ?? user.preferredSpice;
  const nextBudget = updates.defaultBudgetInr ?? user.defaultBudgetInr ?? null;

  db.prepare(
    `UPDATE users
     SET city = ?, diet = ?, allergies_json = ?, avoid_traces = ?, preferred_spice = ?, default_budget_inr = ?
     WHERE id = ?`
  ).run(
    nextCity,
    nextDiet,
    JSON.stringify(Array.from(new Set(nextAllergies))),
    nextAvoidTraces ? 1 : 0,
    nextSpice,
    nextBudget,
    user.id
  );

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as Record<string, unknown>;
  return {
    ...user,
    city: String(row.city) as City,
    diet: String(row.diet) as Diet,
    allergies: JSON.parse(String(row.allergies_json)) as Allergen[],
    avoidTraces: Boolean(row.avoid_traces),
    preferredSpice: String(row.preferred_spice) as SpiceLevel,
    defaultBudgetInr: row.default_budget_inr ? Number(row.default_budget_inr) : undefined,
  };
}
