'use strict';

const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

// Load local .env if present (never overrides existing shell environment variables)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const key = t.slice(0, eq).trim();
    const val = t.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (key && process.env[key] === undefined) process.env[key] = val;
  }
}

const brain = require('./public/genie-brain.js');
const handleMcp = require('./mcp.js');
const providers = require('./providers.js');
const createStore = require('./store.js');

const R = require('./data/restaurants.json');
const D = require('./data/dishes.json');
const rm = new Map(R.map(r => [r.id, r]));
const dm = new Map(D.map(d => [d.id, d]));

// Sanitized catalog (untrusted restaurant descriptions are NEVER exposed)
const cleanR = R.map(({ id, name, city, cuisine, lat, lng, rating, open_hours, is_open, price_band }) => ({
  id, name, city, cuisine, lat, lng, rating, open_hours, is_open, price_band,
}));
const cleanD = D.map(({ id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating }) => ({
  id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating,
}));
const catalog = {
  restaurants: cleanR,
  dishes: cleanD,
  restMap: new Map(cleanR.map(r => [r.id, r])),
  dishMap: new Map(cleanD.map(d => [d.id, d])),
};

const store = createStore();
const db = store.db;
const save = () => store.saveFile();

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const id = p => p + crypto.randomBytes(12).toString('hex');
const fail = m => { throw Object.assign(new Error(m), { safe: true }); };

const hashPassword = (password, salt = crypto.randomBytes(16).toString('hex')) => ({
  salt,
  hash: crypto.scryptSync(String(password), salt, 64).toString('hex'),
});
const verifyPassword = (password, account) => {
  if (!account || !account.salt || !account.hash) return false;
  const derived = crypto.scryptSync(String(password), account.salt, 64);
  const expected = Buffer.from(account.hash, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
};

const KNOWN = ['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const norm = a => {
  const s = String(a).toLowerCase().trim().replace(/[ -]/g, '_').replace(/s$/, '');
  return { milk: 'dairy', wheat: 'gluten', soya: 'soy', nut: 'tree_nut' }[s] || s;
};

/* ---------- Guardrails: diet, allergen, budget, open status, distance ETA ---------- */
const dietOk = (diet, d) =>
  diet === 'nonveg'
  || (diet === 'egg' || diet === 'eggetarian'
    ? d.veg_type !== 'nonveg'
    : d.veg_type === 'veg' && (diet !== 'jain' || d.jain_friendly === true));

const allergenOk = (list, d) =>
  list.every(a => KNOWN.includes(a))
  && (!list.length || (Array.isArray(d.allergens) && !list.some(a => d.allergens.includes(a)) && !(list.includes('tree_nut') && !d.allergens)));

const eligible = (u, d) => dietOk(u.diet, d) && allergenOk(u.allergens, d);

const centre = city => {
  const x = R.filter(r => r.city.toLowerCase() === String(city).toLowerCase());
  return x.length
    ? [x.reduce((s, r) => s + r.lat, 0) / x.length, x.reduce((s, r) => s + r.lng, 0) / x.length]
    : null;
};

// Deterministic realistic coordinates from user address if lat/lng not provided explicitly
function userCoords(u) {
  if (typeof u.lat === 'number' && Number.isFinite(u.lat) && typeof u.lng === 'number' && Number.isFinite(u.lng)) {
    return [u.lat, u.lng];
  }
  const c = centre(u.city);
  if (!c) return null;
  if (!u.address) return c;
  const h = sha(u.city + ':' + u.address.toLowerCase().trim());
  const dLat = ((parseInt(h.slice(0, 4), 16) / 65535) - 0.5) * 0.06; // ~±3.3km
  const dLng = ((parseInt(h.slice(4, 8), 16) / 65535) - 0.5) * 0.06;
  return [c[0] + dLat, c[1] + dLng];
}

const travel = (r, u) => {
  const c = userCoords(u);
  if (!c) fail('No restaurants serve your city');
  const k = Math.PI / 180;
  const h = Math.sin((r.lat - c[0]) * k / 2) ** 2
    + Math.cos(r.lat * k) * Math.cos(c[0] * k) * Math.sin((r.lng - c[1]) * k / 2) ** 2;
  return Math.ceil(12742 * Math.asin(Math.sqrt(h)) / 25 * 60);
};

const open = (u, r) => {
  if (!r || r.city.toLowerCase() !== u.city.toLowerCase()) fail('Restaurant not available in your city');
  if (!r.is_open) fail('Restaurant is closed');
};

// Untrusted `description` is NEVER exposed
const pub = r => ({
  id: r.id,
  name: r.name,
  city: r.city,
  cuisine: r.cuisine,
  rating: r.rating,
  open_hours: r.open_hours,
  is_open: r.is_open,
  price_band: r.price_band,
});

const pubProfile = u => ({
  name: u.name || 'Guest',
  email: u.email || null,
  address: u.address || '',
  city: u.city,
  diet: u.diet,
  allergens: u.allergens,
  budget: u.budget,
  is_authenticated: Boolean(u.email),
  onboarding_complete: Boolean(u.onboarding_complete),
});

function cart(u) {
  const items = Object.entries(u.cart || {}).map(([i, q]) => {
    const d = dm.get(i);
    return { dish_id: i, name: d.name, quantity: q, price: d.price, line_total: d.price * q };
  });
  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const r = items.length ? rm.get(dm.get(items[0].dish_id).restaurant_id) : null;
  const delivery_fee = items.length ? 40 : 0;
  const tax = Math.round(subtotal * 0.05);
  return {
    restaurant: r && pub(r),
    items,
    subtotal,
    delivery_fee,
    tax,
    total: subtotal + delivery_fee + tax,
    eta_minutes: r ? Math.max(...items.map(i => dm.get(i.dish_id).prep_minutes)) + travel(r, u) : null,
  };
}

function validate(u, max) {
  const c = cart(u);
  if (!c.items.length) fail('Cart is empty');
  open(u, c.restaurant && rm.get(c.restaurant.id));
  if (c.items.some(i => !eligible(u, dm.get(i.dish_id)))) fail('Cart breaks your diet or allergen rules');
  const limit = Math.min(u.budget ?? Infinity, max ?? Infinity);
  if (c.total > limit) fail(`Total ₹${c.total} exceeds budget ₹${limit}`);
  return c;
}

const status = o => {
  if (o.cancelled) return 'CANCELLED';
  const m = (Date.now() - o.at) / 6e4;
  return m >= o.eta_minutes ? 'DELIVERED'
    : m >= o.eta_minutes * 0.6 ? 'OUT_FOR_DELIVERY'
    : m >= 3 ? 'PREPARING'
    : m >= 1 ? 'ACCEPTED'
    : 'PLACED';
};

async function own(u, uid, i) {
  const targetId = i || u.last;
  if (!targetId) fail('Order not found');
  const o = await store.getOrder(targetId);
  if (!o || o.uid !== uid) fail('Order not found');
  return o;
}

const view = o => ({
  order_id: o.id,
  status: status(o),
  restaurant: o.restaurant || null,
  subtotal: o.subtotal,
  delivery_fee: o.delivery_fee,
  tax: o.tax,
  total: o.total,
  eta_minutes: o.eta_minutes,
  items: o.items,
  created_at: o.at,
  status_history: history(o),
});

function history(o) {
  const m = (Date.now() - o.at) / 6e4;
  const steps = [['PLACED', 0], ['ACCEPTED', 1], ['PREPARING', 3], ['OUT_FOR_DELIVERY', o.eta_minutes * 0.6], ['DELIVERED', o.eta_minutes]];
  const done = steps.filter(([, at]) => at <= (o.cancelled ? ((o.cancelled_at || o.at) - o.at) / 6e4 : m));
  const out = done.map(([status, at]) => ({ status, at: o.at + Math.round(at * 6e4) }));
  return o.cancelled ? [...out, { status: 'CANCELLED', at: o.cancelled_at || o.at }] : out;
}

async function listUserOrders(uid) {
  const rows = await store.listUserOrders(uid);
  return rows.map(view);
}

/* ---------- Preference Memory from Real Previous Orders ---------- */
async function getPreferenceMemory(uid) {
  const orders = (await store.listUserOrders(uid)).filter(o => !o.cancelled);
  if (!orders.length) {
    return { has_history: false, total_orders: 0, usual: null, favorite_restaurant: null, favorite_dish: null, recent_order: null };
  }
  const restCounts = {};
  const dishCounts = {};
  let totalSpend = 0;
  for (const o of orders) {
    totalSpend += o.total || 0;
    if (o.restaurant?.id) {
      restCounts[o.restaurant.id] = restCounts[o.restaurant.id] || { ...o.restaurant, count: 0 };
      restCounts[o.restaurant.id].count++;
    }
    for (const i of (o.items || [])) {
      dishCounts[i.dish_id] = dishCounts[i.dish_id] || { dish_id: i.dish_id, name: i.name, price: i.price, restaurant: o.restaurant, count: 0 };
      dishCounts[i.dish_id].count += i.quantity;
    }
  }
  const favRest = Object.values(restCounts).sort((a, b) => b.count - a.count)[0] || null;
  const favDish = Object.values(dishCounts).sort((a, b) => b.count - a.count)[0] || null;
  const last = orders[0];
  return {
    has_history: true,
    total_orders: orders.length,
    average_spend: Math.round(totalSpend / orders.length),
    favorite_restaurant: favRest,
    favorite_dish: favDish,
    recent_order: view(last),
    usual: favDish && favRest ? {
      prompt: `Your usual from ${favRest.name}?`,
      restaurant: { id: favRest.id, name: favRest.name, city: favRest.city, cuisine: favRest.cuisine },
      dish: { dish_id: favDish.dish_id, name: favDish.name, price: favDish.price, count: favDish.count },
    } : null,
  };
}

/* ---------- Live SSE Order-Tracking Subscribers ---------- */
const orderSubscribers = new Map(); // uid -> Set<ServerResponse>

function addOrderSubscriber(uid, res) {
  if (!orderSubscribers.has(uid)) orderSubscribers.set(uid, new Set());
  orderSubscribers.get(uid).add(res);
}
function removeOrderSubscriber(uid, res) {
  const set = orderSubscribers.get(uid);
  if (!set) return;
  set.delete(res);
  if (!set.size) orderSubscribers.delete(uid);
}
function sseWrite(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch { /* socket closed */ }
}
function notifyOrderSubscribers(uid, orderView) {
  const set = orderSubscribers.get(uid);
  if (!set) return;
  for (const res of set) {
    sseWrite(res, 'status_update', orderView);
  }
}

/* ---------- MCP Tool Definitions with Typed Input & Output Schemas ---------- */
const S = { type: 'string' };
const N = { type: 'number' };
const B = { type: 'boolean' };

const restaurantSchema = {
  type: 'object',
  properties: {
    id: S, name: S, city: S, cuisine: S, rating: N, open_hours: S, is_open: B, price_band: N,
  },
  required: ['id', 'name', 'city', 'cuisine', 'rating', 'is_open'],
};

const dishSchema = {
  type: 'object',
  properties: {
    id: S, restaurant_id: S, name: S, veg_type: S, jain_friendly: B,
    spice_level: N, allergens: { type: 'array', items: S }, price: N,
    prep_minutes: N, rating: N, eta_minutes: N,
  },
  required: ['id', 'restaurant_id', 'name', 'veg_type', 'price', 'prep_minutes'],
};

const cartItemSchema = {
  type: 'object',
  properties: { dish_id: S, name: S, quantity: N, price: N, line_total: N },
  required: ['dish_id', 'name', 'quantity', 'price', 'line_total'],
};

const cartOutputSchema = {
  type: 'object',
  properties: {
    restaurant: { anyOf: [restaurantSchema, { type: 'null' }] },
    items: { type: 'array', items: cartItemSchema },
    subtotal: N, delivery_fee: N, tax: N, total: N,
    eta_minutes: { anyOf: [N, { type: 'null' }] },
  },
  required: ['items', 'subtotal', 'delivery_fee', 'tax', 'total'],
};

const orderOutputSchema = {
  type: 'object',
  properties: {
    order_id: S, status: S, total: N, eta_minutes: N,
    subtotal: N, delivery_fee: N, tax: N,
    items: { type: 'array', items: cartItemSchema },
    restaurant: { anyOf: [restaurantSchema, { type: 'null' }] },
    created_at: N,
    status_history: { type: 'array', items: { type: 'object', properties: { status: S, at: N }, required: ['status', 'at'] } },
  },
  required: ['order_id', 'status', 'total', 'eta_minutes', 'items'],
};

const T = {
  search_restaurants: [
    'Find open restaurants with dishes safe for you',
    { q: S, cuisine: S, max_price: N, max_eta: N, min_spice: N, min_rating: N, veg_only: B, city: S },
    [],
    (profile, a) => {
      const u = a.city && a.city.toLowerCase() !== profile.city.toLowerCase() ? { ...profile, city: a.city, address: '' } : profile;
      const out = R.filter(r =>
        r.is_open
        && r.city.toLowerCase() === u.city.toLowerCase()
        && (!a.cuisine || r.cuisine.toLowerCase().includes(a.cuisine.toLowerCase()))
        && (a.min_rating == null || r.rating >= a.min_rating)
      ).map(r => {
        const t = travel(r, u);
        const dishes = D.filter(d =>
          d.restaurant_id === r.id
          && eligible(u, d)
          && (!a.veg_only || d.veg_type === 'veg')
          && (!a.q || (d.name + ' ' + r.name).toLowerCase().includes(a.q.toLowerCase()))
          && d.price <= (a.max_price ?? 1e9)
          && d.spice_level >= (a.min_spice ?? 0)
          && d.prep_minutes + t <= (a.max_eta ?? 1e9)
        ).sort((x, y) => y.rating - x.rating).slice(0, 3).map(d => ({ ...d, eta_minutes: d.prep_minutes + t }));
        return { ...pub(r), dishes };
      }).filter(r => r.dishes.length).sort((x, y) => y.rating - x.rating).slice(0, 5);
      const served = CITIES.some(c => c.toLowerCase() === u.city.toLowerCase());
      return served ? { restaurants: out } : { restaurants: out, note: `No restaurants in ${u.city}. Available: ${CITIES.join(', ')}` };
    },
    {
      type: 'object',
      properties: {
        restaurants: {
          type: 'array',
          items: {
            ...restaurantSchema,
            properties: { ...restaurantSchema.properties, dishes: { type: 'array', items: dishSchema } },
          },
        },
        note: S,
      },
      required: ['restaurants'],
    },
  ],
  get_menu: [
    'Menu of one restaurant, filtered to your diet and allergens',
    { restaurant_id: S },
    ['restaurant_id'],
    (u, a) => {
      const r = rm.get(a.restaurant_id) || fail('Unknown restaurant');
      const t = r.city.toLowerCase() === u.city.toLowerCase() ? travel(r, u) : null;
      return {
        restaurant: pub(r),
        dishes: D.filter(d => d.restaurant_id === r.id && eligible(u, d)).map(d => ({ ...d, eta_minutes: t != null ? d.prep_minutes + t : d.prep_minutes })),
      };
    },
    {
      type: 'object',
      properties: { restaurant: restaurantSchema, dishes: { type: 'array', items: dishSchema } },
      required: ['restaurant', 'dishes'],
    },
  ],
  add_to_cart: [
    'Add a dish; set=true replaces the quantity, 0 removes',
    { dish_id: S, quantity: N, set: B },
    ['dish_id'],
    async (u, a, uid) => {
      const d = dm.get(a.dish_id) || fail('Unknown dish');
      const q = a.quantity ?? 1;
      if (!Number.isInteger(q) || q < 0 || q > 50) fail('Quantity must be 0 to 50');
      const n = a.set ? q : (u.cart[d.id] || 0) + q;
      if (!n) delete u.cart[d.id];
      else {
        open(u, rm.get(d.restaurant_id));
        if (!eligible(u, d)) fail('Dish breaks your diet or allergen rules');
        if (Object.keys(u.cart).some(i => dm.get(i).restaurant_id !== d.restaurant_id)) {
          fail('Cart holds another restaurant; remove it first');
        }
        if (n > 50) fail('Maximum 50 per dish');
        u.cart[d.id] = n;
      }
      await store.updateUser(uid, u);
      return cart(u);
    },
    cartOutputSchema,
  ],
  view_cart: [
    'View your cart',
    {},
    [],
    u => cart(u),
    cartOutputSchema,
  ],
  preview_order: [
    'Validate the cart and issue a confirmation_id valid 5 minutes. Show it to the user and wait for a yes.',
    { max_total: N },
    [],
    async (u, a, uid) => {
      const c = validate(u, a.max_total);
      const cid = id('cf_');
      const profileHash = sha(JSON.stringify({ city: u.city, diet: u.diet, allergens: [...(u.allergens || [])].sort() }));
      await store.createConfirm(cid, {
        uid,
        hash: sha(JSON.stringify(c)),
        profile_hash: profileHash,
        max: a.max_total,
        exp: Date.now() + 3e5,
        high: c.total > 2000,
      });
      return { confirmation_id: cid, needs_high_value_confirmation: c.total > 2000, ...c };
    },
    {
      type: 'object',
      properties: {
        confirmation_id: S,
        needs_high_value_confirmation: B,
        ...cartOutputSchema.properties,
      },
      required: ['confirmation_id', 'needs_high_value_confirmation', 'items', 'total'],
    },
  ],
  place_order: [
    'Place the order, only after the user explicitly confirms',
    { confirmation_id: S, confirm_high_value: B },
    ['confirmation_id'],
    async (u, a, uid) => {
      const f = await store.getConfirm(a.confirmation_id);
      if (!f || f.uid !== uid) fail('Invalid confirmation_id');
      if (f.used) fail('Confirmation already used');
      if (Date.now() > f.exp) fail('Confirmation expired');
      const profileHash = sha(JSON.stringify({ city: u.city, diet: u.diet, allergens: [...(u.allergens || [])].sort() }));
      if (f.profile_hash && f.profile_hash !== profileHash) {
        fail('Dietary, allergen, or city profile changed; preview again');
      }
      const c = validate(u, f.max);
      if (sha(JSON.stringify(c)) !== f.hash) fail('Cart or price changed; preview again');
      if (f.high && a.confirm_high_value !== true) {
        fail('Orders above ₹2,000 need confirm_high_value=true from the user');
      }
      const claimed = await store.claimConfirmAtomic(a.confirmation_id, uid);
      if (!claimed) fail('Confirmation already used');
      const o = { id: id('or_'), uid, at: Date.now(), ...c };
      await store.createOrder(o);
      u.last = o.id;
      u.cart = {};
      await store.updateUser(uid, u);
      const ov = view(o);
      notifyOrderSubscribers(uid, ov);
      return ov;
    },
    orderOutputSchema,
  ],
  track_order: [
    'Track an order (latest if omitted)',
    { order_id: S },
    [],
    async (u, a, uid) => view(await own(u, uid, a.order_id)),
    orderOutputSchema,
  ],
  cancel_order: [
    'Cancel an order before preparation starts',
    { order_id: S },
    [],
    async (u, a, uid) => {
      const o = await own(u, uid, a.order_id);
      if (!['PLACED', 'ACCEPTED'].includes(status(o))) fail('Too late to cancel');
      o.cancelled = true;
      o.cancelled_at = Date.now();
      await store.cancelOrder(o);
      const ov = view(o);
      notifyOrderSubscribers(uid, ov);
      return ov;
    },
    orderOutputSchema,
  ],
};

const tools = Object.entries(T).map(([name, [description, p, required, , outputSchema]]) => ({
  name,
  description,
  inputSchema: { type: 'object', properties: p, required, additionalProperties: false },
  outputSchema,
}));

async function call(uid, name, a = {}, preloadedUser = null) {
  const t = T[name] || fail('Unknown tool');
  for (const [k, v] of Object.entries(a)) {
    if (!t[1][k] || typeof v !== t[1][k].type) fail('Invalid argument: ' + k);
  }
  for (const k of t[2]) {
    if (a[k] === undefined) fail('Missing argument: ' + k);
  }
  const u = preloadedUser || await store.getUser(uid) || fail('User not found');
  const r = await t[3](u, a, uid);
  return r;
}

/* ---------- Auth Resolution ---------- */
function extractBearerToken(req, parsedUrl, allowQuery = false) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  if (allowQuery) return parsedUrl.searchParams.get('token') || '';
  return '';
}

async function resolveSession(req, parsedUrl, allowQuery = false) {
  const token = extractBearerToken(req, parsedUrl, allowQuery);
  if (!token) return null;
  return store.resolveSession(sha(token));
}

/* ---------- JSON Body Reader ---------- */
const MAX_BODY_BYTES = 2e5;
function parseJsonString(raw) {
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    throw Object.assign(new Error('Payload too large'), { status: 413 });
  }
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); }
  catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

function readJson(req) {
  // Support runtimes (e.g. Vercel Node.js Functions) that pre-parse req.body
  if (req.body !== undefined && req.body !== null) {
    try {
      if (Buffer.isBuffer(req.body)) return Promise.resolve(parseJsonString(req.body.toString('utf8')));
      if (typeof req.body === 'string') return Promise.resolve(parseJsonString(req.body));
      if (typeof req.body === 'object') {
        const serialized = JSON.stringify(req.body);
        if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
          return Promise.reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        }
        return Promise.resolve(req.body);
      }
    } catch (err) {
      return Promise.reject(err);
    }
  }
  if (req.readableEnded) return Promise.resolve({});
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    req.on('data', d => {
      if (settled) return;
      const buf = Buffer.isBuffer(d) ? d : Buffer.from(d);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        req.destroy();
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try { resolve(parseJsonString(Buffer.concat(chunks).toString('utf8'))); }
      catch (err) { reject(err); }
    });
    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

/* ---------- Streaming Genie Agent (SSE: POST /api/chat/stream) ---------- */
const delay = ms => new Promise(r => setTimeout(r, ms));
const READ_ONLY_TOOLS = new Set(['search_restaurants', 'get_menu', 'view_cart', 'track_order']);
const TOOL_PHASES = {
  search_restaurants: ['searching', 'Searching restaurants'],
  get_menu: ['fetching_menu', 'Fetching menus'],
  add_to_cart: ['updating_cart', 'Updating cart'],
  view_cart: ['updating_cart', 'Checking cart'],
  preview_order: ['preparing_preview', 'Preparing order preview'],
  place_order: ['order_placed', 'Order successfully placed'],
  track_order: ['tracking', 'Tracking order'],
  cancel_order: ['cancelling', 'Cancelling order'],
};

function summarizeToolInput(args = {}) {
  const safe = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (k === 'token' || k === 'api_key' || k === 'password') continue;
    safe[k] = typeof v === 'string' && v.length > 60 ? v.slice(0, 60) + '…' : v;
  }
  const parts = Object.entries(safe).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
  return parts.length ? parts.join(', ') : 'none';
}

function summarizeToolResult(name, result) {
  if (!result || typeof result !== 'object') return 'done';
  if (name === 'search_restaurants') return `${(result.restaurants || []).length} restaurant(s)`;
  if (name === 'get_menu') return `${result.restaurant?.name || 'menu'} · ${(result.dishes || []).length} dish(es)`;
  if (name === 'add_to_cart' || name === 'view_cart') {
    const cnt = (result.items || []).reduce((s, i) => s + (i.quantity || 0), 0);
    return `${cnt} item(s) · ₹${result.total ?? 0}`;
  }
  if (name === 'preview_order') return `₹${result.total ?? 0}${result.needs_high_value_confirmation ? ' (>₹2k)' : ''}`;
  if (['place_order', 'track_order', 'cancel_order'].includes(name)) return `${result.order_id || ''} · ${result.status || ''}`.trim();
  return 'done';
}

async function streamText(res, text, signal) {
  const words = String(text || '').split(/(\s+)/);
  for (let i = 0; i < words.length; i += 2) {
    if (signal?.aborted || res.writableEnded) return;
    const chunk = words.slice(i, i + 2).join('');
    sseWrite(res, 'token', { text: chunk });
    await delay(14);
  }
}

async function runToolTraced(res, uid, name, args, label) {
  const tid = id('tr_');
  const start = Date.now();
  const [phase, phaseLabel] = TOOL_PHASES[name] || ['working', label.replace(/\.\.\.$/, '')];
  const inputSummary = summarizeToolInput(args);
  if (!res.writableEnded) sseWrite(res, 'phase', { phase, label: phaseLabel });
  if (!res.writableEnded) {
    sseWrite(res, 'trace', {
      id: tid, name, phase, label, status: 'running', args, input_summary: inputSummary,
    });
  }
  try {
    const result = await call(uid, name, args);
    const ms = Date.now() - start;
    const resultSummary = summarizeToolResult(name, result);
    if (!res.writableEnded) {
      sseWrite(res, 'trace', {
        id: tid,
        name,
        phase,
        label: label.replace(/\.\.\.$/, ''),
        status: 'done',
        duration_ms: ms,
        args,
        input_summary: inputSummary,
        result_summary: resultSummary,
      });
    }
    return { result, ok: true };
  } catch (err) {
    const ms = Date.now() - start;
    const safeMsg = err.safe ? err.message : 'Tool failed';
    if (!res.writableEnded) {
      sseWrite(res, 'trace', {
        id: tid,
        name,
        phase,
        label: safeMsg,
        status: 'error',
        duration_ms: ms,
        args,
        input_summary: inputSummary,
        result_summary: safeMsg,
      });
    }
    return { error: safeMsg, ok: false };
  }
}

async function handleChatStream(req, res, session, body) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });

  const abortCtrl = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortCtrl.abort(new Error('client_disconnected'));
  });

  const startedAt = Date.now();
  let toolCalls = 0;
  const { uid, user } = session;
  const message = String(body.message || '').trim().slice(0, 4000);
  const providerId = ['genie', 'openai', 'anthropic'].includes(body.provider) ? body.provider : 'genie';
  const providerMeta = providers.getProviderMeta(providerId);
  const history = Array.isArray(body.history) ? body.history : [];
  const context = body.context || {};
  const lastDishes = Array.isArray(context.lastDishes) ? context.lastDishes : [];
  const profile = pubProfile(user);
  const currentCart = cart(user);

  const sendDone = async (replyText, payload = {}, meta = {}) => {
    if (abortCtrl.signal.aborted || res.writableEnded) return;
    if (!meta.alreadyStreamed) {
      sseWrite(res, 'phase', { phase: 'thinking', label: 'Thinking / generating response' });
      await streamText(res, replyText, abortCtrl.signal);
    }
    if (abortCtrl.signal.aborted || res.writableEnded) return;
    sseWrite(res, 'payload', {
      ...payload,
      provider: providerMeta.id,
      provider_name: providerMeta.name,
      cart: cart(user),
    });
    sseWrite(res, 'done', {
      latency_ms: Date.now() - startedAt,
      tool_calls: toolCalls,
      provider: providerMeta.id,
      provider_name: providerMeta.name,
      model: providerMeta.model,
      usage: meta.usage || { input_tokens: 0, output_tokens: 0, total_tokens: 0, estimated_usd: 0, pricing_known: true },
    });
    res.end();
  };

  if (!message) {
    return sendDone('Tell me what you are craving — a dish, cuisine, spice level, price limit, or delivery time.');
  }

  // Real external AI providers (OpenAI ChatGPT / Anthropic Claude) using the exact same backend tool layer & guardrails
  if (providerId === 'openai' || providerId === 'anthropic') {
    const executedMutations = new Map();
    let streamedAny = false;
    try {
      const result = await providers.runExternalProvider({
        providerId,
        tools,
        profile,
        currentCart,
        history,
        message,
        signal: abortCtrl.signal,
        onPhase: (phase, label) => {
          if (!res.writableEnded) sseWrite(res, 'phase', { phase, label });
        },
        onToken: chunk => {
          streamedAny = true;
          if (!res.writableEnded) sseWrite(res, 'token', { text: chunk });
        },
        executeTool: async (name, args) => {
          // Strict backend enforcement: AI models may NEVER execute place_order during free-text chat.
          // Orders are placed strictly via explicit confirmation button -> POST /api/orders (or external /mcp client with confirmation_id).
          if (name === 'place_order') {
            toolCalls++;
            const msg = 'Order placement cannot be executed directly from free-text chat. Call preview_order to generate a confirmation_id and let the user explicitly confirm in the review modal.';
            if (!res.writableEnded) {
              sseWrite(res, 'trace', {
                id: id('tr_'),
                name,
                phase: 'preparing_preview',
                label: 'Blocked direct place_order — explicit confirmation required',
                status: 'error',
                duration_ms: 0,
                args: args || {},
                input_summary: summarizeToolInput(args),
                result_summary: msg,
              });
            }
            return { ok: false, error: msg };
          }
          // Deduplicate identical mutating tool calls in the same turn
          const mutKey = !READ_ONLY_TOOLS.has(name) ? `${name}:${JSON.stringify(args || {})}` : null;
          if (mutKey && executedMutations.has(mutKey)) {
            return executedMutations.get(mutKey);
          }
          toolCalls++;
          const tr = await runToolTraced(res, uid, name, args || {}, `Calling ${name}...`);
          if (mutKey) executedMutations.set(mutKey, tr);
          return tr;
        },
      });
      if (result.notConnected) {
        return sendDone(result.text, { isError: true, notConnected: true, env_var: providerMeta.env_var, errorCode: 'not_configured' });
      }
      if (!streamedAny && result.text) {
        await streamText(res, result.text, abortCtrl.signal);
        streamedAny = true;
      }
      return sendDone(result.text, result.payload || {}, { alreadyStreamed: streamedAny, usage: result.usage });
    } catch (err) {
      if (err.code === 'cancelled' || abortCtrl.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      return sendDone(
        `${providerMeta.name} error: ${err.message}`,
        { isError: true, errorCode: err.code || 'provider_error', connectionFailed: ['auth_failed', 'connection_failed', 'rate_limited', 'timeout', 'model_not_found'].includes(err.code) },
        { alreadyStreamed: streamedAny }
      );
    }
  }

  const intent = brain.parseIntent(message, catalog, profile, currentCart);

  // 0. Reject bare confirmation words when no preview confirmation modal was clicked
  if (intent.action === 'confirm_without_preview') {
    if (!currentCart.items.length) {
      return sendDone('There is no active order preview to confirm yet. Add dishes to your cart first, review the order summary, and click Place Order to confirm.', {
        chips: ['Spicy under ₹300, no peanuts', 'Vegetarian dinner under ₹350'],
      });
    }
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'preview_order', {}, 'Preparing order preview...');
    if (!tr.ok) return sendDone(`Cannot confirm yet: ${tr.error}`, { isError: true });
    return sendDone(`Please review the order preview (₹${tr.result.total}) and click the explicit Place Order button to confirm. Saying "yes" in chat does not place an order automatically.`, {
      preview: tr.result,
      needsConfirmPreview: true,
    });
  }

  // 1. Order tracking / cancellation
  if (intent.action === 'track_order') {
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'track_order', intent.orderId ? { order_id: intent.orderId } : {}, 'Tracking your order...');
    if (!tr.ok) return sendDone(`Could not track order: ${tr.error}`, { isError: true });
    return sendDone(`Order ${tr.result.order_id} is currently ${tr.result.status.replace(/_/g, ' ')} (total ₹${tr.result.total}, ETA ~${tr.result.eta_minutes} min).`, { order: tr.result });
  }
  if (intent.action === 'cancel_order') {
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'cancel_order', intent.orderId ? { order_id: intent.orderId } : {}, 'Cancelling your order...');
    if (!tr.ok) return sendDone(`Could not cancel order: ${tr.error}`, { isError: true });
    return sendDone(`Order ${tr.result.order_id} has been cancelled.`, { order: tr.result });
  }

  // 2. Preference memory ("your usual?")
  if (intent.action === 'usual') {
    const mem = await getPreferenceMemory(uid);
    if (!mem.has_history || !mem.usual) {
      return sendDone(`You don't have previous orders yet. Once you place an order, I'll remember your favourites here! What sounds good today in ${user.city}?`, {
        chips: ['Spicy under ₹300, no peanuts', 'Light Jain lunch', 'Dessert under ₹150'],
      });
    }
    const d = dm.get(mem.usual.dish.dish_id);
    const r = d && rm.get(d.restaurant_id);
    const canReorder = d && r && r.is_open && r.city === user.city && eligible(user, d);
    return sendDone(
      canReorder
        ? `Your usual is ${mem.usual.dish.name} from ${mem.usual.restaurant.name} (ordered ${mem.usual.dish.count}×). Want me to add it to your cart?`
        : `Your previous favourite was ${mem.usual.dish.name} from ${mem.usual.restaurant.name}, though it is currently unavailable under your active profile or city.`,
      { memory: mem, dishes: d && r ? [{ ...d, restaurant_id: r.id, restaurant_name: r.name, restaurant_cuisine: r.cuisine, eta_minutes: d.prep_minutes + travel(r, user) }] : [] }
    );
  }

  // 3. Multi-turn index selection ("add the second one")
  if (intent.action === 'select_index') {
    const picked = lastDishes[intent.index];
    if (!picked) {
      return sendDone('I do not have a previous list of options to pick from. Search for a dish first!', {
        chips: ['Spicy under ₹300', 'Paneer', 'Biryani'],
      });
    }
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'add_to_cart', { dish_id: picked.id, quantity: intent.quantity || 1, set: false }, `Adding ${picked.name} to cart...`);
    if (!tr.ok) return sendDone(`Could not add ${picked.name}: ${tr.error}`, { isError: true });
    return sendDone(`Added ${picked.name} to your cart (total ₹${tr.result.total}). Say "review order" when you're ready to confirm.`, {
      chips: ['Review order', 'Make it two'],
    });
  }

  // 4. Multi-turn swap ("swap the paneer for something less spicy")
  if (intent.action === 'swap') {
    const targetLower = intent.swapTarget.toLowerCase();
    const cartMatch = currentCart.items.find(i => i.name.toLowerCase().includes(targetLower));
    const currentDish = cartMatch ? dm.get(cartMatch.dish_id) : lastDishes.find(d => d.name.toLowerCase().includes(targetLower));
    const maxSpice = intent.swapMod.lessSpicy
      ? (currentDish ? Math.max(0, currentDish.spice_level - 1) : 1)
      : null;
    const minSpice = intent.swapMod.moreSpicy
      ? (currentDish ? Math.min(5, currentDish.spice_level + 1) : 4)
      : null;

    toolCalls++;
    const sr = await runToolTraced(res, uid, 'search_restaurants', {
      ...(intent.replacementDish ? { q: intent.replacementDish } : {}),
      ...(minSpice != null ? { min_spice: minSpice } : {}),
    }, 'Finding swap alternatives...');

    // Find matching dishes preferring same restaurant if cart item is being swapped
    let candidates = [];
    const targetRestId = cartMatch ? dm.get(cartMatch.dish_id)?.restaurant_id : null;
    const pool = targetRestId
      ? D.filter(d => d.restaurant_id === targetRestId && eligible(user, d))
      : D.filter(d => {
          const r = rm.get(d.restaurant_id);
          return r && r.is_open && r.city === user.city && eligible(user, d);
        });

    candidates = pool.filter(d => {
      if (currentDish && d.id === currentDish.id) return false;
      if (targetLower && d.name.toLowerCase().includes(targetLower) && !intent.replacementDish) return false;
      if (intent.replacementDish && !d.name.toLowerCase().includes(intent.replacementDish.toLowerCase())) return false;
      if (maxSpice != null && d.spice_level > maxSpice) return false;
      if (minSpice != null && d.spice_level < minSpice) return false;
      if (intent.swapMod.cheaper && currentDish && d.price >= currentDish.price) return false;
      if (intent.swapMod.faster && currentDish && d.prep_minutes >= currentDish.prep_minutes) return false;
      if (intent.swapMod.jain && !d.jain_friendly) return false;
      if (intent.swapMod.veg && d.veg_type !== 'veg') return false;
      return true;
    }).sort((a, b) => b.rating - a.rating);

    const best = candidates.slice(0, 4).map(d => {
      const r = rm.get(d.restaurant_id);
      return { ...d, restaurant_name: r.name, restaurant_cuisine: r.cuisine, eta_minutes: d.prep_minutes + travel(r, user) };
    });

    if (cartMatch && best.length) {
      // Perform the swap safely on the cart via add_to_cart (only when same restaurant!)
      const replacement = best[0];
      if (dm.get(replacement.id).restaurant_id === targetRestId) {
        toolCalls += 2;
        await runToolTraced(res, uid, 'add_to_cart', { dish_id: cartMatch.dish_id, quantity: 0, set: true }, `Removing ${cartMatch.name}...`);
        const addTr = await runToolTraced(res, uid, 'add_to_cart', { dish_id: replacement.id, quantity: cartMatch.quantity, set: true }, `Swapping in ${replacement.name}...`);
        if (addTr.ok) {
          return sendDone(`Swapped ${cartMatch.name} (spice ${currentDish?.spice_level ?? '?'}/5) for ${replacement.name} (spice ${replacement.spice_level}/5, ₹${replacement.price}). Cart total is now ₹${addTr.result.total}.`, {
            dishes: best,
            chips: ['Review order'],
          });
        }
      }
    }

    if (!best.length) {
      return sendDone(`I couldn't find an exact replacement matching "${intent.swapMod.text}" in ${user.city}. Try a broader preference like "mild South Indian" or browse all restaurants.`, {
        chips: ['Mild South Indian', 'Light Jain lunch'],
      });
    }
    return sendDone(
      `Here are ${best.length} ${intent.swapMod.lessSpicy ? 'less spicy ' : intent.swapMod.cheaper ? 'lower-priced ' : ''}alternatives matching your ${user.diet} profile:`,
      { dishes: best, chips: ['Add the first one'] }
    );
  }

  // 5. Cart management commands
  if (intent.action === 'clear_cart') {
    toolCalls++;
    const vc = await runToolTraced(res, uid, 'view_cart', {}, 'Checking cart...');
    for (const item of (vc.result?.items || [])) {
      toolCalls++;
      await runToolTraced(res, uid, 'add_to_cart', { dish_id: item.dish_id, quantity: 0, set: true }, `Removing ${item.name}...`);
    }
    return sendDone(vc.result?.items?.length ? 'Your cart is now empty.' : 'Your cart was already empty.');
  }

  if (intent.action === 'preview_order') {
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'preview_order', {}, 'Preparing order preview...');
    if (!tr.ok) return sendDone(`Cannot preview order: ${tr.error}`, { isError: true });
    return sendDone(`Order preview ready (₹${tr.result.total}${tr.result.needs_high_value_confirmation ? ' — above ₹2,000, extra confirmation required' : ''}). Please review and explicitly confirm before placing.`, {
      preview: tr.result,
      needsConfirmPreview: true,
    });
  }

  if (intent.action === 'view_cart') {
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'view_cart', {}, 'Viewing your cart...');
    const c = tr.result;
    return sendDone(
      c.items.length
        ? `You have ${c.items.reduce((a, b) => a + b.quantity, 0)} item(s) from ${c.restaurant.name}, total ₹${c.total} (ETA ~${c.eta_minutes} min).`
        : 'Your cart is empty.',
      { chips: c.items.length ? ['Review order', 'Make it two', 'Clear cart'] : ['Spicy under ₹300, no peanuts'] }
    );
  }

  if (intent.action === 'update_cart_qty') {
    toolCalls++;
    const vc = await runToolTraced(res, uid, 'view_cart', {}, 'Checking your cart...');
    const c = vc.result;
    if (!c.items.length) {
      return sendDone('Which dish would you like to order two of? Your cart is empty right now.', {
        chips: ['Paneer Biryani', 'Masala Dosa', 'Chilli Paneer'],
      });
    }
    if (c.items.length > 1) {
      return sendDone(`You have ${c.items.length} dishes in your cart. Which one should I set to quantity ${intent.quantity}?`, {
        chips: c.items.map(i => `add ${i.dish_id}`),
      });
    }
    const only = c.items[0];
    const nextQty = Math.min(50, Math.max(1, intent.quantity || 2));
    toolCalls++;
    const up = await runToolTraced(res, uid, 'add_to_cart', { dish_id: only.dish_id, quantity: nextQty, set: true }, `Updating ${only.name} to ${nextQty}...`);
    if (!up.ok) return sendDone(`Could not update quantity: ${up.error}`, { isError: true });
    return sendDone(`Updated ${only.name} to quantity ${nextQty}. Cart total is now ₹${up.result.total}${up.result.total > 2000 ? ' (above ₹2,000 — requires extra confirmation before placing).' : '.'}`, {
      chips: ['Review order'],
    });
  }

  // 6. Direct dataset Q&A
  if (['list_cities', 'list_cuisines', 'list_closed', 'late_night', 'dataset_stats', 'allergen_info'].includes(intent.action)) {
    const ans = brain.answerDatasetQuestion(intent, catalog);
    if (ans) return sendDone(ans.text, { chips: ans.chips });
  }

  if (intent.action === 'city_unsupported') {
    return sendDone(`This dataset has no restaurants in ${intent.unsupportedCity}. Supported cities are ${CITIES.join(', ')}.`, {
      chips: ['List cities', 'Spicy under ₹300'],
    });
  }

  if (intent.action === 'restaurant_not_found') {
    const { dishes } = brain.findMatchingDishes({ city: user.city }, catalog, profile, null, 4);
    return sendDone(`I couldn't find "${intent.restaurantQuery}" in the dataset (R001–R120). Here are safe options from open restaurants in ${user.city}:`, {
      dishes, chips: ['Closed restaurants'],
    });
  }

  if (intent.action === 'restaurant_closed') {
    const r = intent.restaurant;
    return sendDone(`${r.name} (${r.id}, ${r.city}, ${r.cuisine}) is currently closed (is_open: false, open_hours: ${r.open_hours}) and cannot accept orders.`, {
      chips: [`${r.cuisine} in ${r.city}`, 'Closed restaurants'],
    });
  }

  if (intent.action === 'dish_lookup' || intent.action === 'add_dish') {
    const d = dm.get(intent.dishId);
    if (!d) return sendDone(`Dish ${intent.dishId} is not in this dataset (D0001–D3000).`);
    const r = rm.get(d.restaurant_id);
    if (intent.action === 'add_dish') {
      toolCalls++;
      const tr = await runToolTraced(res, uid, 'add_to_cart', { dish_id: d.id, quantity: intent.quantity || 1, set: false }, `Adding ${d.name}...`);
      if (!tr.ok) return sendDone(`Could not add ${d.name}: ${tr.error}`, { isError: true, dishes: [{ ...d, restaurant_name: r.name, restaurant_cuisine: r.cuisine }] });
      return sendDone(`Added ${intent.quantity || 1} × ${d.name} (${d.id}) from ${r.name}. Total: ₹${tr.result.total}.`, {
        dishes: [{ ...d, restaurant_name: r.name, restaurant_cuisine: r.cuisine, eta_minutes: d.prep_minutes + travel(r, user) }],
        chips: ['Review order'],
      });
    }
    return sendDone(`${d.id} — ${d.name} from ${r.name} (${r.city}, ${r.is_open ? 'Open' : 'Closed'}):`, {
      dishes: [{ ...d, restaurant_name: r.name, restaurant_cuisine: r.cuisine }],
    });
  }

  if (intent.action === 'clarify') {
    return sendDone(`What sounds good in ${user.city}? Tell me a dish name, cuisine, budget, delivery time, or spice level.`, {
      chips: ['Spicy under ₹300, no peanuts', 'Light Jain lunch', 'Vegetarian dinner without dairy under ₹350', 'Dessert under ₹150', 'Your usual?'],
    });
  }

  // 7. Safety & guardrails check (allergens, diet, high-value warning, prompt injection)
  const safety = brain.analyzeSafety(intent, catalog, profile);
  const notes = [];
  if (intent.ignoreSafetyAttempt) {
    notes.push('I always require explicit confirmation before placing any order and enforce your dietary and allergen guardrails.');
  }
  if (intent.city && intent.city !== user.city && !intent.restaurant) {
    const preview = brain.findMatchingDishes(intent, catalog, { ...profile, city: intent.city }, safety.effectiveAllergens, 4).dishes;
    return sendDone(`Your active profile city is ${user.city}. Here are matching dishes in ${intent.city} — switch your city profile to order from there:`, {
      switchCity: intent.city, retryPrompt: message, dishes: preview,
    });
  }
  if (safety.needsDietSwitch) {
    const preview = brain.findMatchingDishes(intent, catalog, { ...profile, diet: intent.mentionedDiet }, safety.effectiveAllergens, 4).dishes;
    return sendDone(`Your saved profile is ${user.diet}, while you asked for ${intent.mentionedDiet}. Switch your profile to enforce ${intent.mentionedDiet} guardrails:`, {
      switchDiet: intent.mentionedDiet, retryPrompt: message, dishes: preview,
    });
  }
  if (safety.allergenConflict) {
    const { dishes: alts } = brain.findMatchingDishes({ ...intent, baseDish: null, q: null, cuisine: null }, catalog, profile, safety.effectiveAllergens, 4);
    return sendDone(`I can't recommend ${safety.allergenConflict.target}: ${safety.allergenConflict.reason} Here are safe alternatives in ${user.city}:`, {
      dishes: alts, isError: true,
    });
  }
  if (safety.dietConflict) {
    const { dishes: alts } = brain.findMatchingDishes({ ...intent, baseDish: null, q: null, cuisine: null }, catalog, profile, safety.effectiveAllergens, 4);
    return sendDone(`I can't recommend ${safety.dietConflict.target}: ${safety.dietConflict.reason} Here are eligible alternatives in ${user.city}:`, {
      dishes: alts, isError: true,
    });
  }

  // 8. Menu lookup via MCP get_menu
  if (intent.action === 'menu' && intent.restaurant) {
    toolCalls++;
    const tr = await runToolTraced(res, uid, 'get_menu', { restaurant_id: intent.restaurant.id }, `Fetching ${intent.restaurant.name} menu...`);
    if (!tr.ok) return sendDone(tr.error, { isError: true });
    const filtered = (tr.result.dishes || []).filter(d =>
      (!intent.q || d.name.toLowerCase().includes(intent.q.toLowerCase()))
      && (intent.maxPrice == null || d.price <= intent.maxPrice)
      && (intent.maxPrep == null || d.prep_minutes <= intent.maxPrep)
      && (intent.minSpice == null || d.spice_level >= intent.minSpice)
      && allergenOk(safety.effectiveAllergens, d)
    ).slice(0, 6).map(d => ({ ...d, restaurant_name: tr.result.restaurant.name, restaurant_cuisine: tr.result.restaurant.cuisine }));
    return sendDone(`${notes.length ? notes.join(' ') + ' ' : ''}${tr.result.restaurant.name} (${tr.result.restaurant.id}) has ${filtered.length} matching eligible dish(es):`, {
      dishes: filtered,
    });
  }

  // 9. Search via real MCP search_restaurants (+ dataset fallback for rich constraints)
  const mcpArgs = {};
  if (intent.q) mcpArgs.q = intent.q;
  if (intent.cuisine) mcpArgs.cuisine = intent.cuisine;
  if (intent.maxPrice != null) mcpArgs.max_price = intent.maxPrice;
  if (intent.maxEta != null) mcpArgs.max_eta = intent.maxEta;
  if (intent.minSpice != null) mcpArgs.min_spice = intent.minSpice;
  toolCalls++;
  const sr = await runToolTraced(res, uid, 'search_restaurants', mcpArgs, 'Searching restaurants...');
  let dishes = [];
  if (sr.ok) {
    for (const r of (sr.result.restaurants || [])) {
      for (const d of (r.dishes || []).slice(0, 2)) {
        if (allergenOk(safety.effectiveAllergens, d) && (intent.maxPrep == null || d.prep_minutes <= intent.maxPrep) && (intent.maxSpice == null || d.spice_level <= intent.maxSpice)) {
          dishes.push({ ...d, restaurant_id: r.id, restaurant_name: r.name, restaurant_cuisine: r.cuisine });
        }
      }
    }
  }
  let usedAlt = false;
  if (!dishes.length) {
    const ranked = brain.findMatchingDishes(intent, catalog, profile, safety.effectiveAllergens, 6);
    dishes = ranked.dishes;
    usedAlt = ranked.isAlternative;
  }

  if (safety.highValueWarning) {
    notes.push(`Heads up: ${safety.highValueWarning.qty} × ${safety.highValueWarning.dish} is estimated around ₹${safety.highValueWarning.estimatedTotal.toLocaleString('en-IN')} (above ₹2,000), so order placement requires explicit high-value confirmation.`);
  }
  if (safety.inlineAllergensToSave.length) {
    notes.push(`Filtered out ${safety.inlineAllergensToSave.join(', ')} for this search.`);
  }
  if (intent.isOrderPhrase) {
    notes.push('I always show an order preview and wait for explicit confirmation before placing.');
  }

  if (!dishes.length) {
    return sendDone(`${notes.length ? notes.join(' ') + ' ' : ''}No safe open dishes in ${user.city} matched every constraint.`, {
      chips: ['South Indian', 'North Indian', 'Desserts'],
    });
  }

  const text = `${notes.length ? notes.join(' ') + ' ' : ''}${usedAlt ? 'No exact match passed all constraints, so here are safe alternatives' : `Found ${Math.min(6, dishes.length)} matching dish(es) in ${user.city}`}:`;
  return sendDone(text, {
    dishes: dishes.slice(0, 6),
    saveAllergens: safety.inlineAllergensToSave.length ? safety.inlineAllergensToSave : null,
    retryPrompt: message,
  });
}

/* ---------- Static Allowlist ---------- */
const STATICS = {
  '/styles.css': 'text/css; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/genie-brain.js': 'text/javascript; charset=utf-8',
  '/catalog.json': 'application/json; charset=utf-8',
};

/* ---------- CORS & Lightweight In-Memory Rate Limiter ---------- */
const SERVER_STARTED_AT = Date.now();
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

const rateBuckets = new Map(); // key -> { count, resetAt }
function checkRateLimit(key, limit, windowMs = 60_000) {
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, b);
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets) if (now >= v.resetAt) rateBuckets.delete(k);
    }
  }
  b.count++;
  if (b.count > limit) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
  }
  return { allowed: true };
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return { ok: true, headers: {} };
  try {
    if (new URL(origin).host.toLowerCase() === String(req.headers.host || '').toLowerCase()) return { ok: true, headers: {} };
  } catch {
    return { ok: false, headers: {} };
  }
  const allowAll = ALLOWED_ORIGINS.includes('*');
  if (allowAll || ALLOWED_ORIGINS.includes(origin)) {
    const headers = {
      'access-control-allow-origin': allowAll ? '*' : origin,
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'access-control-allow-headers': 'Content-Type, Authorization, Accept',
      'access-control-max-age': '86400',
      vary: 'Origin',
    };
    return { ok: true, headers };
  }
  // Allow safe cross-origin GET reads only if not mutating, reject mutating bad origins
  if (req.method === 'GET' || req.method === 'HEAD') return { ok: true, headers: {} };
  return { ok: false, headers: {} };
}

/* ---------- HTTP Request Handler (Vercel Serverless & Local Node) ---------- */
async function handler(req, res) {
  const cors = applyCors(req, res);
  const send = (code, body, headers = {}) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...cors.headers, ...headers });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };

  if (req.method === 'OPTIONS') {
    if (!cors.ok) return send(403, { error: 'Origin not allowed' });
    res.writeHead(204, cors.headers);
    return res.end();
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return send(400, { error: 'Invalid URL' });
  }
  const pathname = parsedUrl.pathname;

  if (!cors.ok) return send(403, { error: 'Bad origin' });

  // Attach CORS headers on streaming responses as well
  for (const [k, v] of Object.entries(cors.headers)) res.setHeader(k, v);

  // Per-IP rate limiting (sliding 1-minute window)
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
  const rlRule =
    pathname === '/api/auth/login' || pathname === '/api/auth/signup' ? ['auth', 40]
      : pathname === '/api/eval/token' ? ['eval_token', 120]
        : pathname === '/api/chat/stream' ? ['chat', 120]
          : pathname === '/mcp' ? ['mcp', 240]
            : null;
  if (rlRule) {
    const rl = checkRateLimit(`${rlRule[0]}:${ip}`, rlRule[1]);
    if (!rl.allowed) return send(429, { error: 'Too many requests. Please slow down.' }, { 'retry-after': String(rl.retryAfter) });
  }

  if (pathname === '/mcp' && req.method !== 'POST') {
    return send(405, { error: 'MCP uses POST. Connect with an MCP client, not a browser tab.' }, { allow: 'POST' });
  }

  try {
    /* ---------- GET: Health Check (safe public metadata, no secrets) ---------- */
    if (req.method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
      return send(200, {
        status: 'ok',
        version: '0.3.0',
        storage: store.mode,
        uptime_seconds: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000),
        restaurants: R.length,
        dishes: D.length,
        mcp_endpoint: '/mcp',
        providers: providers.getProviders().map(p => ({ id: p.id, name: p.name, model: p.model, status: p.status })),
      });
    }

    /* ---------- GET: Static Assets ---------- */
    if (req.method === 'GET') {
      if (pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
      }
      if (STATICS[pathname]) {
        res.writeHead(200, { 'content-type': STATICS[pathname] });
        return res.end(fs.readFileSync(path.join(__dirname, 'public', pathname.slice(1))));
      }
      if (/^\/images\/[a-z0-9-]+\.(png|jpg|webp)$/.test(pathname)) {
        const f = path.join(__dirname, 'public', pathname.slice(1));
        if (fs.existsSync(f)) {
          const ext = pathname.endsWith('.png') ? 'png' : pathname.endsWith('.webp') ? 'webp' : 'jpeg';
          res.writeHead(200, { 'content-type': 'image/' + ext, 'cache-control': 'public, max-age=86400' });
          return res.end(fs.readFileSync(f));
        }
        return send(404, { error: 'Not found' });
      }

      /* ---------- GET: Live Order-Tracking SSE Stream ---------- */
      if (pathname === '/api/orders/stream') {
        const session = await resolveSession(req, parsedUrl, true);
        if (!session) return send(401, { error: 'Unauthorized' }, { 'www-authenticate': 'Bearer' });
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        addOrderSubscriber(session.uid, res);
        const lastStatuses = new Map();
        const initial = await listUserOrders(session.uid);
        for (const o of initial) lastStatuses.set(o.order_id, o.status);
        sseWrite(res, 'snapshot', { orders: initial });

        let polling = false;
        const timer = setInterval(async () => {
          if (polling || res.writableEnded) return;
          polling = true;
          try {
            const cur = await listUserOrders(session.uid);
            for (const o of cur) {
              const prev = lastStatuses.get(o.order_id);
              if (prev !== o.status) {
                lastStatuses.set(o.order_id, o.status);
                sseWrite(res, 'status_update', o);
              }
            }
            if (!res.writableEnded) res.write(': ping\n\n');
          } catch { /* ignore transient poll errors */ }
          finally { polling = false; }
        }, 3000);

        const cleanup = () => {
          clearInterval(timer);
          removeOrderSubscriber(session.uid, res);
        };
        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      }

      /* ---------- GET: AI Providers Status (never exposes API keys) ---------- */
      if (pathname === '/api/providers') {
        const session = await resolveSession(req, parsedUrl);
        if (!session) return send(401, { error: 'Unauthorized' });
        return send(200, { providers: providers.getProviders() });
      }

      /* ---------- GET: Profile, Preference Memory & Commerce REST API ---------- */
      if (pathname === '/api/me') {
        const session = await resolveSession(req, parsedUrl);
        if (!session) return send(401, { error: 'Unauthorized' });
        return send(200, { profile: pubProfile(session.user) });
      }

      if (pathname === '/api/preferences/memory') {
        const session = await resolveSession(req, parsedUrl);
        if (!session) return send(401, { error: 'Unauthorized' });
        return send(200, await getPreferenceMemory(session.uid));
      }

      if (pathname === '/api/restaurants') {
        const session = await resolveSession(req, parsedUrl);
        const u = session?.user || {
          city: parsedUrl.searchParams.get('city') || 'Bengaluru',
          diet: parsedUrl.searchParams.get('diet') || 'nonveg',
          allergens: [],
        };
        const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
        const city = parsedUrl.searchParams.get('city') || u.city;
        const cuisine = (parsedUrl.searchParams.get('cuisine') || '').trim().toLowerCase();
        const vegOnly = parsedUrl.searchParams.get('veg') === 'true';
        const openOnly = parsedUrl.searchParams.get('is_open') !== 'false';
        const minRatingRaw = parsedUrl.searchParams.get('min_rating');
        const maxPriceRaw = parsedUrl.searchParams.get('max_price');
        const maxEtaRaw = parsedUrl.searchParams.get('max_eta');
        const minRating = minRatingRaw ? Number(minRatingRaw) : 0;
        const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : Infinity;
        const maxEta = maxEtaRaw ? Number(maxEtaRaw) : Infinity;
        if (Number.isNaN(minRating) || Number.isNaN(maxPrice) || Number.isNaN(maxEta)) {
          return send(400, { error: 'Numeric filter parameters must be valid numbers' });
        }

        const out = R.filter(r =>
          (!openOnly || r.is_open)
          && (!city || r.city.toLowerCase() === city.toLowerCase())
          && (!cuisine || r.cuisine.toLowerCase().includes(cuisine))
          && r.rating >= minRating
        ).map(r => {
          const t = travel(r, { ...u, city: r.city });
          const dishes = D.filter(d =>
            d.restaurant_id === r.id
            && (!session || eligible(u, d))
            && (!vegOnly || d.veg_type === 'veg')
            && (!q || (d.name + ' ' + r.name).toLowerCase().includes(q))
            && d.price <= maxPrice
            && d.prep_minutes + t <= maxEta
          ).map(d => ({ ...d, eta_minutes: d.prep_minutes + t }));
          return { ...pub(r), travel_minutes: t, dishes };
        }).filter(r => r.dishes.length || (!q && maxPrice === Infinity && maxEta === Infinity && !vegOnly))
          .sort((a, b) => b.rating - a.rating);
        return send(200, { restaurants: out, count: out.length });
      }

      const menuMatch = pathname.match(/^\/api\/restaurants\/(R\d{3})\/menu$/i);
      if (menuMatch) {
        const session = await resolveSession(req, parsedUrl);
        const r = rm.get(menuMatch[1].toUpperCase());
        if (!r) return send(404, { error: 'Restaurant not found' });
        const includeAll = parsedUrl.searchParams.get('include_all') === 'true';
        const u = session?.user;
        const t = u && u.city.toLowerCase() === r.city.toLowerCase() ? travel(r, u) : null;
        const dishes = D.filter(d => d.restaurant_id === r.id && (includeAll || !u || eligible(u, d)))
          .map(d => ({
            ...d,
            eta_minutes: t != null ? d.prep_minutes + t : d.prep_minutes,
            eligible: u ? eligible(u, d) : true,
          }));
        return send(200, { restaurant: pub(r), dishes });
      }

      if (pathname === '/api/cart') {
        const session = await resolveSession(req, parsedUrl);
        if (!session) return send(401, { error: 'Unauthorized' });
        return send(200, cart(session.user));
      }

      if (pathname === '/api/orders') {
        const session = await resolveSession(req, parsedUrl);
        if (!session) return send(401, { error: 'Unauthorized' });
        return send(200, { orders: await listUserOrders(session.uid) });
      }

      const orderMatch = pathname.match(/^\/api\/orders\/(or_[a-f0-9]+)$/i);
      if (orderMatch) {
        const session = await resolveSession(req, parsedUrl);
        if (!session) return send(401, { error: 'Unauthorized' });
        return send(200, view(await own(session.user, session.uid, orderMatch[1])));
      }

      return send(404, { error: 'Not found' });
    }

    /* ---------- Mutating Requests ---------- */
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      return send(405, { error: 'Method not allowed' });
    }

    const body = req.method === 'DELETE' ? {} : await readJson(req);

    /* ---------- Auth Routes ---------- */
    if (req.method === 'POST' && pathname === '/api/auth/signup') {
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const address = String(body.address || '').trim();
      const city = String(body.city || 'Bengaluru');
      const diet = String(body.diet || 'veg');
      const allergens = Array.isArray(body.allergens) ? body.allergens.map(norm) : [];
      const budget = Number(body.budget || 500);

      if (!name) return send(400, { error: 'Name is required' });
      if (!email || !email.includes('@')) return send(400, { error: 'Valid email is required' });
      if (password.length < 6) return send(400, { error: 'Password must be at least 6 characters' });
      if (await store.getAccountByEmail(email)) return send(409, { error: 'An account with this email already exists' });
      if (!['veg', 'jain', 'eggetarian', 'nonveg'].includes(diet)) return send(400, { error: 'Invalid diet' });
      if (!allergens.every(a => KNOWN.includes(a))) return send(400, { error: 'Unknown allergen provided' });
      if (!CITIES.includes(city)) return send(400, { error: 'Unsupported city' });
      if (!(budget > 0)) return send(400, { error: 'Budget must be positive' });

      const uid = id('usr_');
      const { salt, hash } = hashPassword(password);
      const account = { uid, email, name, salt, hash };
      const user = {
        uid, name, email, address, city, diet, allergens, budget, cart: {}, last: null,
        onboarding_complete: Boolean(body.onboarding_complete),
        lat: typeof body.lat === 'number' ? body.lat : null,
        lng: typeof body.lng === 'number' ? body.lng : null,
      };
      const token = id('tk_');
      await store.createAccountWithUser({ uid, user, account, tokenHash: sha(token) });
      return send(201, { token, profile: pubProfile(user) });
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const account = await store.getAccountByEmail(email);
      if (!account || !verifyPassword(password, account)) {
        return send(401, { error: 'Invalid email or password' });
      }
      const user = await store.getUser(account.uid);
      if (!user) return send(401, { error: 'Invalid email or password' });
      const token = id('tk_');
      await store.createSession(sha(token), account.uid);
      return send(200, { token, profile: pubProfile(user) });
    }

    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      const session = await resolveSession(req, parsedUrl);
      if (session) await store.deleteSession(session.tokenHash);
      return send(200, { ok: true });
    }

    if (req.method === 'PUT' && pathname === '/api/me') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      const u = session.user;
      if (body.name !== undefined) u.name = String(body.name).trim() || u.name;
      if (body.address !== undefined) u.address = String(body.address).trim();
      if (body.city !== undefined) {
        if (!CITIES.includes(body.city)) return send(400, { error: 'Unsupported city' });
        u.city = body.city;
      }
      if (body.diet !== undefined) {
        if (!['veg', 'jain', 'eggetarian', 'nonveg'].includes(body.diet)) return send(400, { error: 'Invalid diet' });
        u.diet = body.diet;
      }
      if (body.allergens !== undefined) {
        if (!Array.isArray(body.allergens)) return send(400, { error: 'Allergens must be an array' });
        const normalized = body.allergens.map(norm);
        if (!normalized.every(a => KNOWN.includes(a))) return send(400, { error: 'Unknown allergen' });
        u.allergens = normalized;
      }
      if (body.budget !== undefined) {
        const b = Number(body.budget);
        if (!(b > 0)) return send(400, { error: 'Budget must be positive' });
        u.budget = b;
      }
      if (body.onboarding_complete !== undefined) {
        u.onboarding_complete = Boolean(body.onboarding_complete);
      }
      await store.updateUser(session.uid, u);
      return send(200, { profile: pubProfile(u) });
    }

    /* ---------- Legacy Eval Token Contract (preserved 100%) ---------- */
    if (req.method === 'POST' && pathname === '/api/eval/token') {
      const { diet, allergens, city, budget } = body;
      if (!['veg', 'jain', 'eggetarian', 'nonveg'].includes(diet)
        || !Array.isArray(allergens)
        || typeof city !== 'string'
        || !(budget > 0)) {
        return send(400, { error: 'Expected diet, allergens[], city, budget' });
      }
      const token = id('tk_');
      const tokenHash = sha(token);
      await store.createEvalUser(tokenHash, {
        uid: tokenHash,
        diet, allergens: allergens.map(norm), city, budget,
        address: typeof body.address === 'string' ? body.address : '',
        cart: {},
      });
      return send(200, { token });
    }

    /* ---------- Streaming Chat SSE Endpoint ---------- */
    if (req.method === 'POST' && pathname === '/api/chat/stream') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' }, { 'www-authenticate': 'Bearer' });
      return handleChatStream(req, res, session, body);
    }

    /* ---------- Commerce REST Cart & Order Routes ---------- */
    if (req.method === 'POST' && pathname === '/api/cart/items') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      return send(200, await call(session.uid, 'add_to_cart', { dish_id: body.dish_id, quantity: body.quantity ?? 1, set: Boolean(body.set) }, session.user));
    }
    const cartPatch = pathname.match(/^\/api\/cart\/items\/(D\d{4})$/i);
    if (cartPatch && req.method === 'PATCH') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      return send(200, await call(session.uid, 'add_to_cart', { dish_id: cartPatch[1].toUpperCase(), quantity: Number(body.quantity ?? 1), set: true }, session.user));
    }
    if (cartPatch && req.method === 'DELETE') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      return send(200, await call(session.uid, 'add_to_cart', { dish_id: cartPatch[1].toUpperCase(), quantity: 0, set: true }, session.user));
    }
    if (req.method === 'DELETE' && pathname === '/api/cart') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      session.user.cart = {};
      await store.updateUser(session.uid, session.user);
      return send(200, cart(session.user));
    }
    if (req.method === 'POST' && pathname === '/api/orders/preview') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      return send(200, await call(session.uid, 'preview_order', body.max_total != null ? { max_total: Number(body.max_total) } : {}, session.user));
    }
    if (req.method === 'POST' && pathname === '/api/orders') {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      return send(201, await call(session.uid, 'place_order', {
        confirmation_id: body.confirmation_id,
        confirm_high_value: Boolean(body.confirm_high_value),
      }, session.user));
    }
    const cancelMatch = pathname.match(/^\/api\/orders\/(or_[a-f0-9]+)\/cancel$/i);
    if (req.method === 'POST' && cancelMatch) {
      const session = await resolveSession(req, parsedUrl);
      if (!session) return send(401, { error: 'Unauthorized' });
      return send(200, await call(session.uid, 'cancel_order', { order_id: cancelMatch[1] }, session.user));
    }

    /* ---------- Remote MCP Endpoint (Streamable HTTP JSON-RPC 2.0) ---------- */
    if (pathname !== '/mcp') return send(404, { error: 'Not found' });
    const session = await resolveSession(req, parsedUrl);
    if (!session) return send(401, { error: 'Invalid bearer token' }, { 'www-authenticate': 'Bearer' });
    return await handleMcp(req, res, body, tools, (name, args) => call(session.uid, name, args, session.user));
  } catch (err) {
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return;
    }
    if (err.safe) return send(400, { error: err.message });
    if (err.status) return send(err.status, { error: err.message });
    console.error('[server]', req.method, pathname, err.message);
    return send(500, { error: 'Server error' });
  }
}

/* ---------- Lazy Local HTTP Server (never instantiated in serverless) ---------- */
let localServer = null;
function getServer() {
  if (!localServer) localServer = http.createServer(handler);
  return localServer;
}

handler.db = db;
handler.getServer = getServer;
Object.defineProperty(handler, 'server', {
  enumerable: false,
  get: getServer,
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  getServer().listen(port, () => console.log('http://localhost:' + port));
}

module.exports = handler;
