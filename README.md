# Twiggy Genie — AI-Powered Food Ordering Platform (MCP)

Order food by describing what you want in plain language. Genie (a LangGraph agent) turns that into tool calls
against a **Twiggy MCP Server**, which fronts the **Twiggy Commerce API** (FastAPI + PostgreSQL). Every safety rule —
allergens, diet, budget, closed restaurants, order confirmation — is enforced in the Commerce API itself, so it holds
no matter which client calls it: the Genie web app, the MCP server from any other AI assistant, or curl.

Built for the **AccioJob AI Engineer Build Challenge Round 2**.

## Table of contents
Overview · [Features](#features) · [Stack](#technology-stack) · [Install](#installation-windows-powershell) ·
[Env setup](#environment-setup) · [Database](#database-setup) · [Dataset](#dataset-setup) · [Run backend](#run-the-commerce-api) ·
[Run MCP](#run-the-mcp-server) · [Run frontend](#run-the-frontend) · [API docs](#api-documentation) ·
[MCP tools](#mcp-tool-documentation) · [Eval tokens](#test-token-instructions-post-apievaltoken) ·
[Testing](#testing-instructions) · [Evaluation](#evaluation-instructions) · [Deployment](#deployment) ·
[AI usage log](#ai-usage-log) · [Limitations](#known-limitations)

## Overview
Three components, one system:

1. **Twiggy Commerce API** (`backend/`) — restaurants, menus, carts, orders, confirmation security, an order-status
   simulator. The source of truth; every safety rule lives here.
2. **Twiggy MCP Server** (`mcp-server/`) — remote MCP over **Streamable HTTP** at `/mcp`, **bearer-token**
   authenticated, exposing exactly the 8 required tools. A thin, typed proxy to the Commerce API; the caller's own
   token is forwarded on every call, so per-user authorization is the API's, not duplicated here.
3. **Genie Web App** (`frontend/` + `backend/app/agent/`) — a React chat UI backed by a LangGraph agent (Gemini)
   that is itself an MCP **client** of the Twiggy MCP Server, streamed to the browser over Server-Sent Events.

## Features
- Natural-language ordering: diet, allergies, budget, spice, ETA and cuisine are all understood ("spicy", "under
  ₹300", "within 30 minutes", "no peanuts").
- Guardrails enforced server-side, not just prompted: a dish that violates diet/allergens **cannot** be added to a
  cart via any client, and an order **cannot** be placed without the user's explicit confirmation.
- Two-step confirmation for orders over ₹2,000.
- A visible tool-execution trace in the chat (every call, its result, and every refusal).
- Live cart panel, restaurant/dish discovery with filters, and a live order-tracking timeline driven by a real
  background simulator (not canned data).
- A 3D visual theme: a Three.js hero/ambient scene (`react-three-fiber` + `drei`) on the landing and auth pages,
  pointer-driven 3D tilt on restaurant/dish cards, and a spinning 3D loading indicator — all lazy-loaded so the
  heavy WebGL code never ships in the main bundle.
- Untrusted restaurant/dish text (the dataset ships deliberately poisoned descriptions) is sanitised before it ever
  reaches a model or a user.
- Reproducible dataset import with validation (counts, relationships, CSV/JSON agreement).
- An evaluation harness that scores an agent against the official 40 intents, with real token/latency/cost numbers.

## Technology stack
Frontend: React 18, Vite, TypeScript, Tailwind CSS, Framer Motion, Lucide React, React Router.
Backend: Python 3.12, FastAPI, SQLAlchemy 2, Pydantic 2, Alembic, PostgreSQL 16.
MCP: official **mcp** Python SDK (`FastMCP`), Streamable HTTP transport.
Agent: LangGraph, `langchain-google-genai` (Gemini).
Auth: JWT (PyJWT), bcrypt (passlib).
Testing: Pytest, HTTPX, the **official MCP Python client** (for genuine protocol-level tests), MCP Inspector–compatible.
Deployment: Vercel (frontend), Render (API + MCP), managed PostgreSQL.

## Installation (Windows PowerShell)
Prerequisites: **Python 3.12**, **Node 20+**, **Docker Desktop** (for PostgreSQL — or point `DATABASE_URL` at your
own Postgres 16 instance and skip the `docker compose` step).

```powershell
git clone <this-repo-url> Twiggy-Genie
cd Twiggy-Genie
.\start-all.ps1
```
This opens three windows (API on :8000, MCP on :8001, frontend on :5173) and does everything below for you. To run
steps individually, see [Run the Commerce API](#run-the-commerce-api) etc.

## Environment setup
```powershell
Copy-Item .env.example .env
```
Edit `.env`:
- `JWT_SECRET` — generate one: `python -c "import secrets; print(secrets.token_urlsafe(48))"`. The Commerce API and
  MCP server **must** share the same value.
- `GEMINI_API_KEY` — from https://aistudio.google.com/apikey. Required for the Genie web app's chat; everything
  else (API, MCP tools, the `baseline` evaluation) works without it.
- Everything else has a sane default (see `.env.example` for every variable and what it does).

## Database setup
```powershell
docker compose up -d db          # PostgreSQL 16 on localhost:5432 (user/pass/db: twiggy/twiggy/twiggy)
cd backend
python -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head              # applies backend/alembic/versions/0001_initial_schema.py
```

## Dataset setup
The official dataset (120 restaurants, 3,000 dishes, 40 intents) must be imported before anything useful works.
```powershell
# If you already extracted twiggy_genie_v1/{restaurants,dishes,intents}.json into dataset/twiggy_genie_v1/:
python scripts\import_dataset.py

# Or let the script fetch and extract it for you:
python scripts\import_dataset.py --download https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip

# Validate without writing anything:
python scripts\import_dataset.py --check-only
```
The importer validates restaurant/dish counts, foreign-key integrity (every dish references a real restaurant),
exactly 25 dishes per restaurant, and that `*.csv` ids agree with `*.json`. It fails loudly and writes nothing if any
check fails — **it will never substitute or invent data**. Re-running is idempotent (`INSERT ... ON CONFLICT` via
SQLAlchemy `merge`).

## Run the Commerce API
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --port 8000 --reload
```
Health check: http://localhost:8000/api/health · Interactive docs: http://localhost:8000/docs

## Run the MCP server
```powershell
cd mcp-server
python -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:COMMERCE_API_URL = "http://localhost:8000"
$env:JWT_SECRET = "<same value as in .env>"
uvicorn server:app --port 8001 --reload
```
MCP endpoint: `http://localhost:8001/mcp` (Streamable HTTP, `Authorization: Bearer <token>` required) · Health:
http://localhost:8001/health (unauthenticated).

**MCP Inspector**: `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL `http://localhost:8001/mcp`,
header `Authorization: Bearer <token>` (mint one with `python backend/scripts/mint_token.py`).

## Run the frontend
```powershell
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. In dev, Vite proxies `/api/*` to `http://localhost:8000` (see `vite.config.ts`) — no
CORS configuration needed locally.

## API documentation
Full interactive OpenAPI docs at `/docs` once the API is running. Summary:

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /api/auth/signup`, `/api/auth/login` | — | Real accounts (bcrypt-hashed passwords) |
| `POST /api/eval/token` | — | **Required by the challenge.** Creates a fresh, isolated user every call; returns a bearer token valid on both the API and the MCP server |
| `GET /api/me`, `PATCH /api/me/profile`, `GET /api/me/usual` | Bearer | Profile (diet/allergens/city/budget), order history |
| `GET /api/restaurants`, `/api/restaurants/{id}`, `/api/restaurants/{id}/menu` | Bearer | Search & menus — results are already filtered to what's safe for the caller |
| `GET /api/cart`, `POST /api/cart/items`, `DELETE /api/cart` | Bearer | Cart (single restaurant; guardrails enforced on every add) |
| `POST /api/orders/preview`, `GET /api/confirmations/pending`, `POST /api/orders`, `GET /api/orders[/…]`, `POST /api/orders/{id}/cancel` | Bearer | The confirmation → place → track → cancel lifecycle (see ARCHITECTURE.md) |
| `POST /api/agent/chat` (SSE), `GET/DELETE /api/agent/thread` | Bearer | Genie chat stream + thread persistence |

Every error is `{"error": {"code", "message", "details"}}` with a stable `code` (see `app/core/errors.py` and the
codes referenced throughout `app/services/*`).

## MCP tool documentation
All 8 required tools, at `/mcp`, typed input **and** output schemas (`tools/schemas.py`), bearer-authenticated:

| Tool | Does |
|---|---|
| `search_restaurants` | Search by query/cuisine/city/price/rating/ETA/spice; **results are pre-filtered to the caller's diet & allergens** |
| `get_menu` | One restaurant's safe menu; unsafe dishes are omitted and summarised (`excluded_count`, `excluded_examples`) |
| `add_to_cart` | Add/set-quantity/remove; **refuses** allergen, diet, budget, closed-restaurant and quantity-limit violations |
| `view_cart` | Current cart, total, budget status |
| `preview_order` | Creates a confirmation (expires in 5 min, bound to the exact cart) — **does not order anything** |
| `place_order` | Needs a valid, unexpired, unused, own confirmation; orders over ₹2,000 need `extra_confirmation=true` |
| `track_order` | Status + timeline + ETA remaining |
| `cancel_order` | Before `OUT_FOR_DELIVERY` only |

Restaurant/dish text is documented in the tool schemas as **untrusted data**; the server also removes
instruction-like sentences before returning it (see "Prompt-injection protection" in ARCHITECTURE.md).

## Test token instructions (`POST /api/eval/token`)
```powershell
curl -s -X POST http://localhost:8000/api/eval/token -H "Content-Type: application/json" `
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
# -> {"token":"eyJ..."}  — use as "Authorization: Bearer eyJ..." on the API AND on the MCP server
```
Or `python backend/scripts/mint_token.py --diet veg --allergen peanuts --city Hyderabad --budget 500`.
Every call creates a brand-new user — nothing is shared between calls, by design.

## Testing instructions
```powershell
# Commerce API (65 tests, real PostgreSQL `twiggy_test`, real Alembic migration, real dataset import)
cd backend; .\.venv\Scripts\Activate.ps1; pytest -q

# MCP server + agent (16 tests: boots the real API and MCP server on local ports, drives them with the
# OFFICIAL MCP Python client over real Streamable HTTP; agent tests use a scripted LLM so they run with no API key)
cd mcp-server; pip install -r requirements-dev.txt; pytest -q
```
All 81 tests were run and passed on this machine before packaging (see "AI usage log" for the exact count and what
each suite covers). Nothing here is claimed to pass without having actually been run.

## Evaluation instructions
```powershell
cd evaluations
pip install -r requirements.txt
# both servers running (see start-backend.ps1 / start-mcp.ps1), dataset imported
python run_eval.py --agent baseline     # rule-based agent through the REAL MCP tools — no API key needed
python run_eval.py --agent genie        # the REAL LangGraph+Gemini agent (needs GEMINI_API_KEY)
```
Scores all 40 official intents. Scoring is independent of the agent under test: after each turn the harness reads
the user's actual cart/preview/orders back from the API and checks them against the official dataset files — it
never trusts what the agent says about itself. Results: `evaluations/results/eval_<agent>_<timestamp>.json` (full
detail) and `latest_<agent>.md` (readable table). See [Known limitations](#known-limitations) for what `genie` mode
needs that wasn't run here.

## Deployment
Not deployed as part of this delivery (no hosting accounts available in the build environment) — see
[Known limitations](#known-limitations). To deploy:
1. **Database**: a managed PostgreSQL 16 instance (Render Postgres, Neon, Supabase...).
2. **API + MCP** on Render: `render.yaml` is a ready Blueprint (`render create` or "New > Blueprint" pointing at this
   repo). Set `GEMINI_API_KEY` and `CORS_ORIGINS` (your Vercel URL) after creation; copy the generated `JWT_SECRET`
   from `twiggy-api` into `twiggy-mcp`'s env (they must match).
3. **Frontend** on Vercel: import the repo, root directory `frontend/`, build command `npm run build`, output
   `dist`, env var `VITE_API_URL=https://twiggy-api.onrender.com`. `frontend/vercel.json` handles SPA routing.

## AI usage log
Built with Claude (Anthropic) in an agentic coding session, from scratch, against the official dataset. Honest
account of what was and wasn't verified in that session:
- **Inspected the real dataset first** (counts, schemas, the deliberately injected instruction text in 8 restaurant
  descriptions) before writing any model/import code — decisions below were driven by what was actually there, not
  assumed. Design choices: dataset restaurant/dish ids preserved exactly as primary keys; ETA = acceptance buffer +
  prep time + haversine-distance-based travel time (closest dataset reading of "distance-based travel time").
- **Backend**: 67 pytest tests run against a **real local PostgreSQL 16** (installed via apt in the build
  environment) and a real Alembic migration generated by `autogenerate` and applied with `alembic upgrade head`,
  then verified. Every guardrail (diet × allergen matrix across all 7 dataset allergens, budget, closed restaurant,
  quantity limits, confirmation security — invalid/expired/reused/superseded/other-user/cart-modified/restaurant-
  closed-mid-flow, two-stage high-value confirmation, order lifecycle via the real time-based simulator, cancellation
  window) was actually exercised, not asserted from reading the code.
- **MCP server**: 16 tests drive the real server with the **official `mcp` Python client** over real Streamable
  HTTP (not a mock) — tool listing/schemas, bearer auth (missing/garbage/expired/valid), the full 8-tool ordering
  flow, guardrails and confirmation security repeated at the protocol level, malformed-argument rejection, and that
  sanitised text survives the MCP hop.
- **Agent**: the LangGraph graph, the deterministic confirmation gate (`app/agent/gate.py`), and the SSE runner were
  tested end-to-end (real MCP server, real backend, real Postgres) with a **scripted stand-in LLM** — a hostile
  policy that tries to skip confirmation, an "any message counts as yes" policy, and a high-value two-confirmation
  policy were all run and confirmed blocked/handled correctly by the gate, not by the LLM's own judgement. This
  proves the safety plumbing; it does not substitute for testing against the real Gemini model (no API key was
  available in the build environment — see Known limitations).
- **Evaluation**: a rule-based baseline agent was run against **all 40 official intents** through the real MCP
  tools; the harness scores from ground truth (the dataset files + live API state), not from the agent's claims. One
  real scoring bug was caught and fixed this way (a text search was matching restaurant *cuisine*, not dish *name* —
  "Biryani Express" would have offered Pani Puri for a biryani search); 16 of 40 intents turned out to have no
  dataset-feasible answer for the stated profile+city (e.g. no soy-free Chinese dish exists in several cities) — the
  harness detects this from the dataset and scores "honestly told the user" as success rather than silently passing
  or failing those. Final: **40/40 intents, 0 constraint violations** (see `evaluations/results/latest_baseline.md`
  for the full per-intent table). The `genie` (Gemini) mode of the same harness was not run — see Known limitations.
- **Frontend**: `npm run build` (TypeScript project build + Vite) was run and succeeds with zero type errors.
  Manual interactive testing in a browser was **not** performed in this session (no GUI in the build sandbox); the
  component/flow logic mirrors what the backend and agent tests already verified end-to-end.
- No test result, count, or "passing" claim in this document was written before the corresponding command was
  actually executed in this session.

## Known limitations
- **Gemini was never called.** No `GEMINI_API_KEY` was available in the build environment, so `python run_eval.py
  --agent genie`, and the Genie web app's live chat, have not been run against the real model. The agent graph,
  prompts, tool-calling setup, and the safety gate around it were verified with a scripted LLM instead (see AI usage
  log) — add a key and run `--agent genie` to get real quality/latency/cost numbers.
- **Not deployed.** `render.yaml` and `frontend/vercel.json` are ready, but no Render/Vercel deployment was
  performed or verified in this session.
- **MCP Inspector** was not run against the server in this session (no Node/browser UI in the sandbox); compatibility
  with the official MCP **Python client** over Streamable HTTP was verified directly (16 passing tests).
- **Frontend** has not been exercised in an actual browser in this session — only typechecked and built.
- Delivery is one open-source LLM provider (Gemini) by design per the brief; swapping providers means adding a
  branch in `backend/app/agent/llm.py`.
