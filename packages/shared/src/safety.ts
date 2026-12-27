import {
  Allergen,
  Diet,
  DietaryConstraints,
  MenuItem,
  SPICE_RANK,
  SafetyAudit,
  SafetyViolation,
  UserProfile,
} from "./types.js";
import { estimateOrderEta, estimateSingleItemTotal } from "./pricing.js";

/**
 * Merges a user's saved profile safety settings with any explicit per-request constraints.
 * Explicit exclusions are unioned (never weakened silently!).
 */
export function mergeSafetyConstraints(
  user: Pick<UserProfile, "diet" | "allergies" | "avoidTraces">,
  override?: DietaryConstraints
): Required<Pick<DietaryConstraints, "diet" | "excludeAllergens" | "avoidTraces">> &
  Pick<DietaryConstraints, "minSpiceLevel" | "maxPriceInr" | "maxTotalInr" | "maxEtaMin"> {
  const allergySet = new Set<Allergen>(user.allergies);
  for (const a of override?.excludeAllergens ?? []) {
    allergySet.add(a);
  }

  // Pick the stricter diet if user has one saved and override is looser or omitted
  const dietStrictness: Record<Diet, number> = {
    non_veg: 0,
    eggetarian: 1,
    vegetarian: 2,
    jain: 3,
    vegan: 3,
  };
  let diet: Diet = user.diet;
  if (override?.diet) {
    // Allow narrowing freely; if user explicitly requests vegan vs veg we take override if equal/stricter
    if (dietStrictness[override.diet] >= dietStrictness[user.diet]) {
      diet = override.diet;
    } else {
      // Keep user's saved stricter diet to prevent accidental violation unless profile updated
      diet = user.diet;
    }
  }

  return {
    diet,
    excludeAllergens: Array.from(allergySet),
    avoidTraces: override?.avoidTraces ?? user.avoidTraces,
    minSpiceLevel: override?.minSpiceLevel,
    maxPriceInr: override?.maxPriceInr,
    maxTotalInr: override?.maxTotalInr,
    maxEtaMin: override?.maxEtaMin,
  };
}

/**
 * Evaluates a menu item against dietary, allergen, cross-contamination, stock, ETA, spice, and budget rules.
 */
export function auditMenuItemSafety(
  item: MenuItem,
  constraints: ReturnType<typeof mergeSafetyConstraints>,
  options?: { restaurantIsOpen?: boolean; baseDeliveryFeeInr?: number; packagingFeeInr?: number; deliveryTimeMin?: number }
): SafetyAudit {
  const violations: SafetyViolation[] = [];
  const checksPassed: string[] = [];

  // Stock & open check
  if (!item.inStock) {
    violations.push({
      code: "OUT_OF_STOCK",
      severity: "block",
      message: `${item.name} is currently out of stock.`,
    });
  } else {
    checksPassed.push("In stock");
  }

  const isOpen = options?.restaurantIsOpen ?? item.restaurantIsOpen ?? true;
  if (!isOpen) {
    violations.push({
      code: "RESTAURANT_CLOSED",
      severity: "block",
      message: `${item.restaurantName ?? "Restaurant"} is currently closed.`,
    });
  } else {
    checksPassed.push("Restaurant open");
  }

  // Strict diet verification
  if (constraints.diet === "vegetarian") {
    if (!item.isVeg) {
      violations.push({
        code: "DIET_MISMATCH",
        severity: "block",
        message: `${item.name} is non-vegetarian.`,
        detail: item.containsEgg ? "Contains egg/meat" : "Contains meat/seafood",
      });
    } else {
      checksPassed.push("Vegetarian verified");
    }
  } else if (constraints.diet === "vegan") {
    if (!item.isVegan) {
      violations.push({
        code: "DIET_MISMATCH",
        severity: "block",
        message: `${item.name} is not vegan.`,
        detail: item.allergens.includes("dairy")
          ? "Contains dairy"
          : !item.isVeg
            ? "Non-vegetarian"
            : "Contains animal-derived ingredient",
      });
    } else {
      checksPassed.push("Vegan verified");
    }
  } else if (constraints.diet === "jain") {
    if (!item.isJain) {
      violations.push({
        code: "DIET_MISMATCH",
        severity: "block",
        message: `${item.name} is not Jain-compliant (may contain onion/garlic/root veg or non-veg).`,
      });
    } else {
      checksPassed.push("Jain verified");
    }
  } else if (constraints.diet === "eggetarian") {
    if (!item.isVeg && !item.containsEgg) {
      violations.push({
        code: "DIET_MISMATCH",
        severity: "block",
        message: `${item.name} contains meat or seafood (not eggetarian).`,
      });
    } else {
      checksPassed.push("Eggetarian verified");
    }
  }

  // Direct allergen check (HARD BLOCK)
  const hitAllergens = item.allergens.filter((a) => constraints.excludeAllergens.includes(a));
  if (hitAllergens.length > 0) {
    violations.push({
      code: "CONTAINS_ALLERGEN",
      severity: "block",
      message: `ALLERGEN BLOCK: ${item.name} contains ${hitAllergens.join(", ")}.`,
      detail: `Ingredients: ${item.ingredients.join(", ")}`,
    });
  } else if (constraints.excludeAllergens.length > 0) {
    checksPassed.push(`Free of ${constraints.excludeAllergens.join(", ")}`);
  }

  // Cross-contamination trace check
  const traceAllergens = item.mayContainTraces.filter((a) =>
    constraints.excludeAllergens.includes(a)
  );
  if (traceAllergens.length > 0) {
    violations.push({
      code: "TRACE_ALLERGEN",
      severity: constraints.avoidTraces ? "block" : "warn",
      message: `TRACE WARNING: ${item.name} may contain traces of ${traceAllergens.join(", ")} (shared kitchen/oil).`,
      detail: "Verify cross-contamination safety before ordering.",
    });
  } else if (constraints.excludeAllergens.length > 0) {
    checksPassed.push(`No cross-contamination traces of ${constraints.excludeAllergens.join(", ")}`);
  }

  // Spice check
  if (constraints.minSpiceLevel) {
    if (SPICE_RANK[item.spiceLevel] < SPICE_RANK[constraints.minSpiceLevel]) {
      violations.push({
        code: "SPICE_TOO_LOW",
        severity: "warn",
        message: `${item.name} is ${item.spiceLevel} (below requested ${constraints.minSpiceLevel}).`,
      });
    } else {
      checksPassed.push(`Spice level: ${item.spiceLevel}`);
    }
  }

  // Price check
  if (constraints.maxPriceInr !== undefined) {
    if (item.priceInr > constraints.maxPriceInr) {
      violations.push({
        code: "OVER_BUDGET",
        severity: "block",
        message: `${item.name} costs ₹${item.priceInr}, exceeding item budget ₹${constraints.maxPriceInr}.`,
      });
    } else {
      checksPassed.push(`Price ₹${item.priceInr} ≤ ₹${constraints.maxPriceInr}`);
    }
  }

  if (constraints.maxTotalInr !== undefined) {
    const estTotal = estimateSingleItemTotal(
      item.priceInr,
      options?.baseDeliveryFeeInr ?? item.restaurantDeliveryFeeInr ?? 29,
      options?.packagingFeeInr ?? item.restaurantPackagingFeeInr ?? 15
    );
    if (estTotal > constraints.maxTotalInr) {
      violations.push({
        code: "OVER_BUDGET",
        severity: "block",
        message: `Estimated total ₹${estTotal} (with GST & delivery) exceeds ₹${constraints.maxTotalInr}.`,
      });
    } else {
      checksPassed.push(`Est. total ₹${estTotal} ≤ ₹${constraints.maxTotalInr}`);
    }
  }

  // ETA check
  if (constraints.maxEtaMin !== undefined) {
    const baseDelivery = options?.deliveryTimeMin ?? item.restaurantDeliveryTimeMin ?? 28;
    const eta = estimateOrderEta(baseDelivery, item.prepTimeMin);
    if (eta > constraints.maxEtaMin) {
      violations.push({
        code: "OVER_ETA",
        severity: "block",
        message: `Estimated ETA ${eta} min exceeds ${constraints.maxEtaMin} min.`,
      });
    } else {
      checksPassed.push(`ETA ${eta} min ≤ ${constraints.maxEtaMin} min`);
    }
  }

  const hasBlock = violations.some((v) => v.severity === "block");
  const hasWarn = violations.some((v) => v.severity === "warn");

  return {
    safe: !hasBlock,
    status: hasBlock ? "BLOCKED" : hasWarn ? "WARN" : "SAFE",
    violations,
    checksPassed,
  };
}
