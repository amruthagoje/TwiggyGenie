/* ============================================================================
   Twiggy Genie — Strictly Dataset-Driven Frontend Application
   Data source: /catalog.json (sanitized from data/restaurants.json & dishes.json;
   untrusted restaurant descriptions are intentionally omitted).
   Ordering API: POST /api/eval/token & POST /mcp (8 MCP tools).
   ============================================================================ */

(() => {
  'use strict';

  /* Optional remote backend URL for static hosting (e.g. Netlify) */
  const API_BASE = (typeof window !== 'undefined' && window.TWIGGY_API_BASE ? String(window.TWIGGY_API_BASE) : '').replace(/\/$/, '');
  const apiUrl = p => `${API_BASE}${p}`;
  let activeChatAbort = null;

  /* ---------- Dataset Constants ---------- */
  const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
  const CUISINES = ['South Indian', 'North Indian', 'Chinese', 'Biryani', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];
  const ALLERGENS = [
    { id: 'dairy', label: 'Dairy' },
    { id: 'gluten', label: 'Gluten' },
    { id: 'soy', label: 'Soy' },
    { id: 'peanut', label: 'Peanut' },
    { id: 'tree_nut', label: 'Tree nut' },
    { id: 'egg', label: 'Egg' },
    { id: 'shellfish', label: 'Shellfish' },
  ];
  const DIETS = [
    { id: 'veg', label: 'Vegetarian', desc: 'veg_type = veg only.', dot: 'veg' },
    { id: 'jain', label: 'Jain', desc: 'veg_type = veg and jain_friendly = true.', dot: 'veg' },
    { id: 'eggetarian', label: 'Eggetarian', desc: 'veg_type = veg or egg.', dot: 'egg' },
    { id: 'nonveg', label: 'Non-Vegetarian', desc: 'veg, egg, and nonveg dishes allowed.', dot: 'nonveg' },
  ];

  const TOOL_INFO = [
    { name: 'search_restaurants', desc: 'Find open restaurants in your city with eligible dishes.' },
    { name: 'get_menu', desc: 'Menu of one restaurant, filtered to your diet and allergens.' },
    { name: 'add_to_cart', desc: 'Add a dish; set=true replaces quantity, 0 removes.' },
    { name: 'view_cart', desc: 'View active cart, subtotal, delivery fee, tax, total, and ETA.' },
    { name: 'preview_order', desc: 'Validate cart and issue a confirmation_id valid 5 minutes.' },
    { name: 'place_order', desc: 'Place order only after explicit user confirmation.' },
    { name: 'track_order', desc: 'Track an order by order_id (latest if omitted).' },
    { name: 'cancel_order', desc: 'Cancel an order before preparation starts.' },
  ];

  const TOOL_LABELS = {
    search_restaurants: { run: 'Searching restaurants...', done: 'Searched restaurants', fail: 'Search failed' },
    get_menu: { run: 'Fetching restaurant menu...', done: 'Loaded restaurant menu', fail: 'Menu lookup failed' },
    add_to_cart: { run: 'Updating cart...', done: 'Updated cart', fail: 'Cart update failed' },
    view_cart: { run: 'Checking cart...', done: 'Loaded cart', fail: 'Cart fetch failed' },
    preview_order: { run: 'Preparing order preview...', done: 'Order preview ready', fail: 'Preview failed' },
    place_order: { run: 'Placing order...', done: 'Order placed', fail: 'Order failed' },
    track_order: { run: 'Tracking order...', done: 'Order status updated', fail: 'Tracking failed' },
    cancel_order: { run: 'Cancelling order...', done: 'Order cancelled', fail: 'Cancel failed' },
  };

  /* Exact 1-to-1 dish-name -> local image file mapping (all 46 base dishes) */
  const DISH_IMAGES = {
    'aloo paratha': '/images/aloo-paratha.jpg',
    'bhel puri': '/images/bhel-puri.jpg',
    'butter chicken': '/images/butter-chicken.jpg',
    'chettinad chicken': '/images/chettinad-chicken.jpg',
    'chicken kathi roll': '/images/chicken-kathi-roll.jpg',
    'chilli paneer': '/images/chinese.jpg',
    'chocolate brownie': '/images/chocolate-brownie.jpg',
    'chole bhature': '/images/chole-bhature.jpg',
    'crab masala': '/images/crab-masala.jpg',
    'dabeli': '/images/dabeli.jpg',
    'dal makhani': '/images/dal-makhani.jpg',
    'egg biryani': '/images/egg-biryani.jpg',
    'egg fried rice': '/images/egg-fried-rice.jpg',
    'fish fry': '/images/fish-fry.jpg',
    'fruit custard': '/images/fruit-custard.jpg',
    'grilled chicken bowl': '/images/grilled-chicken-bowl.jpg',
    'gulab jamun': '/images/desserts.jpg',
    'hyderabadi chicken biryani': '/images/hyderabadi-chicken-biryani.jpg',
    'idli sambar': '/images/idli-sambar.jpg',
    'jeera rice': '/images/jeera-rice.jpg',
    'kadai paneer': '/images/kadai-paneer.jpg',
    'kung pao chicken': '/images/kung-pao-chicken.jpg',
    'lemon rice': '/images/lemon-rice.jpg',
    'masala dosa': '/images/masala-dosa.jpg',
    'medu vada': '/images/medu-vada.jpg',
    'millet khichdi': '/images/millet-khichdi.jpg',
    'mutton biryani': '/images/mutton-biryani.jpg',
    'mysore masala dosa': '/images/south-indian.jpg',
    'paneer biryani': '/images/paneer-biryani.jpg',
    'paneer butter masala': '/images/north-indian.jpg',
    'paneer tikka salad': '/images/healthy.jpg',
    'pani puri': '/images/street-food.jpg',
    'pav bhaji': '/images/pav-bhaji.jpg',
    'peanut chikki': '/images/peanut-chikki.jpg',
    'prawn curry': '/images/seafood.jpg',
    'quinoa salad': '/images/quinoa-salad.jpg',
    'rasmalai': '/images/rasmalai.png',
    'rava upma': '/images/rava-upma.jpg',
    'rogan josh': '/images/rogan-josh.jpg',
    'schezwan fried rice': '/images/schezwan-fried-rice.jpg',
    'sprouts chaat': '/images/sprouts-chaat.jpg',
    'vada pav': '/images/vada-pav.jpg',
    'veg dum biryani': '/images/biryani.jpg',
    'veg hakka noodles': '/images/veg-hakka-noodles.jpg',
    'veg manchurian': '/images/veg-manchurian.jpg',
    'veg thali (coastal)': '/images/veg-thali-coastal.jpg',
  };

  const CUISINE_IMAGES = {
    'South Indian': '/images/south-indian.jpg',
    'North Indian': '/images/north-indian.jpg',
    'Chinese': '/images/chinese.jpg',
    'Biryani': '/images/biryani.jpg',
    'Street Food': '/images/street-food.jpg',
    'Healthy': '/images/healthy.jpg',
    'Desserts': '/images/desserts.jpg',
    'Seafood': '/images/seafood.jpg',
  };

  const DISH_KEYWORDS = Object.keys(DISH_IMAGES).sort((a, b) => b.length - a.length).concat([
    'biryani', 'paneer', 'dosa', 'idli', 'vada', 'upma', 'paratha', 'curry', 'masala',
    'rice', 'noodles', 'chaat', 'puri', 'bhature', 'roll', 'brownie', 'custard', 'salad',
    'khichdi', 'crab', 'prawn', 'fish', 'chicken', 'mutton', 'egg', 'dal', 'pav',
    'thali', 'manchurian', 'chikki', 'jamun', 'rasmalai', 'dabeli'
  ]);

  const IMAGE_AVAILABILITY = { '/images/hero-feast.jpg': true };

  function normalizeBaseDishName(name = '') {
    return String(name)
      .replace(/\s*\((?:combo|large|regular|special)\)\s*$/i, '')
      .trim()
      .toLowerCase();
  }

  function displayBaseDishName(name = '') {
    return String(name).replace(/\s*\((?:Combo|Large|Regular|Special)\)\s*$/i, '').trim();
  }

  function inferImageFromDishName(name = '', cuisine = '') {
    const base = normalizeBaseDishName(name);
    if (DISH_IMAGES[base] && IMAGE_AVAILABILITY[DISH_IMAGES[base]] !== false) {
      return DISH_IMAGES[base];
    }
    for (const [key, path] of Object.entries(DISH_IMAGES)) {
      if ((base.includes(key) || key.includes(base)) && base.length > 3 && IMAGE_AVAILABILITY[path] !== false) {
        return path;
      }
    }
    if (cuisine && CUISINE_IMAGES[cuisine] && IMAGE_AVAILABILITY[CUISINE_IMAGES[cuisine]] !== false) {
      return CUISINE_IMAGES[cuisine];
    }
    return '/images/hero-feast.jpg';
  }

  const STORAGE_KEY = 'twiggy_genie_dataset_state_v2';

  /* ---------- Inline Icons ---------- */
  const ICONS = {
    cloche: '<path d="M4 17h16"/><path d="M6 17a6 6 0 0 1 12 0"/><path d="M12 7v4"/><path d="M10 7h4"/>',
    sparkles: '<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2.5l2.2 11.2a1.5 1.5 0 0 0 1.5 1.2h8.5a1.5 1.5 0 0 0 1.5-1.2L21 7H6"/>',
    bag: '<path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-3z"/><path d="m9 12 2 2 4-4"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><polygon points="16 8 14 14 8 16 10 10 16 8"/>',
    receipt: '<path d="M4 3v18l3-2 3 2 2-2 2 2 3-2 3 2V3l-3 2-3-2-2 2-2-2-3 2-3-2z"/><path d="M8 9h8"/><path d="M8 13h6"/>',
    sliders: '<path d="M4 6h10"/><path d="M18 6h2"/><circle cx="16" cy="6" r="2"/><path d="M4 12h4"/><path d="M12 12h8"/><circle cx="10" cy="12" r="2"/><path d="M4 18h12"/><circle cx="18" cy="18" r="2"/>',
    plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M6 8h12v4a6 6 0 0 1-12 0V8z"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 5 7 7-7 7"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 19-7-7 7-7"/>',
    star: '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M10.7 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.2"/><path d="M6.6 6.6A18.3 18.3 0 0 0 2 12s3.5 7 10 7a10.7 10.7 0 0 0 5.4-1.6"/><path d="m2 2 20 20"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.3L3 16"/><path d="M3 21v-5h5"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.2-8.6"/>',
    mapPin: '<path d="M12 21s7-5.5 7-11a7 7 0 0 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    utensils: '<path d="M4 3v7a2 2 0 0 0 4 0V3"/><path d="M6 3v18"/><path d="M15 3v18"/><path d="M15 3c3 0 4 3 4 7h-4"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    openai: '<path d="M12 2.5a3.8 3.8 0 0 1 3.3 2 3.8 3.8 0 0 1 4.4 5.2 3.8 3.8 0 0 1-1.3 5.7 3.8 3.8 0 0 1-5 4 3.8 3.8 0 0 1-5.8-1.1 3.8 3.8 0 0 1-3.3-5.2A3.8 3.8 0 0 1 5.6 7.4a3.8 3.8 0 0 1 5-4A3.8 3.8 0 0 1 12 2.5z"/><path d="M12 7.5 15.9 9.75v4.5L12 16.5l-3.9-2.25v-4.5z"/>',
    anthropic: '<path d="M12 3v18"/><path d="m4.2 7.5 15.6 9"/><path d="m19.8 7.5-15.6 9"/><path d="M6.5 4.5 17.5 19.5"/><path d="M17.5 4.5 6.5 19.5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  };

  function icon(name, cls = '') {
    return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function inr(num) {
    return '₹' + Number(num || 0).toLocaleString('en-IN');
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function dietLabel(d) {
    return { veg: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Non-Veg', egg: 'Eggetarian' }[d] || d;
  }

  function priceBandSymbol(band) {
    return '₹'.repeat(Math.max(1, Math.min(3, Number(band) || 1)));
  }

  function dishMatchesProfile(d, profile) {
    const dietOk = profile.diet === 'nonveg'
      || ((profile.diet === 'egg' || profile.diet === 'eggetarian') ? d.veg_type !== 'nonveg' : d.veg_type === 'veg' && (profile.diet !== 'jain' || d.jain_friendly === true));
    if (!dietOk) return false;
    if (!profile.allergens.length) return true;
    if (!Array.isArray(d.allergens)) return false;
    return !profile.allergens.some(a => d.allergens.includes(a));
  }

  /* ---------- State ---------- */
  function loadState() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
  }
  const saved = loadState() || {};

  const state = {
    view: 'landing', // 'landing' | 'restaurants' | 'dishes' | 'chat' | 'orders' | 'preferences' | 'mcp'
    catalog: {
      loaded: false,
      loading: true,
      error: null,
      restaurants: [],
      dishes: [],
      restMap: new Map(),
      dishMap: new Map(),
      dishesByRest: new Map(),
      uniqueDishes: [],
    },
    profile: saved.profile || { name: 'Guest', email: null, address: '', diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500, is_authenticated: false },
    token: saved.token || null,
    memory: null,
    orderStream: null,
    selectedProvider: saved.selectedProvider || 'genie',
    providers: [
      { id: 'genie', name: 'Genie AI', subtitle: 'Built-in dataset NLU', model: 'local-genie-nlu', configured: true, status: 'connected', env_var: null },
      { id: 'openai', name: 'ChatGPT', subtitle: 'OpenAI', model: 'gpt-4o-mini', configured: false, status: 'not_connected', env_var: 'OPENAI_API_KEY' },
      { id: 'anthropic', name: 'Claude', subtitle: 'Anthropic', model: 'claude-3-5-sonnet-latest', configured: false, status: 'not_connected', env_var: 'ANTHROPIC_API_KEY' },
    ],
    rpcId: 0,
    threads: Array.isArray(saved.threads) ? saved.threads : [],
    activeThreadId: saved.activeThreadId || null,
    cart: { restaurant: null, items: [], subtotal: 0, delivery_fee: 0, tax: 0, total: 0, eta_minutes: null },
    cartLoaded: false,
    orderIds: Array.isArray(saved.orderIds) ? saved.orderIds : [],
    orders: {},
    ordersLoading: false,
    restaurantsUI: {
      q: '',
      city: '',
      cuisine: '',
      status: 'all', // 'all' | 'open' | 'closed'
      price_band: '',
      open_hours: '',
      sort: 'id', // 'id' | 'rating' | 'name'
      layout: 'grid', // 'grid' | 'table'
      selectedRestaurantId: null,
    },
    dishesUI: {
      tab: 'unique', // 'unique' | 'all'
      q: '',
      city: '',
      cuisine: '',
      veg_type: '',
      jain: false,
      max_price: '',
      max_prep: '',
      min_spice: '',
      exclude_allergen: '',
      match_profile: false,
      sort: 'id',
      limit: 60,
    },
    mcp: {
      tools: null,
      connected: false,
      revealToken: false,
      activeConfigTab: 'cursor',
    },
    ui: {
      mobileNavOpen: false,
      sidebarOpen: false,
      cartOpen: false,
      sending: false,
      streamingPhase: '',
      busyDishId: null,
      activeTraces: [],
      prefDraft: null,
      authTab: 'login', // 'login' | 'signup'
      liveTrackingStatus: 'disconnected', // 'connected' | 'disconnected'
      providerMenuOpen: false,
    },
  };

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        profile: state.profile,
        token: state.token,
        threads: state.threads.slice(0, 20),
        activeThreadId: state.activeThreadId,
        orderIds: state.orderIds.slice(0, 30),
        selectedProvider: state.selectedProvider,
      }));
    } catch { /* ignore */ }
  }

  function ensureActiveThread() {
    if (state.activeThreadId && state.threads.some(t => t.id === state.activeThreadId)) {
      return state.threads.find(t => t.id === state.activeThreadId);
    }
    const t = { id: uid('th'), title: 'New conversation', createdAt: Date.now(), messages: [] };
    state.threads.unshift(t);
    state.activeThreadId = t.id;
    persistState();
    return t;
  }

  /* ---------- Load Complete Sanitized Dataset (/catalog.json) ---------- */
  async function loadCatalog() {
    try {
      const res = await fetch('/catalog.json');
      if (!res.ok) throw new Error('Failed to load dataset catalog');
      const data = await res.json();
      const restMap = new Map();
      const dishMap = new Map();
      const dishesByRest = new Map();

      for (const r of data.restaurants) {
        restMap.set(r.id, r);
        dishesByRest.set(r.id, []);
      }
      const uniqueMap = new Map();
      for (const d of data.dishes) {
        dishMap.set(d.id, d);
        if (dishesByRest.has(d.restaurant_id)) dishesByRest.get(d.restaurant_id).push(d);
        const key = normalizeBaseDishName(d.name);
        if (!uniqueMap.has(key)) {
          uniqueMap.set(key, {
            key,
            name: displayBaseDishName(d.name),
            count: 0,
            minPrice: d.price,
            maxPrice: d.price,
            minSpice: d.spice_level,
            maxSpice: d.spice_level,
            minPrep: d.prep_minutes,
            maxPrep: d.prep_minutes,
            veg_type: d.veg_type,
            jain_friendly: d.jain_friendly,
            allergens: new Set(d.allergens || []),
            cuisines: new Set(),
            image: inferImageFromDishName(d.name),
          });
        }
        const u = uniqueMap.get(key);
        u.count++;
        u.minPrice = Math.min(u.minPrice, d.price);
        u.maxPrice = Math.max(u.maxPrice, d.price);
        u.minSpice = Math.min(u.minSpice, d.spice_level);
        u.maxSpice = Math.max(u.maxSpice, d.spice_level);
        u.minPrep = Math.min(u.minPrep, d.prep_minutes);
        u.maxPrep = Math.max(u.maxPrep, d.prep_minutes);
        (d.allergens || []).forEach(a => u.allergens.add(a));
        const r = restMap.get(d.restaurant_id);
        if (r) u.cuisines.add(r.cuisine);
      }

      state.catalog = {
        loaded: true,
        loading: false,
        error: null,
        restaurants: data.restaurants,
        dishes: data.dishes,
        restMap,
        dishMap,
        dishesByRest,
        uniqueDishes: [...uniqueMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
      };
    } catch (err) {
      state.catalog.loading = false;
      state.catalog.error = err.message || 'Could not load catalog';
    }
    render();
  }

  /* ---------- Toasts & Modals ---------- */
  function toast(message, type = 'info') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const ico = type === 'success' ? 'checkCircle' : type === 'error' ? 'alert' : 'info';
    el.innerHTML = `${icon(ico, 'ico-sm')}<span>${esc(message)}</span>`;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 180ms, transform 180ms';
      setTimeout(() => el.remove(), 200);
    }, 3200);
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    document.removeEventListener('keydown', onModalEsc);
  }
  function onModalEsc(e) { if (e.key === 'Escape') closeModal(); }

  function openModal({ title, bodyHtml, footerHtml, onMount }) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal">
          <div class="modal-head">
            <h2 id="modal-title">${esc(title)}</h2>
            <button class="icon-btn" id="modal-close-btn" aria-label="Close dialog">${icon('x')}</button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
          ${footerHtml ? `<div class="modal-foot">${footerHtml}</div>` : ''}
        </div>
      </div>
    `;
    root.querySelector('#modal-close-btn')?.addEventListener('click', closeModal);
    root.querySelector('#modal-backdrop')?.addEventListener('click', e => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
    document.addEventListener('keydown', onModalEsc);
    if (onMount) onMount(root);
  }

  function confirmDialog({ title, message, confirmLabel = 'Confirm', confirmClass = 'btn-primary', onConfirm }) {
    openModal({
      title,
      bodyHtml: `<p style="margin:0;color:var(--ink-muted);line-height:1.55">${esc(message)}</p>`,
      footerHtml: `<button class="btn" id="dlg-cancel">Cancel</button><button class="btn ${confirmClass}" id="dlg-ok">${esc(confirmLabel)}</button>`,
      onMount: root => {
        root.querySelector('#dlg-cancel').onclick = closeModal;
        root.querySelector('#dlg-ok').onclick = async () => {
          const btn = root.querySelector('#dlg-ok');
          btn.disabled = true;
          try { await onConfirm(); closeModal(); }
          catch (err) { toast(err.message || 'Action failed', 'error'); btn.disabled = false; }
        };
      },
    });
  }

  /* ---------- Backend Token & MCP Client ---------- */
  /* ---------- Auth, Profile, Memory & Live SSE Order Stream ---------- */
  async function syncProfile() {
    if (!state.token) return;
    try {
      const res = await fetch(apiUrl('/api/me'), { headers: { authorization: 'Bearer ' + state.token } });
      if (res.status === 401) {
        state.token = null;
        disconnectOrderStream();
        persistState();
        return;
      }
      if (res.ok) {
        const j = await res.json();
        state.profile = j.profile;
        persistState();
      }
    } catch { /* ignore */ }
  }

  async function loadProviders() {
    if (!state.token) return;
    try {
      const res = await fetch(apiUrl('/api/providers'), { headers: { authorization: 'Bearer ' + state.token } });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.providers) && j.providers.length) {
          state.providers = j.providers;
          if (!state.providers.some(p => p.id === state.selectedProvider)) state.selectedProvider = 'genie';
          if (state.view === 'chat') render();
        }
      }
    } catch { /* ignore */ }
  }

  function activeProviderMeta() {
    return state.providers.find(p => p.id === state.selectedProvider) || state.providers[0];
  }

  function providerIconName(id) {
    return id === 'openai' ? 'openai' : id === 'anthropic' ? 'anthropic' : 'sparkles';
  }

  async function loadPreferenceMemory() {
    if (!state.token) return;
    try {
      const res = await fetch(apiUrl('/api/preferences/memory'), { headers: { authorization: 'Bearer ' + state.token } });
      if (res.ok) {
        state.memory = await res.json();
        if (state.view === 'chat') render();
      }
    } catch { /* ignore */ }
  }

  function disconnectOrderStream() {
    if (state.orderStream) {
      state.orderStream.close();
      state.orderStream = null;
    }
    state.ui.liveTrackingStatus = 'disconnected';
  }

  function connectOrderStream() {
    disconnectOrderStream();
    if (!state.token || typeof EventSource === 'undefined') return;
    const es = new EventSource(apiUrl('/api/orders/stream?token=' + encodeURIComponent(state.token)));
    state.orderStream = es;
    es.onopen = () => {
      state.ui.liveTrackingStatus = 'connected';
      if (state.view === 'chat' || state.view === 'orders') render();
    };
    es.addEventListener('snapshot', e => {
      try {
        const data = JSON.parse(e.data);
        const list = data.orders || [];
        state.orderIds = list.map(o => o.order_id);
        for (const o of list) state.orders[o.order_id] = o;
        persistState();
        if (state.view === 'orders') render();
      } catch { /* ignore */ }
    });
    es.addEventListener('status_update', e => {
      try {
        const o = JSON.parse(e.data);
        const prev = state.orders[o.order_id]?.status;
        state.orders[o.order_id] = o;
        if (!state.orderIds.includes(o.order_id)) state.orderIds.unshift(o.order_id);
        persistState();
        if (prev && prev !== o.status) {
          toast(`Order ${o.order_id.slice(0, 10)}… is now ${o.status.replace(/_/g, ' ')}`, o.status === 'CANCELLED' ? 'info' : 'success');
          // Push live order-tracking update directly into active Genie Chat!
          const th = ensureActiveThread();
          th.messages.push({
            id: uid('m'), role: 'genie',
            text: `Live tracking update: Your order is now ${o.status.replace(/_/g, ' ')}.`,
            order: o,
            ts: Date.now(),
          });
          persistState();
          if (state.view === 'chat') scrollChatBottom();
        }
        if (state.view === 'chat' || state.view === 'orders') render();
      } catch { /* ignore */ }
    });
    es.onerror = () => {
      state.ui.liveTrackingStatus = 'disconnected';
    };
  }

  async function issueToken(profile = state.profile) {
    const res = await fetch(apiUrl('/api/eval/token'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        diet: profile.diet,
        allergens: profile.allergens,
        city: profile.city,
        budget: Number(profile.budget),
        address: profile.address || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not save profile');
    state.token = data.token;
    state.profile = {
      name: profile.name || 'Guest',
      email: null,
      address: profile.address || '',
      diet: profile.diet,
      allergens: [...profile.allergens],
      city: profile.city,
      budget: Number(profile.budget),
      is_authenticated: false,
    };
    state.cart = { restaurant: null, items: [], subtotal: 0, delivery_fee: 0, tax: 0, total: 0, eta_minutes: null };
    state.cartLoaded = true;
    state.orderIds = [];
    state.orders = {};
    state.memory = null;
    state.mcp.revealToken = false;
    state.ui.authTab = 'login';
    state.ui.prefDraft = null;
    persistState();
    connectOrderStream();
    return data.token;
  }

  async function handleSignup(payload) {
    const res = await fetch(apiUrl('/api/auth/signup'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Sign-up failed (HTTP ${res.status})`);
    state.token = data.token;
    state.profile = data.profile;
    state.cart = { restaurant: null, items: [], subtotal: 0, delivery_fee: 0, tax: 0, total: 0, eta_minutes: null };
    state.cartLoaded = true;
    state.orderIds = [];
    state.orders = {};
    state.memory = null;
    persistState();
    connectOrderStream();
    loadProviders();
  }

  async function handleLogin(email, password) {
    const res = await fetch(apiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Login failed (HTTP ${res.status})`);
    state.token = data.token;
    state.profile = data.profile;
    persistState();
    connectOrderStream();
    await refreshCart();
    await refreshOrders();
    await loadPreferenceMemory();
    loadProviders();
  }

  async function handleLogout() {
    if (state.token) {
      await fetch(apiUrl('/api/auth/logout'), { method: 'POST', headers: { authorization: 'Bearer ' + state.token } }).catch(() => {});
    }
    disconnectOrderStream();
    state.token = null;
    state.profile = { name: 'Guest', email: null, address: '', diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500, is_authenticated: false };
    state.cart = { restaurant: null, items: [], subtotal: 0, delivery_fee: 0, tax: 0, total: 0, eta_minutes: null };
    state.orderIds = [];
    state.orders = {};
    state.memory = null;
    state.mcp.revealToken = false;
    state.ui.authTab = 'login';
    state.ui.prefDraft = null;
    persistState();
    toast('Signed out', 'info');
    render();
  }

  async function handleUpdateProfile(patch) {
    await ensureToken();
    const res = await fetch(apiUrl('/api/me'), {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + state.token },
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Could not update profile (HTTP ${res.status})`);
    state.profile = data.profile;
    persistState();
    await refreshCart();
    return data.profile;
  }

  async function ensureToken() {
    if (state.token) return state.token;
    return issueToken(state.profile);
  }

  async function mcpRpc(method, params = {}, _retried = false) {
    const token = await ensureToken();
    const res = await fetch(apiUrl('/mcp'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + token },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++state.rpcId, method, params }),
    });
    if (res.status === 401 && !_retried) {
      if (state.profile?.is_authenticated) {
        throw new Error('Session expired or not found on this server instance. Please sign in again.');
      }
      state.token = null;
      await issueToken(state.profile);
      return mcpRpc(method, params, true);
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Request failed (${res.status})`);
    }
    const json = await res.json();
    if (json.error) throw new Error(json.error.message || 'MCP error');
    return json.result;
  }

  async function callTool(name, args = {}, traceBag = null) {
    const meta = TOOL_LABELS[name] || { run: `Calling ${name}...`, done: name, fail: `${name} failed` };
    const trace = { id: uid('tr'), name, status: 'running', label: meta.run };
    if (traceBag) { traceBag.push(trace); render(); }
    try {
      const result = await mcpRpc('tools/call', { name, arguments: args });
      if (result.isError) {
        const msg = result.content?.[0]?.text || meta.fail;
        trace.status = 'error';
        trace.label = `${meta.fail}: ${msg}`;
        if (traceBag) render();
        throw new Error(msg);
      }
      trace.status = 'done';
      trace.label = meta.done;
      if (traceBag) render();
      return result.structuredContent;
    } catch (err) {
      if (trace.status === 'running') { trace.status = 'error'; trace.label = meta.fail; }
      if (traceBag) render();
      throw err;
    }
  }

  async function refreshCart() {
    try {
      state.cart = await callTool('view_cart');
      state.cartLoaded = true;
    } catch { /* ignore */ }
    render();
  }

  async function fetchMcpTools() {
    try {
      const res = await mcpRpc('tools/list');
      state.mcp.tools = res.tools || [];
      state.mcp.connected = true;
    } catch { state.mcp.connected = false; }
    if (state.view === 'mcp') render();
  }

  /* ---------- Cart Actions ---------- */
  async function addDishToCart(dish, qty = 1, set = false) {
    if (state.ui.busyDishId) return;
    const rest = state.catalog.restMap.get(dish.restaurant_id);
    if (rest && !rest.is_open && !(qty === 0 && set)) {
      toast(`${rest.name} is closed (open_hours: ${rest.open_hours}).`, 'error');
      return;
    }
    state.ui.busyDishId = dish.id;
    render();
    try {
      state.cart = await callTool('add_to_cart', { dish_id: dish.id, quantity: qty, set });
      state.cartLoaded = true;
      toast(qty === 0 && set ? `Removed ${dish.name}` : `Updated ${dish.name} in cart`, 'success');
    } catch (err) {
      const msg = err.message || 'Could not update cart';
      if (msg.includes('another restaurant')) {
        state.ui.busyDishId = null;
        render();
        confirmDialog({
          title: 'Replace cart items?',
          message: `Your cart holds items from ${state.cart.restaurant?.name || 'another restaurant'}. Clear it and add ${dish.name}?`,
          confirmLabel: 'Clear cart & add',
          onConfirm: async () => {
            for (const item of state.cart.items) {
              await callTool('add_to_cart', { dish_id: item.dish_id, quantity: 0, set: true });
            }
            state.cart = await callTool('add_to_cart', { dish_id: dish.id, quantity: qty, set });
            state.cartLoaded = true;
            toast(`Switched cart to ${dish.name}`, 'success');
            render();
          },
        });
        return;
      }
      toast(msg, 'error');
    } finally {
      state.ui.busyDishId = null;
      render();
    }
  }

  async function updateCartItemQty(item, newQty) {
    state.ui.busyDishId = item.dish_id;
    render();
    try {
      state.cart = await callTool('add_to_cart', { dish_id: item.dish_id, quantity: newQty, set: true });
      state.cartLoaded = true;
      if (newQty === 0) toast(`Removed ${item.name}`, 'info');
    } catch (err) {
      toast(err.message || 'Could not update quantity', 'error');
    } finally {
      state.ui.busyDishId = null;
      render();
    }
  }

  async function openOrderPreviewModal() {
    if (!state.cart.items.length) return toast('Add a dish first.', 'info');
    let preview;
    try { preview = await callTool('preview_order'); }
    catch (err) { return toast(err.message || 'Could not preview order', 'error'); }

    const itemsHtml = preview.items.map(i => `
      <div class="order-item-line"><span><strong>${i.quantity} ×</strong> ${esc(i.name)}</span><span>${inr(i.line_total)}</span></div>
    `).join('');

    const highValHtml = preview.needs_high_value_confirmation ? `
      <label class="checkbox-row" for="high-val-chk">
        <input type="checkbox" id="high-val-chk">
        <span><strong>High-value order (above ₹2,000):</strong> I confirm placing this ${inr(preview.total)} order.</span>
      </label>
    ` : '';

    openModal({
      title: 'Review & confirm order',
      bodyHtml: `
        <div class="notice green" style="margin-bottom:14px">
          ${icon('shield', 'ico-sm')}
          <div>Confirmation ID: <code style="font-size:12px">${esc(preview.confirmation_id)}</code> (valid 5 min)</div>
        </div>
        <div style="margin-bottom:12px">
          <div style="font-weight:800;font-size:16px">${esc(preview.restaurant?.name || '')}</div>
          <div style="font-size:13px;color:var(--ink-muted)">${esc(preview.restaurant?.cuisine || '')} · ETA ~${preview.eta_minutes} min</div>
        </div>
        <div class="order-items-table" style="margin-bottom:14px">${itemsHtml}</div>
        <div class="cart-totals">
          <div class="cart-total-row"><span>Subtotal</span><span>${inr(preview.subtotal)}</span></div>
          <div class="cart-total-row"><span>Delivery fee</span><span>${inr(preview.delivery_fee)}</span></div>
          <div class="cart-total-row"><span>Taxes (5%)</span><span>${inr(preview.tax)}</span></div>
          <div class="cart-total-row grand"><span>Final total</span><span>${inr(preview.total)}</span></div>
        </div>
        ${highValHtml}
      `,
      footerHtml: `
        <button class="btn" id="preview-cancel">Back</button>
        <button class="btn btn-primary" id="preview-confirm" ${preview.needs_high_value_confirmation ? 'disabled' : ''}>
          ${icon('check', 'ico-sm')} Place order · ${inr(preview.total)}
        </button>
      `,
      onMount: root => {
        const confirmBtn = root.querySelector('#preview-confirm');
        const chk = root.querySelector('#high-val-chk');
        if (chk) chk.addEventListener('change', () => { confirmBtn.disabled = !chk.checked; });
        root.querySelector('#preview-cancel').onclick = closeModal;
        confirmBtn.onclick = async () => {
          confirmBtn.disabled = true;
          confirmBtn.innerHTML = `${icon('loader', 'ico-sm spin')} Placing...`;
          try {
            const order = await callTool('place_order', {
              confirmation_id: preview.confirmation_id,
              confirm_high_value: preview.needs_high_value_confirmation ? Boolean(chk?.checked) : false,
            });
            state.orders[order.order_id] = order;
            if (!state.orderIds.includes(order.order_id)) state.orderIds.unshift(order.order_id);
            state.cart = { restaurant: null, items: [], subtotal: 0, delivery_fee: 0, tax: 0, total: 0, eta_minutes: null };
            state.ui.cartOpen = false;
            persistState();
            if (state.view === 'chat') {
              const th = ensureActiveThread();
              th.messages.push({
                id: uid('m'), role: 'genie',
                text: `Order placed. Current status: ${order.status}.`,
                order, traces: [{ id: uid('tr'), name: 'place_order', status: 'done', label: 'Order placed' }], ts: Date.now(),
              });
              persistState();
            }
            closeModal();
            toast(`Order placed · ${inr(order.total)}`, 'success');
            loadPreferenceMemory();
            openOrderSuccessModal(order);
            render();
          } catch (err) {
            toast(err.message || 'Could not place order', 'error');
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = `${icon('check', 'ico-sm')} Try again`;
          }
        };
      },
    });
  }

  function openOrderSuccessModal(order) {
    openModal({
      title: 'Order placed',
      bodyHtml: `
        <div style="text-align:center;padding:8px 0 14px">
          <div style="width:48px;height:48px;border-radius:12px;background:var(--green-soft);color:var(--green);display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px">${icon('checkCircle', 'ico-xl')}</div>
          <p style="margin:0;color:var(--ink-muted);font-size:14px">Estimated arrival in ~<strong>${order.eta_minutes} min</strong>.</p>
        </div>
        <div style="background:var(--bg);border:1px solid var(--line);border-radius:var(--radius);padding:14px;font-size:13.5px">
          <div class="order-item-line" style="margin-bottom:6px"><span style="color:var(--ink-muted)">Order ID</span><code>${esc(order.order_id)}</code></div>
          <div class="order-item-line" style="margin-bottom:6px"><span style="color:var(--ink-muted)">Status</span><span class="badge badge-green">${esc(order.status)}</span></div>
          <div class="order-item-line"><span style="color:var(--ink-muted)">Total</span><strong>${inr(order.total)}</strong></div>
        </div>
      `,
      footerHtml: `<button class="btn" id="ok-close">Close</button><button class="btn btn-primary" id="ok-track">${icon('receipt', 'ico-sm')} Track order</button>`,
      onMount: root => {
        root.querySelector('#ok-close').onclick = closeModal;
        root.querySelector('#ok-track').onclick = () => { closeModal(); navigate('orders'); };
      },
    });
  }

  /* ---------- Live SSE Streaming Chat Handler (POST /api/chat/stream) ---------- */
  function stopChatStream() {
    if (activeChatAbort) {
      activeChatAbort.abort();
      activeChatAbort = null;
    }
  }

  async function handleChatSend(text) {
    const clean = text.trim();
    if (!clean || state.ui.sending) return;
    const th = ensureActiveThread();
    if (!th.messages.length) th.title = clean.length > 36 ? clean.slice(0, 36) + '…' : clean;

    // Grab last displayed dishes for multi-turn commands ("add the second one", "swap the paneer...")
    const lastDishMsg = [...th.messages].reverse().find(m => m.role === 'genie' && m.dishes?.length);
    const lastDishes = lastDishMsg ? lastDishMsg.dishes : [];

    th.messages.push({ id: uid('m'), role: 'user', text: clean, ts: Date.now() });
    const genieMsg = {
      id: uid('m'),
      role: 'genie',
      text: '',
      traces: [],
      streaming: true,
      phaseLabel: 'Thinking / generating response',
      ts: Date.now(),
    };
    th.messages.push(genieMsg);
    state.ui.sending = true;
    state.ui.streamingPhase = 'Thinking / generating response';
    state.ui.activeTraces = genieMsg.traces;
    state.ui.providerMenuOpen = false;
    activeChatAbort = new AbortController();
    render();
    scrollChatBottom();

    const history = th.messages
      .slice(0, -2) // prior turns before current user/genie pair
      .filter(m => m.text && !m.isError)
      .slice(-16)
      .map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));

    try {
      const token = await ensureToken();
      if (!state.orderStream) connectOrderStream();

      const resp = await fetch(apiUrl('/api/chat/stream'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        signal: activeChatAbort.signal,
        body: JSON.stringify({
          message: clean,
          provider: state.selectedProvider || 'genie',
          history,
          context: { lastDishes },
        }),
      });
      if (!resp.ok || !resp.body) {
        throw new Error(`Chat stream failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';

        for (const block of parts) {
          if (!block.trim() || block.startsWith(':')) continue;
          let event = 'message';
          let dataStr = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          let data;
          try { data = JSON.parse(dataStr); } catch { continue; }

          if (event === 'phase') {
            genieMsg.phaseLabel = data.label || '';
            state.ui.streamingPhase = data.label || '';
            const phEl = document.getElementById(`msg-phase-${genieMsg.id}`);
            if (phEl) phEl.textContent = data.label || '';
            else render();
          } else if (event === 'trace') {
            const idx = genieMsg.traces.findIndex(t => t.id === data.id);
            if (idx >= 0) genieMsg.traces[idx] = data;
            else genieMsg.traces.push(data);
            render();
            scrollChatBottom();
          } else if (event === 'token') {
            genieMsg.text += data.text || '';
            const bubbleEl = document.getElementById(`msg-bubble-${genieMsg.id}`);
            if (bubbleEl) bubbleEl.textContent = genieMsg.text;
            else render();
            scrollChatBottom();
          } else if (event === 'payload') {
            if (data.dishes) genieMsg.dishes = data.dishes;
            if (data.chips) genieMsg.chips = data.chips;
            if (data.order) {
              genieMsg.order = data.order;
              state.orders[data.order.order_id] = data.order;
              if (!state.orderIds.includes(data.order.order_id)) state.orderIds.unshift(data.order.order_id);
            }
            if (data.cart) {
              state.cart = data.cart;
              state.cartLoaded = true;
            }
            if (data.isError) genieMsg.isError = true;
            if (data.connectionFailed) genieMsg.connectionFailed = true;
            if (data.switchDiet) genieMsg.switchDiet = data.switchDiet;
            if (data.switchCity) genieMsg.switchCity = data.switchCity;
            if (data.saveAllergens) genieMsg.saveAllergens = data.saveAllergens;
            if (data.retryPrompt) genieMsg.retryPrompt = data.retryPrompt;
            if (data.memory) state.memory = data.memory;
            if (data.needsConfirmPreview) {
              setTimeout(() => openOrderPreviewModal(), 120);
            }
            render();
            scrollChatBottom();
          } else if (event === 'done') {
            genieMsg.latency_ms = data.latency_ms;
            genieMsg.tool_calls = data.tool_calls;
            genieMsg.usage = data.usage || null;
            if (data.provider_name) genieMsg.provider_name = data.provider_name;
            if (data.model) genieMsg.model = data.model;
          }
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        genieMsg.text = genieMsg.text ? `${genieMsg.text} [stopped]` : 'Response stopped.';
      } else {
        genieMsg.text = err.message || 'Streaming chat failed.';
        genieMsg.isError = true;
      }
    } finally {
      activeChatAbort = null;
      genieMsg.streaming = false;
      genieMsg.phaseLabel = '';
      state.ui.sending = false;
      state.ui.streamingPhase = '';
      state.ui.activeTraces = [];
      persistState();
      render();
      scrollChatBottom();
    }
  }

  function scrollChatBottom() {
    requestAnimationFrame(() => {
      const sc = document.querySelector('.chat-scroll');
      if (sc) sc.scrollTop = sc.scrollHeight;
    });
  }

  /* ---------- Orders Actions ---------- */
  async function refreshOrders() {
    if (!state.token) return;
    state.ordersLoading = true;
    render();
    try {
      const res = await fetch(apiUrl('/api/orders'), { headers: { authorization: 'Bearer ' + state.token } });
      if (res.ok) {
        const j = await res.json();
        const list = j.orders || [];
        state.orderIds = list.map(o => o.order_id);
        const next = {};
        for (const o of list) next[o.order_id] = o;
        state.orders = next;
        persistState();
      }
    } finally {
      state.ordersLoading = false;
      render();
    }
  }

  async function lookupOrderById(oid) {
    const clean = oid.trim();
    if (!clean) return;
    try {
      const o = await callTool('track_order', { order_id: clean });
      state.orders[o.order_id] = o;
      if (!state.orderIds.includes(o.order_id)) state.orderIds.unshift(o.order_id);
      persistState();
      toast(`Loaded ${o.order_id}`, 'success');
      render();
    } catch (err) {
      toast(err.message || 'Order not found', 'error');
    }
  }

  /* ---------- Navigation ---------- */
  function navigate(view, opts = {}) {
    state.view = view;
    state.ui.mobileNavOpen = false;
    state.ui.sidebarOpen = false;
    if (opts.city !== undefined) state.restaurantsUI.city = opts.city;
    if (opts.cuisine !== undefined) state.restaurantsUI.cuisine = opts.cuisine;
    if (opts.restaurantId !== undefined) state.restaurantsUI.selectedRestaurantId = opts.restaurantId;
    if (opts.dishQuery !== undefined) {
      state.dishesUI.q = opts.dishQuery;
      state.dishesUI.tab = 'all';
      state.dishesUI.limit = 60;
    }
    if (opts.dishCuisine !== undefined) {
      state.dishesUI.cuisine = opts.dishCuisine;
      state.dishesUI.tab = 'all';
      state.dishesUI.limit = 60;
    }
    if (view === 'preferences') {
      state.ui.prefDraft = { ...state.profile, allergens: [...state.profile.allergens] };
    }
    if (view === 'chat') {
      ensureActiveThread();
      if (!state.cartLoaded && state.token) refreshCart();
      if (state.token) loadProviders();
    }
    if ((view === 'restaurants' || view === 'dishes') && !state.cartLoaded && state.token) {
      refreshCart();
    }
    if (view === 'orders') refreshOrders();
    if (view === 'mcp' && state.token && !state.mcp.tools) fetchMcpTools();
    render();
    window.scrollTo(0, 0);
    if (opts.prompt && view === 'chat') setTimeout(() => handleChatSend(opts.prompt), 80);
  }

  /* ---------- Shared Components ---------- */
  function renderBrand() {
    return `<button class="brand" data-nav="landing" aria-label="Twiggy Genie Home"><span class="brand-mark">${icon('cloche')}</span><span class="brand-text">Twiggy <span>Genie</span></span></button>`;
  }

  function renderSpiceMeter(level) {
    if (!level || level <= 0) return `<span style="font-size:12px;color:var(--ink-soft)">Spice 0/5</span>`;
    let dots = '';
    for (let i = 1; i <= 5; i++) dots += `<span class="spice-dot ${i <= level ? 'on' : ''}"></span>`;
    return `<span class="spice" title="Spice level ${level}/5">${dots}<span style="margin-left:3px">${level}/5</span></span>`;
  }

  function renderDishCard(dish) {
    const rest = state.catalog.restMap.get(dish.restaurant_id);
    const restName = dish.restaurant_name || rest?.name || dish.restaurant_id;
    const restCuisine = dish.restaurant_cuisine || rest?.cuisine || '';
    const isClosed = rest ? !rest.is_open : false;
    const imgSrc = inferImageFromDishName(dish.name, restCuisine);
    const inCart = state.cart.items.find(i => i.dish_id === dish.id);
    const busy = state.ui.busyDishId === dish.id;
    const allergens = Array.isArray(dish.allergens) && dish.allergens.length
      ? dish.allergens.join(', ').replace(/_/g, ' ')
      : 'None';

    const actionHtml = isClosed ? `
      <span class="badge badge-red">Closed</span>
    ` : inCart ? `
      <div class="qty-control">
        <button class="qty-btn" data-qty-dish="${esc(dish.id)}" data-qty-next="${inCart.quantity - 1}" ${busy ? 'disabled' : ''} aria-label="Decrease">${icon('minus', 'ico-sm')}</button>
        <span class="qty-val">${inCart.quantity}</span>
        <button class="qty-btn" data-qty-dish="${esc(dish.id)}" data-qty-next="${inCart.quantity + 1}" ${busy ? 'disabled' : ''} aria-label="Increase">${icon('plus', 'ico-sm')}</button>
      </div>
    ` : `
      <button class="btn btn-primary btn-sm" data-add-dish="${esc(dish.id)}" ${busy ? 'disabled' : ''}>
        ${busy ? icon('loader', 'ico-sm spin') : icon('plus', 'ico-sm')} Add
      </button>
    `;

    return `
      <article class="dish-card">
        <div class="dish-media">
          <img src="${esc(imgSrc)}" alt="${esc(dish.name)}" loading="lazy" data-img-fallback="${esc(dish.name)}">
          <div class="dish-media-badges">
            <span class="id-tag" style="background:rgba(255,255,255,.92);color:var(--ink)">${esc(dish.id)}</span>
            <span class="dish-rating-pill">${icon('star')} ${Number(dish.rating).toFixed(1)}</span>
          </div>
        </div>
        <div class="dish-body">
          <div class="dish-title-row">
            <h3 class="dish-name">${esc(dish.name)}</h3>
            <span class="diet-mark ${esc(dish.veg_type)}" title="${esc(dish.veg_type)}"></span>
          </div>
          <div class="dish-rest">${esc(restName)}${rest ? ` · ${esc(rest.city)}` : ''}</div>
          <div class="dish-meta">
            <span>${icon('clock', 'ico-sm')} ${dish.eta_minutes != null ? `${dish.eta_minutes}m ETA` : `${dish.prep_minutes}m prep`}</span>
            ${renderSpiceMeter(dish.spice_level)}
            ${dish.jain_friendly ? `<span class="badge badge-green">Jain</span>` : ''}
          </div>
          <div class="dish-allergens">Allergens: ${esc(allergens)}</div>
          <div class="dish-foot">
            <span class="dish-price">${inr(dish.price)}</span>
            ${actionHtml}
          </div>
        </div>
      </article>
    `;
  }

  function renderTraces(traces) {
    if (!traces?.length) return '';
    return `<div class="trace-list">${traces.map(t => {
      const ico = t.status === 'running' ? icon('loader', 'ico-sm spin') : t.status === 'done' ? icon('check', 'ico-sm') : icon('alert', 'ico-sm');
      const dur = typeof t.duration_ms === 'number' ? ` · ${t.duration_ms}ms` : '';
      const resSum = t.result_summary && t.status !== 'running' ? ` — ${esc(t.result_summary)}` : '';
      const tip = t.input_summary ? `title="Input: ${esc(t.input_summary)}"` : '';
      return `<span class="trace-pill ${t.status}" ${tip}>${ico}<span>${esc(t.label)}${resSum}${dur}</span><code>${esc(t.name)}</code></span>`;
    }).join('')}</div>`;
  }

  /* ---------- Landing Page (100% Real Dataset) ---------- */
  function renderLanding() {
    const { restaurants, dishes, uniqueDishes } = state.catalog;
    const openCount = restaurants.filter(r => r.is_open).length;
    const closedCount = restaurants.length - openCount;

    const featuredIds = ['D0001', 'D0053', 'D0218', 'D0083', 'D0101', 'D0151'];
    const featured = featuredIds.map(id => state.catalog.dishMap.get(id)).filter(Boolean);

    const cityStats = CITIES.map(city => {
      const list = restaurants.filter(r => r.city === city);
      return { city, total: list.length, open: list.filter(r => r.is_open).length, closed: list.filter(r => !r.is_open).length };
    });

    const cuisineStats = CUISINES.map(cuisine => {
      const rs = restaurants.filter(r => r.cuisine === cuisine);
      const rIds = new Set(rs.map(r => r.id));
      const ds = dishes.filter(d => rIds.has(d.restaurant_id));
      return { cuisine, restCount: rs.length, dishCount: ds.length, image: CUISINE_IMAGES[cuisine] };
    });

    return `
      <header class="site-nav">
        <div class="site-nav-inner">
          ${renderBrand()}
          <nav class="nav-links" aria-label="Primary">
            <button class="nav-link" data-nav="restaurants">Restaurants (${restaurants.length || 120})</button>
            <button class="nav-link" data-nav="dishes">Dishes (${(dishes.length || 3000).toLocaleString('en-IN')})</button>
            <button class="nav-link" data-nav="orders">My Orders</button>
            <button class="nav-link" data-nav="preferences">Preferences</button>
          </nav>
          <div class="nav-actions">
            <button class="btn btn-sm btn-ghost" id="nav-logout-btn">Sign Out</button>
            <button class="btn btn-primary" data-nav="chat">Genie Chat ${icon('arrowRight', 'ico-sm')}</button>
          </div>
          <button class="icon-btn nav-mobile-toggle" id="mobile-nav-btn" aria-label="Toggle menu">${icon(state.ui.mobileNavOpen ? 'x' : 'menu')}</button>
        </div>
        <div class="mobile-menu ${state.ui.mobileNavOpen ? 'open' : ''}">
          <button class="nav-link" data-nav="restaurants">All Restaurants (${restaurants.length || 120})</button>
          <button class="nav-link" data-nav="dishes">All Dishes (${(dishes.length || 3000).toLocaleString('en-IN')})</button>
          <button class="nav-link" data-nav="orders">My Orders</button>
          <button class="nav-link" data-nav="preferences">Dietary Preferences</button>
          <button class="btn btn-primary btn-block" data-nav="chat" style="margin-top:8px">Open Genie Chat</button>
        </div>
      </header>

      <main id="main-content">
        <section class="hero">
          <div class="container hero-grid">
            <div>
              <h1>Your cravings. Your rules. One <span class="accent">AI food genie.</span></h1>
              <p class="hero-sub">Browse all ${restaurants.length || 120} restaurants and ${(dishes.length || 3000).toLocaleString('en-IN')} dishes across 6 cities and 8 cuisines — filtered by diet, Jain-friendly flag, allergens, spice level, prep time, and price.</p>
              <div class="hero-cta">
                <button class="btn btn-primary btn-lg" data-nav="restaurants">Browse All ${restaurants.length || 120} Restaurants ${icon('arrowRight', 'ico-sm')}</button>
                <button class="btn btn-lg" data-nav="chat">Open Genie Chat</button>
              </div>
              <div class="dataset-stats-grid">
                <div class="stat-tile"><strong>${restaurants.length || 120}</strong><span>Restaurants (${openCount} open, ${closedCount} closed)</span></div>
                <div class="stat-tile"><strong>${(dishes.length || 3000).toLocaleString('en-IN')}</strong><span>Dishes (${uniqueDishes.length || 46} unique)</span></div>
                <div class="stat-tile"><strong>6 / 8</strong><span>Cities / Cuisines</span></div>
              </div>
            </div>
            <div class="hero-photo-frame">
              <img src="/images/hero-feast.jpg" alt="Twiggy Genie Indian food spread" data-img-fallback="Twiggy Genie">
            </div>
          </div>
        </section>

        <!-- Featured Real Dishes -->
        ${featured.length ? `
        <section class="section section-alt">
          <div class="container">
            <div class="ws-page-header" style="margin-bottom:24px">
              <div>
                <div class="section-kicker">From the dataset</div>
                <h2 style="margin:0;font-size:clamp(1.6rem,2.6vw,2.1rem);font-weight:800;letter-spacing:-0.025em">Sample Dishes</h2>
              </div>
              <button class="btn btn-sm" data-nav="dishes">View all ${uniqueDishes.length} unique / ${dishes.length.toLocaleString('en-IN')} dishes ${icon('arrowRight', 'ico-sm')}</button>
            </div>
            <div class="sample-cards-grid">${featured.map(renderDishCard).join('')}</div>
          </div>
        </section>` : ''}

        <!-- All 6 Cities -->
        <section class="section">
          <div class="container">
            <div class="section-header" style="margin-bottom:24px">
              <div class="section-kicker">Cities</div>
              <h2>6 cities in this dataset</h2>
            </div>
            <div class="city-grid">
              ${cityStats.map(c => `
                <button class="city-tile" data-filter-city="${esc(c.city)}">
                  <div>
                    <strong>${esc(c.city)}</strong>
                    <span>${c.total} restaurants · ${c.open} open, ${c.closed} closed</span>
                  </div>
                  ${icon('arrowRight', 'ico-sm')}
                </button>
              `).join('')}
            </div>
          </div>
        </section>

        <!-- All 8 Cuisines -->
        <section class="section section-alt">
          <div class="container">
            <div class="section-header" style="margin-bottom:24px">
              <div class="section-kicker">Cuisines</div>
              <h2>8 cuisines in this dataset</h2>
            </div>
            <div class="cuisine-grid">
              ${cuisineStats.map(c => `
                <button class="browse-tile" data-filter-cuisine="${esc(c.cuisine)}">
                  <div class="browse-tile-media"><img src="${esc(c.image)}" alt="${esc(c.cuisine)}" loading="lazy"></div>
                  <div class="browse-tile-body">
                    <strong>${esc(c.cuisine)}</strong>
                    <span>${c.restCount} restaurants · ${c.dishCount} dishes</span>
                  </div>
                </button>
              `).join('')}
            </div>
          </div>
        </section>
      </main>

      <footer class="site-footer">
        <div class="container">
          <div class="footer-inner">
            ${renderBrand()}
            <div class="footer-links">
              <button data-nav="restaurants">All Restaurants (${restaurants.length || 120})</button>
              <button data-nav="dishes">All Dishes (${(dishes.length || 3000).toLocaleString('en-IN')})</button>
              <button data-nav="chat">Genie Chat</button>
              <button data-nav="orders">My Orders</button>
              <button data-nav="preferences">Preferences</button>
              <button data-nav="mcp">MCP Endpoint</button>
            </div>
          </div>
        </div>
      </footer>
    `;
  }

  /* ---------- Workspace Shell ---------- */
  function renderWorkspaceShell(contentHtml, showCart = false) {
    const cartCount = state.cart.items.reduce((s, i) => s + i.quantity, 0);
    return `
      <div class="ws-mobile-bar">
        <button class="icon-btn" id="ws-menu-btn" aria-label="Open navigation">${icon('menu')}</button>
        ${renderBrand()}
        ${showCart ? `<button class="btn btn-sm ${cartCount ? 'btn-primary' : ''}" id="ws-cart-btn">${icon('cart', 'ico-sm')} ${cartCount}</button>` : `<span style="width:36px"></span>`}
      </div>
      <div class="sidebar-backdrop ${state.ui.sidebarOpen ? 'open' : ''}" id="sidebar-backdrop"></div>
      <div class="cart-backdrop ${state.ui.cartOpen ? 'open' : ''}" id="cart-backdrop"></div>

      <div class="app-shell ${showCart ? 'with-cart' : ''}">
        <aside class="sidebar ${state.ui.sidebarOpen ? 'open' : ''}">
          <div class="sidebar-head">
            ${renderBrand()}
            <button class="icon-btn sidebar-close" id="sidebar-close-btn" aria-label="Close navigation">${icon('x')}</button>
          </div>
          <button class="btn btn-primary btn-block sidebar-new-btn" id="new-chat-btn">${icon('plus', 'ico-sm')} New Chat</button>

          ${state.threads.length ? `
            <div class="sidebar-label">Recent Chats</div>
            <div class="thread-list">
              ${state.threads.slice(0, 8).map(t => `
                <div class="thread-row ${state.view === 'chat' && state.activeThreadId === t.id ? 'active' : ''}">
                  <button class="sidebar-item" data-thread-id="${esc(t.id)}" title="${esc(t.title)}">${icon('message', 'ico-sm')}<span class="thread-title">${esc(t.title)}</span></button>
                  <button class="thread-del" data-del-thread="${esc(t.id)}" aria-label="Delete">${icon('trash', 'ico-sm')}</button>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <div class="sidebar-label">Menu</div>
          <nav class="sidebar-nav">
            <button class="sidebar-item ${state.view === 'chat' ? 'active' : ''}" data-nav="chat">${icon('sparkles')} <span>Genie Chat</span></button>
            <button class="sidebar-item ${state.view === 'restaurants' ? 'active' : ''}" data-nav="restaurants">${icon('compass')} <span>All Restaurants</span><span class="count-pill">${state.catalog.restaurants.length || 120}</span></button>
            <button class="sidebar-item ${state.view === 'dishes' ? 'active' : ''}" data-nav="dishes">${icon('utensils')} <span>All Dishes</span><span class="count-pill">${state.catalog.dishes.length || 3000}</span></button>
            <button class="sidebar-item ${state.view === 'orders' ? 'active' : ''}" data-nav="orders">${icon('receipt')} <span>My Orders</span>${state.orderIds.length ? `<span class="count-pill">${state.orderIds.length}</span>` : ''}</button>
            <button class="sidebar-item ${state.view === 'preferences' ? 'active' : ''}" data-nav="preferences">${icon('sliders')} <span>Dietary Preferences</span></button>
            <button class="sidebar-item ${state.view === 'mcp' ? 'active' : ''}" data-nav="mcp">${icon('plug')} <span>MCP Endpoint</span></button>
          </nav>

          <div class="sidebar-spacer"></div>
          <button class="sidebar-profile-card" data-nav="preferences">
            <div class="sidebar-profile-top"><span>${esc(state.profile.city)} · ${inr(state.profile.budget)}</span>${icon('sliders', 'ico-sm')}</div>
            <div class="sidebar-profile-meta">
              <span class="badge badge-green">${esc(dietLabel(state.profile.diet))}</span>
              ${state.profile.allergens.length ? `<span class="badge badge-red">${state.profile.allergens.length} allergen${state.profile.allergens.length > 1 ? 's' : ''}</span>` : `<span class="badge badge-neutral">No allergens</span>`}
            </div>
          </button>
          <button type="button" class="btn btn-ghost btn-sm btn-block" id="sidebar-logout-btn" style="margin-top:6px;justify-content:center">Sign Out</button>
        </aside>

        <main class="ws-main" id="main-content">${contentHtml}</main>
        ${showCart ? renderCartPanel() : ''}
      </div>

      ${showCart ? `
        <button class="mobile-cart-bar" id="mobile-cart-open">
          <span>${icon('cart', 'ico-sm')} ${cartCount ? `${cartCount} item${cartCount > 1 ? 's' : ''}` : 'Cart'}</span>
          <span>${cartCount ? `${inr(state.cart.total)} · Review` : 'Empty'}</span>
        </button>
      ` : ''}
    `;
  }

  /* ---------- Cart Panel ---------- */
  function renderCartPanel() {
    const c = state.cart;
    const hasItems = c.items?.length > 0;
    const budget = Number(state.profile.budget) || 0;
    const pct = budget > 0 ? Math.min(100, Math.round((c.total / budget) * 100)) : 0;
    const over = budget > 0 && c.total > budget;

    return `
      <aside class="cart-panel ${state.ui.cartOpen ? 'open' : ''}">
        <div class="cart-head">
          <h2>${icon('bag', 'ico-sm')} Your Cart</h2>
          <button class="icon-btn cart-close-mobile" id="cart-close-btn">${icon('x')}</button>
        </div>
        <div class="cart-scroll">
          ${!hasItems ? `
            <div class="empty-state" style="padding-top:44px">
              <div class="empty-state-icon">${icon('bag', 'ico-lg')}</div>
              <h3>Your cart is empty</h3>
              <p>Add any dish from the 111 open restaurants.</p>
              <button class="btn btn-primary btn-sm" data-nav="restaurants" style="margin-top:6px">Browse Restaurants</button>
            </div>
          ` : `
            <div class="cart-rest-banner">
              <div><div class="cart-rest-name">${esc(c.restaurant?.name || '')}</div><div class="cart-rest-meta">${esc(c.restaurant?.cuisine || '')}</div></div>
              <span class="badge badge-green">Open</span>
            </div>
            ${c.items.map(i => {
              const busy = state.ui.busyDishId === i.dish_id;
              return `
                <div class="cart-item">
                  <div class="cart-item-thumb"><img src="${esc(inferImageFromDishName(i.name, c.restaurant?.cuisine || ''))}" alt="${esc(i.name)}"></div>
                  <div class="cart-item-info">
                    <div class="cart-item-name">${esc(i.name)}</div>
                    <div class="cart-item-sub">
                      <div class="qty-control">
                        <button class="qty-btn" data-cart-qty="${esc(i.dish_id)}" data-cart-next="${i.quantity - 1}" ${busy ? 'disabled' : ''}>${icon('minus', 'ico-sm')}</button>
                        <span class="qty-val">${i.quantity}</span>
                        <button class="qty-btn" data-cart-qty="${esc(i.dish_id)}" data-cart-next="${i.quantity + 1}" ${busy ? 'disabled' : ''}>${icon('plus', 'ico-sm')}</button>
                      </div>
                      <span class="cart-item-price">${inr(i.line_total)}</span>
                    </div>
                    <button class="cart-remove-link" data-cart-qty="${esc(i.dish_id)}" data-cart-next="0" ${busy ? 'disabled' : ''}>Remove</button>
                  </div>
                </div>
              `;
            }).join('')}
          `}
        </div>
        ${hasItems ? `
          <div class="cart-footer">
            ${c.eta_minutes != null ? `<div class="cart-eta-row">${icon('clock', 'ico-sm')} ETA ~${c.eta_minutes} min</div>` : ''}
            ${budget > 0 ? `<div class="budget-meter"><div class="budget-meter-label ${over ? 'over' : ''}"><span>${over ? 'Over budget' : 'Budget'}</span><span>${inr(c.total)} / ${inr(budget)}</span></div><div class="budget-track"><div class="budget-fill ${over ? 'over' : ''}" style="width:${pct}%"></div></div></div>` : ''}
            <div class="cart-totals">
              <div class="cart-total-row"><span>Subtotal</span><span>${inr(c.subtotal)}</span></div>
              <div class="cart-total-row"><span>Delivery fee</span><span>${inr(c.delivery_fee)}</span></div>
              <div class="cart-total-row"><span>Tax (5%)</span><span>${inr(c.tax)}</span></div>
              <div class="cart-total-row grand"><span>Total</span><span>${inr(c.total)}</span></div>
            </div>
            <button class="btn btn-primary btn-block btn-lg" id="review-order-btn">Review Order ${icon('arrowRight', 'ico-sm')}</button>
          </div>
        ` : ''}
      </aside>
    `;
  }

  /* ---------- View: All 120 Restaurants ---------- */
  function renderRestaurantsView() {
    if (state.catalog.loading) {
      return `<div class="ws-page"><div class="skeleton-card"><div class="skeleton" style="height:24px;width:40%"></div><div class="skeleton" style="height:14px;width:70%"></div></div></div>`;
    }
    const ui = state.restaurantsUI;

    // Single Restaurant Menu (all 25 dishes!)
    if (ui.selectedRestaurantId) {
      const r = state.catalog.restMap.get(ui.selectedRestaurantId);
      if (r) {
        const allMenu = state.catalog.dishesByRest.get(r.id) || [];
        return `
          <div class="ws-page">
            <button class="btn btn-ghost btn-sm" id="back-all-rests" style="margin-bottom:14px">${icon('arrowLeft', 'ico-sm')} Back to all ${state.catalog.restaurants.length} restaurants</button>
            <div class="ws-page-header">
              <div>
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
                  <span class="id-tag">${esc(r.id)}</span>
                  <span class="badge ${r.is_open ? 'badge-green' : 'badge-red'}">${r.is_open ? 'Open' : 'Closed'}</span>
                  <span class="price-band">Price band ${r.price_band} (${priceBandSymbol(r.price_band)})</span>
                </div>
                <h1>${esc(r.name)}</h1>
                <p>${esc(r.cuisine)} · ${esc(r.city)} · ★ ${Number(r.rating).toFixed(1)} · Hours: ${esc(r.open_hours)} · ${allMenu.length} dishes</p>
              </div>
            </div>
            ${!r.is_open ? `<div class="notice amber">${icon('alert', 'ico-sm')}<span>This restaurant is currently closed (<code>is_open: false</code>) and cannot accept orders.</span></div>` : ''}
            <div class="dish-grid">${allMenu.map(renderDishCard).join('')}</div>
          </div>
        `;
      }
    }

    const q = ui.q.trim().toLowerCase();
    let list = state.catalog.restaurants.filter(r => {
      if (ui.city && r.city !== ui.city) return false;
      if (ui.cuisine && r.cuisine !== ui.cuisine) return false;
      if (ui.status === 'open' && !r.is_open) return false;
      if (ui.status === 'closed' && r.is_open) return false;
      if (ui.price_band && String(r.price_band) !== ui.price_band) return false;
      if (ui.open_hours && r.open_hours !== ui.open_hours) return false;
      if (q && !(r.id.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.city.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q))) return false;
      return true;
    });
    if (ui.sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (ui.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => a.id.localeCompare(b.id));

    const openFiltered = list.filter(r => r.is_open).length;

    return `
      <div class="ws-page" style="max-width:1120px">
        <div class="ws-page-header">
          <div>
            <h1>All Restaurants (${state.catalog.restaurants.length})</h1>
            <p>Complete list R001–R120 from the dataset with city, cuisine, rating, open_hours, status, and price_band.</p>
          </div>
          <div class="view-toggle" role="group" aria-label="Layout">
            <button class="${ui.layout === 'grid' ? 'active' : ''}" data-rest-layout="grid">Cards</button>
            <button class="${ui.layout === 'table' ? 'active' : ''}" data-rest-layout="table">Table</button>
          </div>
        </div>

        <form class="filter-bar" id="rest-filter-form">
          <div class="filter-row">
            <div class="search-input-wrap">
              ${icon('search', 'ico-sm')}
              <input id="rf-q" type="text" value="${esc(ui.q)}" placeholder="Search by ID (R001) or restaurant name...">
            </div>
            <select id="rf-city" class="filter-select" aria-label="City">
              <option value="">All 6 cities</option>
              ${CITIES.map(c => `<option value="${esc(c)}" ${ui.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
            <select id="rf-status" class="filter-select" aria-label="Status">
              <option value="all" ${ui.status === 'all' ? 'selected' : ''}>All statuses</option>
              <option value="open" ${ui.status === 'open' ? 'selected' : ''}>Open only</option>
              <option value="closed" ${ui.status === 'closed' ? 'selected' : ''}>Closed only</option>
            </select>
            <select id="rf-band" class="filter-select" aria-label="Price band">
              <option value="">All price bands</option>
              <option value="1" ${ui.price_band === '1' ? 'selected' : ''}>Band 1 (₹)</option>
              <option value="2" ${ui.price_band === '2' ? 'selected' : ''}>Band 2 (₹₹)</option>
              <option value="3" ${ui.price_band === '3' ? 'selected' : ''}>Band 3 (₹₹₹)</option>
            </select>
            <select id="rf-hours" class="filter-select" aria-label="Open hours">
              <option value="">All hours</option>
              <option value="10:00-23:00" ${ui.open_hours === '10:00-23:00' ? 'selected' : ''}>10:00-23:00</option>
              <option value="18:00-02:00" ${ui.open_hours === '18:00-02:00' ? 'selected' : ''}>18:00-02:00</option>
            </select>
            <select id="rf-sort" class="filter-select" aria-label="Sort">
              <option value="id" ${ui.sort === 'id' ? 'selected' : ''}>Sort: ID</option>
              <option value="rating" ${ui.sort === 'rating' ? 'selected' : ''}>Sort: Rating</option>
              <option value="name" ${ui.sort === 'name' ? 'selected' : ''}>Sort: Name</option>
            </select>
          </div>
          <div class="chip-row">
            <button type="button" class="chip-btn ${!ui.cuisine ? 'active' : ''}" data-rf-cuisine="">All cuisines</button>
            ${CUISINES.map(c => `<button type="button" class="chip-btn ${ui.cuisine === c ? 'active' : ''}" data-rf-cuisine="${esc(c)}">${esc(c)}</button>`).join('')}
          </div>
        </form>

        <div class="count-summary-bar">
          <span>Showing <strong>${list.length}</strong> of ${state.catalog.restaurants.length} restaurants (${openFiltered} open, ${list.length - openFiltered} closed)</span>
          ${(ui.q || ui.city || ui.cuisine || ui.status !== 'all' || ui.price_band || ui.open_hours) ? `<button class="btn btn-sm" id="reset-rest-filters">Clear filters</button>` : ''}
        </div>

        ${ui.layout === 'table' ? `
          <div class="data-table-wrap">
            <table class="data-table">
              <thead><tr><th>ID</th><th>Name</th><th>City</th><th>Cuisine</th><th>Rating</th><th>Hours</th><th>Band</th><th>Status</th><th>Menu</th></tr></thead>
              <tbody>
                ${list.map(r => `
                  <tr>
                    <td><span class="id-tag">${esc(r.id)}</span></td>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td>${esc(r.city)}</td>
                    <td>${esc(r.cuisine)}</td>
                    <td>★ ${Number(r.rating).toFixed(1)}</td>
                    <td>${esc(r.open_hours)}</td>
                    <td><span class="price-band">${priceBandSymbol(r.price_band)}</span></td>
                    <td><span class="badge ${r.is_open ? 'badge-green' : 'badge-red'}">${r.is_open ? 'Open' : 'Closed'}</span></td>
                    <td><button class="btn btn-sm" data-view-rest="${esc(r.id)}">25 dishes</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="rest-cards-grid">
            ${list.map(r => `
              <article class="rest-tile ${r.is_open ? '' : 'closed'}">
                <div class="rest-tile-cover">
                  <img src="${esc(CUISINE_IMAGES[r.cuisine] || '/images/hero-feast.jpg')}" alt="${esc(r.cuisine)}" loading="lazy">
                  <div class="dish-media-badges">
                    <span class="id-tag" style="background:rgba(255,255,255,.94);color:var(--ink)">${esc(r.id)}</span>
                    <span class="badge ${r.is_open ? 'badge-green' : 'badge-red'}">${r.is_open ? 'Open' : 'Closed'}</span>
                  </div>
                </div>
                <div class="rest-tile-body">
                  <div class="rest-tile-top">
                    <h3 class="rest-tile-name">${esc(r.name)}</h3>
                    <span style="font-size:12.5px;font-weight:700">★ ${Number(r.rating).toFixed(1)}</span>
                  </div>
                  <div class="rest-tile-meta">
                    <span>${esc(r.city)}</span><span>·</span><span>${esc(r.cuisine)}</span><span>·</span><span class="price-band">${priceBandSymbol(r.price_band)}</span>
                  </div>
                  <div class="rest-tile-meta">${icon('clock', 'ico-sm')} ${esc(r.open_hours)}</div>
                  <div class="rest-tile-foot">
                    <span style="font-size:12.5px;color:var(--ink-muted)">${(state.catalog.dishesByRest.get(r.id) || []).length} dishes</span>
                    <button class="btn btn-sm btn-primary" data-view-rest="${esc(r.id)}">View menu</button>
                  </div>
                </div>
              </article>
            `).join('')}
          </div>
        `}
      </div>
    `;
  }

  /* ---------- View: All 3,000 Dishes (46 Unique + Full 3,000 Entries) ---------- */
  function renderDishesView() {
    const ui = state.dishesUI;
    if (ui.tab === 'unique') {
      const q = ui.q.trim().toLowerCase();
      const items = state.catalog.uniqueDishes.filter(u => {
        if (ui.cuisine && !u.cuisines.has(ui.cuisine)) return false;
        if (q && !u.name.toLowerCase().includes(q)) return false;
        return true;
      });
      return `
        <div class="ws-page" style="max-width:1120px">
          <div class="ws-page-header">
            <div>
              <h1>All Dishes (${state.catalog.dishes.length.toLocaleString('en-IN')})</h1>
              <p>All ${state.catalog.uniqueDishes.length} unique base dishes and all ${state.catalog.dishes.length.toLocaleString('en-IN')} restaurant entries (D0001–D3000).</p>
            </div>
            <div class="view-toggle">
              <button class="active" data-dish-tab="unique">Unique (${state.catalog.uniqueDishes.length})</button>
              <button data-dish-tab="all">All Entries (${state.catalog.dishes.length.toLocaleString('en-IN')})</button>
            </div>
          </div>
          <div class="filter-bar">
            <div class="filter-row">
              <div class="search-input-wrap">${icon('search', 'ico-sm')}<input id="df-q" type="text" value="${esc(ui.q)}" placeholder="Filter dish name..."></div>
            </div>
            <div class="chip-row">
              <button type="button" class="chip-btn ${!ui.cuisine ? 'active' : ''}" data-df-cuisine="">All cuisines</button>
              ${CUISINES.map(c => `<button type="button" class="chip-btn ${ui.cuisine === c ? 'active' : ''}" data-df-cuisine="${esc(c)}">${esc(c)}</button>`).join('')}
            </div>
          </div>
          <div class="rest-cards-grid">
            ${items.map(u => `
              <article class="rest-tile">
                <div class="rest-tile-cover">
                  <img src="${esc(u.image)}" alt="${esc(u.name)}" loading="lazy" data-img-fallback="${esc(u.name)}">
                  <div class="dish-media-badges">
                    <span class="badge badge-dark">${u.count} listings</span>
                    ${u.jain_friendly ? `<span class="badge badge-green">Jain</span>` : `<span></span>`}
                  </div>
                </div>
                <div class="rest-tile-body">
                  <div class="rest-tile-top">
                    <h3 class="rest-tile-name">${esc(u.name)}</h3>
                    <span class="diet-mark ${esc(u.veg_type)}"></span>
                  </div>
                  <div class="rest-tile-meta">${esc([...u.cuisines].join(', '))}</div>
                  <div class="rest-tile-meta">
                    <span>${inr(u.minPrice)}–${inr(u.maxPrice)}</span><span>·</span>
                    <span>Spice ${u.minSpice}–${u.maxSpice}/5</span><span>·</span>
                    <span>${u.minPrep}–${u.maxPrep}m</span>
                  </div>
                  <div class="dish-allergens">Allergens: ${u.allergens.size ? esc([...u.allergens].join(', ').replace(/_/g, ' ')) : 'None'}</div>
                  <div class="rest-tile-foot">
                    <button class="btn btn-sm btn-primary btn-block" data-open-dish-list="${esc(u.name)}">Show all ${u.count} entries</button>
                  </div>
                </div>
              </article>
            `).join('')}
          </div>
        </div>
      `;
    }

    // All 3,000 entries tab
    const q = ui.q.trim().toLowerCase();
    let list = state.catalog.dishes.filter(d => {
      const r = state.catalog.restMap.get(d.restaurant_id);
      if (ui.city && r?.city !== ui.city) return false;
      if (ui.cuisine && r?.cuisine !== ui.cuisine) return false;
      if (ui.veg_type && d.veg_type !== ui.veg_type) return false;
      if (ui.jain && !d.jain_friendly) return false;
      if (ui.max_price && d.price > Number(ui.max_price)) return false;
      if (ui.max_prep && d.prep_minutes > Number(ui.max_prep)) return false;
      if (ui.min_spice && d.spice_level < Number(ui.min_spice)) return false;
      if (ui.exclude_allergen && (d.allergens || []).includes(ui.exclude_allergen)) return false;
      if (ui.match_profile && !dishMatchesProfile(d, state.profile)) return false;
      if (q && !(d.id.toLowerCase().includes(q) || d.name.toLowerCase().includes(q) || d.restaurant_id.toLowerCase().includes(q) || (r?.name || '').toLowerCase().includes(q))) return false;
      return true;
    });
    if (ui.sort === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (ui.sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (ui.sort === 'prep') list.sort((a, b) => a.prep_minutes - b.prep_minutes);
    else list.sort((a, b) => a.id.localeCompare(b.id));

    const shown = list.slice(0, ui.limit);

    return `
      <div class="ws-page" style="max-width:1120px">
        <div class="ws-page-header">
          <div>
            <h1>All Dishes (${state.catalog.dishes.length.toLocaleString('en-IN')})</h1>
            <p>Full searchable table of D0001–D3000 with exact dish images, restaurant IDs, allergens, spice, prep time, and ratings.</p>
          </div>
          <div class="view-toggle">
            <button data-dish-tab="unique">Unique (${state.catalog.uniqueDishes.length})</button>
            <button class="active" data-dish-tab="all">All Entries (${state.catalog.dishes.length.toLocaleString('en-IN')})</button>
          </div>
        </div>

        <form class="filter-bar" id="dish-filter-form">
          <div class="filter-row">
            <div class="search-input-wrap">${icon('search', 'ico-sm')}<input id="df-q" type="text" value="${esc(ui.q)}" placeholder="Search dish ID, name, or restaurant..."></div>
            <select id="df-city" class="filter-select"><option value="">All cities</option>${CITIES.map(c => `<option value="${esc(c)}" ${ui.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
            <select id="df-cuisine" class="filter-select"><option value="">All cuisines</option>${CUISINES.map(c => `<option value="${esc(c)}" ${ui.cuisine === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
            <select id="df-veg" class="filter-select"><option value="">All veg_type</option><option value="veg" ${ui.veg_type === 'veg' ? 'selected' : ''}>veg</option><option value="egg" ${ui.veg_type === 'egg' ? 'selected' : ''}>egg</option><option value="nonveg" ${ui.veg_type === 'nonveg' ? 'selected' : ''}>nonveg</option></select>
            <select id="df-allergen" class="filter-select"><option value="">Exclude allergen...</option>${ALLERGENS.map(a => `<option value="${a.id}" ${ui.exclude_allergen === a.id ? 'selected' : ''}>No ${a.label}</option>`).join('')}</select>
            <input id="df-price" class="filter-input" type="number" min="0" value="${esc(ui.max_price)}" placeholder="Max ₹" style="width:92px">
            <input id="df-prep" class="filter-input" type="number" min="0" value="${esc(ui.max_prep)}" placeholder="Max min" style="width:92px">
            <select id="df-spice" class="filter-select"><option value="">Any spice</option><option value="1" ${ui.min_spice === '1' ? 'selected' : ''}>1+</option><option value="3" ${ui.min_spice === '3' ? 'selected' : ''}>3+</option><option value="4" ${ui.min_spice === '4' ? 'selected' : ''}>4+</option><option value="5" ${ui.min_spice === '5' ? 'selected' : ''}>5</option></select>
            <select id="df-sort" class="filter-select"><option value="id" ${ui.sort === 'id' ? 'selected' : ''}>Sort: ID</option><option value="price_asc" ${ui.sort === 'price_asc' ? 'selected' : ''}>Price: Low–High</option><option value="rating" ${ui.sort === 'rating' ? 'selected' : ''}>Rating: High–Low</option><option value="prep" ${ui.sort === 'prep' ? 'selected' : ''}>Prep Time</option></select>
            <button type="submit" class="btn btn-primary btn-sm">Apply</button>
          </div>
          <div class="chip-row">
            <button type="button" class="chip-btn ${ui.jain ? 'active' : ''}" id="df-jain-toggle">Jain-friendly only</button>
            <button type="button" class="chip-btn ${ui.match_profile ? 'active' : ''}" id="df-profile-toggle">Match my saved profile (${esc(dietLabel(state.profile.diet))})</button>
            <button type="button" class="chip-btn" id="df-reset">Reset filters</button>
          </div>
        </form>

        <div class="count-summary-bar">
          <span>Showing <strong>${shown.length.toLocaleString('en-IN')}</strong> of <strong>${list.length.toLocaleString('en-IN')}</strong> matching dishes</span>
        </div>

        <div class="dish-grid">${shown.map(renderDishCard).join('')}</div>

        ${shown.length < list.length ? `
          <div style="display:flex;gap:10px;justify-content:center;margin-top:22px;flex-wrap:wrap">
            <button class="btn btn-primary" id="dishes-load-more">Show 60 more (${(list.length - shown.length).toLocaleString('en-IN')} left)</button>
            <button class="btn" id="dishes-show-all">Show all ${list.length.toLocaleString('en-IN')}</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderAssistantSelector() {
    const active = activeProviderMeta();
    const open = state.ui.providerMenuOpen;
    return `
      <div class="ai-selector" id="ai-selector">
        <button type="button" class="ai-selector-btn" id="ai-selector-btn" aria-haspopup="listbox" aria-expanded="${open}" aria-label="Select AI assistant">
          <span class="ai-provider-icon ${esc(active.id)}">${icon(providerIconName(active.id), 'ico-sm')}</span>
          <span>${esc(active.name)}</span>
          <span class="ai-status-dot ${esc(active.status)}" title="${active.configured ? 'Connected' : 'Not connected'}"></span>
          ${icon('chevronDown', 'ai-selector-chevron')}
        </button>
        ${open ? `
          <div class="ai-selector-menu" role="listbox" aria-label="AI assistants">
            <div class="ai-selector-menu-head">AI Assistant</div>
            ${state.providers.map(p => {
              const isSelected = p.id === active.id;
              return `
                <button type="button" class="ai-option ${isSelected ? 'active' : ''}" role="option" aria-selected="${isSelected}" data-select-provider="${esc(p.id)}">
                  <span class="ai-provider-icon ${esc(p.id)}">${icon(providerIconName(p.id), 'ico-sm')}</span>
                  <span class="ai-option-info">
                    <span class="ai-option-title">
                      <span>${esc(p.name)}</span>
                      <span class="ai-option-status ${esc(p.status)}">${p.configured ? 'Connected' : 'Not connected'}</span>
                    </span>
                    <span class="ai-option-sub">${esc(p.configured ? `${p.subtitle} · ${p.model}` : `Set ${p.env_var} in server .env`)}</span>
                  </span>
                  ${isSelected ? icon('check', `ai-option-check ${esc(p.status)}`) : ''}
                </button>
              `;
            }).join('')}
            <div class="ai-selector-foot">All assistants use the same Twiggy MCP server & 8 tools.</div>
          </div>
        ` : ''}
      </div>
    `;
  }

  /* ---------- View: Genie Chat ---------- */
  function renderChatView() {
    const th = ensureActiveThread();
    const active = activeProviderMeta();
    const prompts = [
      'Spicy under ₹300, no peanuts',
      'Light Jain lunch',
      'Vegetarian dinner without dairy under ₹350',
      'Dessert under ₹150',
      'Late night restaurants',
      'Closed restaurants',
    ];
    const usual = state.memory?.usual;
    return `
      <div class="chat-view">
        <div class="chat-topbar">
          <div class="chat-topbar-left">
            <div class="chat-topbar-title">${icon('sparkles', 'ico-sm')}<span>${esc(th.messages.length ? th.title : 'Genie Chat')}</span></div>
            ${renderAssistantSelector()}
          </div>
          <div class="chat-topbar-chips">
            <span class="badge ${state.ui.liveTrackingStatus === 'connected' ? 'badge-green' : 'badge-neutral'}" title="Live SSE order tracking">${state.ui.liveTrackingStatus === 'connected' ? '● Live tracking' : '○ Offline'}</span>
            <span class="badge badge-green">${esc(dietLabel(state.profile.diet))}</span>
            <span class="badge badge-neutral">${icon('mapPin', 'ico-sm')} ${esc(state.profile.city)}</span>
            <span class="badge badge-neutral">Budget ${inr(state.profile.budget)}</span>
          </div>
        </div>
        <div class="chat-scroll">
          <div class="chat-inner">
            ${!active.configured ? `
              <div class="notice amber" style="margin-bottom:0;justify-content:space-between;align-items:center;flex-wrap:wrap">
                <span style="display:inline-flex;align-items:center;gap:8px">${icon('alert', 'ico-sm')}<span><strong>${esc(active.name)} is not connected.</strong> Set <code>${esc(active.env_var)}</code> on the server and restart to enable real ${esc(active.subtitle)} tool-calling.</span></span>
                <button class="btn btn-sm" data-select-provider="genie">Switch to Genie AI</button>
              </div>
            ` : ''}
            ${usual ? `
              <div class="notice green" style="margin-bottom:0;justify-content:space-between;align-items:center;flex-wrap:wrap">
                <span style="display:inline-flex;align-items:center;gap:8px">${icon('sparkles', 'ico-sm')}<strong>${esc(usual.prompt)}</strong> (${esc(usual.dish.name)} · ordered ${usual.dish.count}×)</span>
                <button class="btn btn-green btn-sm" data-chip="your usual?">Reorder usual</button>
              </div>
            ` : ''}
            <div class="welcome-card">
              <div class="welcome-head">
                <span class="genie-avatar">${icon('sparkles')}</span>
                <div><h2>Ask Genie</h2><span style="font-size:13px;color:var(--ink-muted)">Streaming SSE chat · visible tool traces · live cart & order tracking</span></div>
              </div>
              <p>Try multi-turn ordering like <em>"make it two"</em>, <em>"add the first one"</em>, or <em>"swap the paneer for something less spicy"</em>. Always previews before placing.</p>
              <div class="prompt-chips">${prompts.map(p => `<button class="prompt-chip" data-chip="${esc(p)}">${esc(p)}</button>`).join('')}</div>
            </div>
            ${th.messages.map(m => m.role === 'user' ? `
              <div class="msg msg-user"><div class="msg-bubble">${esc(m.text)}</div><div class="msg-time">${formatTime(m.ts)}</div></div>
            ` : `
              <div class="msg msg-genie">
                <div class="msg-genie-row">
                  <span class="genie-avatar">${icon('sparkles', 'ico-sm')}</span>
                  <div class="msg-genie-body">
                    ${renderTraces(m.traces)}
                    ${m.streaming && m.phaseLabel ? `<div class="stream-phase"><span class="phase-dot"></span><span id="msg-phase-${esc(m.id)}">${esc(m.phaseLabel)}</span></div>` : ''}
                    <div class="msg-bubble ${m.isError ? 'error' : ''}" id="msg-bubble-${esc(m.id)}">${m.text ? esc(m.text) : (m.streaming ? '<span class="typing"><span></span><span></span><span></span></span>' : '')}</div>
                    ${m.switchDiet ? `<div><button class="btn btn-green btn-sm" data-switch-diet="${esc(m.switchDiet)}" data-retry-prompt="${esc(m.retryPrompt || '')}">Switch to ${esc(dietLabel(m.switchDiet))} & search</button></div>` : ''}
                    ${m.switchCity ? `<div><button class="btn btn-green btn-sm" data-switch-city="${esc(m.switchCity)}" data-retry-prompt="${esc(m.retryPrompt || '')}">Switch city to ${esc(m.switchCity)}</button></div>` : ''}
                    ${m.saveAllergens ? `<div><button class="btn btn-sm" data-save-allergens="${esc(m.saveAllergens.join(','))}">Save "${esc(m.saveAllergens.join(', '))}" to my profile</button></div>` : ''}
                    ${m.dishes?.length ? `<div class="dish-grid">${m.dishes.map(renderDishCard).join('')}</div>` : ''}
                    ${m.order ? renderChatOrderCard(state.orders[m.order.order_id] || m.order) : ''}
                    ${m.chips ? `<div class="prompt-chips">${m.chips.map(c => `<button class="prompt-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
                    <div class="msg-time">${formatTime(m.ts)}${m.provider_name ? ` · ${esc(m.provider_name)}` : ''}${typeof m.latency_ms === 'number' ? ` · ${m.latency_ms}ms · ${m.tool_calls || 0} tool call${m.tool_calls === 1 ? '' : 's'}` : ''}${m.usage && m.usage.total_tokens > 0 ? ` · ${m.usage.total_tokens} tok${m.usage.estimated_usd != null ? ` · $${m.usage.estimated_usd.toFixed(4)}` : ''}` : ''}</div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
        <div class="composer-wrap">
          <form class="composer" id="chat-form">
            <input id="chat-input" type="text" placeholder="Tell Genie what you want (English or Hinglish: 'spicy under 300', '300 ke andar veg dikhao', 'make it two')..." autocomplete="off" ${state.ui.sending ? 'disabled' : ''}>
            ${state.ui.sending
              ? `<button type="button" class="btn btn-outline" id="chat-stop-btn">${icon('x', 'ico-sm')} Stop</button>`
              : `<button type="submit" class="btn btn-primary">${icon('send', 'ico-sm')} Send</button>`}
          </form>
        </div>
      </div>
    `;
  }

  function renderChatOrderCard(o) {
    return `
      <div class="chat-order-card">
        <div class="chat-order-card-head">
          <div><div style="font-weight:800">${inr(o.total)}</div><div class="order-id">${esc(o.order_id)}</div></div>
          <span class="badge ${o.status === 'CANCELLED' ? 'badge-red' : 'badge-green'}">${esc(o.status.replace(/_/g, ' '))}</span>
        </div>
        <div style="font-size:13px;color:var(--ink-muted);margin-bottom:10px">${(o.items || []).map(i => `${i.quantity} × ${esc(i.name)}`).join(', ')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-sm" data-nav="orders">My Orders</button>
          ${['PLACED', 'ACCEPTED'].includes(o.status) ? `<button class="btn btn-sm btn-danger-outline" data-cancel-order="${esc(o.order_id)}">Cancel order</button>` : ''}
        </div>
      </div>
    `;
  }

  /* ---------- View: My Orders ---------- */
  function renderOrdersView() {
    const stages = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
    const orders = state.orderIds.map(id => state.orders[id]).filter(Boolean);
    return `
      <div class="ws-page">
        <div class="ws-page-header">
          <div><h1>My Orders</h1><p>Tracked live via <code>track_order</code>.</p></div>
          <button class="btn btn-sm" id="refresh-orders-btn" ${state.ordersLoading ? 'disabled' : ''}>${icon('refresh', state.ordersLoading ? 'ico-sm spin' : 'ico-sm')} Refresh</button>
        </div>
        <form class="lookup-card" id="lookup-order-form">
          <input id="lookup-id" type="text" placeholder="Track order ID (e.g. or_...)">
          <button type="submit" class="btn btn-dark">Track</button>
        </form>
        ${orders.length ? `<div class="order-list">${orders.map(o => {
          const isCancelled = o.status === 'CANCELLED';
          const idx = stages.indexOf(o.status);
          return `
            <article class="order-card">
              <div class="order-card-head">
                <div><div style="font-size:18px;font-weight:800">${inr(o.total)}</div><div class="order-id">${esc(o.order_id)}</div></div>
                <span class="badge ${isCancelled ? 'badge-red' : o.status === 'DELIVERED' ? 'badge-green' : 'badge-amber'}">${esc(o.status.replace(/_/g, ' '))}</span>
              </div>
              ${!isCancelled ? `<div class="order-stepper">${stages.map((st, i) => `<div class="order-step ${i < idx ? 'done' : i === idx ? 'current' : ''}"><div class="order-step-bar"></div><span>${st.replace(/_/g, ' ')}</span></div>`).join('')}</div>` : ''}
              <div class="order-items-table">${(o.items || []).map(i => `<div class="order-item-line"><span><strong>${i.quantity} ×</strong> ${esc(i.name)}</span><span>${inr(i.line_total)}</span></div>`).join('')}</div>
              <div class="order-card-foot">
                <span style="font-size:13px;color:var(--ink-muted)">${isCancelled ? 'Cancelled.' : `ETA ~${o.eta_minutes} min`}</span>
                ${['PLACED', 'ACCEPTED'].includes(o.status) ? `<button class="btn btn-sm btn-danger-outline" data-cancel-order="${esc(o.order_id)}">Cancel order</button>` : ''}
              </div>
            </article>
          `;
        }).join('')}</div>` : `<div class="empty-state"><div class="empty-state-icon">${icon('receipt', 'ico-lg')}</div><h3>No orders yet</h3><button class="btn btn-primary btn-sm" data-nav="restaurants">Browse Restaurants</button></div>`}
      </div>
    `;
  }

  /* ---------- View: Account, Auth & Dietary Preferences ---------- */
  function renderPreferencesView() {
    const draft = state.ui.prefDraft || { ...state.profile, allergens: [...(state.profile.allergens || [])] };
    const isAuthed = Boolean(state.profile.is_authenticated && state.token);

    const authCardHtml = !isAuthed ? `
      <div class="prefs-card">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px">
          <div>
            <h2 style="margin:0">Account Sign In / Sign Up</h2>
            <p class="prefs-desc" style="margin:4px 0 0">Keep your personal delivery address, dietary rules, cart, orders, and preference memory tied to your account.</p>
          </div>
          <div class="view-toggle">
            <button type="button" class="${state.ui.authTab === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
            <button type="button" class="${state.ui.authTab === 'signup' ? 'active' : ''}" data-auth-tab="signup">Create Account</button>
          </div>
        </div>
        ${state.ui.authTab === 'login' ? `
          <form id="login-form" class="form-grid-2">
            <div class="field"><label for="login-email">Email</label><input id="login-email" type="email" required placeholder="you@example.com"></div>
            <div class="field"><label for="login-pass">Password</label><input id="login-pass" type="password" required placeholder="Min 6 characters"></div>
            <div style="grid-column:1/-1"><button type="submit" class="btn btn-dark">Sign In</button></div>
          </form>
        ` : `
          <form id="signup-form" class="form-grid-2">
            <div class="field"><label for="su-name">Full name</label><input id="su-name" type="text" required placeholder="Aarav Sharma"></div>
            <div class="field"><label for="su-email">Email</label><input id="su-email" type="email" required placeholder="you@example.com"></div>
            <div class="field"><label for="su-pass">Password</label><input id="su-pass" type="password" minlength="6" required placeholder="Min 6 characters"></div>
            <div class="field"><label for="su-address">Delivery address</label><input id="su-address" type="text" placeholder="12th Main, Indiranagar"></div>
            <div style="grid-column:1/-1"><button type="submit" class="btn btn-primary">Create Account & Save Preferences</button></div>
          </form>
        `}
      </div>
    ` : `
      <div class="prefs-card" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
        <div>
          <span class="badge badge-green" style="margin-bottom:6px">${icon('checkCircle', 'ico-sm')} Signed in</span>
          <div style="font-size:17px;font-weight:800">${esc(state.profile.name)}</div>
          <div style="font-size:13.5px;color:var(--ink-muted)">${esc(state.profile.email)}${state.profile.address ? ` · ${esc(state.profile.address)}` : ''}</div>
        </div>
        <button type="button" class="btn btn-danger-outline btn-sm" id="logout-btn">Sign Out</button>
      </div>
    `;

    return `
      <div class="ws-page">
        <div class="ws-page-header">
          <div><h1>Profile & Dietary Preferences</h1><p>Enforced on the backend for every REST, SSE chat, and MCP tool call.</p></div>
        </div>
        ${authCardHtml}
        <form id="prefs-form">
          <div class="prefs-card">
            <h2>Diet</h2>
            <div class="diet-grid">${DIETS.map(d => `<button type="button" class="diet-option ${draft.diet === d.id ? 'active' : ''}" data-diet-pick="${d.id}"><strong><span class="diet-mark ${d.dot}"></span> ${esc(d.label)}</strong><span>${esc(d.desc)}</span></button>`).join('')}</div>
          </div>
          <div class="prefs-card">
            <h2>Allergens</h2>
            <div class="allergen-grid">${ALLERGENS.map(a => {
              const active = (draft.allergens || []).includes(a.id);
              return `<button type="button" class="allergen-toggle ${active ? 'active' : ''}" data-allergen-pick="${a.id}">${active ? icon('x', 'ico-sm') : icon('plus', 'ico-sm')} ${esc(a.label)}</button>`;
            }).join('')}</div>
          </div>
          <div class="prefs-card">
            <h2>Delivery address, city & default budget</h2>
            <div class="form-grid-2">
              <div class="field" style="grid-column:1/-1"><label for="pref-address">Street Address (used for distance-based ETA)</label><input id="pref-address" type="text" value="${esc(draft.address || '')}" placeholder="e.g. 100ft Road, Indiranagar"></div>
              <div class="field"><label for="pref-city">City</label><select id="pref-city">${CITIES.map(c => `<option value="${esc(c)}" ${draft.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
              <div class="field"><label for="pref-budget">Default Budget (₹)</label><input id="pref-budget" type="number" min="1" value="${esc(draft.budget)}" required></div>
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-lg">${icon('check', 'ico-sm')} ${isAuthed ? 'Update Profile' : 'Save Guest Profile'}</button>
        </form>
      </div>
    `;
  }

  /* ---------- View: MCP Endpoint ---------- */
  function renderMcpView() {
    const endpoint = `${window.location.origin}/mcp`;
    const tools = state.mcp.tools || TOOL_INFO;
    const tok = state.mcp.revealToken && state.token ? state.token : 'YOUR_TOKEN';
    const cursorCfg = JSON.stringify({ mcpServers: { twiggy: { url: endpoint, headers: { Authorization: `Bearer ${tok}` } } } }, null, 2);
    const claudeCfg = JSON.stringify({ mcpServers: { twiggy: { command: 'npx', args: ['mcp-remote', endpoint, '--header', `Authorization: Bearer ${tok}`] } } }, null, 2);
    const inspectorCmd = `npx @modelcontextprotocol/inspector\n# Transport: Streamable HTTP\n# URL: ${endpoint}\n# Header: Authorization: Bearer ${tok}`;
    const snippet = state.mcp.activeConfigTab === 'claude' ? claudeCfg : state.mcp.activeConfigTab === 'inspector' ? inspectorCmd : cursorCfg;

    return `
      <div class="ws-page">
        <div class="ws-page-header"><div><h1>MCP Endpoint</h1><p>Connect Claude Desktop, Cursor, or MCP Inspector with typed input & output schemas and per-user auth.</p></div></div>
        <div class="endpoint-row"><span class="badge badge-dark">POST</span><code>${esc(endpoint)}</code><button class="btn btn-sm" data-copy="${esc(endpoint)}">${icon('copy', 'ico-sm')} Copy</button></div>
        <div class="prefs-card" style="padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <span style="font-size:13.5px;color:var(--ink-muted)">${state.token ? 'Token hidden by default. Reveal only to paste into a trusted local MCP client.' : 'Sign in or save a profile to issue a session token.'}</span>
          ${state.token ? `<button class="btn btn-sm" id="toggle-token-btn">${icon(state.mcp.revealToken ? 'eyeOff' : 'eye', 'ico-sm')} ${state.mcp.revealToken ? 'Hide token' : 'Reveal token'}</button>` : `<button class="btn btn-primary btn-sm" data-nav="preferences">Sign in / Profile</button>`}
        </div>
        <div class="chip-row" style="margin-bottom:10px">
          <button class="chip-btn ${state.mcp.activeConfigTab === 'cursor' ? 'active' : ''}" data-mcp-tab="cursor">Cursor</button>
          <button class="chip-btn ${state.mcp.activeConfigTab === 'claude' ? 'active' : ''}" data-mcp-tab="claude">Claude Desktop</button>
          <button class="chip-btn ${state.mcp.activeConfigTab === 'inspector' ? 'active' : ''}" data-mcp-tab="inspector">MCP Inspector</button>
        </div>
        <div class="code-card"><div class="code-card-head"><span>Configuration</span><button class="btn btn-sm" data-copy="${esc(snippet)}">${icon('copy', 'ico-sm')} Copy</button></div><pre><code>${esc(snippet)}</code></pre></div>
        <h2 style="font-size:16px;font-weight:800;margin:20px 0 10px">Available Tools (${tools.length}) ${state.mcp.connected ? '<span class="badge badge-green" style="margin-left:6px">Live tools/list</span>' : ''}</h2>
        <div class="mcp-grid">${tools.map(t => `
          <div class="tool-card">
            <div class="tool-card-name">${esc(t.name)}</div>
            <div class="tool-card-desc">${esc(t.description || t.desc || '')}</div>
            ${t.inputSchema ? `<div style="font-size:11.5px;color:var(--ink-soft);margin-top:4px"><strong>in:</strong> ${esc(Object.keys(t.inputSchema.properties || {}).join(', ') || 'none')} · <strong>out:</strong> ${esc(Object.keys(t.outputSchema?.properties || {}).join(', ') || 'object')}</div>` : ''}
          </div>
        `).join('')}</div>
      </div>
    `;
  }

  /* ---------- Step 1: Mandatory Sign In / Create Account Gate ---------- */
  function renderAuthGate() {
    const isSignup = state.ui.authTab === 'signup';
    return `
      <div class="gate-shell gate-auth">
        <div class="gate-bg" aria-hidden="true">
          <img src="/images/hero-feast.jpg" alt="">
          <span class="gate-orb gate-orb-red"></span>
          <span class="gate-orb gate-orb-green"></span>
          <span class="gate-orb gate-orb-warm"></span>
        </div>
        <header class="gate-topbar">
          <div class="brand" style="cursor:default">
            <span class="brand-mark">${icon('cloche')}</span>
            <span class="brand-text">Twiggy <span>Genie</span></span>
          </div>
          <div class="onboarding-steps" aria-label="Setup steps">
            <span class="onboarding-step active"><span class="onboarding-dot">1</span> Sign In</span>
            <span class="onboarding-sep"></span>
            <span class="onboarding-step"><span class="onboarding-dot">2</span> Dietary Preferences</span>
            <span class="onboarding-sep"></span>
            <span class="onboarding-step"><span class="onboarding-dot">3</span> Start Ordering</span>
          </div>
        </header>
        <main class="gate-main" id="main-content">
          <div class="auth-split">
            <div class="auth-visual">
              <img src="/images/hero-feast.jpg" alt="Twiggy Genie dishes" data-img-fallback="Twiggy Genie">
              <div class="auth-visual-scrim">
                <h1>Your cravings. Your rules. One AI food genie.</h1>
                <p>Sign in first, set your dietary preferences & allergens, and unlock 120 restaurants and 3,000 dishes across 6 cities.</p>
              </div>
            </div>
            <div class="auth-panel">
              <div>
                <h2>${isSignup ? 'Create your account' : 'Sign in to Twiggy Genie'}</h2>
                <p class="sub">${isSignup ? 'Next, you will choose your dietary preferences before entering.' : 'Enter your email and password to continue.'}</p>
              </div>
              <div class="view-toggle" style="width:fit-content">
                <button type="button" class="${!isSignup ? 'active' : ''}" data-auth-tab="login">Sign In</button>
                <button type="button" class="${isSignup ? 'active' : ''}" data-auth-tab="signup">Create Account</button>
              </div>
              ${!isSignup ? `
                <form id="gate-login-form" class="auth-form">
                  <div class="field"><label for="gate-login-email">Email</label><input id="gate-login-email" type="email" required placeholder="you@example.com" autocomplete="email"></div>
                  <div class="field"><label for="gate-login-pass">Password</label><input id="gate-login-pass" type="password" required placeholder="Enter your password" autocomplete="current-password"></div>
                  <button type="submit" class="btn btn-primary btn-lg btn-block" style="margin-top:4px">Sign In ${icon('arrowRight', 'ico-sm')}</button>
                </form>
              ` : `
                <form id="gate-signup-form" class="auth-form">
                  <div class="field"><label for="gate-su-name">Full name</label><input id="gate-su-name" type="text" required placeholder="Aarav Sharma" autocomplete="name"></div>
                  <div class="field"><label for="gate-su-email">Email</label><input id="gate-su-email" type="email" required placeholder="you@example.com" autocomplete="email"></div>
                  <div class="field"><label for="gate-su-pass">Password</label><input id="gate-su-pass" type="password" minlength="6" required placeholder="Min 6 characters" autocomplete="new-password"></div>
                  <button type="submit" class="btn btn-primary btn-lg btn-block" style="margin-top:4px">Continue to Dietary Preferences ${icon('arrowRight', 'ico-sm')}</button>
                </form>
              `}
            </div>
          </div>
        </main>
      </div>
    `;
  }

  /* ---------- Step 2: Mandatory Dietary Preferences Onboarding Gate ---------- */
  function renderOnboardingPreferences() {
    if (!state.ui.prefDraft) {
      state.ui.prefDraft = {
        address: state.profile.address || '',
        city: state.profile.city || 'Bengaluru',
        diet: state.profile.diet || 'veg',
        allergens: [...(state.profile.allergens || [])],
        budget: state.profile.budget || 500,
      };
    }
    const draft = state.ui.prefDraft;
    return `
      <div class="gate-shell gate-auth">
        <div class="gate-bg" aria-hidden="true">
          <img src="/images/hero-feast.jpg" alt="">
          <span class="gate-orb gate-orb-red"></span>
          <span class="gate-orb gate-orb-green"></span>
          <span class="gate-orb gate-orb-warm"></span>
        </div>
        <header class="gate-topbar">
          <div class="brand" style="cursor:default">
            <span class="brand-mark">${icon('cloche')}</span>
            <span class="brand-text">Twiggy <span>Genie</span></span>
          </div>
          <div class="onboarding-steps" aria-label="Setup steps">
            <span class="onboarding-step done"><span class="onboarding-dot">${icon('check', 'ico-sm')}</span> Sign In</span>
            <span class="onboarding-sep"></span>
            <span class="onboarding-step active"><span class="onboarding-dot">2</span> Dietary Preferences</span>
            <span class="onboarding-sep"></span>
            <span class="onboarding-step"><span class="onboarding-dot">3</span> Start Ordering</span>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" id="gate-logout-btn">Sign Out</button>
        </header>
        <main class="gate-main" id="main-content" style="align-items:flex-start">
          <form id="onboarding-prefs-form" class="onboarding-card">
            <div style="text-align:center;margin-bottom:6px">
              <h1 style="margin:0 0 8px;font-size:clamp(1.6rem,3vw,2.15rem);font-weight:800;letter-spacing:-0.025em">Set your dietary preferences, ${esc(state.profile.name)}</h1>
              <p style="margin:0;color:var(--ink-muted);font-size:15px">Genie enforces these rules across all 120 restaurants and 3,000 dishes before unlocking the website.</p>
            </div>
            <div class="prefs-card" style="margin-bottom:0">
              <h2>1. Choose your diet</h2>
              <div class="diet-grid">${DIETS.map(d => `<button type="button" class="diet-option ${draft.diet === d.id ? 'active' : ''}" data-diet-pick="${d.id}"><strong><span class="diet-mark ${d.dot}"></span> ${esc(d.label)}</strong><span>${esc(d.desc)}</span></button>`).join('')}</div>
            </div>
            <div class="prefs-card" style="margin-bottom:0">
              <h2>2. Allergens to exclude <span style="font-weight:500;color:var(--ink-soft);font-size:13.5px">(optional)</span></h2>
              <div class="allergen-grid">${ALLERGENS.map(a => {
                const active = (draft.allergens || []).includes(a.id);
                return `<button type="button" class="allergen-toggle ${active ? 'active' : ''}" data-allergen-pick="${a.id}">${active ? icon('x', 'ico-sm') : icon('plus', 'ico-sm')} ${esc(a.label)}</button>`;
              }).join('')}</div>
            </div>
            <div class="prefs-card" style="margin-bottom:0">
              <h2>3. Delivery address, city & default budget</h2>
              <div class="form-grid-2">
                <div class="field" style="grid-column:1/-1"><label for="ob-address">Street Address</label><input id="ob-address" type="text" value="${esc(draft.address || '')}" placeholder="e.g. 100ft Road, Indiranagar"></div>
                <div class="field"><label for="ob-city">City</label><select id="ob-city">${CITIES.map(c => `<option value="${esc(c)}" ${draft.city === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
                <div class="field">
                  <label for="ob-budget">Default Budget (₹)</label>
                  <input id="ob-budget" type="number" min="1" value="${esc(draft.budget)}" required>
                  <div class="preset-row">${[300, 500, 1000, 2500].map(v => `<button type="button" class="chip-btn ${Number(draft.budget) === v ? 'active' : ''}" data-ob-budget="${v}">₹${v}</button>`).join('')}</div>
                </div>
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-lg btn-block">Save Preferences & Enter Twiggy Genie ${icon('arrowRight', 'ico-sm')}</button>
          </form>
        </main>
      </div>
    `;
  }

  /* ---------- Render (enforces Step 1 Sign In -> Step 2 Preferences -> Step 3 Full Site) ---------- */
  function render() {
    const app = document.getElementById('app');
    if (!app) return;

    // Gate 1: Must sign in or create account first
    if (!state.token || !state.profile.is_authenticated) {
      app.innerHTML = renderAuthGate();
      bindEvents();
      return;
    }

    // Gate 2: Must save Dietary Preferences before unlocking the full website
    if (!state.profile.onboarding_complete) {
      app.innerHTML = renderOnboardingPreferences();
      bindEvents();
      return;
    }

    const prevScroll = document.querySelector('.chat-scroll')?.scrollTop;
    const prevInput = document.getElementById('chat-input')?.value;

    let html = '';
    if (state.view === 'landing') html = renderLanding();
    else if (state.view === 'restaurants') html = renderWorkspaceShell(renderRestaurantsView(), true);
    else if (state.view === 'dishes') html = renderWorkspaceShell(renderDishesView(), true);
    else if (state.view === 'chat') html = renderWorkspaceShell(renderChatView(), true);
    else if (state.view === 'orders') html = renderWorkspaceShell(renderOrdersView(), false);
    else if (state.view === 'preferences') html = renderWorkspaceShell(renderPreferencesView(), false);
    else if (state.view === 'mcp') html = renderWorkspaceShell(renderMcpView(), false);

    app.innerHTML = html;
    bindEvents();

    if (state.view === 'chat') {
      const sc = document.querySelector('.chat-scroll');
      if (sc && typeof prevScroll === 'number') sc.scrollTop = prevScroll;
      const inp = document.getElementById('chat-input');
      if (inp && prevInput) inp.value = prevInput;
    }
  }

  /* ---------- Events ---------- */
  function bindEvents() {
    document.querySelectorAll('img[data-img-fallback]').forEach(img => {
      img.addEventListener('error', () => {
        const src = img.getAttribute('src');
        if (src && src.startsWith('/images/')) IMAGE_AVAILABILITY[src] = false;
        if (src !== '/images/hero-feast.jpg') { img.src = '/images/hero-feast.jpg'; return; }
        const fb = document.createElement('div');
        fb.className = 'photo-fallback';
        fb.innerHTML = `${icon('utensils')}<span>${esc(img.getAttribute('data-img-fallback'))}</span>`;
        img.replaceWith(fb);
      }, { once: true });
    });

    document.querySelectorAll('[data-nav]').forEach(el => el.addEventListener('click', () => navigate(el.getAttribute('data-nav'))));
    document.querySelectorAll('[data-filter-city]').forEach(el => el.addEventListener('click', () => navigate('restaurants', { city: el.getAttribute('data-filter-city'), cuisine: '', restaurantId: null })));
    document.querySelectorAll('[data-filter-cuisine]').forEach(el => el.addEventListener('click', () => navigate('restaurants', { cuisine: el.getAttribute('data-filter-cuisine'), city: '', restaurantId: null })));

    document.getElementById('mobile-nav-btn')?.addEventListener('click', () => { state.ui.mobileNavOpen = !state.ui.mobileNavOpen; render(); });
    document.getElementById('ws-menu-btn')?.addEventListener('click', () => { state.ui.sidebarOpen = true; render(); });
    document.getElementById('sidebar-close-btn')?.addEventListener('click', () => { state.ui.sidebarOpen = false; render(); });
    document.getElementById('sidebar-backdrop')?.addEventListener('click', () => { state.ui.sidebarOpen = false; render(); });
    document.getElementById('ws-cart-btn')?.addEventListener('click', () => { state.ui.cartOpen = true; render(); });
    document.getElementById('mobile-cart-open')?.addEventListener('click', () => { state.ui.cartOpen = true; render(); });
    document.getElementById('cart-close-btn')?.addEventListener('click', () => { state.ui.cartOpen = false; render(); });
    document.getElementById('cart-backdrop')?.addEventListener('click', () => { state.ui.cartOpen = false; render(); });

    // Restaurants view
    document.querySelectorAll('[data-rest-layout]').forEach(el => el.addEventListener('click', () => { state.restaurantsUI.layout = el.getAttribute('data-rest-layout'); render(); }));
    document.getElementById('rf-q')?.addEventListener('input', e => { state.restaurantsUI.q = e.target.value; renderPreserveFocus('rf-q'); });
    document.getElementById('rf-city')?.addEventListener('change', e => { state.restaurantsUI.city = e.target.value; render(); });
    document.getElementById('rf-status')?.addEventListener('change', e => { state.restaurantsUI.status = e.target.value; render(); });
    document.getElementById('rf-band')?.addEventListener('change', e => { state.restaurantsUI.price_band = e.target.value; render(); });
    document.getElementById('rf-hours')?.addEventListener('change', e => { state.restaurantsUI.open_hours = e.target.value; render(); });
    document.getElementById('rf-sort')?.addEventListener('change', e => { state.restaurantsUI.sort = e.target.value; render(); });
    document.querySelectorAll('[data-rf-cuisine]').forEach(el => el.addEventListener('click', () => { state.restaurantsUI.cuisine = el.getAttribute('data-rf-cuisine'); render(); }));
    document.getElementById('reset-rest-filters')?.addEventListener('click', () => {
      Object.assign(state.restaurantsUI, { q: '', city: '', cuisine: '', status: 'all', price_band: '', open_hours: '', sort: 'id' });
      render();
    });
    document.querySelectorAll('[data-view-rest]').forEach(el => el.addEventListener('click', () => { state.restaurantsUI.selectedRestaurantId = el.getAttribute('data-view-rest'); render(); window.scrollTo(0, 0); }));
    document.getElementById('back-all-rests')?.addEventListener('click', () => { state.restaurantsUI.selectedRestaurantId = null; render(); });

    // Dishes view
    document.querySelectorAll('[data-dish-tab]').forEach(el => el.addEventListener('click', () => { state.dishesUI.tab = el.getAttribute('data-dish-tab'); state.dishesUI.limit = 60; render(); }));
    document.querySelectorAll('[data-df-cuisine]').forEach(el => el.addEventListener('click', () => { state.dishesUI.cuisine = el.getAttribute('data-df-cuisine'); render(); }));
    document.querySelectorAll('[data-open-dish-list]').forEach(el => el.addEventListener('click', () => {
      state.dishesUI.tab = 'all';
      state.dishesUI.q = el.getAttribute('data-open-dish-list');
      state.dishesUI.limit = 120;
      render();
      window.scrollTo(0, 0);
    }));
    if (state.dishesUI.tab === 'unique') {
      document.getElementById('df-q')?.addEventListener('input', e => { state.dishesUI.q = e.target.value; renderPreserveFocus('df-q'); });
    } else {
      document.getElementById('dish-filter-form')?.addEventListener('submit', e => {
        e.preventDefault();
        state.dishesUI.q = document.getElementById('df-q').value;
        state.dishesUI.city = document.getElementById('df-city').value;
        state.dishesUI.cuisine = document.getElementById('df-cuisine').value;
        state.dishesUI.veg_type = document.getElementById('df-veg').value;
        state.dishesUI.exclude_allergen = document.getElementById('df-allergen').value;
        state.dishesUI.max_price = document.getElementById('df-price').value;
        state.dishesUI.max_prep = document.getElementById('df-prep').value;
        state.dishesUI.min_spice = document.getElementById('df-spice').value;
        state.dishesUI.sort = document.getElementById('df-sort').value;
        state.dishesUI.limit = 60;
        render();
      });
      document.getElementById('df-jain-toggle')?.addEventListener('click', () => { state.dishesUI.jain = !state.dishesUI.jain; render(); });
      document.getElementById('df-profile-toggle')?.addEventListener('click', () => { state.dishesUI.match_profile = !state.dishesUI.match_profile; render(); });
      document.getElementById('df-reset')?.addEventListener('click', () => {
        Object.assign(state.dishesUI, { q: '', city: '', cuisine: '', veg_type: '', jain: false, max_price: '', max_prep: '', min_spice: '', exclude_allergen: '', match_profile: false, sort: 'id', limit: 60 });
        render();
      });
      document.getElementById('dishes-load-more')?.addEventListener('click', () => { state.dishesUI.limit += 60; render(); });
      document.getElementById('dishes-show-all')?.addEventListener('click', () => { state.dishesUI.limit = state.catalog.dishes.length; render(); });
    }

    // AI Assistant Selector dropdown
    document.getElementById('ai-selector-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      state.ui.providerMenuOpen = !state.ui.providerMenuOpen;
      render();
    });
    document.querySelectorAll('[data-select-provider]').forEach(el => el.addEventListener('click', e => {
      e.stopPropagation();
      const pid = el.getAttribute('data-select-provider');
      state.selectedProvider = pid;
      state.ui.providerMenuOpen = false;
      persistState();
      const meta = activeProviderMeta();
      toast(
        meta.configured ? `Switched to ${meta.name}` : `${meta.name} selected — Not connected (missing ${meta.env_var})`,
        meta.configured ? 'success' : 'info'
      );
      render();
    }));

    // Chat
    document.getElementById('new-chat-btn')?.addEventListener('click', () => {
      const t = { id: uid('th'), title: 'New conversation', createdAt: Date.now(), messages: [] };
      state.threads.unshift(t); state.activeThreadId = t.id; persistState(); navigate('chat');
    });
    document.querySelectorAll('[data-thread-id]').forEach(el => el.addEventListener('click', () => { state.activeThreadId = el.getAttribute('data-thread-id'); persistState(); navigate('chat'); }));
    document.querySelectorAll('[data-del-thread]').forEach(el => el.addEventListener('click', e => {
      e.stopPropagation();
      const tid = el.getAttribute('data-del-thread');
      state.threads = state.threads.filter(t => t.id !== tid);
      if (state.activeThreadId === tid) state.activeThreadId = state.threads[0]?.id || null;
      persistState(); render();
    }));
    document.getElementById('chat-stop-btn')?.addEventListener('click', stopChatStream);
    document.getElementById('chat-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('chat-input');
      const v = inp?.value || '';
      if (!v.trim()) return;
      inp.value = '';
      handleChatSend(v);
    });
    document.querySelectorAll('[data-chip]').forEach(el => el.addEventListener('click', () => handleChatSend(el.getAttribute('data-chip'))));
    document.querySelectorAll('[data-switch-diet]').forEach(el => el.addEventListener('click', async () => {
      try {
        await handleUpdateProfile({ diet: el.getAttribute('data-switch-diet') });
        toast('Profile updated', 'success');
        const retry = el.getAttribute('data-retry-prompt');
        render();
        if (retry) handleChatSend(retry);
      } catch (err) { toast(err.message, 'error'); }
    }));
    document.querySelectorAll('[data-switch-city]').forEach(el => el.addEventListener('click', async () => {
      try {
        await handleUpdateProfile({ city: el.getAttribute('data-switch-city') });
        toast(`Switched city to ${state.profile.city}`, 'success');
        const retry = el.getAttribute('data-retry-prompt');
        render();
        if (retry) handleChatSend(retry);
      } catch (err) { toast(err.message, 'error'); }
    }));
    document.querySelectorAll('[data-save-allergens]').forEach(el => el.addEventListener('click', async () => {
      try {
        const extra = el.getAttribute('data-save-allergens').split(',').filter(Boolean);
        const merged = [...new Set([...state.profile.allergens, ...extra])];
        await handleUpdateProfile({ allergens: merged });
        toast(`Saved allergen rule(s): ${extra.join(', ')}`, 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    }));

    // Dish Add / Qty
    document.querySelectorAll('[data-add-dish]').forEach(el => el.addEventListener('click', () => {
      const d = state.catalog.dishMap.get(el.getAttribute('data-add-dish'));
      if (d) addDishToCart(d, 1, false);
    }));
    document.querySelectorAll('[data-qty-dish]').forEach(el => el.addEventListener('click', () => {
      const id = el.getAttribute('data-qty-dish');
      const d = state.catalog.dishMap.get(id) || { id, name: 'item' };
      addDishToCart(d, Number(el.getAttribute('data-qty-next')), true);
    }));
    document.querySelectorAll('[data-cart-qty]').forEach(el => el.addEventListener('click', () => {
      const item = state.cart.items.find(i => i.dish_id === el.getAttribute('data-cart-qty'));
      if (item) updateCartItemQty(item, Number(el.getAttribute('data-cart-next')));
    }));
    document.getElementById('review-order-btn')?.addEventListener('click', openOrderPreviewModal);

    // Orders
    document.getElementById('refresh-orders-btn')?.addEventListener('click', refreshOrders);
    document.getElementById('lookup-order-form')?.addEventListener('submit', e => { e.preventDefault(); lookupOrderById(document.getElementById('lookup-id').value); });
    document.querySelectorAll('[data-cancel-order]').forEach(el => el.addEventListener('click', () => {
      const oid = el.getAttribute('data-cancel-order');
      confirmDialog({
        title: 'Cancel order?', message: `Cancel ${oid} if preparation has not started?`, confirmLabel: 'Cancel order',
        onConfirm: async () => { const o = await callTool('cancel_order', { order_id: oid }); state.orders[o.order_id] = o; toast('Order cancelled', 'info'); render(); },
      });
    }));

    // Gate 1: Sign In / Create Account forms
    document.getElementById('gate-login-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await handleLogin(document.getElementById('gate-login-email').value, document.getElementById('gate-login-pass').value);
        state.ui.prefDraft = null;
        if (state.profile.onboarding_complete) {
          toast(`Welcome back, ${state.profile.name}!`, 'success');
          navigate('landing');
        } else {
          toast('Please confirm your dietary preferences to continue.', 'info');
          render();
        }
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('gate-signup-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await handleSignup({
          name: document.getElementById('gate-su-name').value,
          email: document.getElementById('gate-su-email').value,
          password: document.getElementById('gate-su-pass').value,
          address: '',
          city: 'Bengaluru',
          diet: 'veg',
          allergens: [],
          budget: 500,
          onboarding_complete: false,
        });
        state.ui.prefDraft = { address: '', city: 'Bengaluru', diet: 'veg', allergens: [], budget: 500 };
        toast('Account created! Now set your dietary preferences.', 'success');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('gate-logout-btn')?.addEventListener('click', handleLogout);

    // Gate 2: Onboarding Dietary Preferences form
    document.getElementById('ob-address')?.addEventListener('input', e => { if (state.ui.prefDraft) state.ui.prefDraft.address = e.target.value; });
    document.getElementById('ob-city')?.addEventListener('change', e => { if (state.ui.prefDraft) state.ui.prefDraft.city = e.target.value; });
    document.getElementById('ob-budget')?.addEventListener('input', e => { if (state.ui.prefDraft) state.ui.prefDraft.budget = e.target.value; });
    document.querySelectorAll('[data-ob-budget]').forEach(el => el.addEventListener('click', () => {
      if (state.ui.prefDraft) state.ui.prefDraft.budget = Number(el.getAttribute('data-ob-budget'));
      render();
    }));
    document.getElementById('onboarding-prefs-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const draft = state.ui.prefDraft || state.profile;
      const address = document.getElementById('ob-address')?.value ?? draft.address ?? '';
      const city = document.getElementById('ob-city')?.value ?? draft.city;
      const budget = Number(document.getElementById('ob-budget')?.value ?? draft.budget);
      if (!(budget > 0)) return toast('Enter a positive budget.', 'error');
      try {
        await handleUpdateProfile({
          address,
          city,
          diet: draft.diet,
          allergens: draft.allergens || [],
          budget,
          onboarding_complete: true,
        });
        state.ui.prefDraft = null;
        toast('Preferences saved! Welcome to Twiggy Genie.', 'success');
        navigate('landing');
      } catch (err) { toast(err.message, 'error'); }
    });

    // Auth & Preferences (inside unlocked app)
    document.querySelectorAll('[data-auth-tab]').forEach(el => el.addEventListener('click', () => { state.ui.authTab = el.getAttribute('data-auth-tab'); render(); }));
    document.getElementById('login-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await handleLogin(document.getElementById('login-email').value, document.getElementById('login-pass').value);
        toast('Signed in!', 'success');
        navigate('chat');
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('signup-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const draft = state.ui.prefDraft || state.profile;
      try {
        await handleSignup({
          name: document.getElementById('su-name').value,
          email: document.getElementById('su-email').value,
          password: document.getElementById('su-pass').value,
          address: document.getElementById('su-address').value,
          city: draft.city,
          diet: draft.diet,
          allergens: draft.allergens,
          budget: Number(draft.budget),
        });
        toast('Account created!', 'success');
        navigate('chat');
      } catch (err) { toast(err.message, 'error'); }
    });
    document.getElementById('logout-btn')?.addEventListener('click', handleLogout);
    document.getElementById('sidebar-logout-btn')?.addEventListener('click', handleLogout);
    document.getElementById('nav-logout-btn')?.addEventListener('click', handleLogout);

    document.querySelectorAll('[data-diet-pick]').forEach(el => el.addEventListener('click', () => { state.ui.prefDraft.diet = el.getAttribute('data-diet-pick'); render(); }));
    document.querySelectorAll('[data-allergen-pick]').forEach(el => el.addEventListener('click', () => {
      const a = el.getAttribute('data-allergen-pick');
      const list = state.ui.prefDraft.allergens;
      const idx = list.indexOf(a);
      if (idx >= 0) list.splice(idx, 1); else list.push(a);
      render();
    }));
    document.getElementById('pref-address')?.addEventListener('input', e => { state.ui.prefDraft.address = e.target.value; });
    document.getElementById('pref-city')?.addEventListener('change', e => { state.ui.prefDraft.city = e.target.value; });
    document.getElementById('pref-budget')?.addEventListener('input', e => { state.ui.prefDraft.budget = e.target.value; });
    document.getElementById('prefs-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const draft = state.ui.prefDraft || state.profile;
      const address = document.getElementById('pref-address')?.value ?? draft.address ?? '';
      const budget = Number(document.getElementById('pref-budget').value);
      const city = document.getElementById('pref-city').value;
      if (!(budget > 0)) return toast('Enter a positive budget.', 'error');
      try {
        if (state.token) {
          await handleUpdateProfile({ address, city, diet: draft.diet, allergens: draft.allergens, budget });
          toast('Profile updated', 'success');
        } else {
          await issueToken({ address, city, diet: draft.diet, allergens: draft.allergens, budget });
          toast('Profile saved', 'success');
        }
        navigate('chat');
      } catch (err) { toast(err.message, 'error'); }
    });

    // MCP
    document.getElementById('toggle-token-btn')?.addEventListener('click', () => { state.mcp.revealToken = !state.mcp.revealToken; render(); });
    document.querySelectorAll('[data-mcp-tab]').forEach(el => el.addEventListener('click', () => { state.mcp.activeConfigTab = el.getAttribute('data-mcp-tab'); render(); }));
    document.querySelectorAll('[data-copy]').forEach(el => el.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(el.getAttribute('data-copy')); toast('Copied', 'success'); } catch { toast('Copy manually', 'info'); }
    }));
  }

  function renderPreserveFocus(inputId) {
    const el = document.getElementById(inputId);
    const pos = el?.selectionStart ?? 0;
    render();
    const next = document.getElementById(inputId);
    if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch { /* ignore */ } }
  }

  /* ---------- Global Dropdown Close ---------- */
  document.addEventListener('click', e => {
    if (state.ui.providerMenuOpen && !e.target.closest('#ai-selector')) {
      state.ui.providerMenuOpen = false;
      render();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.ui.providerMenuOpen) {
      state.ui.providerMenuOpen = false;
      render();
    }
  });

  /* ---------- Boot ---------- */
  render();
  loadCatalog();
  if (state.token) {
    syncProfile().then(() => {
      if (state.token) {
        refreshCart();
        refreshOrders();
        loadPreferenceMemory();
        loadProviders();
        connectOrderStream();
      }
    });
  }
})();
