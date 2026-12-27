import { useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import type { CartView, UserProfile } from "../types";

export type PaymentMethod = "upi" | "card" | "cod";

interface PaymentModalProps {
  open: boolean;
  cart: CartView | null;
  user: UserProfile | null;
  onClose: () => void;
  onPay: (method: PaymentMethod) => Promise<void>;
}

export function PaymentModal({ open, cart, user, onClose, onPay }: PaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const defaultHandle = user ? `${user.name.split(" ")[0].toLowerCase()}@okaxis` : "twiggy@okaxis";
  const [upiId, setUpiId] = useState(defaultHandle);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !cart || cart.items.length === 0) return null;

  const handlePay = async () => {
    setProcessing(true);
    setError(null);
    try {
      // Brief realistic payment authorization beat
      await new Promise((r) => setTimeout(r, 900));
      await onPay(method);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed. Please try again.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#20201d] shadow-[0_30px_90px_rgba(0,0,0,0.8)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#191917]">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#ff7a00]/15 border border-[#ff7a00]/35 flex items-center justify-center">
              <Lock className="h-4 w-4 text-[#ff7a00]" />
            </div>
            <div>
              <h2 className="font-display font-bold text-[17px] text-white leading-tight">
                Secure Payment
              </h2>
              <p className="text-[11px] text-[#9b9890]">
                Twiggy Demo Checkout · {cart.restaurantName}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={onClose}
            className="text-[#9b9890] hover:text-white p-1.5 rounded-lg hover:bg-white/5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Safety Verified Banner */}
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 flex items-start gap-2.5">
            <ShieldCheck className="h-4.5 w-4.5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-[12px] text-emerald-100/90 leading-snug">
              <span className="font-semibold text-emerald-300">All safety checks passed</span>
              {user ? (
                <>
                  {" "}for <strong>{user.name}</strong> ({user.diet.replace("_", " ")}
                  {user.allergies.length > 0 ? `, zero ${user.allergies.join(", ")}` : ""}).
                </>
              ) : null}
              <div className="text-[11px] text-emerald-300/80 mt-0.5">
                {cart.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} · ETA {cart.etaMin} mins
              </div>
            </div>
          </div>

          {/* Payment Methods */}
          <div className="space-y-2.5">
            <label className="text-[11px] uppercase tracking-wider font-semibold text-[#9b9890]">
              Choose Payment Method
            </label>

            <button
              type="button"
              onClick={() => setMethod("upi")}
              className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                method === "upi"
                  ? "border-[#ff7a00] bg-[#ff7a00]/12"
                  : "border-white/10 bg-[#181816] hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-3">
                <Smartphone className="h-5 w-5 text-[#ff7a00]" />
                <div>
                  <div className="text-[13.5px] font-semibold text-white">UPI (Instant)</div>
                  <div className="text-[11px] text-[#9b9890]">GPay, PhonePe, Paytm, BHIM</div>
                </div>
              </div>
              {method === "upi" && <CheckCircle2 className="h-4.5 w-4.5 text-[#ff7a00]" />}
            </button>

            {method === "upi" && (
              <div className="pl-2 pr-1">
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okaxis"
                  className="w-full rounded-xl bg-[#151513] border border-white/12 focus:border-[#ff7a00] px-3.5 py-2 text-[13px] font-mono text-white outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setMethod("card")}
              className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                method === "card"
                  ? "border-[#ff7a00] bg-[#ff7a00]/12"
                  : "border-white/10 bg-[#181816] hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-3">
                <CreditCard className="h-5 w-5 text-[#ff7a00]" />
                <div>
                  <div className="text-[13.5px] font-semibold text-white">Credit / Debit Card</div>
                  <div className="text-[11px] text-[#9b9890]">Visa •••• 4242 (Demo)</div>
                </div>
              </div>
              {method === "card" && <CheckCircle2 className="h-4.5 w-4.5 text-[#ff7a00]" />}
            </button>

            <button
              type="button"
              onClick={() => setMethod("cod")}
              className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                method === "cod"
                  ? "border-[#ff7a00] bg-[#ff7a00]/12"
                  : "border-white/10 bg-[#181816] hover:border-white/25"
              }`}
            >
              <div className="flex items-center gap-3">
                <Wallet className="h-5 w-5 text-[#ff7a00]" />
                <div>
                  <div className="text-[13.5px] font-semibold text-white">Cash on Delivery</div>
                  <div className="text-[11px] text-[#9b9890]">Pay at doorstep after arrival</div>
                </div>
              </div>
              {method === "cod" && <CheckCircle2 className="h-4.5 w-4.5 text-[#ff7a00]" />}
            </button>
          </div>

          {/* Itemized Bill */}
          <div className="rounded-2xl bg-[#181816] border border-white/8 p-4 space-y-1.5 text-[12.5px]">
            <div className="flex justify-between text-[#a6a39a]">
              <span>Items subtotal</span>
              <span>₹{cart.pricing.subtotalInr}</span>
            </div>
            <div className="flex justify-between text-[#a6a39a]">
              <span>Packaging fee</span>
              <span>₹{cart.pricing.packagingFeeInr}</span>
            </div>
            <div className="flex justify-between text-[#a6a39a]">
              <span>Delivery fee</span>
              <span className={cart.pricing.deliveryFeeInr === 0 ? "text-emerald-400" : ""}>
                {cart.pricing.deliveryFeeInr === 0 ? "FREE" : `₹${cart.pricing.deliveryFeeInr}`}
              </span>
            </div>
            <div className="flex justify-between text-[#a6a39a]">
              <span>GST (5%)</span>
              <span>₹{cart.pricing.gstInr}</span>
            </div>
            <div className="flex justify-between text-[15.5px] font-bold text-white pt-2 border-t border-white/10">
              <span>Total payable</span>
              <span className="text-[#ff7a00]">₹{cart.pricing.totalInr}</span>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/35 bg-red-500/15 px-3.5 py-2.5 text-[12px] text-red-200">
              {error}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-6 py-4 border-t border-white/10 bg-[#191917] space-y-2">
          <button
            type="button"
            disabled={processing}
            onClick={handlePay}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] disabled:opacity-60 text-black font-display font-bold text-[14.5px] py-3.5 transition-all cursor-pointer shadow-[0_10px_28px_rgba(255,122,0,0.32)]"
          >
            {processing ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                Authorizing payment & placing order...
              </>
            ) : method === "cod" ? (
              `Place COD Order · ₹${cart.pricing.totalInr}`
            ) : (
              `Pay ₹${cart.pricing.totalInr} via ${method === "upi" ? "UPI" : "Card"}`
            )}
          </button>
          <p className="text-[10.5px] text-center text-[#8d8a82]">
            Protected by Twiggy MCP idempotency key · Demo mode (no real money charged)
          </p>
        </div>
      </div>
    </div>
  );
}
