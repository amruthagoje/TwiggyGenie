'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Twiggy Genie — Persistence Layer (Supabase Postgres over HTTPS, with local db.json fallback)
 *
 * - Automatically activates Supabase when SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and
 *   SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) are set in server environment variables.
 * - Uses Node 18+ built-in fetch (zero extra npm dependencies, zero TCP pool exhaustion on Vercel).
 * - Never exposes Supabase secret keys to clients or error messages.
 * - Falls back seamlessly to atomic local JSON file storage (db.json) for local dev, npm test,
 *   and eval.js when Supabase credentials are absent.
 */

const REQUEST_TIMEOUT_MS = 10_000;

function createStore() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const isSupabase = Boolean(supabaseUrl && supabaseKey);

  // Local file fallback (always initialized for test.js/eval.js compatibility when !isSupabase)
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const configuredDb = (process.env.DB_FILE || '').trim();
  const dbPath = configuredDb
    ? (isServerless && !path.isAbsolute(configuredDb)
        ? path.join('/tmp', path.basename(configuredDb))
        : path.resolve(configuredDb))
    : (isServerless ? path.join('/tmp', 'db.json') : path.join(__dirname, 'db.json'));

  if (!isSupabase) {
    if (isServerless && configuredDb && !path.isAbsolute(configuredDb)) {
      console.warn(`[twiggy-genie] Relative DB_FILE="${configuredDb}" redirected to writable serverless path ${dbPath}`);
    } else if (isServerless && !configuredDb) {
      console.warn('[twiggy-genie] Supabase env vars not set in serverless environment; using ephemeral storage at ' + dbPath);
    }
  }

  const rawDb = !isSupabase && fs.existsSync(dbPath)
    ? JSON.parse(fs.readFileSync(dbPath, 'utf8'))
    : {};
  const db = {
    users: rawDb.users || {},
    accounts: rawDb.accounts || {},
    sessions: rawDb.sessions || {},
    confirms: rawDb.confirms || {},
    orders: rawDb.orders || {},
  };

  const saveFile = () => {
    if (isSupabase) return;
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dbPath + '.tmp', JSON.stringify(db));
    fs.renameSync(dbPath + '.tmp', dbPath);
  };

  /* ---------- Supabase PostgREST Helpers ---------- */
  const authHeaders = (extra = {}) => {
    const h = {
      apikey: supabaseKey,
      'content-type': 'application/json',
      ...extra,
    };
    // Legacy service_role keys are JWTs (eyJ...); modern sb_secret_* keys work via apikey alone
    if (supabaseKey.startsWith('eyJ')) {
      h.authorization = `Bearer ${supabaseKey}`;
    }
    return h;
  };

  async function rest(pathname, { method = 'GET', body, prefer } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('Supabase request timed out')), REQUEST_TIMEOUT_MS);
    try {
      const headers = authHeaders(prefer ? { prefer } : {});
      const resp = await fetch(`${supabaseUrl}/rest/v1/${pathname}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      const text = await resp.text();
      if (!resp.ok) {
        let detail = '';
        try {
          const parsed = JSON.parse(text);
          detail = parsed.message || parsed.error || '';
        } catch {
          detail = text.slice(0, 160);
        }
        const safeDetail = String(detail).replace(/(sb_secret_|eyJ)[A-Za-z0-9._-]+/g, '[redacted]');
        const err = new Error(`Database error (HTTP ${resp.status})${safeDetail ? ': ' + safeDetail : ''}`);
        err.status = resp.status >= 500 ? 502 : resp.status;
        err.dbStatus = resp.status;
        throw err;
      }
      if (!text.trim()) return null;
      return JSON.parse(text);
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- Row <-> App Model Mappers ---------- */
  const userToRow = (uid, u) => ({
    uid,
    name: u.name || 'Guest',
    email: u.email || null,
    address: u.address || '',
    city: u.city,
    diet: u.diet,
    allergens: Array.isArray(u.allergens) ? u.allergens : [],
    budget: Number(u.budget),
    onboarding_complete: Boolean(u.onboarding_complete),
    lat: typeof u.lat === 'number' && Number.isFinite(u.lat) ? u.lat : null,
    lng: typeof u.lng === 'number' && Number.isFinite(u.lng) ? u.lng : null,
    cart: u.cart && typeof u.cart === 'object' ? u.cart : {},
    last_order_id: u.last || null,
    updated_at: new Date().toISOString(),
  });

  const userFromRow = r => ({
    uid: r.uid,
    name: r.name || 'Guest',
    email: r.email || null,
    address: r.address || '',
    city: r.city,
    diet: r.diet,
    allergens: Array.isArray(r.allergens) ? r.allergens : [],
    budget: Number(r.budget),
    onboarding_complete: Boolean(r.onboarding_complete),
    lat: r.lat != null ? Number(r.lat) : null,
    lng: r.lng != null ? Number(r.lng) : null,
    cart: r.cart && typeof r.cart === 'object' ? r.cart : {},
    last: r.last_order_id || null,
  });

  const confirmFromRow = r => ({
    uid: r.uid,
    hash: r.cart_hash,
    profile_hash: r.profile_hash || undefined,
    max: r.max_total != null ? Number(r.max_total) : undefined,
    exp: Number(r.exp_at),
    high: Boolean(r.high_value),
    used: Boolean(r.used),
  });

  const orderToRow = o => ({
    order_id: o.id,
    uid: o.uid,
    created_at_ms: o.at,
    cancelled: Boolean(o.cancelled),
    cancelled_at_ms: o.cancelled_at != null ? o.cancelled_at : null,
    restaurant: o.restaurant || null,
    items: Array.isArray(o.items) ? o.items : [],
    subtotal: Number(o.subtotal),
    delivery_fee: Number(o.delivery_fee),
    tax: Number(o.tax),
    total: Number(o.total),
    eta_minutes: Number(o.eta_minutes),
  });

  const orderFromRow = r => ({
    id: r.order_id,
    uid: r.uid,
    at: Number(r.created_at_ms),
    cancelled: Boolean(r.cancelled),
    cancelled_at: r.cancelled_at_ms != null ? Number(r.cancelled_at_ms) : undefined,
    restaurant: r.restaurant || null,
    items: Array.isArray(r.items) ? r.items : [],
    subtotal: Number(r.subtotal),
    delivery_fee: Number(r.delivery_fee),
    tax: Number(r.tax),
    total: Number(r.total),
    eta_minutes: Number(r.eta_minutes),
  });

  const enc = encodeURIComponent;

  /* ---------- Store API ---------- */
  return {
    mode: isSupabase ? 'supabase' : 'file',
    isSupabase,
    db,
    saveFile,

    async getAccountByEmail(email) {
      if (!isSupabase) return db.accounts[email] || null;
      const rows = await rest(`accounts?email=eq.${enc(email)}&select=*&limit=1`);
      return rows && rows[0] ? rows[0] : null;
    },

    async getUser(uid) {
      if (!isSupabase) return db.users[uid] || null;
      const rows = await rest(`users?uid=eq.${enc(uid)}&select=*&limit=1`);
      return rows && rows[0] ? userFromRow(rows[0]) : null;
    },

    async createAccountWithUser({ uid, user, account, tokenHash }) {
      if (!isSupabase) {
        db.accounts[account.email] = account;
        db.users[uid] = user;
        db.sessions[tokenHash] = uid;
        saveFile();
        return;
      }
      await rest('users', { method: 'POST', body: userToRow(uid, user), prefer: 'return=minimal' });
      try {
        await rest('accounts', {
          method: 'POST',
          body: {
            email: account.email,
            uid,
            name: account.name,
            salt: account.salt,
            hash: account.hash,
          },
          prefer: 'return=minimal',
        });
      } catch (err) {
        // Clean up orphaned user row if account creation failed (e.g. concurrent duplicate email)
        await rest(`users?uid=eq.${enc(uid)}`, { method: 'DELETE', prefer: 'return=minimal' }).catch(() => {});
        if (err.dbStatus === 409) {
          const dup = new Error('An account with this email already exists');
          dup.status = 409;
          throw dup;
        }
        throw err;
      }
      await rest('sessions', { method: 'POST', body: { token_hash: tokenHash, uid }, prefer: 'return=minimal' });
    },

    async createEvalUser(tokenHash, user) {
      if (!isSupabase) {
        db.users[tokenHash] = user;
        saveFile();
        return;
      }
      await rest('users', { method: 'POST', body: userToRow(tokenHash, user), prefer: 'return=minimal' });
    },

    async updateUser(uid, user) {
      if (!isSupabase) {
        db.users[uid] = user;
        saveFile();
        return;
      }
      await rest(`users?uid=eq.${enc(uid)}`, {
        method: 'PATCH',
        body: userToRow(uid, user),
        prefer: 'return=minimal',
      });
    },

    async createSession(tokenHash, uid) {
      if (!isSupabase) {
        db.sessions[tokenHash] = uid;
        saveFile();
        return;
      }
      await rest('sessions', { method: 'POST', body: { token_hash: tokenHash, uid }, prefer: 'return=minimal' });
    },

    async deleteSession(tokenHash) {
      if (!isSupabase) {
        delete db.sessions[tokenHash];
        saveFile();
        return;
      }
      await rest(`sessions?token_hash=eq.${enc(tokenHash)}`, { method: 'DELETE', prefer: 'return=minimal' });
    },

    async resolveSession(tokenHash) {
      if (!isSupabase) {
        const uid = db.sessions[tokenHash] || (db.users[tokenHash] ? tokenHash : null);
        if (!uid || !db.users[uid]) return null;
        return { uid, user: db.users[uid], tokenHash };
      }
      const sessRows = await rest(`sessions?token_hash=eq.${enc(tokenHash)}&select=uid&limit=1`);
      const uid = sessRows && sessRows[0] ? sessRows[0].uid : tokenHash;
      const userRows = await rest(`users?uid=eq.${enc(uid)}&select=*&limit=1`);
      if (!userRows || !userRows[0]) return null;
      return { uid, user: userFromRow(userRows[0]), tokenHash };
    },

    async createConfirm(cid, confirm) {
      if (!isSupabase) {
        db.confirms[cid] = confirm;
        saveFile();
        return;
      }
      await rest('confirms', {
        method: 'POST',
        body: {
          cid,
          uid: confirm.uid,
          cart_hash: confirm.hash,
          profile_hash: confirm.profile_hash || null,
          max_total: confirm.max != null ? Number(confirm.max) : null,
          exp_at: Number(confirm.exp),
          high_value: Boolean(confirm.high),
          used: false,
        },
        prefer: 'return=minimal',
      });
    },

    async getConfirm(cid) {
      if (!isSupabase) return db.confirms[cid] || null;
      const rows = await rest(`confirms?cid=eq.${enc(cid)}&select=*&limit=1`);
      return rows && rows[0] ? confirmFromRow(rows[0]) : null;
    },

    async claimConfirmAtomic(cid, uid) {
      if (!isSupabase) {
        const f = db.confirms[cid];
        if (!f || f.uid !== uid || f.used) return false;
        f.used = true;
        saveFile();
        return true;
      }
      const updated = await rest(`confirms?cid=eq.${enc(cid)}&uid=eq.${enc(uid)}&used=eq.false`, {
        method: 'PATCH',
        body: { used: true },
        prefer: 'return=representation',
      });
      return Array.isArray(updated) && updated.length === 1;
    },

    async createOrder(order) {
      if (!isSupabase) {
        db.orders[order.id] = order;
        saveFile();
        return;
      }
      await rest('orders', { method: 'POST', body: orderToRow(order), prefer: 'return=minimal' });
    },

    async getOrder(orderId) {
      if (!isSupabase) return db.orders[orderId] || null;
      const rows = await rest(`orders?order_id=eq.${enc(orderId)}&select=*&limit=1`);
      return rows && rows[0] ? orderFromRow(rows[0]) : null;
    },

    async listUserOrders(uid) {
      if (!isSupabase) {
        return Object.values(db.orders)
          .filter(o => o.uid === uid)
          .sort((a, b) => b.at - a.at);
      }
      const rows = await rest(`orders?uid=eq.${enc(uid)}&order=created_at_ms.desc&select=*`);
      return (rows || []).map(orderFromRow);
    },

    async cancelOrder(order) {
      if (!isSupabase) {
        saveFile();
        return;
      }
      await rest(`orders?order_id=eq.${enc(order.id)}&uid=eq.${enc(order.uid)}`, {
        method: 'PATCH',
        body: { cancelled: true, cancelled_at_ms: order.cancelled_at },
        prefer: 'return=minimal',
      });
    },
  };
}

module.exports = createStore;
