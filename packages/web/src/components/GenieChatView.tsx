import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  User,
} from "lucide-react";
import type { CartView, ChatTurn, RecommendedDish, ToolCallRecord, UserProfile } from "../types";
import { MarkdownLite } from "./MarkdownLite";
import { ToolCallCard } from "./ToolCallCard";
import { CartPanel } from "./CartPanel";

interface GenieChatViewProps {
  turns: ChatTurn[];
  isStreaming: boolean;
  provider: string;
  cart: CartView | null;
  user: UserProfile | null;
  cartBusy: boolean;
  pendingDish: RecommendedDish | null;
  onSend: (text: string) => void;
  onUpdateCartQty: (itemId: string, qty: number) => void;
  onClearCart: () => void;
  onConfirmOrder: () => void;
  onResetChat: () => void;
}

const QUICK_CHIPS = [
  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian",
  "Yes",
  "Try adding Andhra Spicy Paneer with Peanut Chutney",
  "Track my order",
];

function RecommendedDishCard({
  dish,
  isActive,
  disabled,
  onAccept,
  onReject,
}: {
  dish: RecommendedDish;
  isActive: boolean;
  disabled: boolean;
  onAccept: () => void;
  onReject: () => void;
}) {
  return (
    <div className="rounded-3xl border border-[#ff7a00]/35 bg-[#1b1b18] overflow-hidden shadow-[0_14px_38px_rgba(0,0,0,0.45)] max-w-xl">
      <div className="flex flex-col sm:flex-row">
        {/* Dish photo */}
        <div className="relative sm:w-44 h-40 sm:h-auto shrink-0 bg-black overflow-hidden">
          <img
            src={dish.imageUrl || "/images/hero-spicy.jpg"}
            alt={dish.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-extrabold text-black shadow">
            <ShieldCheck className="h-3 w-3" />
            SAFE MATCH
          </div>
        </div>

        {/* Dish details */}
        <div className="flex-1 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-sm border shrink-0 ${
                    dish.isVeg !== false
                      ? "border-emerald-400 bg-emerald-500/25"
                      : "border-red-400 bg-red-500/25"
                  }`}
                />
                <h4 className="font-display font-bold text-[15.5px] text-white leading-snug">
                  {dish.name}
                </h4>
              </div>
              {dish.restaurantRating && (
                <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-white shrink-0">
                  <Star className="h-3 w-3 fill-[#ff7a00] text-[#ff7a00]" />
                  {dish.restaurantRating}
                </span>
              )}
            </div>

            <p className="text-[12px] text-[#a6a39a]">
              {dish.restaurantName}
              {dish.restaurantArea ? ` · ${dish.restaurantArea}` : ""}
            </p>

            {dish.description && (
              <p className="text-[12px] leading-relaxed text-[#929088] line-clamp-2">
                {dish.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ff7a00]/15 text-[#ffb066] px-2.5 py-0.5 font-medium capitalize">
                <Flame className="h-3 w-3" />
                {dish.spiceLevel.replace("_", " ")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/8 text-[#e0ddd5] px-2.5 py-0.5 font-medium">
                <Clock className="h-3 w-3 text-[#ff7a00]" />
                {dish.etaMin} mins
              </span>
              {dish.isVegan && (
                <span className="rounded-full bg-emerald-500/15 text-emerald-300 px-2.5 py-0.5 font-medium">
                  Vegan
                </span>
              )}
            </div>
          </div>

          {/* Price + Action row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/8">
            <div>
              <span className="font-display font-extrabold text-[18px] text-white">
                ₹{dish.estimatedTotalInr}
              </span>
              <span className="text-[11px] text-[#8d8a82] ml-1.5">
                total (₹{dish.priceInr} + GST/fees)
              </span>
            </div>

            {isActive && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onReject}
                  className="rounded-full border border-white/15 hover:border-white/35 px-3 py-1.5 text-[11.5px] font-medium text-[#d5d2ca] transition-colors cursor-pointer disabled:opacity-40"
                >
                  Other option
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onAccept}
                  className="rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] text-black font-display font-bold text-[12px] px-4 py-1.5 transition-all cursor-pointer shadow-[0_6px_18px_rgba(255,122,0,0.3)] disabled:opacity-40"
                >
                  Yes, Add & Pay
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function CollapsibleToolSummary({ calls }: { calls: ToolCallRecord[] }) {
  const [open, setOpen] = useState(false);
  const blockedCount = calls.filter((c) => c.safety === "BLOCKED").length;
  const running = calls.some((c) => c.status === "running");

  return (
    <div className="pt-0.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
          blockedCount > 0
            ? "border-red-500/35 bg-red-500/10 text-red-200 hover:bg-red-500/15"
            : "border-white/10 bg-white/[0.03] text-[#9b9890] hover:text-white hover:border-white/20"
        }`}
      >
        {open ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
        {running ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin text-[#ff7a00]" />
            Checking safety & menu...
          </>
        ) : blockedCount > 0 ? (
          <>
            <ShieldAlert className="h-3 w-3 text-red-400" />
            {blockedCount} unsafe item blocked · {calls.length} MCP checks
          </>
        ) : (
          <>
            <ShieldCheck className="h-3 w-3 text-emerald-400" />
            {calls.length} safety check{calls.length > 1 ? "s" : ""} verified · View MCP details
          </>
        )}
      </button>

      {open && (
        <div className="mt-2 space-y-1.5 max-w-xl">
          {calls.map((tc) => (
            <ToolCallCard key={tc.id} call={tc} />
          ))}
        </div>
      )}
    </div>
  );
}

export function GenieChatView({
  turns,
  isStreaming,
  provider,
  cart,
  user,
  cartBusy,
  pendingDish,
  onSend,
  onUpdateCartQty,
  onClearCart,
  onConfirmOrder,
  onResetChat,
}: GenieChatViewProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isStreaming]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    onSend(trimmed);
  };

  const providerLabel: Record<string, string> = {
    local: "Genie Smart Agent",
    gemini: "Gemini AI",
    openai: "OpenAI",
    anthropic: "Claude AI",
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-4 h-[calc(100vh-76px)]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full">
        {/* Clean Simple Chat */}
        <section className="lg:col-span-8 flex flex-col rounded-3xl border border-white/10 bg-[#232320] overflow-hidden min-h-0">
          {/* Chat Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/8 bg-[#1e1e1b]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-[#ff7a00] flex items-center justify-center shrink-0 shadow-[0_4px_18px_rgba(255,122,0,0.35)]">
                <Sparkles className="h-4.5 w-4.5 text-black" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-[15px] text-white leading-tight truncate">
                  Genie AI Assistant
                </h2>
                <p className="text-[11px] text-[#9b9890] flex items-center gap-1.5 truncate">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                  {providerLabel[provider] ?? provider} · Safe Ordering
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onResetChat}
              disabled={isStreaming}
              className="shrink-0 whitespace-nowrap text-[12px] text-[#c5c2ba] hover:text-white border border-white/15 hover:border-white/30 rounded-full px-3.5 py-1.5 transition-colors cursor-pointer"
            >
              New chat
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
            {turns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
                <div className="h-16 w-16 rounded-2xl bg-[#ff7a00]/15 border border-[#ff7a00]/30 flex items-center justify-center mb-4">
                  <Sparkles className="h-8 w-8 text-[#ff7a00]" />
                </div>
                <h3 className="font-display font-bold text-[22px] text-white">
                  What would you like to eat{user ? `, ${user.name.split(" ")[0]}` : ""}?
                </h3>
                <p className="text-[13.5px] text-[#9b9890] max-w-md mt-2">
                  Tell me your budget, spice level, delivery time, and allergies. I’ll recommend the best verified dish right below — reply <strong className="text-white">yes</strong> to add it and pay!
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2 max-w-xl">
                  {QUICK_CHIPS.slice(0, 3).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onSend(chip)}
                      className="rounded-full border border-white/15 bg-[#1a1a18] hover:border-[#ff7a00] hover:text-[#ffb066] text-[12px] px-4 py-2 text-[#e6e4dd] transition-colors cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn, turnIdx) => {
                const isLatestAssistant =
                  turn.role === "assistant" && turnIdx === turns.length - 1;
                const showDishCard = Boolean(turn.recommendedDish);
                const cardActive = Boolean(
                  isLatestAssistant &&
                    pendingDish &&
                    turn.recommendedDish?.dishId === pendingDish.dishId
                );

                return (
                  <div
                    key={turn.id}
                    className={`flex gap-3 ${turn.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    {turn.role === "assistant" && (
                      <div className="h-8 w-8 rounded-xl bg-[#ff7a00]/15 border border-[#ff7a00]/30 flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="h-4 w-4 text-[#ff7a00]" />
                      </div>
                    )}

                    <div
                      className={`space-y-3 ${
                        turn.role === "user"
                          ? "max-w-[82%] rounded-2xl rounded-tr-md bg-[#ff7a00] text-black font-medium px-4 py-2.5 text-[14px]"
                          : "flex-1 min-w-0 max-w-[90%]"
                      }`}
                    >
                      {turn.role === "user" ? (
                        <span>{turn.content}</span>
                      ) : (
                        <>
                          {turn.notice && (
                            <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11.5px] text-amber-200 max-w-xl">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              <span>{turn.notice}</span>
                            </div>
                          )}

                          {/* 1. Simple, clean chat text FIRST */}
                          {turn.content ? (
                            <div className="rounded-2xl rounded-tl-md border border-white/8 bg-[#1b1b18] px-4 py-3 max-w-xl">
                              <MarkdownLite text={turn.content} streaming={turn.streaming} />
                            </div>
                          ) : turn.streaming ? (
                            <div className="inline-flex items-center gap-2 text-[13px] text-[#b5b2aa] bg-[#1b1b18] border border-white/8 rounded-2xl px-4 py-2.5">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff7a00]" />
                              Finding the best safe match for you...
                            </div>
                          ) : null}

                          {/* 2. Recommended Dish Card right BELOW the chat message */}
                          {showDishCard && turn.recommendedDish && (
                            <RecommendedDishCard
                              dish={turn.recommendedDish}
                              isActive={cardActive}
                              disabled={isStreaming}
                              onAccept={() => onSend("Yes")}
                              onReject={() => onSend("No, show another")}
                            />
                          )}

                          {/* 3. Subtle collapsed MCP safety check pill (1-click inspect!) */}
                          {turn.toolCalls && turn.toolCalls.length > 0 && (
                            <CollapsibleToolSummary calls={turn.toolCalls} />
                          )}
                        </>
                      )}
                    </div>

                    {turn.role === "user" && (
                      <div className="h-8 w-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="h-4 w-4 text-[#e6e4dd]" />
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* Quick Replies */}
          {turns.length > 0 && (
            <div className="px-4 py-2 border-t border-white/6 bg-[#1e1e1b] flex items-center gap-2 overflow-x-auto">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => onSend(chip)}
                  className="shrink-0 rounded-full border border-white/12 bg-white/[0.04] hover:border-[#ff7a00]/60 hover:text-[#ffb066] text-[11px] px-3 py-1 text-[#c9c6be] transition-colors cursor-pointer disabled:opacity-40"
                >
                  {chip.length > 42 ? `${chip.slice(0, 40)}…` : chip}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 border-t border-white/10 bg-[#1a1a18] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isStreaming}
              placeholder="Say e.g. 'spicy veg under ₹300 in 30 min, no peanuts' or 'yes'..."
              className="flex-1 bg-[#262622] border border-white/12 focus:border-[#ff7a00] rounded-full px-4 py-2.5 text-[14px] text-white placeholder-[#838077] outline-none transition-colors"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              className="h-10 w-10 rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] disabled:opacity-40 text-black flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              title="Send message"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        </section>

        {/* Live Cart Panel */}
        <div className="lg:col-span-4 min-h-0">
          <CartPanel
            cart={cart}
            user={user}
            busy={cartBusy}
            onUpdateQty={onUpdateCartQty}
            onClear={onClearCart}
            onConfirmOrder={onConfirmOrder}
            onAskGenie={() => onSend(QUICK_CHIPS[0])}
          />
        </div>
      </div>
    </div>
  );
}
