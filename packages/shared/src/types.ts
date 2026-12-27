import { z } from "zod";

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi NCR",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type City = (typeof CITIES)[number];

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

export type Allergen = (typeof ALLERGENS)[number];

export const DIETS = ["vegetarian", "vegan", "jain", "eggetarian", "non_veg"] as const;
export type Diet = (typeof DIETS)[number];

export const SPICE_LEVELS = ["mild", "medium", "spicy", "extra_spicy"] as const;
export type SpiceLevel = (typeof SPICE_LEVELS)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "CONFIRMED",
  "PREPARING",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const SPICE_RANK: Record<SpiceLevel, number> = {
  mild: 1,
  medium: 2,
  spicy: 3,
  extra_spicy: 4,
};

export interface UserAddress {
  id: string;
  label: string;
  line1: string;
  area: string;
  city: City;
  pincode: string;
  isDefault: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  city: City;
  diet: Diet;
  allergies: Allergen[];
  avoidTraces: boolean;
  preferredSpice: SpiceLevel;
  defaultBudgetInr?: number;
  addresses: UserAddress[];
  createdAt: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: City;
  area: string;
  cuisines: string[];
  rating: number;
  ratingCount: number;
  deliveryTimeMin: number;
  deliveryFeeInr: number;
  packagingFeeInr: number;
  isPureVeg: boolean;
  isOpen: boolean;
  priceForTwoInr: number;
  imageUrl: string;
  tagline: string;
  kitchenAllergenNote: string;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  restaurantCity?: City;
  restaurantArea?: string;
  restaurantRating?: number;
  restaurantIsOpen?: boolean;
  restaurantDeliveryTimeMin?: number;
  restaurantDeliveryFeeInr?: number;
  restaurantPackagingFeeInr?: number;
  name: string;
  description: string;
  category: string;
  priceInr: number;
  prepTimeMin: number;
  isVeg: boolean;
  isVegan: boolean;
  isJain: boolean;
  containsEgg: boolean;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
  mayContainTraces: Allergen[];
  ingredients: string[];
  calories: number;
  proteinGrams: number;
  inStock: boolean;
  rating: number;
  isBestseller: boolean;
  imageUrl: string;
}

export interface SafetyViolation {
  code:
    | "DIET_MISMATCH"
    | "CONTAINS_ALLERGEN"
    | "TRACE_ALLERGEN"
    | "OUT_OF_STOCK"
    | "RESTAURANT_CLOSED"
    | "OVER_BUDGET"
    | "OVER_ETA"
    | "SPICE_TOO_LOW";
  severity: "block" | "warn";
  message: string;
  detail?: string;
}

export interface SafetyAudit {
  safe: boolean;
  status: "SAFE" | "WARN" | "BLOCKED";
  violations: SafetyViolation[];
  checksPassed: string[];
}

export interface CartItem {
  id: string;
  menuItemId: string;
  restaurantId: string;
  name: string;
  priceInr: number;
  quantity: number;
  specialInstructions: string;
  isVeg: boolean;
  isVegan: boolean;
  isJain: boolean;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
  mayContainTraces: Allergen[];
  lineTotalInr: number;
  imageUrl: string;
  safety: SafetyAudit;
}

export interface PriceBreakdown {
  subtotalInr: number;
  packagingFeeInr: number;
  deliveryFeeInr: number;
  gstInr: number;
  discountInr: number;
  totalInr: number;
  freeDeliveryThresholdInr: number;
}

export interface CartView {
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantCity: City | null;
  restaurantArea: string | null;
  etaMin: number | null;
  items: CartItem[];
  itemCount: number;
  pricing: PriceBreakdown;
  safety: SafetyAudit;
  updatedAt: string;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  priceInr: number;
  quantity: number;
  specialInstructions: string;
  isVeg: boolean;
  spiceLevel: SpiceLevel;
  allergens: Allergen[];
}

export interface Order {
  id: string;
  idempotencyKey: string | null;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: City;
  address: UserAddress;
  status: OrderStatus;
  items: OrderItem[];
  pricing: PriceBreakdown;
  etaMin: number;
  riderName: string | null;
  riderPhone: string | null;
  safetyAttestation: {
    diet: Diet;
    excludedAllergens: Allergen[];
    verifiedAt: string;
    allChecksPassed: boolean;
    warningsAccepted: string[];
  };
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export const AllergenSchema = z.enum(ALLERGENS);
export const DietSchema = z.enum(DIETS);
export const SpiceLevelSchema = z.enum(SPICE_LEVELS);
export const CitySchema = z.enum(CITIES);

export const DietaryConstraintsSchema = z.object({
  diet: DietSchema.optional(),
  excludeAllergens: z.array(AllergenSchema).optional(),
  avoidTraces: z.boolean().optional(),
  minSpiceLevel: SpiceLevelSchema.optional(),
  maxPriceInr: z.number().positive().optional(),
  maxTotalInr: z.number().positive().optional(),
  maxEtaMin: z.number().positive().optional(),
});

export type DietaryConstraints = z.infer<typeof DietaryConstraintsSchema>;
