import { useCallback, useEffect, useState } from "react";
import {
  Flame,
  Search,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import { twiggyApi } from "./api";
import type {
  Allergen,
  CartView,
  ChatTurn,
  City,
  DemoAccount,
  Diet,
  Order,
  RecommendedDish,
  ToolCallRecord,
  UserProfile,
} from "./types";
import { HomeHero } from "./components/HomeHero";
import { GenieChatView } from "./components/GenieChatView";
import { MenuView } from "./components/MenuView";
import { OrdersView } from "./components/OrdersView";
import { McpStudioView } from "./components/McpStudioView";
import { ProfileModal } from "./components/ProfileModal";
import { PaymentModal, type PaymentMethod } from "./components/PaymentModal";

type Tab = "home" | "genie" | "menu" | "orders" | "mcp";

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [provider, setProvider] = useState<string>("local");
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [cartBusy, setCartBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [pendingDish, setPendingDish] = useState<RecommendedDish | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const refreshState = useCallback(async (tok: string) => {
    const [meRes, cartRes, ordersRes] = await Promise.all([
      twiggyApi.getMe(tok),
      twiggyApi.getCart(tok),
      twiggyApi.listOrders(tok),
    ]);
    setUser(meRes.user);
    setCart(cartRes.cart);
    setOrders(ordersRes.orders);
  }, []);

  // Bootstrap demo accounts & active session
  useEffect(() => {
    twiggyApi.getAgentStatus().then((s) => setProvider(s.provider)).catch(() => {});
    twiggyApi
      .getDemoAccounts()
      .then((res) => {
        setAccounts(res.accounts);
        const saved = localStorage.getItem("twiggy_token");
        const initial =
          res.accounts.find((a) => a.token === saved) ??
          res.accounts.find((a) => a.email === "aarav@twiggy.in") ??
          res.accounts[0];
        if (initial) {
          setToken(initial.token);
          localStorage.setItem("twiggy_token", initial.token);
          refreshState(initial.token).catch(() => {});
        }
      })
      .catch(() => {});
  }, [refreshState]);

  const sendGenieMessage = useCallback(
    async (text: string) => {
      if (!token || isStreaming) return;
      const userTurn: ChatTurn = {
        id: `u_${Date.now()}`,
        role: "user",
        content: text,
      };
      const assistantId = `a_${Date.now() + 1}`;
      const assistantTurn: ChatTurn = {
        id: assistantId,
        role: "assistant",
        content: "",
        toolCalls: [],
        streaming: true,
      };

      const historyPayload = [...turns, userTurn].map((t) => ({
        role: t.role,
        content: t.content,
      }));

      setTurns((prev) => [...prev, userTurn, assistantTurn]);
      setIsStreaming(true);

      try {
        const res = await fetch("/agent/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ messages: historyPayload, pendingDish }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Genie stream failed (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const processBlock = (block: string) => {
          const lines = block.split("\n");
          let eventName = "message";
          let dataStr = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) return;
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            return;
          }

          if (eventName === "provider" && typeof payload.provider === "string") {
            setProvider(payload.provider);
          } else if (eventName === "notice") {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantId ? { ...t, notice: String(payload.message) } : t
              )
            );
          } else if (eventName === "tool_start") {
            const tc: ToolCallRecord = {
              id: String(payload.id),
              name: String(payload.name),
              args: (payload.args ?? {}) as Record<string, unknown>,
              status: "running",
            };
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantId
                  ? { ...t, toolCalls: [...(t.toolCalls ?? []), tc] }
                  : t
              )
            );
          } else if (eventName === "tool_result") {
            setTurns((prev) =>
              prev.map((t) => {
                if (t.id !== assistantId) return t;
                const nextCalls = (t.toolCalls ?? []).map((c) =>
                  c.id === String(payload.id)
                    ? {
                        ...c,
                        result: (payload.result ?? {}) as Record<string, unknown>,
                        isError: Boolean(payload.isError),
                        latencyMs: Number(payload.latencyMs ?? 0),
                        safety: (payload.safety as ToolCallRecord["safety"]) ?? "INFO",
                        status: "done" as const,
                      }
                    : c
                );
                return { ...t, toolCalls: nextCalls };
              })
            );
          } else if (eventName === "token") {
            const chunk = String(payload.text ?? "");
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantId ? { ...t, content: t.content + chunk } : t
              )
            );
          } else if (eventName === "cart_updated") {
            twiggyApi.getCart(token).then((r) => setCart(r.cart)).catch(() => {});
          } else if (eventName === "pending_dish") {
            const dish = (payload.dish as RecommendedDish | null) ?? null;
            setPendingDish(dish);
            if (dish) {
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === assistantId ? { ...t, recommendedDish: dish } : t
                )
              );
            }
          } else if (eventName === "payment_requested") {
            if (payload.cart) setCart(payload.cart as CartView);
            else twiggyApi.getCart(token).then((r) => setCart(r.cart)).catch(() => {});
            setPaymentOpen(true);
            notify("Added to cart! Proceeding to secure payment...");
          } else if (eventName === "order_updated") {
            twiggyApi.listOrders(token).then((r) => setOrders(r.orders)).catch(() => {});
            setPaymentOpen(false);
          } else if (eventName === "error") {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantId
                  ? {
                      ...t,
                      content: `Error: ${String(payload.message ?? "Unexpected error")}`,
                      streaming: false,
                    }
                  : t
              )
            );
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const block of parts) {
            processBlock(block);
          }
        }
        if (buffer.trim()) processBlock(buffer);
      } catch (err) {
        setTurns((prev) =>
          prev.map((t) =>
            t.id === assistantId
              ? {
                  ...t,
                  content: `Could not reach Genie Agent: ${err instanceof Error ? err.message : String(err)}`,
                }
              : t
          )
        );
      } finally {
        setTurns((prev) =>
          prev.map((t) => (t.id === assistantId ? { ...t, streaming: false } : t))
        );
        setIsStreaming(false);
        refreshState(token).catch(() => {});
      }
    },
    [token, isStreaming, turns, pendingDish, refreshState]
  );

  const handleStartChat = (prompt?: string) => {
    setTab("genie");
    if (prompt) {
      setTimeout(() => sendGenieMessage(prompt), 80);
    }
  };

  const handleAddToCart = async (dishId: string) => {
    setCartBusy(true);
    try {
      const res = await twiggyApi.addToCart(token, {
        dishId,
        quantity: 1,
        replaceCartIfDifferentRestaurant: true,
      });
      setCart(res.cart);
      notify("Added to your live cart!");
    } finally {
      setCartBusy(false);
    }
  };

  const handleUpdateQty = async (itemId: string, qty: number) => {
    setCartBusy(true);
    try {
      const res = await twiggyApi.updateCartItem(token, itemId, qty);
      setCart(res.cart);
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const res = await twiggyApi.clearCart(token);
      setCart(res.cart);
      notify("Cart cleared.");
    } finally {
      setCartBusy(false);
    }
  };

  const handleConfirmOrder = async () => {
    setPaymentOpen(true);
  };

  const handleCompletePayment = async (method: PaymentMethod) => {
    setCartBusy(true);
    try {
      const res = await twiggyApi.placeOrder(token, `pay_${method}_${Date.now()}`);
      setOrders((prev) => [res.order, ...prev]);
      const freshCart = await twiggyApi.getCart(token);
      setCart(freshCart.cart);
      setPendingDish(null);
      setPaymentOpen(false);
      notify(`Payment successful (${method.toUpperCase()})! Order ${res.order.id} placed.`);
      setTab("orders");
    } finally {
      setCartBusy(false);
    }
  };

  const handleAdvanceOrder = async (orderId: string) => {
    const res = await twiggyApi.advanceOrder(token, orderId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
  };

  const handleCancelOrder = async (orderId: string) => {
    const res = await twiggyApi.cancelOrder(token, orderId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
  };

  const handleSwitchAccount = (acc: DemoAccount) => {
    setToken(acc.token);
    localStorage.setItem("twiggy_token", acc.token);
    setTurns([]);
    setPendingDish(null);
    setPaymentOpen(false);
    refreshState(acc.token).then(() => notify(`Switched to ${acc.name} (${acc.city})`));
  };

  const handleSavePrefs = async (payload: {
    city: City;
    diet: Diet;
    allergies: Allergen[];
    avoidTraces: boolean;
  }) => {
    const res = await twiggyApi.updatePreferences(token, payload);
    setUser(res.user);
    const freshCart = await twiggyApi.getCart(token);
    setCart(freshCart.cart);
    notify("Safety guardrails updated!");
  };

  const navItems: Array<{ id: Tab; label: string }> = [
    { id: "home", label: "Home" },
    { id: "genie", label: "Genie Chat" },
    { id: "menu", label: "Menu" },
    { id: "orders", label: "Orders" },
    { id: "mcp", label: "MCP Studio" },
  ];

  return (
    <div className="min-h-screen bg-[#1c1c1a] text-[#f5f4f0] flex flex-col">
      {/* Top Navbar echoing reference */}
      <header className="sticky top-0 z-40 h-[72px] border-b border-white/6 bg-[#1c1c1a]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4">
          {/* Logo */}
          <button
            type="button"
            onClick={() => setTab("home")}
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
          >
            <span className="h-8 w-8 rounded-full bg-[#ff7a00] flex items-center justify-center shadow-[0_0_18px_rgba(255,122,0,0.4)]">
              <Flame className="h-4 w-4 text-black fill-black" />
            </span>
            <span className="font-display font-extrabold tracking-tight text-[18px] text-white">
              TWIGGY
            </span>
          </button>

          {/* Nav Links */}
          <nav className="hidden md:flex items-center gap-1 rounded-full bg-white/[0.03] border border-white/8 p-1">
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setTab(n.id)}
                className={`px-4 py-1.5 rounded-full text-[13px] font-medium transition-all cursor-pointer ${
                  tab === n.id
                    ? "bg-white/12 text-white font-semibold"
                    : "text-[#b0ada5] hover:text-white"
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>

          {/* Search + Profile Shield + Cart */}
          <div className="flex items-center gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setTab("menu");
              }}
              className="hidden sm:flex items-center gap-2 rounded-full bg-white/[0.05] border border-white/10 px-3.5 py-1.5"
            >
              <Search className="h-3.5 w-3.5 text-[#9b9890]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search"
                className="bg-transparent text-[12.5px] text-white placeholder-[#8b8880] outline-none w-24 focus:w-36 transition-all"
              />
            </form>

            {user && (
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-[12px] font-medium text-emerald-200 transition-colors cursor-pointer"
                title="Switch user or edit safety guardrails"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden lg:inline">{user.name.split(" ")[0]}</span>
                <span className="hidden xl:inline text-emerald-400/90">· {user.city}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTab("genie")}
              className="relative h-9 w-9 rounded-full bg-white/[0.06] border border-white/10 hover:border-[#ff7a00]/60 flex items-center justify-center transition-colors cursor-pointer"
              title="Open Genie Live Cart"
            >
              <ShoppingCart className="h-4 w-4 text-white" />
              {cart && cart.itemCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4.5 min-w-[18px] px-1 rounded-full bg-[#ff7a00] text-black text-[10px] font-extrabold flex items-center justify-center">
                  {cart.itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav */}
      <div className="md:hidden flex items-center gap-1 overflow-x-auto px-4 py-2 border-b border-white/6">
        {navItems.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setTab(n.id)}
            className={`shrink-0 px-3.5 py-1 rounded-full text-[12px] font-medium ${
              tab === n.id ? "bg-[#ff7a00] text-black font-bold" : "bg-white/5 text-[#c7c4bc]"
            }`}
          >
            {n.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {tab === "home" && (
          <HomeHero
            onStartChat={handleStartChat}
            onExploreMenu={() => setTab("menu")}
            onOpenMcpStudio={() => setTab("mcp")}
            city={user?.city ?? "Bengaluru"}
          />
        )}

        {tab === "genie" && (
          <GenieChatView
            turns={turns}
            isStreaming={isStreaming}
            provider={provider}
            cart={cart}
            user={user}
            cartBusy={cartBusy}
            pendingDish={pendingDish}
            onSend={sendGenieMessage}
            onUpdateCartQty={handleUpdateQty}
            onClearCart={handleClearCart}
            onConfirmOrder={handleConfirmOrder}
            onResetChat={() => {
              setTurns([]);
              setPendingDish(null);
            }}
          />
        )}

        {tab === "menu" && user && (
          <MenuView
            token={token}
            user={user}
            onAddToCart={handleAddToCart}
            globalSearch={searchTerm}
          />
        )}

        {tab === "orders" && (
          <OrdersView
            orders={orders}
            token={token}
            onOrdersChange={setOrders}
            onAdvance={handleAdvanceOrder}
            onCancel={handleCancelOrder}
            onGoChat={() => handleStartChat("Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian")}
          />
        )}

        {tab === "mcp" && user && <McpStudioView token={token} user={user} />}
      </main>

      {user && (
        <ProfileModal
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          user={user}
          accounts={accounts}
          onSwitchAccount={handleSwitchAccount}
          onSavePreferences={handleSavePrefs}
        />
      )}

      <PaymentModal
        open={paymentOpen}
        cart={cart}
        user={user}
        onClose={() => setPaymentOpen(false)}
        onPay={handleCompletePayment}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-[#ff7a00]/40 bg-[#1a1a18] shadow-2xl px-4 py-3 text-[13px] font-medium text-white flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#ff7a00]" />
          {toast}
        </div>
      )}
    </div>
  );
}
export default App;
