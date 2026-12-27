import { PriceBreakdown } from "./types.js";

export const FREE_DELIVERY_THRESHOLD_INR = 249;
export const GST_RATE = 0.05;

export function calculatePriceBreakdown(
  subtotalInr: number,
  baseDeliveryFeeInr: number,
  packagingFeeInr: number
): PriceBreakdown {
  if (subtotalInr <= 0) {
    return {
      subtotalInr: 0,
      packagingFeeInr: 0,
      deliveryFeeInr: 0,
      gstInr: 0,
      discountInr: 0,
      totalInr: 0,
      freeDeliveryThresholdInr: FREE_DELIVERY_THRESHOLD_INR,
    };
  }

  const deliveryFeeInr = subtotalInr >= FREE_DELIVERY_THRESHOLD_INR ? 0 : baseDeliveryFeeInr;
  const gstInr = Math.round((subtotalInr + packagingFeeInr) * GST_RATE);
  const discountInr = 0;
  const totalInr = subtotalInr + packagingFeeInr + deliveryFeeInr + gstInr - discountInr;

  return {
    subtotalInr,
    packagingFeeInr,
    deliveryFeeInr,
    gstInr,
    discountInr,
    totalInr,
    freeDeliveryThresholdInr: FREE_DELIVERY_THRESHOLD_INR,
  };
}

export function estimateSingleItemTotal(
  priceInr: number,
  baseDeliveryFeeInr: number,
  packagingFeeInr: number
): number {
  return calculatePriceBreakdown(priceInr, baseDeliveryFeeInr, packagingFeeInr).totalInr;
}

export function estimateOrderEta(deliveryTimeMin: number, maxPrepTimeMin: number): number {
  // Delivery time already factors typical prep; add buffer only if prep exceeds baseline
  const extraPrep = Math.max(0, maxPrepTimeMin - 12);
  return deliveryTimeMin + Math.round(extraPrep * 0.4);
}
