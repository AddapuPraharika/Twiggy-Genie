# Twiggy Genie Architecture

## Component Boundaries

1. **Database Layer (`src/db/`)**:
   - Normalized PostgreSQL schema managed with Drizzle ORM (`users`, `user_profiles`, `addresses`, `restaurants`, `dishes`, `carts`, `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_status_history`, `conversations`, `messages`).
   - Discrete `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` pooling via `pg.Pool` Object Method (no startup probes).

2. **Authentication Layer (`src/server/auth.ts`)**:
   - Dual Bearer verification: supports both Firebase ID tokens (Google OAuth sign-in via `firebase-admin`) and server-signed JWTs (email/password registration/login using `bcryptjs` and ephemeral `POST /api/eval/token` evaluation accounts).
   - Every authenticated route scopes queries strictly by `req.authUser.userId`.

3. **Guardrail & Pricing Layer (`src/server/guardrails.ts`, `src/server/eta.ts`)**:
   - Pure deterministic safety validators run inside `addToCart` and `previewOrder`.
   - Prompt-injection detector wraps untrusted restaurant description strings before returning them to MCP clients or Gemini.
   - Haversine distance calculator derives repeatable ETA (`prep_minutes + travel_minutes`) and delivery fees.

4. **Commerce & Order Lifecycle Layer (`src/server/commerce.ts`, `src/server/simulator.ts`, `src/server/events.ts`)**:
   - `previewOrder` persists a canonical SHA-256 `cartHash` and cryptographic `conf_<hex>` confirmation token with a 10-minute TTL.
   - `placeOrder` validates ownership, expiry, one-time consumption (`usedAt IS NULL`), restaurant open state, unchanged cart hash, and >₹2,000 explicit approval inside a PostgreSQL transaction.
   - State machine enforces valid transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, plus `CANCELLED` from `PLACED`/`ACCEPTED`) and broadcasts SSE events.

5. **Remote MCP Server (`src/server/mcp.ts`)**:
   - Uses `@modelcontextprotocol/sdk` `McpServer` + `StreamableHTTPServerTransport` at `POST /mcp`.
   - Exports `executeMcpTool(userId, name, args)` shared directly with the Genie AI Agent.

6. **Genie AI Agent (`src/server/agent.ts`)**:
   - Uses `@google/genai` Interactions API (`ai.interactions.create`) with `gemini-helium` and function declarations mirroring all 8 MCP tools.
   - Enforces a hard orchestrator gate blocking `place_order` unless explicit confirmation is present in the user turn or via the UI confirmation button.

7. **Web Application (`src/`)**:
   - React 19 + Vite + Tailwind CSS v4 + Framer Motion + Lucide icons.
   - Custom/evaluation Bearer tokens live strictly in memory (`src/lib/api.ts`) and are never written to `localStorage` or `sessionStorage`.
