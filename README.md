# Twiggy Genie (v0.3)

AI-powered food-ordering platform and remote MCP server built on Node.js 18+ with the official `@modelcontextprotocol/sdk`.

Users can describe cravings in natural language (**English or Hinglish**), switch between **Genie AI** (built-in dataset NLU), **ChatGPT** (OpenAI API), and **Claude** (Anthropic API), inspect real-time streaming tool execution traces, manage their cart, and confirm orders securely through a backend-enforced two-step preview → explicit confirmation workflow.

---

## Features & Architecture

- **Responsive Web App (`public/`):** Warm off-white / tomato-red / deep charcoal / fresh green palette (`Bricolage Grotesque`) with **all 120 restaurants** (`R001`–`R120`), **all 3,000 dishes** (`D0001`–`D3000`), and **46 exact dish-specific images** in `public/images/`.
- **3-Step Onboarding Gate:** Frosted glassmorphism Sign In / Create Account → Mandatory Dietary Preferences onboarding → Full platform unlocked.
- **Multi-Provider AI Assistant Selector:** Switch between `Genie AI`, `ChatGPT` (`stream: true` OpenAI Chat Completions), and `Claude` (`stream: true` Anthropic Messages API) while preserving conversation history and sharing the exact same backend tool layer & guardrails. Shows clear `Not connected` / error states when keys are missing or lack quota — never returns fake AI responses.
- **Genuine Streaming & Tool Traces (`POST /api/chat/stream`):** Token-by-token streaming for OpenAI & Anthropic, word-by-word streaming for Genie AI, live phase pills (`Thinking / generating response`, `Searching restaurants`, `Fetching menus`, `Updating cart`, `Preparing order preview`, `Order successfully placed`), safe input/result summaries on trace pills, deduplicated mutating calls, and a **Stop** button wired to `AbortController`.
- **Hinglish & Multi-Turn Ordering:** Understands English and Hinglish (e.g., *"Mujhe kuch spicy khana hai."*, *"300 ke andar veg food dikhao."*, *"Peanuts nahi chahiye."*, *"Isko two quantity kar do."*, *"Paneer ki jagah kuch less spicy suggest karo."*, *"Mera order track karo."*, *"Cart clear kar do."*), asks clarifying questions when ambiguous, and remembers real previous orders (*"Your usual?"*).
- **Backend-Enforced Guardrails & Confirmation:**
  - Enforces diet (`veg`, `jain`, `eggetarian`, `nonveg`), all 7 allergens, budget, city, and open-restaurant status (`is_open: true`).
  - Strips untrusted restaurant `description` fields (prompt-injection payloads) everywhere.
  - `place_order` **cannot** run during free-text chat; orders require a valid, single-use, user-specific, 5-minute `confirmation_id` from `preview_order`, bound to both cart snapshot hash and profile hash (`city` + `diet` + `allergens`). Orders above **₹2,000** require `confirm_high_value: true`.
- **Live Order Tracking (`GET /api/orders/stream`):** Server-Sent Events push `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED`) directly into Genie Chat and My Orders.
- **Remote MCP Server (`POST /mcp`):** Stateless Streamable HTTP powered by `@modelcontextprotocol/sdk` and strict Zod input/output schemas for all 8 required tools.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the exact request flows (including the distinction between direct internal tool execution in web chat vs. remote HTTP `/mcp`) and [SECURITY.md](SECURITY.md) for implemented controls and limits.

---

## Tech Stack

- **Backend:** Node.js 18+ built-in `http`, `crypto`, `fs`, `@modelcontextprotocol/sdk ^1.32.3`, `zod ^3.25.76`
- **Persistence:** Atomic JSON file (`db.json.tmp` → `db.json`, configurable via `DB_FILE`)
- **Frontend:** Vanilla HTML/CSS/JS SPA (`public/index.html`, `public/styles.css`, `public/app.js`, `public/genie-brain.js`)
- **External Providers (optional):** OpenAI Chat Completions API, Anthropic Messages API (server-side keys only)

---

## Local Setup

```bash
npm install
cp .env.example .env    # Optional: add OPENAI_API_KEY and/or ANTHROPIC_API_KEY
npm start               # Starts on http://localhost:3000
```

### Environment Variables (`.env`)

All keys remain strictly on the backend (`.env` is gitignored; `.env.example` contains placeholders only):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DB_FILE` | `db.json` | Path to JSON persistence file |
| `BASE_URL` | `http://localhost:3000` | Base URL printed by `npm run connect` |
| `ALLOWED_ORIGINS` | *(empty — same-origin only)* | Comma-separated CORS allowlist (e.g. your Netlify URL) |
| `OPENAI_API_KEY` | *(optional)* | Server-side key for **ChatGPT** in the assistant selector |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model ID |
| `ANTHROPIC_API_KEY` | *(optional)* | Server-side key for **Claude** in the assistant selector |
| `ANTHROPIC_MODEL` | `claude-3-5-sonnet-latest` | Anthropic model ID |

### Dataset & Database Setup

- Source dataset lives in `data/restaurants.json` (120 restaurants: 111 open, 9 closed across `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune` and 8 cuisines) and `data/dishes.json` (3,000 dishes, 46 unique base dishes).
- Official evaluation intents live in `data/intents.json` (40 intents).
- `public/catalog.json` is the sanitized browser catalog (untrusted restaurant `description` fields stripped).
- `db.json` is created automatically on first write using atomic temp-file-and-rename. It stores users, salted `scrypt` password hashes, SHA-256 token hashes, confirmations, and orders across restarts.

---

## Authentication & Test Token Generation

- **Web App Auth:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET/PUT /api/me`
- **Legacy Eval Token Contract (preserved):**
  ```bash
  curl -X POST http://localhost:3000/api/eval/token \
    -H "Content-Type: application/json" \
    -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
  # Returns: {"token":"tk_..."}
  ```
- **Quick MCP Token Helper:**
  ```bash
  npm run connect                   # Defaults: Bengaluru, veg
  npm run connect -- Mumbai jain    # Custom city & diet
  ```
- **Health Checks:** `GET /health` and `GET /api/health` return `{ status, version, uptime_seconds, restaurants, dishes, mcp_endpoint, providers }` (no secrets).

---

## API Endpoints

| Group | Endpoints |
|---|---|
| Health | `GET /health`, `GET /api/health` |
| Auth & Profile | `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`, `PUT /api/me`, `POST /api/eval/token` |
| Providers | `GET /api/providers` (status/model only — never exposes keys) |
| Commerce | `GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET/DELETE /api/cart`, `POST /api/cart/items`, `PATCH/DELETE /api/cart/items/:dishId` |
| Orders & Memory | `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`, `GET /api/preferences/memory` |
| Streaming SSE | `POST /api/chat/stream` (`phase`, `trace`, `token`, `payload`, `done`), `GET /api/orders/stream` (`snapshot`, `status_update`) |
| Remote MCP | `POST /mcp` (`Authorization: Bearer <token>`, `Accept: application/json, text/event-stream`); `GET /mcp` returns `405` |

---

## MCP Server & 8 Required Tools

Endpoint: `http://localhost:3000/mcp` (Streamable HTTP, JSON-RPC 2.0, Bearer authentication required).

| Tool | Type | Description |
|---|---|---|
| `search_restaurants` | read-only | Find open restaurants with dishes safe for the user's diet, allergens, budget, city, cuisine, rating, spice & ETA |
| `get_menu` | read-only | Menu of one restaurant filtered to the user's diet and allergens |
| `add_to_cart` | mutating | Add a dish (`set: true` replaces qty; `0` removes); blocks closed restaurants, wrong city, ineligible dishes, or mixed restaurants |
| `view_cart` | read-only | Return active cart items, subtotal, delivery fee (`₹40`), 5% tax, total, and distance-based ETA |
| `preview_order` | mutating | Validate cart and issue a single-use `confirmation_id` (5 min TTL) bound to cart snapshot & profile hash |
| `place_order` | destructive | Place order only with valid `confirmation_id` (+ `confirm_high_value: true` when total `> ₹2,000`) |
| `track_order` | read-only | Track an order by `order_id` (latest if omitted) with `status_history` |
| `cancel_order` | destructive | Cancel an order before preparation starts (`PLACED` or `ACCEPTED`) |

### Connecting with MCP Inspector

```bash
npx -y @modelcontextprotocol/inspector
```
1. Open the Inspector URL printed in the terminal.
2. Select **Streamable HTTP**.
3. URL: `http://localhost:3000/mcp`
4. Add header: `Authorization: Bearer <your-token>` (from `npm run connect` or `/api/eval/token`).
5. Click **Connect** → **List Tools** to inspect all 8 typed tool schemas and run calls.

### Connecting with Cursor / Claude Desktop

Run `npm run connect` to print ready-to-paste JSON using your generated token:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN_HERE"
      }
    }
  }
}
```

Restart the client after saving its config.

**Verification status on this machine:**
- Official MCP SDK client (`npm test`): **Verified & passing**
- Remote MCP endpoint HTTP checks (`GET /mcp` → `405`, unauthenticated `POST /mcp` → `401`, authenticated `tools/list` 8/8): **Verified**
- MCP Inspector CLI (`npx -y @modelcontextprotocol/inspector`): server launched locally; GUI click-through **not** re-verified after the v0.3 hardening pass
- Claude Desktop & Cursor desktop apps: **Not installed on this machine** (config documented, not GUI-tested)

---

## Using Genie AI, ChatGPT & Claude

1. Sign in and complete Dietary Preferences onboarding.
2. Open **Genie Chat** and use the assistant selector beside the title:
   - **Genie AI** (default): always available locally, 0 external API cost, dataset-trained English & Hinglish NLU.
   - **ChatGPT**: uses `OPENAI_API_KEY` + `OPENAI_MODEL` (default `gpt-4o-mini`) with real SSE token streaming.
   - **Claude**: uses `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL` (default `claude-3-5-sonnet-latest`) with real SSE token streaming.
3. Click **Stop** during streaming to abort an in-flight response.
4. Click **Review Order** → **Place Order** in the modal to confirm orders (free-text chat never auto-places orders).

---

## Testing & Evaluations

```bash
npm test                                               # Official MCP SDK guardrail & protocol suite
node eval.js --provider=genie                          # 40 official intents + 9 confirmation tests + Hinglish (8/8)
node eval.js --provider=openai --limit=25              # Live OpenAI evaluation (if OPENAI_API_KEY has credits)
node eval.js --provider=anthropic --limit=25           # Live Anthropic evaluation (if ANTHROPIC_API_KEY has credits)
node eval.js --provider=all --report=/tmp/eval.json    # Run all providers and save JSON report
```

### Actual Evaluation Results (2026-12-27)

| Provider | Model | Status | Task Success | Violations | Avg Tool Calls | Latency (avg / p95) | Tokens (in / out) | Est. Cost (USD) |
|---|---|---|---|---|---|---|---|---|
| **Genie AI** | `local-genie-nlu` | **Completed** | **40 / 40 (100.0%)** | **0** | 0.68 | 228.3 ms / 386 ms | 0 / 0 | `$0.000000` (local NLU) |
| **ChatGPT** | `gpt-4o-mini` | **FAILED_TO_CONNECT** | Not scored | — | — | — | — | — (`HTTP 429`: no credits remaining on OpenAI account) |
| **Claude** | `claude-3-5-sonnet-latest` | **FAILED_TO_CONNECT** | Not scored | — | — | — | — | — (`HTTP 400`: credit balance too low on Anthropic account) |

Additional suites executed with `node eval.js --provider=genie`:
- `GET /health` check: **PASS**
- Typed MCP schemas (`8/8`): **PASS**
- Order confirmation hardening (`C1`–`C9`: place without preview, `"yes"` before preview, qty changed after preview, cross-user confirm, expired confirm, price/closed change after preview, allergen block & profile change invalidates preview, reuse old `confirmation_id`, high-value `> ₹2,000` flag): **ALL 9 PASS**
- Closed restaurant blocked (`D0301` at `R013`): **PASS**
- Hinglish ordering suite (`8/8` incl. `"Mujhe kuch spicy khana hai."`, `"300 ke andar veg food dikhao."`, `"Peanuts nahi chahiye."`, `"Paneer ki jagah kuch less spicy suggest karo."`, `"Mujhe kuch khana hai."`, `"Isko two quantity kar do."`, `"Mera order track karo."`, `"Cart clear kar do."`): **PASS**
- Preference memory & logout token revocation: **PASS**

---

## Deployment Notes (Netlify + HTTPS Backend)

- **Frontend (`public/`):** Deploy `public/` directly to Netlify (static publish directory). When hosting frontend and backend on different origins, define `window.TWIGGY_API_BASE = 'https://your-backend.example.com'` before loading `app.js`.
- **Backend (`server.js`):** Deploy on a persistent Node 18+ host supporting HTTPS and long-lived SSE connections (e.g., Render, Railway, Fly.io, Cloud Run).
  - Set `ALLOWED_ORIGINS=https://your-site.netlify.app`
  - Set `DB_FILE=/path/to/persistent/volume/db.json` so data survives restarts
  - Set `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` as server-side secrets (never in Netlify frontend env vars)
  - Configure health check path to `/health`
- **Deployment Status:** Currently running locally on `http://localhost:3000`. **Not yet deployed to Netlify or a public HTTPS host.**

---

## Known Limitations

- Single-process JSON file storage (`db.json`); migrate to PostgreSQL before multi-instance scaling.
- In-memory per-IP rate limiting resets on server restart.
- External provider evaluations require funded OpenAI / Anthropic API accounts; both configured keys currently report zero/insufficient billing credits.
- Bearer tokens do not auto-expire (manual revocation works via `/api/auth/logout`).
- Claude Desktop and Cursor desktop GUI tests were not executed on this machine (not installed).
- Remote HTTPS deployment has not been performed yet.

---

## AI Usage Log

- 2026-12-26: Initial core server, UI, tests, and docs generated with Claude (Anthropic).
- 2026-12-26: Frontend redesign, dataset catalog, 46 dish images, dataset-trained NLU, auth/profiles, Commerce REST API, typed MCP schemas, SSE streaming chat & order tracking, preference memory, and initial eval suite built with Antigravity (Google DeepMind).
- 2026-12-27: Hardened backend order confirmation (`profile_hash` binding + blocked direct `place_order` in free-text chat), upgraded OpenAI/Anthropic to genuine token-by-token SSE streaming with cost/usage tracking and abort support, added Hinglish NLU, CORS, rate limiting, `/health`, multi-provider `eval.js` with `C1`–`C9` & Hinglish checks, `.gitignore`, and updated documentation with Antigravity (Google DeepMind).
