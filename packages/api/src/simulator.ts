import { EventEmitter } from "node:events";
import { getDb } from "./db.js";
import type { Order, OrderStatus, OrderTimelineEvent } from "@twiggy/shared";

const FLOW: Array<{ status: OrderStatus; note: string; delayMs: number }> = [
  { status: "CONFIRMED", note: "Restaurant accepted your order & verified allergen note.", delayMs: 5000 },
  { status: "PREPARING", note: "Chef is preparing your dish on a verified clean station.", delayMs: 12000 },
  { status: "PICKED_UP", note: "Delivery partner picked up your sealed hot bag.", delayMs: 22000 },
  { status: "OUT_FOR_DELIVERY", note: "Partner is 5 mins away from your doorstep.", delayMs: 32000 },
  { status: "DELIVERED", note: "Order delivered hot & safe! Enjoy your meal.", delayMs: 42000 },
];

const RIDERS = [
  { name: "Karthik M.", phone: "+91 98450 11234" },
  { name: "Salman Khan", phone: "+91 98201 44567" },
  { name: "Vikram Patel", phone: "+91 98111 77890" },
  { name: "Deepak Kumar", phone: "+91 99002 33456" },
];

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

const activeTimers = new Map<string, NodeJS.Timeout[]>();

export function clearOrderTimers(orderId: string): void {
  const timers = activeTimers.get(orderId);
  if (timers) {
    for (const t of timers) clearTimeout(t);
    activeTimers.delete(orderId);
  }
}

export function pickRider() {
  return RIDERS[Math.floor(Math.random() * RIDERS.length)];
}

export function scheduleOrderSimulation(orderId: string): void {
  clearOrderTimers(orderId);
  const timers: NodeJS.Timeout[] = [];
  for (const step of FLOW) {
    const timer = setTimeout(() => {
      try {
        transitionOrderStatus(orderId, step.status, step.note);
      } catch {
        // Order may have been cancelled or deleted
      }
    }, step.delayMs);
    timer.unref?.();
    timers.push(timer);
  }
  activeTimers.set(orderId, timers);
}

export function transitionOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  note: string
): Order | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  const current = String(row.status) as OrderStatus;
  if (current === "CANCELLED" || current === "DELIVERED") {
    clearOrderTimers(orderId);
    return mapOrderRow(row);
  }

  const timeline = JSON.parse(String(row.timeline_json)) as OrderTimelineEvent[];
  const now = new Date().toISOString();
  if (!timeline.some((e) => e.status === nextStatus)) {
    timeline.push({ status: nextStatus, timestamp: now, note });
  }

  let riderName = row.rider_name ? String(row.rider_name) : null;
  let riderPhone = row.rider_phone ? String(row.rider_phone) : null;
  if (nextStatus === "PICKED_UP" && !riderName) {
    const rider = pickRider();
    riderName = rider.name;
    riderPhone = rider.phone;
  }

  let etaMin = Number(row.eta_min);
  if (nextStatus === "CONFIRMED") etaMin = Math.max(10, etaMin - 2);
  if (nextStatus === "PREPARING") etaMin = Math.max(8, etaMin - 4);
  if (nextStatus === "PICKED_UP") etaMin = Math.max(5, Math.round(etaMin * 0.6));
  if (nextStatus === "OUT_FOR_DELIVERY") etaMin = 4;
  if (nextStatus === "DELIVERED") etaMin = 0;

  db.prepare(
    `UPDATE orders
     SET status = ?, timeline_json = ?, rider_name = ?, rider_phone = ?, eta_min = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextStatus, JSON.stringify(timeline), riderName, riderPhone, etaMin, now, orderId);

  if (nextStatus === "DELIVERED" || nextStatus === "CANCELLED") {
    clearOrderTimers(orderId);
  }

  const updatedRow = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as Record<
    string,
    unknown
  >;
  const order = mapOrderRow(updatedRow);
  orderEvents.emit(`order:${orderId}`, order);
  orderEvents.emit(`user:${order.userId}`, order);
  return order;
}

export function advanceOrderToNextStatus(orderId: string): Order | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  const current = String(row.status) as OrderStatus;
  if (current === "CANCELLED" || current === "DELIVERED") {
    return mapOrderRow(row);
  }

  const orderSeq: OrderStatus[] = [
    "PLACED",
    "CONFIRMED",
    "PREPARING",
    "PICKED_UP",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  const idx = orderSeq.indexOf(current);
  const nextStatus = orderSeq[Math.min(idx + 1, orderSeq.length - 1)];
  const stepMeta = FLOW.find((f) => f.status === nextStatus);
  return transitionOrderStatus(orderId, nextStatus, stepMeta?.note ?? `Moved to ${nextStatus}`);
}

export function mapOrderRow(row: Record<string, unknown>): Order {
  return {
    id: String(row.id),
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
    userId: String(row.user_id),
    restaurantId: String(row.restaurant_id),
    restaurantName: String(row.restaurant_name),
    restaurantCity: String(row.restaurant_city) as Order["restaurantCity"],
    address: JSON.parse(String(row.address_json)),
    status: String(row.status) as OrderStatus,
    items: JSON.parse(String(row.items_json)),
    pricing: JSON.parse(String(row.pricing_json)),
    etaMin: Number(row.eta_min),
    riderName: row.rider_name ? String(row.rider_name) : null,
    riderPhone: row.rider_phone ? String(row.rider_phone) : null,
    safetyAttestation: JSON.parse(String(row.safety_attestation_json)),
    timeline: JSON.parse(String(row.timeline_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
