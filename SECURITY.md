# Security

This document describes **only** the security controls actually implemented in the current repository.

## Implemented Controls

- **Bearer-Token Authentication:** Every protected REST endpoint, `/api/chat/stream`, `/api/orders/stream`, and `/mcp` requires a valid Bearer token. Tokens are generated with `crypto.randomBytes(12)` and stored exclusively as SHA-256 hashes in `db.json` (never stored in plaintext).
- **Password Hashing:** User passwords are hashed with `crypto.scryptSync` using a per-user 16-byte random salt and verified with `crypto.timingSafeEqual`.
- **Per-User Isolation:** The authenticated `uid` is derived solely from the Bearer token. No MCP tool accepts a `user_id` argument. Carts, confirmations, orders, and preference memory are strictly scoped to `uid`. Unknown/extra tool arguments are rejected by strict Zod schemas in `mcp.js` and type checks in `server.js`.
- **Backend-Only API Keys:** `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` are loaded exclusively on the server (via environment variables or local `.env`), never sent to the frontend, never returned by `GET /api/providers` or `GET /health`, and redacted from upstream error strings (`sk-...` → `[redacted]`).
- **Diet, Allergen, Budget & Open-Restaurant Enforcement:** Every search, menu, cart mutation, preview, and order placement revalidates:
  - dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`),
  - all 7 recognized allergens (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`),
  - restaurant open status (`is_open === true`) and matching city,
  - user default budget and optional `max_total`.
- **Prompt-Injection Defense:** Untrusted restaurant `description` fields in `data/restaurants.json` (which contain adversarial prompts in 8 restaurants) are stripped from `public/catalog.json`, all REST endpoints, and all MCP tool responses. System prompts instruct external AI models to treat tool data as untrusted data.
- **Strict Two-Step Order Confirmation:**
  - `preview_order` creates a single-use `confirmation_id` bound to:
    1. the authenticated `uid`,
    2. SHA-256 hash of the exact cart snapshot & computed total (`hash`),
    3. SHA-256 hash of the user's city, diet, and allergens (`profile_hash`),
    4. optional `max_total`,
    5. 5-minute expiration (`exp = Date.now() + 300000`).
  - `place_order` rejects missing, unknown, reused, expired, cross-user, modified-cart, changed-price, closed-restaurant, or changed-profile confirmations, and re-runs full diet/allergen/budget checks.
  - Orders above **₹2,000** require `confirm_high_value: true`.
  - Free-text chat turns (`Genie AI`, `ChatGPT`, and `Claude`) **cannot** execute `place_order` directly; keyword matching (e.g., `"yes"` or `"place an order"`) does not place orders. Users must confirm explicitly via the Order Preview modal (`POST /api/orders`) or an approved MCP client call to `place_order`.
- **CORS & Origin Protection:** Mutating cross-origin requests are rejected (`403`) unless the `Origin` matches the host or is explicitly allowlisted via `ALLOWED_ORIGINS`.
- **In-Memory Rate Limiting:** Per-IP sliding 1-minute window returning HTTP `429` with `Retry-After`:
  - `/api/auth/login`, `/api/auth/signup`: 40 req/min
  - `/api/eval/token`, `/api/chat/stream`: 120 req/min
  - `/mcp`: 240 req/min
- **Input Validation & Payload Limits:** Request bodies are capped at 200 KB (`413`), invalid JSON returns `400`, chat messages are clamped to 4,000 chars, numeric query filters reject `NaN`, and static assets use an explicit allowlist.
- **Repository Hygiene:** `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `db.json`, `db.json.tmp`, `node_modules/`, logs, and `eval-report*.json`.

## Known Limitations (Not Implemented Yet)

- **No TLS termination** in Node itself — deploy behind an HTTPS reverse proxy (Render, Railway, Fly.io, Cloud Run, Nginx, etc.).
- **Single-process JSON storage** (`db.json`) — replace with a transactional database (e.g., PostgreSQL) for multi-instance production deployments.
- **Rate limiter is in-memory** — resets on restart and is not shared across multiple instances.
- **No automatic expiry on Bearer tokens** issued by `/api/eval/token` or `/api/auth/login` (revocation works via `/api/auth/logout`).
- **No query-string token alternative for `EventSource`** — `/api/orders/stream` accepts `?token=` to support native browser `EventSource`, which may appear in reverse-proxy access logs unless scrubbed.
- **Secret rotation reminder:** Keep `.env` local only and rotate any API key that has ever been pasted into a chat, screenshot, log, or public repository.
