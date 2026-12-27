# Twiggy — MCP-Powered Food Delivery & Genie AI

Twiggy exposes its 6-city food delivery platform (**Bengaluru, Mumbai, Delhi NCR, Hyderabad, Chennai, Pune**) over **Model Context Protocol (Streamable HTTP)** so users can safely order from **Claude, ChatGPT, Gemini**, or Twiggy's own **Genie Web App**.

## Three Pieces

| Piece | Package | Port | Description |
| :--- | :--- | :--- | :--- |
| **1. Twiggy Commerce API** | `packages/api` | `:3001` | Express + built-in `node:sqlite` DB, seeded 6-city dataset with realistic allergen traps, hard safety engine, carts, idempotent orders, and SSE order-status simulator. |
| **2. Twiggy MCP Server** | `packages/mcp` | `:3002/mcp` | Remote **Streamable HTTP** MCP server (`@modelcontextprotocol/sdk`), per-user Bearer auth, cross-user session isolation (`403`), **16 typed tools**, **3 resources**, and **1 prompt**. |
| **3. Genie Web App** | `packages/web` | `:5173` (UI) · `:3003` (Agent) | React + Vite + Tailwind CSS v4 dark-charcoal & fiery orange UI featuring streaming chat, visible expandable MCP tool call cards, safety badges, live cart panel, order simulator tracker, and MCP Studio. |

## Quick Start

```bash
npm install
npm run build
npm run dev
```

Open **http://localhost:5173** in your browser.

### Optional: Real LLM Provider Keys
Copy `.env.example` to `.env` and add any key (`GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`). If none are set, Genie runs its **Smart Local MCP Agent** which connects to the **exact same Streamable HTTP MCP server** and executes real tool calls with zero external keys!

## Demo Accounts & Per-User MCP Tokens

| User | City | Diet & Allergies | Bearer Token |
| :--- | :--- | :--- | :--- |
| `aarav@twiggy.in` | Bengaluru | Vegetarian · **No Peanuts** (+ traces blocked) | `twg_demo_aarav_blr_2026` |
| `priya@twiggy.in` | Mumbai | Vegan · **No Tree Nuts, No Gluten** | `twg_demo_priya_bom_2026` |
| `rohan@twiggy.in` | Hyderabad | Non-Veg · No Allergies | `twg_demo_rohan_hyd_2026` |

## Connecting Claude / ChatGPT / Gemini

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:3002/mcp",
      "headers": {
        "Authorization": "Bearer twg_demo_aarav_blr_2026"
      }
    }
  }
}
```

## Run Automated E2E & Safety Tests

With the servers running (`npm run dev`):
```bash
npm test
```

Verifies: 6 cities, `401` unauthenticated MCP rejection, real Streamable HTTP connection, strict vegetarian + peanut-free + `≤₹300` GST-inclusive total + `≤30m` ETA search, `SAFETY_BLOCK` on peanut chutney & non-veg traps, cross-contamination trace blocking, `place_order(confirm: false)` refusal, idempotent order replay protection, order status simulator progression, and Genie SSE streaming chat.
