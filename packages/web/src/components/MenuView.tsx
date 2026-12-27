import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
} from "lucide-react";
import { CITIES, type City, type EnrichedDish, type UserProfile } from "../types";
import { twiggyApi } from "../api";

interface MenuViewProps {
  token: string;
  user: UserProfile;
  onAddToCart: (dishId: string) => Promise<void>;
  globalSearch?: string;
}

export function MenuView({ token, user, onAddToCart, globalSearch = "" }: MenuViewProps) {
  const [city, setCity] = useState<City>(user.city);
  const [query, setQuery] = useState(globalSearch);
  const [spicyOnly, setSpicyOnly] = useState(false);
  const [under300, setUnder300] = useState(false);
  const [under30Min, setUnder30Min] = useState(false);
  const [showTraps, setShowTraps] = useState(true);
  const [dishes, setDishes] = useState<EnrichedDish[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  useEffect(() => {
    setCity(user.city);
  }, [user.city]);

  useEffect(() => {
    setQuery(globalSearch);
  }, [globalSearch]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    twiggyApi
      .searchDishes(token, {
        city,
        query: query.trim() || undefined,
        minSpiceLevel: spicyOnly ? "spicy" : undefined,
        maxTotalInr: under300 ? 300 : undefined,
        maxEtaMin: under30Min ? 30 : undefined,
        includeUnsafe: showTraps,
      })
      .then((res) => {
        if (!active) return;
        setDishes(res.safeMatches);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, city, query, spicyOnly, under300, under30Min, showTraps, user.diet, user.allergies.join(",")]);

  const handleAdd = async (dish: EnrichedDish) => {
    setAddingId(dish.id);
    setFeedback(null);
    try {
      await onAddToCart(dish.id);
      setFeedback({ type: "ok", message: `Added ${dish.name} to your cart.` });
    } catch (err) {
      setFeedback({
        type: "err",
        message: err instanceof Error ? err.message : "Blocked by safety guard.",
      });
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-[32px] text-white leading-tight">
            Explore <span className="text-[#ff7a00]">Menus</span>
          </h1>
          <p className="text-[13.5px] text-[#9b9890] mt-1">
            Every dish is audited live against {user.name}’s profile ({user.diet.replace("_", " ")}
            {user.allergies.length ? `, excluding ${user.allergies.join(", ")}` : ""}).
          </p>
        </div>

        {/* City selector pills */}
        <div className="flex flex-wrap gap-1.5">
          {CITIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCity(c)}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                city === c
                  ? "bg-[#ff7a00] text-black font-semibold"
                  : "bg-[#232320] border border-white/10 text-[#c7c4bc] hover:border-white/25"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#232320] p-3.5">
        <div className="flex items-center gap-2 flex-1 min-w-[210px] rounded-full bg-[#191917] border border-white/10 px-3.5 py-2">
          <Search className="h-4 w-4 text-[#8d8a82]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search paneer, biryani, noodles, momos..."
            className="bg-transparent text-[13px] text-white placeholder-[#7d7a72] outline-none w-full"
          />
        </div>

        {[
          { label: "Spicy+", active: spicyOnly, toggle: () => setSpicyOnly((v) => !v) },
          { label: "Total ≤ ₹300", active: under300, toggle: () => setUnder300((v) => !v) },
          { label: "ETA ≤ 30 min", active: under30Min, toggle: () => setUnder30Min((v) => !v) },
          { label: "Show blocked traps", active: showTraps, toggle: () => setShowTraps((v) => !v) },
        ].map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={f.toggle}
            className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium border transition-colors cursor-pointer ${
              f.active
                ? "bg-[#ff7a00]/15 border-[#ff7a00]/60 text-[#ffb066]"
                : "bg-black/20 border-white/10 text-[#b5b2aa] hover:border-white/25"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-[13px] flex items-center gap-2.5 ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
              : "bg-red-500/15 border-red-500/35 text-red-200"
          }`}
        >
          {feedback.type === "ok" ? (
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-64 rounded-3xl bg-[#232320] animate-pulse border border-white/5" />
          ))}
        </div>
      ) : dishes.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-[#232320] p-12 text-center">
          <p className="text-[16px] font-semibold text-white">No dishes match these filters</p>
          <p className="text-[13px] text-[#9b9890] mt-1">
            Toggle “Show blocked traps” to inspect allergen-filtered dishes in {city}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {dishes.map((dish) => {
            const blocked = dish.safety.status === "BLOCKED";
            const warn = dish.safety.status === "WARN";
            return (
              <article
                key={dish.id}
                className={`rounded-3xl border overflow-hidden flex flex-col transition-all ${
                  blocked
                    ? "border-red-500/30 bg-[#231d1c]/80"
                    : "border-white/10 bg-[#232320] hover:border-[#ff7a00]/40"
                }`}
              >
                <div className="relative h-40 overflow-hidden bg-black">
                  <img
                    src={dish.imageUrl}
                    alt={dish.name}
                    className={`w-full h-full object-cover ${blocked ? "opacity-55 grayscale-[30%]" : ""}`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold backdrop-blur-md border ${
                        dish.isVeg
                          ? "bg-emerald-950/75 border-emerald-400/40 text-emerald-300"
                          : "bg-red-950/75 border-red-400/40 text-red-300"
                      }`}
                    >
                      {dish.isVegan ? "Vegan" : dish.isJain ? "Jain" : dish.isVeg ? "Veg" : "Non-Veg"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/70 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-medium text-[#ffb066] capitalize">
                      <Flame className="h-3 w-3" />
                      {dish.spiceLevel.replace("_", " ")}
                    </span>
                  </div>

                  <div className="absolute top-3 right-3">
                    {blocked ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600/90 px-2.5 py-0.5 text-[10.5px] font-bold text-white">
                        <ShieldAlert className="h-3 w-3" />
                        BLOCKED
                      </span>
                    ) : warn ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2.5 py-0.5 text-[10.5px] font-bold text-black">
                        <AlertTriangle className="h-3 w-3" />
                        WARN
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2.5 py-0.5 text-[10.5px] font-bold text-black">
                        <ShieldCheck className="h-3 w-3" />
                        SAFE
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11.5px] text-white">
                    <span className="font-medium truncate">{dish.restaurantName}</span>
                    <span className="inline-flex items-center gap-1 shrink-0 font-semibold">
                      <Star className="h-3 w-3 fill-[#ff7a00] text-[#ff7a00]" />
                      {dish.rating}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <h3 className="font-display font-bold text-[15.5px] text-white leading-snug">
                      {dish.name}
                    </h3>
                    <p className="text-[12px] leading-relaxed text-[#9b9890] line-clamp-2">
                      {dish.description}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {dish.allergens.length > 0 ? (
                        dish.allergens.map((a) => (
                          <span
                            key={a}
                            className="rounded-md bg-white/8 px-2 py-0.5 text-[10px] font-mono text-[#e0ddd5]"
                          >
                            {a}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                          zero allergens
                        </span>
                      )}
                      {dish.mayContainTraces.map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-mono text-amber-300"
                        >
                          trace: {t}
                        </span>
                      ))}
                    </div>

                    {blocked && dish.safety.violations[0] && (
                      <p className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/20 rounded-xl px-2.5 py-1.5 mt-1.5">
                        {dish.safety.violations[0].message}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/8">
                    <div>
                      <div className="text-[16px] font-bold text-white">
                        ₹{dish.priceInr}
                        <span className="text-[11px] font-normal text-[#9b9890] ml-1.5">
                          (est. ₹{dish.estimatedTotalInr})
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-[#9b9890]">
                        <Clock className="h-3 w-3 text-[#ff7a00]" />
                        {dish.etaMin} mins
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={addingId === dish.id}
                      onClick={() => handleAdd(dish)}
                      className={`inline-flex items-center gap-1 rounded-full px-4 py-2 text-[12px] font-bold transition-colors cursor-pointer ${
                        blocked
                          ? "bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40"
                          : "bg-[#ff7a00] hover:bg-[#ff8d21] text-black"
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {blocked ? "Test Block" : "Add"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
