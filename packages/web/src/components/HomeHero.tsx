import {
  ArrowRight,
  Flame,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  Clock,
  Cpu,
} from "lucide-react";

interface HomeHeroProps {
  onStartChat: (initialPrompt?: string) => void;
  onExploreMenu: () => void;
  onOpenMcpStudio: () => void;
  city: string;
}

const SAMPLE_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian",
  "Try adding Andhra Spicy Paneer with Peanut Chutney",
  "Show me vegan spicy dishes under ₹300 in Mumbai",
];

export function HomeHero({ onStartChat, onExploreMenu, onOpenMcpStudio, city }: HomeHeroProps) {
  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-6 pb-14 space-y-12">
      {/* Main Split Hero matching uploaded reference */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
        {/* Left Typography Column */}
        <div className="lg:col-span-6 space-y-7 relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#ff7a00]/30 bg-[#ff7a00]/10 px-3.5 py-1.5 text-[12px] font-medium text-[#ffb066]">
            <Sparkles className="h-3.5 w-3.5 text-[#ff7a00]" />
            MCP-Powered Food Delivery · 6 Indian Cities · Live in {city}
          </div>

          <div className="flex items-start gap-5 sm:gap-7">
            <h1 className="font-display font-extrabold text-[66px] sm:text-[88px] leading-[0.92] tracking-[-0.04em] text-[#ff7a00]">
              Fast
            </h1>
            <div className="font-display font-bold text-[34px] sm:text-[46px] leading-[1.03] tracking-[-0.02em] text-[#f5f4f0] pt-1.5 sm:pt-2.5">
              <div>Food</div>
              <div>Delivery</div>
            </div>
          </div>

          <p className="max-w-md text-[15px] leading-relaxed text-[#a6a39a]">
            Say <span className="text-[#f5f4f0] font-medium">“order something spicy under ₹300 in 30 mins, no peanuts, I’m vegetarian”</span> in Claude, ChatGPT, Gemini, or Twiggy’s own <span className="text-[#ff9433] font-medium">Genie AI</span> — server-side safety guards get it right every single time.
          </p>

          {/* CTA Pill Row + Hand-drawn dashed arrow */}
          <div className="flex flex-wrap items-center gap-4 relative">
            <button
              type="button"
              onClick={() => onStartChat(SAMPLE_PROMPTS[0])}
              className="inline-flex items-center gap-2 rounded-full bg-[#e6e4dd] hover:bg-white text-[#181816] font-display font-bold text-[14px] px-7 py-3.5 transition-all shadow-lg cursor-pointer"
            >
              Order Now
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onStartChat(SAMPLE_PROMPTS[1])}
              className="inline-flex items-center gap-2.5 rounded-full px-4 py-3 text-[14px] font-medium text-[#e6e4dd] hover:text-[#ff7a00] transition-colors cursor-pointer group"
            >
              <span className="h-9 w-9 rounded-full bg-white/10 group-hover:bg-[#ff7a00]/20 border border-white/15 flex items-center justify-center transition-colors">
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              </span>
              Test Safety Block
            </button>

            {/* Curved dashed arrow SVG mirroring reference design */}
            <svg
              className="hidden sm:block w-28 h-16 -mb-5 ml-1 text-[#9b9890]/65"
              viewBox="0 0 120 70"
              fill="none"
            >
              <path
                d="M8 22 C30 58, 72 62, 62 34 C56 18, 38 30, 58 46 C78 62, 98 44, 108 18"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeDasharray="4 4"
                strokeLinecap="round"
              />
              <path
                d="M100 22 L110 15 L112 27"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {/* Rating & quick callout row matching bottom-left of reference */}
          <div className="flex flex-wrap items-center gap-8 pt-2">
            <div>
              <div className="flex items-center gap-1 text-[#ff7a00]">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className="h-4 w-4 fill-current" />
                ))}
              </div>
              <p className="text-[12.5px] font-semibold text-[#e6e4dd] mt-1.5">
                5 star safety rating
              </p>
              <p className="text-[11.5px] text-[#8f8c84]">
                based on <span className="text-[#d6d3cb] font-medium">18,400+</span> verified orders
              </p>
            </div>

            <div className="border-l border-white/10 pl-6 max-w-[230px]">
              <p className="text-[12.5px] leading-snug text-[#b5b2aa]">
                <span className="text-[#ff7a00] mr-1">▸</span>
                Zero-peanut certified bowls, full allergen disclosures, and real-time GST-inclusive budgets.
              </p>
            </div>
          </div>
        </div>

        {/* Right Fiery Food Photography Card */}
        <div className="lg:col-span-6 relative">
          <div className="relative rounded-[36px] overflow-hidden bg-[#050504] border border-white/8 shadow-[0_30px_90px_rgba(0,0,0,0.65)] aspect-[4/3.6]">
            <img
              src="/images/hero-spicy.jpg"
              alt="Sizzling charred paneer tikka skewers with red chillies and flames"
              className="w-full h-full object-cover object-center scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/10" />

            {/* Subtle floating live chips */}
            <div className="absolute top-4 right-4 flex items-center gap-2 rounded-full bg-black/65 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-[12px] font-medium text-white">
              <Flame className="h-3.5 w-3.5 text-[#ff7a00]" />
              Fiery Angara · ₹239
            </div>

            <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-full bg-emerald-950/75 backdrop-blur-md border border-emerald-500/35 px-3.5 py-1.5 text-[11.5px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Peanut-Free · Veg · 22 min
            </div>
          </div>

          {/* Floating circular brass biryani dish overlapping bottom-left just like reference */}
          <div className="hidden sm:block absolute -bottom-7 -left-10 h-36 w-36 rounded-full p-1 bg-[#1c1c1a] shadow-[0_18px_40px_rgba(0,0,0,0.7)] ring-1 ring-[#ff7a00]/30">
            <img
              src="/images/dish-biryani.jpg"
              alt="Saffron vegetable dum biryani"
              className="h-full w-full rounded-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* One-Click Prompt Launcher Strip */}
      <section className="pt-4">
        <div className="rounded-3xl border border-white/10 bg-[#232320] p-5 sm:p-6">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#ff7a00]" />
              <h2 className="font-display font-bold text-[15px] text-white">
                Try Genie with one click
              </h2>
            </div>
            <span className="text-[11.5px] text-[#9b9890]">
              Runs real Streamable HTTP MCP tool calls live
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {SAMPLE_PROMPTS.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onStartChat(prompt)}
                className="text-left rounded-2xl border border-white/10 bg-[#1a1a18] hover:border-[#ff7a00]/55 hover:bg-[#ff7a00]/[0.06] p-4 transition-all group cursor-pointer"
              >
                <p className="text-[13px] leading-snug text-[#e6e4dd] group-hover:text-white">
                  “{prompt}”
                </p>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#ff9433]">
                  Run in Genie
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3-Piece Architecture Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={onExploreMenu}
          className="text-left rounded-2xl border border-white/10 bg-[#232320] hover:border-white/20 p-5 space-y-2 transition-colors cursor-pointer"
        >
          <div className="h-9 w-9 rounded-xl bg-[#ff7a00]/15 flex items-center justify-center">
            <Clock className="h-4 w-4 text-[#ff7a00]" />
          </div>
          <h3 className="font-display font-bold text-[15px] text-white">
            1. Twiggy Commerce API
          </h3>
          <p className="text-[12.5px] leading-relaxed text-[#9b9890]">
            SQLite-backed 6-city catalog (24 restaurants, 40+ dishes w/ allergen traps), carts, idempotent orders, and live SSE delivery simulator.
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenMcpStudio}
          className="text-left rounded-2xl border border-white/10 bg-[#232320] hover:border-white/20 p-5 space-y-2 transition-colors cursor-pointer"
        >
          <div className="h-9 w-9 rounded-xl bg-[#ff7a00]/15 flex items-center justify-center">
            <Cpu className="h-4 w-4 text-[#ff7a00]" />
          </div>
          <h3 className="font-display font-bold text-[15px] text-white">
            2. Remote MCP Server
          </h3>
          <p className="text-[12.5px] leading-relaxed text-[#9b9890]">
            Official Streamable HTTP server at <code className="font-mono text-[#ffb066]">/mcp</code> with per-user Bearer auth, 16 typed tools, hard allergen blocks & session isolation.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onStartChat()}
          className="text-left rounded-2xl border border-white/10 bg-[#232320] hover:border-white/20 p-5 space-y-2 transition-colors cursor-pointer"
        >
          <div className="h-9 w-9 rounded-xl bg-[#ff7a00]/15 flex items-center justify-center">
            <ShieldCheck className="h-4 w-4 text-[#ff7a00]" />
          </div>
          <h3 className="font-display font-bold text-[15px] text-white">
            3. Genie Web Agent
          </h3>
          <p className="text-[12.5px] leading-relaxed text-[#9b9890]">
            Streaming AI chat using the exact same MCP server — visible tool calls, safety badges, live cart panel, and human-confirmed checkout.
          </p>
        </button>
      </section>
    </div>
  );
}
