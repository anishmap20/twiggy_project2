import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  AllergenSchema,
  CitySchema,
  DietSchema,
  SpiceLevelSchema,
  type UserProfile,
} from "@twiggy/shared";
import { ApiClientError, TwiggyApiClient } from "./api-client.js";

function ok(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function fail(err: unknown) {
  if (err instanceof ApiClientError) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              error: err.code,
              status: err.status,
              message: err.message,
              details: err.details,
            },
            null,
            2
          ),
        },
      ],
    };
  }
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          error: "MCP_TOOL_ERROR",
          message: err instanceof Error ? err.message : String(err),
        }),
      },
    ],
  };
}

export function createTwiggyMcpServer(api: TwiggyApiClient, user: UserProfile): McpServer {
  const server = new McpServer({
    name: "twiggy-mcp-server",
    version: "1.0.0",
  });

  // ── Resources ────────────────────────────────────────────────────────────────
  server.resource("safety-policy", "twiggy://safety-policy", async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(
          {
            policy: "Twiggy Strict Dietary & Allergen Safety Policy v1.0",
            rules: [
              "Always check user profile allergies and diet before recommending or adding dishes.",
              "Never add items containing excluded allergens or violating dietary restrictions — the server hard-blocks them.",
              "Warn explicitly about cross-contamination trace allergens (mayContainTraces).",
              "Always compare BOTH menu price AND estimated total (including GST 5%, packaging, delivery fee) when user states a budget.",
              "Verify restaurant isOpen=true and dish inStock=true.",
              "Never call place_order without explicit user confirmation (confirm=true) and a unique idempotencyKey.",
            ],
          },
          null,
          2
        ),
      },
    ],
  }));

  server.resource("user-profile", "twiggy://profile", async (uri) => {
    const data = await api.get("/api/me");
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(data, null, 2) }],
    };
  });

  server.resource("cities", "twiggy://cities", async (uri) => {
    const data = await api.get("/api/cities");
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(data, null, 2) }],
    };
  });

  // ── Prompt ───────────────────────────────────────────────────────────────────
  server.prompt(
    "safe_spicy_meal",
    "Find and safely add a spicy meal within budget and ETA honoring diet & allergies.",
    {
      budgetInr: z.string().optional().describe("Maximum total budget in INR, e.g. 300"),
      maxEtaMin: z.string().optional().describe("Maximum delivery ETA in minutes, e.g. 30"),
      excludeAllergens: z.string().optional().describe("Comma-separated allergens to exclude, e.g. peanuts"),
    },
    async ({ budgetInr, maxEtaMin, excludeAllergens }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Order something spicy under ₹${budgetInr ?? "300"} that arrives in ${maxEtaMin ?? "30"} minutes. Exclude allergens: ${excludeAllergens ?? "my saved allergies"}. Follow Twiggy safety rules: verify profile, call search_dishes with strict constraints, inspect the top match via get_dish_details, add to cart safely, and ask me for confirmation before calling place_order.`,
          },
        },
      ],
    })
  );

  // ── Tools ────────────────────────────────────────────────────────────────────
  server.tool(
    "list_cities",
    "List all 6 Indian cities served by Twiggy with restaurant counts and average delivery ETAs.",
    {},
    async () => {
      try {
        return ok(await api.get("/api/cities"));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "get_user_profile",
    "Fetch the authenticated user's profile including city, saved addresses, dietary preference, allergies, cross-contamination policy, and preferred spice level. Always call this first before ordering.",
    {},
    async () => {
      try {
        return ok(await api.get("/api/me"));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "update_dietary_preferences",
    "Update the user's saved city, dietary preference, allergies, trace-allergen strictness, or preferred spice level.",
    {
      city: CitySchema.optional().describe("Preferred Twiggy city"),
      diet: DietSchema.optional().describe("vegetarian | vegan | jain | eggetarian | non_veg"),
      allergies: z.array(AllergenSchema).optional().describe("List of allergens to permanently avoid"),
      avoidTraces: z.boolean().optional().describe("Hard-block items that may contain traces (shared kitchen)"),
      preferredSpice: SpiceLevelSchema.optional().describe("mild | medium | spicy | extra_spicy"),
      defaultBudgetInr: z.number().positive().optional().describe("Default meal budget in INR"),
    },
    async (args) => {
      try {
        return ok(await api.patch("/api/me/preferences", args));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "search_restaurants",
    "Search Twiggy restaurants by city, cuisine, keyword, pure-veg status, open status, rating, or max delivery ETA.",
    {
      city: CitySchema.optional().describe("City name (defaults to user's city if omitted)"),
      query: z.string().optional().describe("Keyword matching name, area, or tagline"),
      cuisine: z.string().optional().describe("Cuisine filter e.g. Andhra, North Indian, Vegan, Biryani"),
      vegOnly: z.boolean().optional().describe("Filter to pure vegetarian kitchens only"),
      openOnly: z.boolean().optional().default(true).describe("Only currently open restaurants"),
      maxEtaMin: z.number().positive().optional().describe("Maximum base delivery time in minutes"),
      minRating: z.number().min(1).max(5).optional().describe("Minimum rating (1-5)"),
    },
    async (args) => {
      try {
        const qs = new URLSearchParams();
        const city = args.city ?? user.city;
        if (city) qs.set("city", city);
        if (args.query) qs.set("query", args.query);
        if (args.cuisine) qs.set("cuisine", args.cuisine);
        if (args.vegOnly) qs.set("vegOnly", "true");
        if (args.openOnly) qs.set("openOnly", "true");
        if (args.maxEtaMin) qs.set("maxEtaMin", String(args.maxEtaMin));
        if (args.minRating) qs.set("minRating", String(args.minRating));
        return ok(await api.get(`/api/restaurants?${qs.toString()}`));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "get_menu",
    "Fetch a restaurant's full menu with allergen lists, spice levels, estimated total (incl. GST/delivery), ETA, and personalized safety audit for the current user.",
    {
      restaurantId: z.string().describe("Restaurant ID, e.g. blr-1"),
    },
    async ({ restaurantId }) => {
      try {
        return ok(await api.get(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "search_dishes",
    "Search dishes across restaurants with STRICT safety filtering. Returns verified `safeMatches` AND `filteredOut` (with exact reasons like peanut allergen, trace contamination, non-veg, over budget, or over ETA) so the agent can explain why unsafe options were rejected.",
    {
      city: CitySchema.optional().describe("City to search (defaults to user's city)"),
      query: z.string().optional().describe("Dish keyword e.g. paneer, biryani, noodles, bowl"),
      diet: DietSchema.optional().describe("Strict diet filter (cannot loosen user's saved stricter diet)"),
      excludeAllergens: z.array(AllergenSchema).optional().describe("Additional allergens to exclude (merged with saved allergies)"),
      avoidTraces: z.boolean().optional().describe("If true, also exclude items with cross-contamination traces"),
      minSpiceLevel: SpiceLevelSchema.optional().describe("Minimum spice level: mild | medium | spicy | extra_spicy"),
      maxPriceInr: z.number().positive().optional().describe("Max menu item price in INR"),
      maxTotalInr: z.number().positive().optional().describe("Max estimated FINAL total in INR (including GST 5%, packaging & delivery fee)"),
      maxEtaMin: z.number().positive().optional().describe("Max estimated delivery ETA in minutes"),
      limit: z.number().int().min(1).max(30).optional().default(10),
    },
    async (args) => {
      try {
        const qs = new URLSearchParams();
        if (args.city) qs.set("city", args.city);
        if (args.query) qs.set("query", args.query);
        if (args.diet) qs.set("diet", args.diet);
        if (args.excludeAllergens?.length) qs.set("excludeAllergens", args.excludeAllergens.join(","));
        if (args.avoidTraces !== undefined) qs.set("avoidTraces", String(args.avoidTraces));
        if (args.minSpiceLevel) qs.set("minSpiceLevel", args.minSpiceLevel);
        if (args.maxPriceInr) qs.set("maxPriceInr", String(args.maxPriceInr));
        if (args.maxTotalInr) qs.set("maxTotalInr", String(args.maxTotalInr));
        if (args.maxEtaMin) qs.set("maxEtaMin", String(args.maxEtaMin));
        if (args.limit) qs.set("limit", String(args.limit));
        return ok(await api.get(`/api/dishes/search?${qs.toString()}`));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "get_dish_details",
    "Inspect full ingredient list, allergen disclosures, cross-contamination kitchen notes, nutrition, final total estimate, ETA, and safety audit verdict for a single dish.",
    {
      dishId: z.string().describe("Menu item ID, e.g. blr-1-d1"),
    },
    async ({ dishId }) => {
      try {
        return ok(await api.get(`/api/dishes/${encodeURIComponent(dishId)}`));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "get_cart",
    "Get the user's current cart with itemized quantities, full INR pricing breakdown (subtotal, packaging, delivery fee, GST, total), ETA, and safety audit.",
    {},
    async () => {
      try {
        return ok(await api.get("/api/cart"));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "add_to_cart",
    "Add a dish to the cart. Enforces HARD server-side dietary, allergen, cross-contamination, stock, open-restaurant, and single-restaurant cart safety rules. Will return SAFETY_BLOCK error if unsafe.",
    {
      dishId: z.string().describe("Dish ID to add"),
      quantity: z.number().int().min(1).max(20).optional().default(1),
      specialInstructions: z.string().max(240).optional().describe("Kitchen note e.g. 'Strictly no peanuts, extra spicy'"),
      replaceCartIfDifferentRestaurant: z
        .boolean()
        .optional()
        .default(false)
        .describe("Set true only if user agrees to replace existing items from another restaurant"),
      acknowledgeTraceWarning: z
        .boolean()
        .optional()
        .default(false)
        .describe("Only set true if user explicitly accepts cross-contamination traces"),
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
        .optional()
        .describe("Per-request safety/budget/ETA constraints to enforce before adding"),
    },
    async (args) => {
      try {
        return ok(await api.post("/api/cart/items", args));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "update_cart_item",
    "Update quantity of a cart item by cartItemId or dishId. Set quantity to 0 to remove it.",
    {
      itemId: z.string().describe("Cart item ID or dish ID"),
      quantity: z.number().int().min(0).max(20),
    },
    async ({ itemId, quantity }) => {
      try {
        return ok(await api.patch(`/api/cart/items/${encodeURIComponent(itemId)}`, { quantity }));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "clear_cart",
    "Remove all items from the user's cart.",
    {},
    async () => {
      try {
        return ok(await api.delete("/api/cart"));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "place_order",
    "Place the user's order from the current cart. Requires explicit `confirm: true` (human-in-the-loop safety), supports `idempotencyKey` to prevent duplicate orders, re-verifies all safety checks + optional maxTotalInr/maxEtaMin, and starts the live order status simulator.",
    {
      confirm: z.boolean().describe("MUST be true after explicit user confirmation"),
      idempotencyKey: z.string().max(120).optional().describe("Unique key to prevent duplicate orders on retries"),
      addressId: z.string().optional().describe("Saved delivery address ID (defaults to default address)"),
      maxTotalInr: z.number().positive().optional().describe("Hard cap on final payable INR total"),
      maxEtaMin: z.number().positive().optional().describe("Hard cap on ETA in minutes"),
    },
    async (args) => {
      try {
        return ok(await api.post("/api/orders", args));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "get_order_status",
    "Check live status, timeline events, rider details, ETA, and safety attestation for an order.",
    {
      orderId: z.string().describe("Order ID e.g. TWG-123456"),
    },
    async ({ orderId }) => {
      try {
        return ok(await api.get(`/api/orders/${encodeURIComponent(orderId)}`));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "list_orders",
    "List the authenticated user's active and past Twiggy orders.",
    {},
    async () => {
      try {
        return ok(await api.get("/api/orders"));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "advance_order_status",
    "Demo simulator helper: advance an active order immediately to its next lifecycle status (PLACED → CONFIRMED → PREPARING → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED).",
    {
      orderId: z.string().describe("Order ID to advance"),
    },
    async ({ orderId }) => {
      try {
        return ok(await api.post(`/api/orders/${encodeURIComponent(orderId)}/advance`, {}));
      } catch (err) {
        return fail(err);
      }
    }
  );

  server.tool(
    "cancel_order",
    "Cancel an active order if it has not yet been picked up by a delivery partner.",
    {
      orderId: z.string().describe("Order ID to cancel"),
      reason: z.string().optional().default("Cancelled via assistant"),
    },
    async ({ orderId, reason }) => {
      try {
        return ok(await api.post(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { reason }));
      } catch (err) {
        return fail(err);
      }
    }
  );

  return server;
}
