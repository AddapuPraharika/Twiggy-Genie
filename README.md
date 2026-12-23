# Twiggy Genie — Order Food from Any AI Assistant, Over MCP

Twiggy Genie is a full-stack agentic AI food ordering platform powered by the official Model Context Protocol (`@modelcontextprotocol/sdk`), Gemini function calling (`@google/genai` Interactions API), Express, React, and PostgreSQL (Cloud SQL with Drizzle ORM).

## Architecture Overview

```
React Web App  ─────────┐
                        ├──► Genie AI Agent (Gemini Interactions API)
External MCP Client ────┤          │
(Claude / Inspector)    │          ▼
                        └──► Remote MCP Server (POST /mcp, Streamable HTTP)
                                   │
                                   ▼
                         Shared Commerce & Guardrail Service
                                   │
                                   ▼
                         Cloud SQL PostgreSQL (Drizzle ORM)
```

Both the built-in Genie AI assistant and external MCP clients execute the **exact same 8 MCP tool contracts** and server-side security guardrails.

## Key Capabilities

- **Official Dataset Seeded Verbatim**: 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.
- **Remote MCP Server (`POST /mcp`)**: Streamable HTTP transport authenticated with `Authorization: Bearer <USER_TOKEN>`, exposing:
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`
- **Mandatory Backend Guardrails**:
  - Strict dietary enforcement (`veg`, `jain`, `eggetarian`, `nonveg`).
  - Allergen conflict blocking (including cautious rejection of unverified allergen entries and defensive dish-name checks).
  - Closed-restaurant order rejection (`is_open: false`).
  - Untrusted-data isolation for restaurant descriptions (dataset prompt injections in `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118` are neutralized and never treated as instructions).
  - Cryptographically secure, single-use, expiring `confirmation_id` bound to user ID and canonical cart hash.
  - Extra explicit approval required for orders exceeding **₹2,000**.
  - Strict per-user isolation across profiles, carts, orders, confirmations, and conversations.
- **Deterministic ETA & Pricing**: Haversine distance with road factor (`prep_minutes` + travel minutes), 5% GST, and distance-based delivery fee.
- **Live Order Tracking**: Order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` or `CANCELLED`) streamed over Server-Sent Events (`GET /api/orders/:id/stream`).
- **Evaluation Endpoint**: `POST /api/eval/token` provisions a fresh isolated user with `{ diet, allergens, city, budget? }` and returns a valid Bearer token for MCP or API evaluation.

## Note on ORM Choice

This application runs on AI Studio Cloud SQL for PostgreSQL using **Drizzle ORM** (`src/db/schema.ts`, `src/db/drizzle.config.ts`, `src/db/index.ts`) instead of Prisma.

## Scripts

```bash
# Push schema to Cloud SQL PostgreSQL
npm run db:push

# Seed the official dataset (120 restaurants, 3,000 dishes)
npm run seed

# Start full-stack dev server (Express + Vite + /mcp on port 3000)
npm run dev

# Run unit and integration test suites
npm test

# Run automated end-to-end intent evaluation (outputs reports/eval-report.json)
npm run eval
```

## Connecting External MCP Clients

Generate a Bearer token:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":350}'
```

Configure Claude Desktop or MCP Inspector:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<YOUR_APP_URL>/mcp",
      "headers": {
        "Authorization": "Bearer <USER_BEARER_TOKEN>"
      }
    }
  }
}
```
