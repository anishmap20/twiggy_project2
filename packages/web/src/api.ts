import type {
  Allergen,
  CartView,
  City,
  CitySummary,
  DemoAccount,
  Diet,
  EnrichedDish,
  McpToolInfo,
  Order,
  Restaurant,
  SpiceLevel,
  UserProfile,
} from "./types";

async function req<T>(path: string, token?: string | null, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(String((data as Record<string, unknown>).message ?? `HTTP ${res.status}`)) as Error & {
      code?: string;
      status?: number;
      details?: unknown;
    };
    err.code = String((data as Record<string, unknown>).error ?? "ERROR");
    err.status = res.status;
    err.details = (data as Record<string, unknown>).details;
    throw err;
  }
  return data as T;
}

export const twiggyApi = {
  getDemoAccounts: () => req<{ accounts: DemoAccount[] }>("/api/auth/demo-accounts"),
  getCities: () => req<{ cities: CitySummary[] }>("/api/cities"),
  getMe: (token: string) => req<{ user: UserProfile }>("/api/me", token),
  updatePreferences: (
    token: string,
    payload: {
      city?: City;
      diet?: Diet;
      allergies?: Allergen[];
      avoidTraces?: boolean;
      preferredSpice?: SpiceLevel;
    }
  ) =>
    req<{ user: UserProfile }>("/api/me/preferences", token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getRestaurants: (city?: string) =>
    req<{ restaurants: Restaurant[] }>(
      `/api/restaurants${city ? `?city=${encodeURIComponent(city)}` : ""}`
    ),
  searchDishes: (
    token: string,
    params: {
      city?: string;
      query?: string;
      minSpiceLevel?: string;
      maxTotalInr?: number;
      maxEtaMin?: number;
      includeUnsafe?: boolean;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params.city) qs.set("city", params.city);
    if (params.query) qs.set("query", params.query);
    if (params.minSpiceLevel) qs.set("minSpiceLevel", params.minSpiceLevel);
    if (params.maxTotalInr) qs.set("maxTotalInr", String(params.maxTotalInr));
    if (params.maxEtaMin) qs.set("maxEtaMin", String(params.maxEtaMin));
    if (params.includeUnsafe) qs.set("includeUnsafe", "true");
    qs.set("limit", "40");
    return req<{
      safeMatches: EnrichedDish[];
      filteredOut: Array<{ id: string; name: string; restaurantName: string; priceInr: number; etaMin: number; reasons: string[] }>;
    }>(`/api/dishes/search?${qs.toString()}`, token);
  },
  getCart: (token: string) => req<{ cart: CartView }>("/api/cart", token),
  addToCart: (
    token: string,
    payload: { dishId: string; quantity?: number; specialInstructions?: string; replaceCartIfDifferentRestaurant?: boolean }
  ) =>
    req<{ cart: CartView }>("/api/cart/items", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateCartItem: (token: string, itemId: string, quantity: number) =>
    req<{ cart: CartView }>(`/api/cart/items/${encodeURIComponent(itemId)}`, token, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),
  clearCart: (token: string) =>
    req<{ cart: CartView }>("/api/cart", token, { method: "DELETE" }),
  placeOrder: (token: string, idempotencyKey: string) =>
    req<{ order: Order; replayed: boolean }>("/api/orders", token, {
      method: "POST",
      body: JSON.stringify({ confirm: true, idempotencyKey }),
    }),
  listOrders: (token: string) => req<{ orders: Order[] }>("/api/orders", token),
  advanceOrder: (token: string, orderId: string) =>
    req<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, token, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  cancelOrder: (token: string, orderId: string) =>
    req<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, token, {
      method: "POST",
      body: JSON.stringify({ reason: "Cancelled by user in Genie" }),
    }),
  getAgentStatus: () =>
    req<{ ok: boolean; provider: string; mcpUrl: string; availableProviders: Record<string, boolean> }>(
      "/agent/status"
    ),
  getMcpTools: (token: string) =>
    req<{ mcpUrl: string; tools: McpToolInfo[] }>("/agent/mcp-tools", token),
};
