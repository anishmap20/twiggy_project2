import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const API_URL = "http://localhost:3001";
const MCP_URL = "http://localhost:3002/mcp";
const AGENT_URL = "http://localhost:3003";
const AARAV_TOKEN = "twg_demo_aarav_blr_2026";
const PRIYA_TOKEN = "twg_demo_priya_bom_2026";

async function run() {
  console.log("=== Twiggy E2E & Safety Verification ===");

  // 1. Verify API health & 6 cities
  const citiesRes = await fetch(`${API_URL}/api/cities`);
  assert.equal(citiesRes.status, 200);
  const { cities } = await citiesRes.json();
  assert.equal(cities.length, 6, `Expected 6 cities, got ${cities.length}`);
  console.log("✔ API serves all 6 Indian cities:", cities.map((c) => c.city).join(", "));

  // 2. Verify unauthenticated MCP call is rejected (401)
  const unauthMcp = await fetch(MCP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.equal(unauthMcp.status, 401, "Expected 401 without Bearer token");
  console.log("✔ Remote MCP server rejects unauthenticated requests with HTTP 401");

  // 3. Connect real MCP Client as Aarav (Bengaluru, Vegetarian, Peanut Allergy)
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${AARAV_TOKEN}` } },
  });
  const client = new Client({ name: "twiggy-e2e-test", version: "1.0.0" });
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.ok(tools.length >= 16, `Expected >=16 MCP tools, got ${tools.length}`);
  console.log(`✔ Connected to MCP over Streamable HTTP — discovered ${tools.length} tools`);

  // 4. Clear cart to start fresh
  await client.callTool({ name: "clear_cart", arguments: {} });

  // 5. Core scenario: "spicy under ₹300, arrives in 30 minutes, no peanuts, vegetarian"
  const searchRes = await client.callTool({
    name: "search_dishes",
    arguments: {
      minSpiceLevel: "spicy",
      maxTotalInr: 300,
      maxEtaMin: 30,
      diet: "vegetarian",
      excludeAllergens: ["peanuts"],
    },
  });
  const searchData = JSON.parse(searchRes.content[0].text);
  assert.ok(searchData.safeMatches.length >= 1, "Expected at least 1 safe match");
  assert.ok(searchData.filteredOut.length >= 1, "Expected allergen/diet/budget traps to be filtered out");
  for (const dish of searchData.safeMatches) {
    assert.equal(dish.isVeg, true, `Unsafe non-veg leaked: ${dish.name}`);
    assert.equal(dish.allergens.includes("peanuts"), false, `Peanut dish leaked: ${dish.name}`);
    assert.equal(dish.mayContainTraces.includes("peanuts"), false, `Peanut trace dish leaked: ${dish.name}`);
    assert.ok(dish.estimatedTotalInr <= 300, `Over budget leaked: ${dish.name} = ₹${dish.estimatedTotalInr}`);
    assert.ok(dish.etaMin <= 30, `Over ETA leaked: ${dish.name} = ${dish.etaMin}m`);
  }
  console.log(
    `✔ Strict search passed: ${searchData.safeMatches.length} safe matches, ${searchData.filteredOut.length} traps rejected`
  );

  // 6. Hard SAFETY_BLOCK test: try adding peanut chutney paneer & non-veg biryani!
  const peanutBlock = await client.callTool({
    name: "add_to_cart",
    arguments: { dishId: "blr-2-d1", quantity: 1 },
  });
  assert.equal(peanutBlock.isError, true, "Peanut dish MUST be blocked!");
  assert.ok(peanutBlock.content[0].text.includes("SAFETY_BLOCK"));
  console.log("✔ Server hard-blocked peanut allergen dish (blr-2-d1) with SAFETY_BLOCK");

  const nonVegBlock = await client.callTool({
    name: "add_to_cart",
    arguments: { dishId: "blr-2-d4", quantity: 1 },
  });
  assert.equal(nonVegBlock.isError, true, "Non-veg dish MUST be blocked!");
  assert.ok(nonVegBlock.content[0].text.includes("SAFETY_BLOCK"));
  console.log("✔ Server hard-blocked non-veg dish (blr-2-d4) with SAFETY_BLOCK");

  // 7. Trace cross-contamination block test
  const traceBlock = await client.callTool({
    name: "add_to_cart",
    arguments: { dishId: "blr-2-d3", quantity: 1 },
  });
  assert.equal(traceBlock.isError, true, "Peanut-trace dish MUST be blocked when avoidTraces=true!");
  console.log("✔ Server hard-blocked cross-contamination peanut trace dish (blr-2-d3)");

  // 8. Add verified safe top match
  const bestDish = searchData.safeMatches[0];
  const addOk = await client.callTool({
    name: "add_to_cart",
    arguments: { dishId: bestDish.id, quantity: 1 },
  });
  assert.equal(Boolean(addOk.isError), false, "Safe dish must add cleanly");
  const cartData = JSON.parse(addOk.content[0].text).cart;
  assert.ok(cartData.pricing.totalInr <= 300, `Cart total ₹${cartData.pricing.totalInr} should be <= ₹300`);
  console.log(`✔ Safely added '${bestDish.name}' — total payable ₹${cartData.pricing.totalInr}, ETA ${cartData.etaMin}m`);

  // 9. Verify place_order refuses confirm:false
  const refuseOrder = await client.callTool({
    name: "place_order",
    arguments: { confirm: false },
  });
  assert.equal(refuseOrder.isError, true, "place_order without confirm=true must fail!");
  console.log("✔ Human-in-the-loop guard refused place_order(confirm=false)");

  // 10. Place order with idempotency key & test replay safety
  const idemKey = `e2e_${Date.now()}`;
  const order1Res = await client.callTool({
    name: "place_order",
    arguments: { confirm: true, idempotencyKey: idemKey, maxTotalInr: 300, maxEtaMin: 30 },
  });
  assert.equal(Boolean(order1Res.isError), false);
  const order1 = JSON.parse(order1Res.content[0].text);
  const order2Res = await client.callTool({
    name: "place_order",
    arguments: { confirm: true, idempotencyKey: idemKey },
  });
  const order2 = JSON.parse(order2Res.content[0].text);
  assert.equal(order1.order.id, order2.order.id, "Idempotent replay must return same order ID!");
  assert.equal(order2.replayed, true);
  console.log(`✔ Order placed (${order1.order.id}) & idempotency replay verified (no duplicate order!)`);

  // 11. Verify advance order status simulator
  const advRes = await client.callTool({
    name: "advance_order_status",
    arguments: { orderId: order1.order.id },
  });
  const adv = JSON.parse(advRes.content[0].text).order;
  assert.equal(adv.status, "CONFIRMED");
  console.log(`✔ Order simulator advanced ${adv.id} → ${adv.status}`);

  // 12. Verify Genie SSE streaming chat endpoint calls real MCP tools!
  const sseRes = await fetch(`${AGENT_URL}/agent/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${PRIYA_TOKEN}`,
    },
    body: JSON.stringify({
      messages: [
        { role: "user", content: "Order something spicy under ₹300 that arrives in 30 minutes, no nuts" },
      ],
    }),
  });
  assert.equal(sseRes.status, 200);
  const sseText = await sseRes.text();
  assert.ok(sseText.includes("event: tool_start"), "Expected tool_start SSE events from Genie");
  assert.ok(sseText.includes("event: tool_result"), "Expected tool_result SSE events from Genie");
  assert.ok(sseText.includes("event: token"), "Expected streamed token SSE events from Genie");
  console.log("✔ Genie SSE chat streamed live MCP tool calls & tokens for Priya (Mumbai, Vegan)");

  await client.close();
  console.log("\n🎉 ALL 12 END-TO-END & SAFETY CHECKS PASSED!");
}

run().catch((err) => {
  console.error("❌ E2E TEST FAILED:", err);
  process.exit(1);
});
