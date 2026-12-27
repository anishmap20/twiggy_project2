import { useEffect } from "react";
import {
  CheckCircle2,
  Clock,
  FastForward,
  MapPin,
  Package,
  Phone,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { Order } from "../types";

const STEPS = [
  "PLACED",
  "CONFIRMED",
  "PREPARING",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

interface OrdersViewProps {
  orders: Order[];
  token: string;
  onOrdersChange: (orders: Order[]) => void;
  onAdvance: (orderId: string) => Promise<void>;
  onCancel: (orderId: string) => Promise<void>;
  onGoChat: () => void;
}

export function OrdersView({
  orders,
  token,
  onOrdersChange,
  onAdvance,
  onCancel,
  onGoChat,
}: OrdersViewProps) {
  // Connect SSE for active orders so status advances visibly in real time!
  const activeId = orders.find((o) => !["DELIVERED", "CANCELLED"].includes(o.status))?.id;

  useEffect(() => {
    if (!activeId) return;
    const es = new EventSource(
      `/api/orders/${encodeURIComponent(activeId)}/stream?token=${encodeURIComponent(token)}`
    );
    es.addEventListener("order", (e) => {
      try {
        const updated = JSON.parse((e as MessageEvent).data) as Order;
        onOrdersChange(orders.map((o) => (o.id === updated.id ? updated : o)));
      } catch {
        // ignore parse error
      }
    });
    return () => es.close();
  }, [activeId, token]);

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-[32px] text-white leading-tight">
          Live <span className="text-[#ff7a00]">Orders</span> & Simulator
        </h1>
        <p className="text-[13.5px] text-[#9b9890] mt-1">
          Orders auto-progress via Twiggy’s real-time SSE simulator. You can also fast-forward any active order step.
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#232320] p-12 text-center space-y-3">
          <div className="h-14 w-14 rounded-2xl bg-white/5 flex items-center justify-center mx-auto">
            <Package className="h-7 w-7 text-[#8d8a82]" />
          </div>
          <h3 className="font-display font-bold text-[18px] text-white">No orders yet</h3>
          <p className="text-[13px] text-[#9b9890] max-w-sm mx-auto">
            Place your first verified safe order through Genie to watch the live delivery tracker update in real time.
          </p>
          <button
            type="button"
            onClick={onGoChat}
            className="mt-2 rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] text-black font-bold text-[13px] px-6 py-2.5 cursor-pointer"
          >
            Order with Genie
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const stepIdx = STEPS.indexOf(order.status as (typeof STEPS)[number]);
            const isActive = !["DELIVERED", "CANCELLED"].includes(order.status);
            const canCancel = ["PLACED", "CONFIRMED", "PREPARING"].includes(order.status);

            return (
              <div
                key={order.id}
                className="rounded-3xl border border-white/10 bg-[#232320] p-5 sm:p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[13px] font-semibold text-[#ff9433]">
                        {order.id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          order.status === "DELIVERED"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : order.status === "CANCELLED"
                              ? "bg-red-500/20 text-red-300"
                              : "bg-[#ff7a00]/20 text-[#ffb066]"
                        }`}
                      >
                        {order.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-[20px] text-white mt-1">
                      {order.restaurantName}
                    </h3>
                    <p className="text-[12px] text-[#9b9890] flex items-center gap-1.5 mt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-[#ff7a00]" />
                      {order.address.label}: {order.address.line1}, {order.address.area}, {order.address.city}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isActive && (
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-black/30 border border-white/10 px-3.5 py-1.5 text-[12.5px] font-semibold text-white">
                        <Clock className="h-3.5 w-3.5 text-[#ff7a00]" />
                        {order.etaMin} min ETA
                      </div>
                    )}
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => onAdvance(order.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] text-black font-bold text-[12px] px-4 py-1.5 cursor-pointer transition-colors"
                      >
                        <FastForward className="h-3.5 w-3.5" />
                        Advance Step
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => onCancel(order.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-red-500/35 text-red-300 hover:bg-red-500/15 text-[12px] px-3.5 py-1.5 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {order.status !== "CANCELLED" && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {STEPS.map((st, idx) => {
                      const done = stepIdx >= idx;
                      return (
                        <div key={st} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors duration-500 ${
                              done ? "bg-[#ff7a00]" : "bg-white/10"
                            }`}
                          />
                          <div
                            className={`text-[10px] font-semibold tracking-wide ${
                              done ? "text-white" : "text-[#7a7770]"
                            }`}
                          >
                            {st.replace(/_/g, " ")}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Items + Safety Attestation + Rider */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-white/8">
                  <div className="rounded-2xl bg-[#1a1a18] border border-white/6 p-3.5 space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-[#8d8a82] font-semibold">
                      Items & Total
                    </div>
                    {order.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between text-[12.5px] text-[#e6e4dd]">
                        <span>
                          {it.quantity}× {it.name}
                        </span>
                        <span>₹{it.priceInr * it.quantity}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-[13.5px] font-bold text-[#ff7a00] pt-1.5 border-t border-white/8">
                      <span>Paid</span>
                      <span>₹{order.pricing.totalInr}</span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/20 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Safety Attestation
                    </div>
                    <p className="text-[12.5px] text-emerald-100/90 capitalize">
                      Diet: <strong>{order.safetyAttestation.diet.replace("_", " ")}</strong>
                    </p>
                    <p className="text-[12.5px] text-emerald-100/90">
                      Excluded:{" "}
                      <strong>
                        {order.safetyAttestation.excludedAllergens.length
                          ? order.safetyAttestation.excludedAllergens.join(", ")
                          : "None"}
                      </strong>
                    </p>
                    <p className="text-[11px] text-emerald-300/80 flex items-center gap-1 pt-0.5">
                      <CheckCircle2 className="h-3 w-3" />
                      Verified at order placement
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#1a1a18] border border-white/6 p-3.5 space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wider text-[#8d8a82] font-semibold">
                      Delivery Partner
                    </div>
                    {order.riderName ? (
                      <>
                        <p className="text-[14px] font-semibold text-white">{order.riderName}</p>
                        <p className="text-[12px] text-[#9b9890] flex items-center gap-1.5">
                          <Phone className="h-3 w-3 text-[#ff7a00]" />
                          {order.riderPhone}
                        </p>
                      </>
                    ) : (
                      <p className="text-[12.5px] text-[#8d8a82]">
                        Will be assigned when kitchen marks order picked up.
                      </p>
                    )}
                  </div>
                </div>

                {/* Latest timeline note */}
                <div className="space-y-1 text-[12px] text-[#b5b2aa]">
                  {order.timeline
                    .slice()
                    .reverse()
                    .slice(0, 3)
                    .map((ev, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#ff7a00] shrink-0" />
                        <span className="font-mono text-[10.5px] text-[#8d8a82]">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                        <span className="font-semibold text-white">{ev.status}:</span>
                        <span className="truncate">{ev.note}</span>
                      </div>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
