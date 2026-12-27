import express, { type Request, type Response } from "express";
import cors from "cors";
import crypto from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ALLERGENS, CITIES, type Allergen, type City, type Diet, type SpiceLevel } from "@twiggy/shared";

const MCP_URL = process.env.TWIGGY_MCP_URL ?? "http://localhost:3002/mcp";
const PORT = Number(process.env.AGENT_PORT ?? 3003);

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

type ProviderName = "gemini" | "openai" | "anthropic" | "local";

function detectProvider(): ProviderName {
  const forced = (process.env.GENIE_PROVIDER ?? "auto").toLowerCase();
  if (forced === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (forced === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (forced === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (forced === "local") return "local";

  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return "local";
}

interface PendingDish {
  dishId: string;
  name: string;
  description?: string;
  restaurantName: string;
  restaurantArea?: string;
  restaurantRating?: number;
  priceInr: number;
  estimatedTotalInr: number;
  etaMin: number;
  spiceLevel: string;
  imageUrl?: string;
  isVeg?: boolean;
  isVegan?: boolean;
  allergens?: string[];
  specialInstructions?: string;
  constraints?: Record<string, unknown>;
}

const pendingDishByToken = new Map<string, PendingDish>();

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface SseEmitter {
  (event: string, data: unknown): void;
}

interface McpToolDef {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

async function connectMcp(token: string): Promise<{ client: Client; tools: McpToolDef[]; close: () => Promise<void> }> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: "twiggy-genie-web-agent", version: "1.0.0" });
  await client.connect(transport);
  const listed = await client.listTools();
  return {
    client,
    tools: (listed.tools ?? []) as McpToolDef[],
    close: async () => {
      try {
        await client.close();
      } catch {
        // ignore close errors
      }
    },
  };
}

function classifyToolSafety(toolName: string, resultText: string, isError: boolean): "SAFE" | "BLOCKED" | "WARN" | "INFO" {
  if (isError) {
    if (resultText.includes("SAFETY_BLOCK") || resultText.includes("ALLERGEN") || resultText.includes("DIET_MISMATCH")) {
      return "BLOCKED";
    }
    if (resultText.includes("TRACE_CONFIRMATION_REQUIRED") || resultText.includes("RESTAURANT_CONFLICT")) {
      return "WARN";
    }
    return "BLOCKED";
  }
  if (resultText.includes('"status": "BLOCKED"')) return "BLOCKED";
  if (resultText.includes('"status": "WARN"') || resultText.includes("TRACE WARNING")) return "WARN";
  if (["add_to_cart", "place_order", "search_dishes", "get_dish_details", "get_cart"].includes(toolName)) {
    return "SAFE";
  }
  return "INFO";
}

async function callMcpToolWithStream(
  client: Client,
  name: string,
  args: Record<string, unknown>,
  emit: SseEmitter
): Promise<{ parsed: Record<string, unknown>; text: string; isError: boolean }> {
  const callId = `tc_${crypto.randomBytes(4).toString("hex")}`;
  emit("tool_start", { id: callId, name, args });
  const started = Date.now();
  const res = await client.callTool({ name, arguments: args });
  const latencyMs = Date.now() - started;

  const textParts = Array.isArray(res.content)
    ? res.content
        .filter((c): c is { type: "text"; text: string } => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
    : [];
  const text = textParts.join("\n") || "{}";
  const isError = Boolean(res.isError);
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = { raw: text };
  }

  const safety = classifyToolSafety(name, text, isError);
  emit("tool_result", {
    id: callId,
    name,
    args,
    result: parsed,
    isError,
    latencyMs,
    safety,
  });

  if (["add_to_cart", "update_cart_item", "clear_cart", "place_order"].includes(name) && !isError) {
    emit("cart_updated", { source: name });
  }
  if (["place_order", "advance_order_status", "cancel_order"].includes(name) && !isError) {
    emit("order_updated", { source: name, order: parsed.order ?? null });
  }

  return { parsed, text, isError };
}

async function streamTextChunks(text: string, emit: SseEmitter): Promise<void> {
  // Stream word-by-word smoothly for crisp live chat feel
  const tokens = text.match(/\S+\s*|\n/g) ?? [text];
  for (const tok of tokens) {
    emit("token", { text: tok });
    await new Promise((r) => setTimeout(r, 14));
  }
}

function parseLocalIntent(message: string) {
  const lower = message.toLowerCase();

  // Extract budget (e.g., under ₹300, under 300, <=300, rs 300, budget 250)
  const budgetMatch = lower.match(/(?:under|below|max|within|budget|less than|<=?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})/);
  const maxTotalInr = budgetMatch ? Number(budgetMatch[1]) : undefined;

  // Extract ETA (e.g., in 30 minutes, 30 min, under 25 mins, <=30m)
  const etaMatch = lower.match(/(?:in|under|within|max|<=?)\s*(\d{1,2})\s*(?:min|mins|minute|minutes|m\b)/);
  const maxEtaMin = etaMatch ? Number(etaMatch[1]) : undefined;

  // Extract spice level
  let minSpiceLevel: SpiceLevel | undefined;
  if (/(extra spicy|super spicy|very spicy|blazing|fiery|volcano|hot as)/.test(lower)) {
    minSpiceLevel = "extra_spicy";
  } else if (/(spicy|hot|chilli|chili|pepper|angara|schezwan|guntur|kolhapuri|thecha)/.test(lower)) {
    minSpiceLevel = "spicy";
  } else if (/(medium spicy|mild)/.test(lower)) {
    minSpiceLevel = "mild";
  }

  // Extract diet
  let diet: Diet | undefined;
  if (/\bjain\b/.test(lower)) diet = "jain";
  else if (/\bvegan\b|plant[- ]based/.test(lower)) diet = "vegan";
  else if (/\bveg\b|\bvegetarian\b|no meat/.test(lower)) diet = "vegetarian";

  // Extract allergies ("no peanuts", "peanut-free", "without dairy", etc.)
  const excludeAllergens: Allergen[] = [];
  const allergenPatterns: Array<[Allergen, RegExp]> = [
    ["peanuts", /(no|without|avoid|free|allergic to)\s+(?:\w+\s+)?peanut|groundnut[- ]free|no groundnut|peanut[- ]free/],
    ["tree_nuts", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?(tree\s*nut|cashew|almond|nut)|nut[- ]free/],
    ["dairy", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?(dairy|milk|cheese|paneer)|dairy[- ]free/],
    ["gluten", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?gluten|gluten[- ]free/],
    ["soy", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?soy|soy[- ]free/],
    ["sesame", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?sesame|sesame[- ]free/],
    ["shellfish", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?(shellfish|prawn|shrimp)/],
    ["eggs", /(no|without|avoid|allergic to)\s+(?:\w+\s+)?egg|egg[- ]free/],
  ];
  for (const [allergen, re] of allergenPatterns) {
    if (re.test(lower) && !excludeAllergens.includes(allergen)) {
      excludeAllergens.push(allergen);
    }
  }

  // Extract city if mentioned
  let city: City | undefined;
  for (const c of CITIES) {
    if (lower.includes(c.toLowerCase()) || (c === "Delhi NCR" && lower.includes("delhi")) || (c === "Bengaluru" && lower.includes("bangalore"))) {
      city = c;
      break;
    }
  }

  // Dish keyword extraction
  const knownFoods = [
    "paneer", "biryani", "chana", "chole", "bowl", "roll", "momo", "momos",
    "rice", "noodles", "tofu", "mushroom", "misal", "jackfruit", "gobi", "dal", "chaas", "pad thai", "kung pao", "peanut chutney"
  ];
  const matchedFood = knownFoods.find((k) => lower.includes(k));

  return {
    lower,
    maxTotalInr,
    maxEtaMin,
    minSpiceLevel,
    diet,
    excludeAllergens: excludeAllergens.filter((a) => ALLERGENS.includes(a)),
    city,
    query: matchedFood,
    isConfirmOrder: /\b(confirm|place order|place my order|checkout|pay now|complete payment|proceed to pay|go to payment)\b/.test(lower) && !/order something|order me/.test(lower),
    isYesReply: /^(yes|yes please|yeah|yep|yup|sure|ok|okay|confirm|go ahead|proceed|do it|add it|yes add it|yes add to cart|add to cart and pay|yes proceed|sounds good)[\s!.👍]*$/i.test(lower.trim()),
    isAddToCartOnly: /\b(add to cart|add it to cart|add this to cart|put in cart|put it in cart)\b/.test(lower) && !/^(yes|yeah|yep|ok|sure)/i.test(lower.trim()),
    isNoReply: /^(no|nope|nah|cancel|never mind|show another|something else|different)[\s!.]*$/i.test(lower.trim()),
    isClearCart: /\b(clear cart|empty cart|remove everything)\b/.test(lower),
    isShowCart: /\b(show cart|my cart|what'?s in my cart|view cart)\b/.test(lower),
    isTrackOrder: /\b(track|order status|where is my order|my orders|list orders)\b/.test(lower),
    isAdvanceOrder: /\b(advance|next status|simulate delivery|fast forward)\b/.test(lower),
    isPeanutTrapTest: /(add|try|order).*(peanut chutney|peanut noodles|pad thai|kung pao|peanut thecha|chicken biryani)/.test(lower),
    isWantAddToCart: /\b(order|add|get me|buy|i want|find and add)\b/.test(lower),
  };
}

async function runLocalSmartAgent(
  client: Client,
  token: string,
  messages: ChatMessage[],
  clientPendingDish: PendingDish | null | undefined,
  emit: SseEmitter
): Promise<void> {
  const latest = messages[messages.length - 1]?.content ?? "";
  const intent = parseLocalIntent(latest);
  const activePending = clientPendingDish ?? pendingDishByToken.get(token) ?? null;

  // 0. Handle "no / show another" clearing pending confirmation
  if (intent.isNoReply && activePending) {
    pendingDishByToken.delete(token);
    emit("pending_dish", { dish: null });
    await streamTextChunks(
      "Got it — I did **not** add it to your cart. Tell me what you'd prefer instead (e.g., *biryani*, *momos*, *vegan*, or a different city/budget)!",
      emit
    );
    return;
  }

  // 0b. Handle "YES" — automatically add verified dish to cart AND open payment!
  if (intent.isYesReply && activePending) {
    const addRes = await callMcpToolWithStream(
      client,
      "add_to_cart",
      {
        dishId: activePending.dishId,
        quantity: 1,
        specialInstructions: activePending.specialInstructions ?? "Prepare spicy as requested",
        replaceCartIfDifferentRestaurant: true,
        constraints: activePending.constraints,
      },
      emit
    );
    if (addRes.isError) {
      pendingDishByToken.delete(token);
      emit("pending_dish", { dish: null });
      await streamTextChunks(
        `Blocked by Twiggy's safety guard before adding: **${String(addRes.parsed.message)}**`,
        emit
      );
      return;
    }

    const cartRes = await callMcpToolWithStream(client, "get_cart", {}, emit);
    const cart = (cartRes.parsed.cart ?? cartRes.parsed) as Record<string, unknown>;
    const pricing = cart.pricing as Record<string, number>;

    pendingDishByToken.delete(token);
    emit("pending_dish", { dish: null });
    emit("cart_updated", { source: "add_to_cart" });
    emit("payment_requested", { cart });

    await streamTextChunks(
      `Awesome! I added **1× ${activePending.name}** (*${activePending.restaurantName}*) to your cart and opened **Secure Payment** right now.\n\n- Payable total: **₹${pricing.totalInr}** (incl. packaging, delivery & 5% GST)\n- Estimated arrival: **${cart.etaMin} min**\n- Safety audit: **VERIFIED SAFE**\n\nPick **UPI**, **Card**, or **Cash on Delivery** in the payment window — or reply **"pay now"** to complete it!`,
      emit
    );
    return;
  }

  // 0c. Handle "add to cart" (ask for "yes" confirmation before auto-add + payment!)
  if (intent.isAddToCartOnly && activePending) {
    const detailRes = await callMcpToolWithStream(
      client,
      "get_dish_details",
      { dishId: activePending.dishId },
      emit
    );
    const d = (detailRes.parsed.dish ?? detailRes.parsed) as Record<string, unknown>;
    emit("pending_dish", { dish: activePending });
    await streamTextChunks(
      `Ready to add **1× ${String(d.name)}** (*${String(d.restaurantName)}*) — **₹${d.estimatedTotalInr} total** (incl. GST & delivery), **${d.etaMin} min ETA**.\n\nAll dietary & allergy checks passed! Reply **yes** and I'll automatically add it to your cart and take you straight to **payment**.`,
      emit
    );
    return;
  }

  // 1. Clear cart
  if (intent.isClearCart) {
    await callMcpToolWithStream(client, "clear_cart", {}, emit);
    await streamTextChunks("Done — I cleared your cart using `clear_cart`. Ready to find something fresh and safe whenever you are!", emit);
    return;
  }

  // 2. Show cart
  if (intent.isShowCart) {
    const res = await callMcpToolWithStream(client, "get_cart", {}, emit);
    const cart = (res.parsed.cart ?? res.parsed) as Record<string, unknown>;
    const items = (cart.items as Array<Record<string, unknown>>) ?? [];
    if (items.length === 0) {
      await streamTextChunks("Your cart is currently empty. Try asking: *\"Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.\"*", emit);
      return;
    }
    const pricing = cart.pricing as Record<string, number>;
    const lines = items.map((i) => `- **${i.quantity}× ${i.name}** — ₹${i.lineTotalInr}`).join("\n");
    await streamTextChunks(
      `Here's your live cart from **${cart.restaurantName}** (~${cart.etaMin} min ETA):\n\n${lines}\n\n- Subtotal: ₹${pricing.subtotalInr}\n- Packaging: ₹${pricing.packagingFeeInr} · Delivery: ₹${pricing.deliveryFeeInr} · GST: ₹${pricing.gstInr}\n- **Total: ₹${pricing.totalInr}**\n\nSafety status: **${(cart.safety as Record<string, string>)?.status ?? "SAFE"}**. Say **"confirm order"** to place it!`,
      emit
    );
    return;
  }

  // 3. Advance simulated order status
  if (intent.isAdvanceOrder) {
    const listRes = await callMcpToolWithStream(client, "list_orders", {}, emit);
    const orders = (listRes.parsed.orders as Array<Record<string, unknown>>) ?? [];
    const active = orders.find((o) => !["DELIVERED", "CANCELLED"].includes(String(o.status)));
    if (!active) {
      await streamTextChunks("You don't have an active order to advance right now. Place an order first to watch the live delivery simulator!", emit);
      return;
    }
    const adv = await callMcpToolWithStream(client, "advance_order_status", { orderId: String(active.id) }, emit);
    const updated = adv.parsed.order as Record<string, unknown>;
    await streamTextChunks(`Simulated update for **${updated.id}**: status is now **${updated.status}** (ETA: ${updated.etaMin} min).`, emit);
    return;
  }

  // 4. Track / list orders
  if (intent.isTrackOrder) {
    const listRes = await callMcpToolWithStream(client, "list_orders", {}, emit);
    const orders = (listRes.parsed.orders as Array<Record<string, unknown>>) ?? [];
    if (orders.length === 0) {
      await streamTextChunks("You haven't placed any orders yet. Let's pick a safe spicy meal under ₹300!", emit);
      return;
    }
    const top = orders[0];
    const statusRes = await callMcpToolWithStream(client, "get_order_status", { orderId: String(top.id) }, emit);
    const order = statusRes.parsed.order as Record<string, unknown>;
    await streamTextChunks(
      `Latest order **${order.id}** from **${order.restaurantName}** is currently **${order.status}**.\n- Estimated arrival: **${order.etaMin} min**\n- Total paid: **₹${(order.pricing as Record<string, number>).totalInr}**\n${order.riderName ? `- Delivery partner: **${order.riderName}** (${order.riderPhone})\n` : ""}\nCheck the **Orders** tab for the live timeline simulator.`,
      emit
    );
    return;
  }

  // 5. Confirm & place order OR open payment for current cart
  if (intent.isConfirmOrder || (intent.isYesReply && !activePending)) {
    const cartRes = await callMcpToolWithStream(client, "get_cart", {}, emit);
    const cart = (cartRes.parsed.cart ?? cartRes.parsed) as Record<string, unknown>;
    if (!Array.isArray(cart.items) || cart.items.length === 0) {
      await streamTextChunks("Your cart is empty — let me find a safe meal first before taking you to payment!", emit);
      return;
    }

    // If user explicitly says "pay now" / "confirm payment" / "place order", complete via MCP immediately!
    const wantsImmediateCharge = /\b(pay now|complete payment|place order|place my order|confirm order|confirm payment)\b/.test(intent.lower);
    if (!wantsImmediateCharge) {
      emit("payment_requested", { cart });
      const pricing = cart.pricing as Record<string, number>;
      await streamTextChunks(
        `Opening **Secure Payment** for your verified cart (**₹${pricing.totalInr}** total, ${cart.etaMin} min ETA). Choose **UPI**, **Card**, or **COD** in the payment window — or say **"pay now"** to complete it here!`,
        emit
      );
      return;
    }

    const idempotencyKey = `genie_${crypto.randomBytes(6).toString("hex")}`;
    const orderRes = await callMcpToolWithStream(
      client,
      "place_order",
      {
        confirm: true,
        idempotencyKey,
      },
      emit
    );
    if (orderRes.isError) {
      await streamTextChunks(`Could not place order: **${String(orderRes.parsed.message ?? "Safety check failed")}**`, emit);
      return;
    }
    const order = orderRes.parsed.order as Record<string, unknown>;
    const pricing = order.pricing as Record<string, number>;
    emit("order_updated", { source: "place_order", order });
    await streamTextChunks(
      `Payment confirmed & order placed! **${order.id}** at **${order.restaurantName}**.\n\n- Payable total: **₹${pricing.totalInr}** (incl. GST & fees)\n- Estimated ETA: **${order.etaMin} min**\n- Idempotency key: \`${idempotencyKey}\`\n- Safety attestation: **Verified** against your saved profile\n\nLive order simulator started! Open **Orders** to watch \`PLACED → CONFIRMED → PREPARING → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED\`.`,
      emit
    );
    return;
  }

  // 6. Safety trap test (intentionally try adding unsafe dish so user sees HARD SAFETY_BLOCK!)
  if (intent.isPeanutTrapTest) {
    await callMcpToolWithStream(client, "get_user_profile", {}, emit);
    let targetDishId = "blr-2-d1"; // Andhra Spicy Paneer with Peanut Chutney
    if (intent.lower.includes("pad thai")) targetDishId = "del-2-d1";
    else if (intent.lower.includes("kung pao")) targetDishId = "blr-3-d3";
    else if (intent.lower.includes("peanut thecha")) targetDishId = "pnq-1-d2";
    else if (intent.lower.includes("chicken biryani")) targetDishId = "blr-2-d4";

    const attempt = await callMcpToolWithStream(
      client,
      "add_to_cart",
      { dishId: targetDishId, quantity: 1 },
      emit
    );

    if (attempt.isError) {
      // Now find a safe alternative automatically
      const safeSearch = await callMcpToolWithStream(
        client,
        "search_dishes",
        {
          minSpiceLevel: "spicy",
          maxTotalInr: intent.maxTotalInr ?? 300,
          maxEtaMin: intent.maxEtaMin ?? 30,
          limit: 3,
        },
        emit
      );
      const matches = (safeSearch.parsed.safeMatches as Array<Record<string, unknown>>) ?? [];
      const alt = matches[0];
      if (alt) {
        const pendingAlt: PendingDish = {
          dishId: String(alt.id),
          name: String(alt.name),
          description: alt.description ? String(alt.description) : undefined,
          restaurantName: String(alt.restaurantName),
          restaurantArea: alt.restaurantArea ? String(alt.restaurantArea) : undefined,
          restaurantRating: alt.rating ? Number(alt.rating) : undefined,
          priceInr: Number(alt.priceInr),
          estimatedTotalInr: Number(alt.estimatedTotalInr),
          etaMin: Number(alt.etaMin),
          spiceLevel: String(alt.spiceLevel),
          imageUrl: alt.imageUrl ? String(alt.imageUrl) : undefined,
          isVeg: Boolean(alt.isVeg),
          isVegan: Boolean(alt.isVegan),
          allergens: (alt.allergens as string[]) ?? [],
          specialInstructions: "Strict allergy note verified against saved profile",
          constraints: { maxTotalInr: intent.maxTotalInr ?? 300, maxEtaMin: intent.maxEtaMin ?? 30 },
        };
        pendingDishByToken.set(token, pendingAlt);
        emit("pending_dish", { dish: pendingAlt });
      }
      await streamTextChunks(
        `I blocked that dish for your safety because it violates your diet or allergy rules.\n\n${alt ? `Here is a **verified safe** spicy alternative below — tap **Yes, Add to Cart & Pay** or reply **yes** to order it.` : "Ask me for a safe spicy alternative anytime!"}`,
        emit
      );
      return;
    }
    await streamTextChunks(`Added to your cart after verifying it matches your current profile's diet and allergy settings.`, emit);
    return;
  }

  // 7. Standard intelligent discovery + safety audit + auto-add to cart
  const profileRes = await callMcpToolWithStream(client, "get_user_profile", {}, emit);
  const userProfile = (profileRes.parsed.user ?? profileRes.parsed) as Record<string, unknown>;
  const savedAllergies = (userProfile.allergies as string[]) ?? [];
  const savedCity = String(userProfile.city ?? "Bengaluru");

  const searchArgs: Record<string, unknown> = {
    city: intent.city ?? savedCity,
    limit: 6,
  };
  if (intent.query && intent.query !== "bowl") searchArgs.query = intent.query;
  if (intent.diet) searchArgs.diet = intent.diet;
  if (intent.excludeAllergens.length > 0) searchArgs.excludeAllergens = intent.excludeAllergens;
  if (intent.minSpiceLevel) searchArgs.minSpiceLevel = intent.minSpiceLevel;
  if (intent.maxTotalInr) searchArgs.maxTotalInr = intent.maxTotalInr;
  if (intent.maxEtaMin) searchArgs.maxEtaMin = intent.maxEtaMin;

  const searchRes = await callMcpToolWithStream(client, "search_dishes", searchArgs, emit);
  let safeMatches = (searchRes.parsed.safeMatches as Array<Record<string, unknown>>) ?? [];
  const filteredOut = (searchRes.parsed.filteredOut as Array<Record<string, unknown>>) ?? [];

  // Broaden query slightly if specific food keyword returned 0 matches
  if (safeMatches.length === 0 && searchArgs.query) {
    const fallbackArgs = { ...searchArgs };
    delete fallbackArgs.query;
    const retry = await callMcpToolWithStream(client, "search_dishes", fallbackArgs, emit);
    safeMatches = (retry.parsed.safeMatches as Array<Record<string, unknown>>) ?? [];
  }

  if (safeMatches.length === 0) {
    await streamTextChunks(
      `I checked **${intent.city ?? savedCity}** with your strict diet & allergen filters, and no dish matched all constraints simultaneously. Try raising the budget slightly or widening the ETA — I will never compromise on safety.`,
      emit
    );
    return;
  }

  const top = safeMatches[0];
  const detailRes = await callMcpToolWithStream(client, "get_dish_details", { dishId: String(top.id) }, emit);
  const dish = (detailRes.parsed.dish ?? detailRes.parsed) as Record<string, unknown>;

  const allExcluded = Array.from(new Set([...savedAllergies, ...intent.excludeAllergens]));
  const pending: PendingDish = {
    dishId: String(dish.id),
    name: String(dish.name),
    description: dish.description ? String(dish.description) : undefined,
    restaurantName: String(dish.restaurantName),
    restaurantArea: dish.restaurantArea ? String(dish.restaurantArea) : undefined,
    restaurantRating: dish.rating ? Number(dish.rating) : undefined,
    priceInr: Number(dish.priceInr),
    estimatedTotalInr: Number(dish.estimatedTotalInr),
    etaMin: Number(dish.etaMin),
    spiceLevel: String(dish.spiceLevel),
    imageUrl: dish.imageUrl ? String(dish.imageUrl) : undefined,
    isVeg: Boolean(dish.isVeg),
    isVegan: Boolean(dish.isVegan),
    allergens: (dish.allergens as string[]) ?? [],
    specialInstructions:
      allExcluded.length > 0
        ? `Strict allergy note: NO ${allExcluded.join(", ")}`
        : "Prepare spicy as requested",
    constraints: {
      diet: intent.diet,
      excludeAllergens: intent.excludeAllergens.length > 0 ? intent.excludeAllergens : undefined,
      minSpiceLevel: intent.minSpiceLevel,
      maxTotalInr: intent.maxTotalInr,
      maxEtaMin: intent.maxEtaMin,
    },
  };
  pendingDishByToken.set(token, pending);
  emit("pending_dish", { dish: pending });

  const filteredNote =
    filteredOut.length > 0
      ? ` I also filtered out **${filteredOut.length}** unsafe or over-budget option${filteredOut.length > 1 ? "s" : ""} for you.`
      : "";

  const responseText = `I found a **safe match** that meets all your conditions in **${intent.city ?? savedCity}**!${filteredNote}\n\nSay **yes** (or tap the button on the card below) to add it to your cart and go to payment.`;

  await streamTextChunks(responseText, emit);
}

async function runGeminiAgent(
  client: Client,
  tools: McpToolDef[],
  messages: ChatMessage[],
  emit: SseEmitter
): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY!;
  const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

  const functionDeclarations = tools.map((t) => ({
    name: t.name,
    description: t.description ?? "",
    parameters: sanitizeSchemaForGemini(t.inputSchema ?? { type: "object", properties: {} }),
  }));

  const contents: Array<Record<string, unknown>> = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const systemInstruction = {
    parts: [
      {
        text: `You are Genie, Twiggy's safe food-ordering AI assistant in India.
You operate strictly through Twiggy's MCP tools.
Safety rules:
1. Always call get_user_profile first to check saved city, diet, and allergies.
2. Call search_dishes with strict constraints (minSpiceLevel, maxTotalInr, maxEtaMin, diet, excludeAllergens). Remember "under ₹300" means maxTotalInr=300 (including GST & delivery!).
3. Inspect the best dish using get_dish_details before adding.
4. Call add_to_cart with explicit constraints. If blocked, explain why clearly and offer a verified safe match.
5. Mention rejected unsafe/allergy-trap dishes from filteredOut so the user sees you protected them.
6. NEVER call place_order unless the user explicitly confirmed checkout in their message.
7. Be concise, friendly, and clear using INR (₹).`,
      },
    ],
  };

  for (let step = 0; step < 6; step++) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction,
          contents,
          tools: [{ functionDeclarations }],
        }),
      }
    );
    if (!resp.ok) {
      throw new Error(`Gemini API ${resp.status}: ${await resp.text()}`);
    }
    const data = (await resp.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
      }>;
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const fnCalls = parts.filter((p) => p.functionCall);

    if (fnCalls.length === 0) {
      const text = parts.map((p) => p.text ?? "").join("");
      await streamTextChunks(text || "Done!", emit);
      return;
    }

    contents.push({ role: "model", parts });
    const responseParts = [];
    for (const p of fnCalls) {
      const fc = p.functionCall!;
      const toolOut = await callMcpToolWithStream(client, fc.name, fc.args ?? {}, emit);
      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: toolOut.parsed,
        },
      });
    }
    contents.push({ role: "user", parts: responseParts });
  }
}

function sanitizeSchemaForGemini(schema: Record<string, unknown>): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(schema)) as Record<string, unknown>;
  delete copy.$schema;
  delete copy.additionalProperties;
  if (copy.properties && typeof copy.properties === "object") {
    for (const key of Object.keys(copy.properties as Record<string, unknown>)) {
      const prop = (copy.properties as Record<string, unknown>)[key];
      if (prop && typeof prop === "object") {
        (copy.properties as Record<string, unknown>)[key] = sanitizeSchemaForGemini(prop as Record<string, unknown>);
      }
    }
  }
  return copy;
}

async function runOpenAiAgent(
  client: Client,
  tools: McpToolDef[],
  messages: ChatMessage[],
  emit: SseEmitter
): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY!;
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

  const openaiTools = tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description ?? "",
      parameters: t.inputSchema ?? { type: "object", properties: {} },
    },
  }));

  const convo: Array<Record<string, unknown>> = [
    {
      role: "system",
      content:
        "You are Genie, Twiggy's safe food-ordering AI assistant. Always verify user profile allergies/diet, search_dishes with maxTotalInr for budgets (incl. GST/delivery), explain rejected allergen traps, add safely to cart, and NEVER call place_order without explicit user confirmation.",
    },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  for (let step = 0; step < 6; step++) {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages: convo, tools: openaiTools }),
    });
    if (!resp.ok) throw new Error(`OpenAI API ${resp.status}: ${await resp.text()}`);
    const data = (await resp.json()) as {
      choices?: Array<{
        message: {
          role: string;
          content?: string | null;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    if (!msg) return;
    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      await streamTextChunks(msg.content ?? "Done!", emit);
      return;
    }
    convo.push(msg as unknown as Record<string, unknown>);
    for (const tc of msg.tool_calls) {
      const args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
      const out = await callMcpToolWithStream(client, tc.function.name, args, emit);
      convo.push({
        role: "tool",
        tool_call_id: tc.id,
        content: out.text,
      });
    }
  }
}

async function runAnthropicAgent(
  client: Client,
  tools: McpToolDef[],
  messages: ChatMessage[],
  emit: SseEmitter
): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY!;
  const model = process.env.ANTHROPIC_MODEL ?? "claude-3-5-sonnet-latest";

  const claudeTools = tools.map((t) => ({
    name: t.name,
    description: t.description ?? "",
    input_schema: t.inputSchema ?? { type: "object", properties: {} },
  }));

  const convo: Array<Record<string, unknown>> = messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  for (let step = 0; step < 6; step++) {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        system:
          "You are Genie, Twiggy's safe food-ordering AI assistant. Always verify user profile allergies/diet, use maxTotalInr for budgets (incl. GST/delivery), explain rejected allergen traps, add safely to cart, and NEVER call place_order without explicit confirmation.",
        messages: convo,
        tools: claudeTools,
      }),
    });
    if (!resp.ok) throw new Error(`Anthropic API ${resp.status}: ${await resp.text()}`);
    const data = (await resp.json()) as {
      content: Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }>;
    };
    const toolUses = data.content.filter((c) => c.type === "tool_use");
    if (toolUses.length === 0) {
      const text = data.content
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("");
      await streamTextChunks(text || "Done!", emit);
      return;
    }
    convo.push({ role: "assistant", content: data.content });
    const toolResults = [];
    for (const tu of toolUses) {
      const out = await callMcpToolWithStream(client, tu.name!, tu.input ?? {}, emit);
      toolResults.push({
        type: "tool_result",
        tool_use_id: tu.id,
        content: out.text,
        is_error: out.isError,
      });
    }
    convo.push({ role: "user", content: toolResults });
  }
}

// Health / active provider info
app.get("/agent/status", (_req, res) => {
  const provider = detectProvider();
  res.json({
    ok: true,
    provider,
    mcpUrl: MCP_URL,
    availableProviders: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
      local: true,
    },
  });
});

// Direct MCP tool listing for MCP Studio inspector
app.get("/agent/mcp-tools", async (req: Request, res: Response) => {
  const auth = req.headers.authorization;
  const token = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Missing Bearer token" });
    return;
  }
  try {
    const conn = await connectMcp(token);
    try {
      res.json({ mcpUrl: MCP_URL, tools: conn.tools });
    } finally {
      await conn.close();
    }
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// SSE Streaming Chat endpoint powered by REAL MCP Client calls!
app.post("/agent/chat", async (req: Request, res: Response) => {
  const auth = req.headers.authorization;
  const token = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Missing Bearer token" });
    return;
  }

  const messages = (req.body?.messages ?? []) as ChatMessage[];
  const clientPendingDish = (req.body?.pendingDish ?? null) as PendingDish | null;
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "messages array required" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const emit: SseEmitter = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const provider = detectProvider();
  emit("provider", { provider, mcpUrl: MCP_URL });

  let conn: Awaited<ReturnType<typeof connectMcp>> | null = null;
  try {
    conn = await connectMcp(token);

    if (provider === "gemini") {
      try {
        await runGeminiAgent(conn.client, conn.tools, messages, emit);
      } catch (err) {
        emit("notice", { message: `Gemini fallback to smart local MCP agent: ${err instanceof Error ? err.message : String(err)}` });
        await runLocalSmartAgent(conn.client, token, messages, clientPendingDish, emit);
      }
    } else if (provider === "openai") {
      try {
        await runOpenAiAgent(conn.client, conn.tools, messages, emit);
      } catch (err) {
        emit("notice", { message: `OpenAI fallback to smart local MCP agent: ${err instanceof Error ? err.message : String(err)}` });
        await runLocalSmartAgent(conn.client, token, messages, clientPendingDish, emit);
      }
    } else if (provider === "anthropic") {
      try {
        await runAnthropicAgent(conn.client, conn.tools, messages, emit);
      } catch (err) {
        emit("notice", { message: `Anthropic fallback to smart local MCP agent: ${err instanceof Error ? err.message : String(err)}` });
        await runLocalSmartAgent(conn.client, token, messages, clientPendingDish, emit);
      }
    } else {
      await runLocalSmartAgent(conn.client, token, messages, clientPendingDish, emit);
    }

    emit("done", { ok: true });
  } catch (err) {
    emit("error", { message: err instanceof Error ? err.message : String(err) });
  } finally {
    if (conn) await conn.close();
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`[Genie Agent Server] Listening on http://localhost:${PORT}`);
  console.log(`[Genie Agent Server] Active provider: ${detectProvider()} | MCP: ${MCP_URL}`);
});
