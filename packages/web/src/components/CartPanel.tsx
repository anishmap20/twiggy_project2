import {
  Clock,
  Flame,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import type { CartView, UserProfile } from "../types";

interface CartPanelProps {
  cart: CartView | null;
  user: UserProfile | null;
  busy?: boolean;
  onUpdateQty: (itemId: string, qty: number) => void;
  onClear: () => void;
  onConfirmOrder: () => void;
  onAskGenie?: () => void;
}

export function CartPanel({
  cart,
  user,
  busy,
  onUpdateQty,
  onClear,
  onConfirmOrder,
  onAskGenie,
}: CartPanelProps) {
  const isEmpty = !cart || cart.items.length === 0;
  const freeLeft = cart
    ? Math.max(0, cart.pricing.freeDeliveryThresholdInr - cart.pricing.subtotalInr)
    : 249;

  return (
    <aside className="flex flex-col h-full rounded-3xl border border-white/10 bg-[#232320] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-[#ff7a00]/15 border border-[#ff7a00]/30 flex items-center justify-center">
            <ShoppingBag className="h-4 w-4 text-[#ff7a00]" />
          </div>
          <div>
            <h3 className="font-display font-bold text-[15px] text-white leading-tight">
              Live Cart
            </h3>
            <p className="text-[11px] text-[#9b9890]">
              {isEmpty
                ? "Synced with Twiggy MCP"
                : `${cart.restaurantName} · ${cart.itemCount} item${cart.itemCount > 1 ? "s" : ""}`}
            </p>
          </div>
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={onClear}
            disabled={busy}
            className="text-[#9b9890] hover:text-red-400 transition-colors p-1.5 rounded-lg hover:bg-white/5 cursor-pointer"
            title="Clear cart"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Safety shield summary */}
      {user && (
        <div className="mx-4 mt-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-[11.5px] leading-snug text-emerald-100/90">
            <span className="font-semibold text-emerald-300 capitalize">
              {user.diet.replace("_", " ")}
            </span>
            {user.allergies.length > 0 ? (
              <>
                {" "}· Hard-blocking{" "}
                <span className="font-semibold text-white">
                  {user.allergies.map((a) => a.replace("_", " ")).join(", ")}
                </span>
              </>
            ) : (
              " · No saved allergen blocks"
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {isEmpty ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4">
            <div className="h-14 w-14 rounded-full bg-white/5 flex items-center justify-center mb-3">
              <ShoppingBag className="h-6 w-6 text-[#78756e]" />
            </div>
            <p className="text-[14px] font-medium text-[#d7d4cc]">Your cart is empty</p>
            <p className="text-[12px] text-[#8d8a82] mt-1 max-w-[220px]">
              Ask Genie to find something spicy under ₹300 and it will appear here instantly.
            </p>
            {onAskGenie && (
              <button
                type="button"
                onClick={onAskGenie}
                className="mt-4 rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] text-black font-semibold text-[12px] px-4 py-2 transition-colors cursor-pointer"
              >
                Try sample prompt
              </button>
            )}
          </div>
        ) : (
          <>
            {cart.etaMin && (
              <div className="flex items-center justify-between text-[12px] rounded-xl bg-black/25 px-3 py-2 border border-white/6">
                <span className="inline-flex items-center gap-1.5 text-[#c8c5bd]">
                  <Clock className="h-3.5 w-3.5 text-[#ff7a00]" />
                  Estimated arrival
                </span>
                <span className="font-semibold text-white">{cart.etaMin} mins</span>
              </div>
            )}

            {cart.safety.status === "WARN" && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-500/15 border border-amber-500/30 p-2.5 text-[11.5px] text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{cart.safety.violations[0]?.message}</span>
              </div>
            )}

            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#1a1a18] border border-white/8 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-12 w-12 rounded-xl object-cover shrink-0 border border-white/10"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-sm border ${
                            item.isVeg
                              ? "border-emerald-400 bg-emerald-500/20"
                              : "border-red-400 bg-red-500/20"
                          }`}
                          title={item.isVeg ? "Vegetarian" : "Non-Vegetarian"}
                        />
                        <h4 className="text-[13px] font-semibold text-white truncate">
                          {item.name}
                        </h4>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-[#9b9890]">
                        <span className="inline-flex items-center gap-0.5 text-[#ff9433] capitalize">
                          <Flame className="h-3 w-3" />
                          {item.spiceLevel.replace("_", " ")}
                        </span>
                        <span>·</span>
                        <span className="text-emerald-400">
                          {item.allergens.length === 0
                            ? "Allergen-free"
                            : `Contains: ${item.allergens.join(", ")}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {item.specialInstructions && (
                    <p className="text-[11px] italic text-[#b5b2aa] bg-white/[0.04] rounded-lg px-2.5 py-1.5">
                      “{item.specialInstructions}”
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-0.5">
                    <span className="font-semibold text-[13.5px] text-white">
                      ₹{item.lineTotalInr}
                    </span>
                    <div className="inline-flex items-center rounded-full border border-white/15 bg-black/30">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                        className="h-7 w-7 flex items-center justify-center hover:text-[#ff7a00] transition-colors cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-[12px] font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                        className="h-7 w-7 flex items-center justify-center hover:text-[#ff7a00] transition-colors cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Free delivery meter */}
            <div className="rounded-xl bg-black/20 p-2.5 border border-white/6">
              <div className="flex justify-between text-[11px] mb-1.5">
                <span className="text-[#b5b2aa]">
                  {freeLeft === 0
                    ? "Free delivery unlocked!"
                    : `Add ₹${freeLeft} more for free delivery`}
                </span>
                <span className="text-[#ff7a00] font-semibold">
                  ₹{cart.pricing.subtotalInr}/₹{cart.pricing.freeDeliveryThresholdInr}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#ff7a00] rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, (cart.pricing.subtotalInr / cart.pricing.freeDeliveryThresholdInr) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Totals & CTA */}
      {!isEmpty && (
        <div className="border-t border-white/10 bg-[#1a1a18] p-4 space-y-3">
          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between text-[#a9a69d]">
              <span>Subtotal</span>
              <span>₹{cart.pricing.subtotalInr}</span>
            </div>
            <div className="flex justify-between text-[#a9a69d]">
              <span>Packaging</span>
              <span>₹{cart.pricing.packagingFeeInr}</span>
            </div>
            <div className="flex justify-between text-[#a9a69d]">
              <span>Delivery fee</span>
              <span className={cart.pricing.deliveryFeeInr === 0 ? "text-emerald-400 font-medium" : ""}>
                {cart.pricing.deliveryFeeInr === 0 ? "FREE" : `₹${cart.pricing.deliveryFeeInr}`}
              </span>
            </div>
            <div className="flex justify-between text-[#a9a69d]">
              <span>GST (5%)</span>
              <span>₹{cart.pricing.gstInr}</span>
            </div>
            <div className="flex justify-between text-[15px] font-bold text-white pt-2 border-t border-white/10">
              <span>Total payable</span>
              <span className="text-[#ff7a00]">₹{cart.pricing.totalInr}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={busy || !cart.safety.safe}
            onClick={onConfirmOrder}
            className="w-full rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] disabled:opacity-40 text-black font-display font-bold text-[13.5px] py-3 transition-all cursor-pointer shadow-[0_8px_24px_rgba(255,122,0,0.28)]"
          >
            {busy ? "Processing..." : `Confirm & Place Order · ₹${cart.pricing.totalInr}`}
          </button>
          <p className="text-[10.5px] text-center text-[#8d8a82]">
            Explicit human confirmation required · Protected by idempotency key
          </p>
        </div>
      )}
    </aside>
  );
}
