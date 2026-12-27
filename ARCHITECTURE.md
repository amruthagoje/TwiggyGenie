# Architecture

Twiggy Genie separates its user-facing AI chat interface from its external MCP server while ensuring **every assistant and client passes through the exact same commerce business logic and backend guardrails** in [server.js](server.js).

## Request Flows

### 1. Web App & AI Assistant Selector Flow (Direct Internal Tool Execution)

```mermaid
flowchart LR
  UI["Web Frontend (public/app.js)"] -->|"POST /api/chat/stream (SSE)"| Chat["Genie Agent (server.js)"]
  Chat -->|"genie"| Local["Local NLU (public/genie-brain.js)"]
  Chat -->|"openai (stream: true)"| OpenAI["OpenAI Chat Completions API"]
  Chat -->|"anthropic (stream: true)"| Claude["Anthropic Messages API"]
  Local --> Exec["Shared Internal call(uid, tool, args)"]
  OpenAI --> Exec
  Claude --> Exec
  Exec --> Guard["Guardrails (diet, allergens, budget, open, confirmation_id)"]
  Guard --> DB[("db.json (atomic tmp + rename)")]
  Catalog["data/restaurants.json & data/dishes.json"] --> Guard
```

> **Important distinction:** In-app chat (`Genie AI`, `ChatGPT`, and `Claude`) calls the shared backend `call(uid, name, args)` function **directly in-process** rather than making an HTTP loopback request to `/mcp`. It executes the exact same 8 tool definitions, Zod/type validations, dietary/allergen filters, and cart snapshot checks as `/mcp`. Additionally, `place_order` is explicitly blocked inside free-text chat — orders can only be placed by clicking **Place Order** in the Order Preview confirmation modal (`POST /api/orders` with a valid `confirmation_id`).

### 2. External MCP Client Flow (Remote Streamable HTTP)

```mermaid
flowchart LR
  Client["External MCP Client (Cursor / Claude Desktop / Inspector)"] -->|"POST /mcp (Streamable HTTP + Bearer)"| Auth["Bearer Token Resolution (server.js)"]
  Auth --> MCP["Official MCP SDK (mcp.js)"]
  MCP --> Exec["Shared Internal call(uid, tool, args)"]
  Exec --> Guard["Guardrails (diet, allergens, budget, open, confirmation_id)"]
  Guard --> DB[("db.json")]
```

External MCP clients connect to `POST /mcp` using `Authorization: Bearer <token>`. `mcp.js` uses the official `@modelcontextprotocol/sdk` (`McpServer` + stateless `StreamableHTTPServerTransport` with `enableJsonResponse: true`) and converts all 8 tool definitions in `server.js` into strict Zod input schemas and typed output schemas with `readOnlyHint` and `destructiveHint` annotations. `GET /mcp` returns `405 Method Not Allowed` with `Allow: POST`.

### 3. Live Order Tracking Flow (SSE)

```mermaid
flowchart LR
  Client["Web App (EventSource)"] -->|"GET /api/orders/stream?token=..."| SSE["SSE Subscribers (server.js)"]
  Order["place_order / cancel_order"] --> SSE
  Timer["3s status poller"] --> SSE
```

Order status is derived from elapsed time since creation (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, or `CANCELLED`), so status survives server restarts automatically.

## Key Modules

| File | Responsibility |
|---|---|
| `server.js` | HTTP server, `.env` auto-loader, auth (`scrypt`), Commerce REST API, SSE streaming chat & order tracking, CORS, per-IP rate limiting, `/health`, 8 tool definitions, guardrails, atomic JSON persistence |
| `providers.js` | Real token-by-token SSE streaming for OpenAI (`stream_options.include_usage`) & Anthropic, timeout/abort handling, HTTP error classification, per-1M-token cost estimator, provider status (never leaks keys) |
| `mcp.js` | Official MCP SDK transport converting tool schemas to Zod and dispatching to `call()` |
| `public/genie-brain.js` | Dataset-trained English & Hinglish NLU engine shared by browser and Node |
| `public/app.js` | Responsive UI, sign-in glassmorphism, onboarding gate, AI Assistant Selector, streaming phase/trace indicators, stop-stream button, order preview modal, MCP Inspector tab |
| `eval.js` | Multi-provider (`genie`, `openai`, `anthropic`), Hinglish, adversarial & 9-case confirmation evaluation suite |
| `test.js` | Official MCP SDK client guardrail & protocol verification |

## Data Model & Rules

- **Users / Accounts / Sessions:** Stored in `db.json`. Passwords hashed with `scrypt` + 16-byte random salt (`timingSafeEqual`). Bearer tokens stored only as SHA-256 hashes.
- **Confirmations:** Keyed by random `cf_` ID; stores `uid`, `hash` (cart snapshot SHA-256), `profile_hash` (city + diet + sorted allergens SHA-256), `max` budget, `exp` (5-minute TTL), `high` (`total > ₹2,000`), and `used` flag.
- **ETA Calculation:** `max(prep_minutes of items in cart) + ceil(haversine_km / 25 * 60)`. User coordinates are derived deterministically from street address within city bounds when explicit `lat`/`lng` are absent.
- **Pricing:** `₹40` flat delivery fee + `5%` rounded tax on subtotal.
- **Catalog Sanitization:** Untrusted restaurant `description` fields are stripped from all API responses, tool outputs, and `public/catalog.json`.

## Trade-offs & Scaling Limits

- Single-process Node server with atomic temp-file-and-rename JSON persistence (`db.json.tmp` → `db.json`). Ideal for local evaluation and single-instance deployment, but **must** move to PostgreSQL/Redis transactions before horizontal scaling.
- In-memory rate limiting resets on process restart and is per-process.
- Evaluation tokens created via `POST /api/eval/token` do not expire automatically.
