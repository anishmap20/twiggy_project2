import type {
  Allergen,
  CartView,
  City,
  Diet,
  MenuItem,
  Order,
  Restaurant,
  SafetyAudit,
  SpiceLevel,
  UserProfile,
} from "@twiggy/shared";

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi NCR",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const ALLERGENS = [
  "peanuts",
  "tree_nuts",
  "dairy",
  "gluten",
  "soy",
  "sesame",
  "shellfish",
  "eggs",
  "mustard",
] as const;

export const DIETS = ["vegetarian", "vegan", "jain", "eggetarian", "non_veg"] as const;

export type {
  Allergen,
  CartView,
  City,
  Diet,
  MenuItem,
  Order,
  Restaurant,
  SafetyAudit,
  SpiceLevel,
  UserProfile,
};

export interface DemoAccount {
  id: string;
  name: string;
  email: string;
  city: City;
  diet: Diet;
  allergies: Allergen[];
  token: string;
}

export interface CitySummary {
  city: City;
  restaurantCount: number;
  dishCount: number;
  avgDeliveryMin: number;
  openRestaurants: number;
}

export interface EnrichedDish extends MenuItem {
  estimatedTotalInr: number;
  etaMin: number;
  safety: SafetyAudit;
  kitchenAllergenNote?: string;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
  isError?: boolean;
  latencyMs?: number;
  safety?: "SAFE" | "BLOCKED" | "WARN" | "INFO";
  status: "running" | "done";
}

export interface RecommendedDish {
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

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCallRecord[];
  recommendedDish?: RecommendedDish | null;
  streaming?: boolean;
  notice?: string;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}
