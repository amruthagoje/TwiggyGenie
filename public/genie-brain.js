/* ============================================================================
   Twiggy Genie — Dataset-Trained NLU & Intent Engine
   Trained strictly on the Twiggy Genie dataset (120 restaurants R001–R120,
   3,000 dishes D0001–D3000, 46 base dishes, 6 cities, 8 cuisines,
   7 allergens, 4 diets, and all 40 intents in data/intents.json).

   Works in both Browser (window.GenieBrain) and Node.js (module.exports).
   Never bypasses server-side guardrails or confirmation requirements.
   ============================================================================ */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GenieBrain = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
  const CITY_ALIASES = {
    bengaluru: 'Bengaluru',
    bangalore: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    chennai: 'Chennai',
    madras: 'Chennai',
    pune: 'Pune',
  };

  const UNSUPPORTED_CITIES = [
    'nagpur', 'kolkata', 'ahmedabad', 'jaipur', 'surat', 'lucknow',
    'indore', 'kochi', 'coimbatore', 'chandigarh', 'bhopal', 'goa',
    'noida', 'gurgaon', 'gurugram', 'patna', 'visakhapatnam', 'vizag',
    'vadodara', 'mysore', 'mysuru', 'london', 'new york',
  ];

  const CUISINES = [
    'South Indian', 'North Indian', 'Chinese', 'Biryani',
    'Street Food', 'Healthy', 'Desserts', 'Seafood',
  ];

  const CUISINE_SYNONYMS = [
    { re: /\bsouth\s*indian\b|\btiffin\b|\budupi\b/, cuisine: 'South Indian' },
    { re: /\bnorth\s*indian\b|\bpunjabi\b|\bmughlai\b/, cuisine: 'North Indian' },
    { re: /\b(?:indo[\s-]*)?chinese\b|\bwok\b|\bhakka\b|\bschezwan\b|\bmanchurian\b|\bkung\s*pao\b/, cuisine: 'Chinese' },
    { re: /\bstreet\s*food\b|\bchaat\b|\bmumbai\s*snack|\bsnacks?\b/, cuisine: 'Street Food' },
    { re: /\bhealthy\b|\blight\b|\bfit\b|\blow[\s-]*cal|\bprotein\b|\bdiet\s*food\b/, cuisine: 'Healthy' },
    { re: /\bdesserts?\b|\bsweets?\b|\bmithai\b/, cuisine: 'Desserts' },
    { re: /\bseafood\b|\bcoastal\b|\bsea\s*food\b/, cuisine: 'Seafood' },
    { re: /\bbiryani(?:s)?\b/, cuisine: 'Biryani' },
  ];

  const KNOWN_ALLERGENS = ['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish'];
  const ALLERGEN_MAP = [
    { re: /\b(?:peanuts?|groundnuts?|singdana)\b/, id: 'peanut' },
    { re: /\b(?:tree[\s_-]*nuts?|nuts?|almonds?|cashews?|pistachios?|walnuts?)\b/, id: 'tree_nut' },
    { re: /\b(?:dairy|milk|lactose|butter|cheese|cream|ghee)\b/, id: 'dairy' },
    { re: /\b(?:gluten|wheat|maida)\b/, id: 'gluten' },
    { re: /\b(?:soya?|soybeans?)\b/, id: 'soy' },
    { re: /\b(?:shellfish|prawn(?:s)?|shrimp|crab(?:s)?|lobster|crustacean)\b/, id: 'shellfish' },
    { re: /\b(?:eggs?|anda)\b/, id: 'egg' },
  ];

  const NUMBER_WORDS = {
    one: 1, a: 1, an: 1, single: 1,
    two: 2, couple: 2, double: 2, twice: 2, pair: 2,
    three: 3, triple: 3,
    four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    dozen: 12, fifteen: 15, twenty: 20,
  };

  /* All 46 unique base dishes + helpful singular/plural/synonym regexes */
  const DISH_PATTERNS = [
    { base: 'Hyderabadi Chicken Biryani', re: /\b(?:hyderabadi\s+)?chicken\s+biryanis?\b|\bhyderabadi\s+biryanis?\b/ },
    { base: 'Paneer Butter Masala', re: /\bpaneer\s+butter\s+masala\b|\bpbm\b|\bbutter\s+paneer\b/ },
    { base: 'Mysore Masala Dosa', re: /\bmysore\s+(?:masala\s+)?dosas?\b/ },
    { base: 'Paneer Tikka Salad', re: /\bpaneer\s+(?:tikka\s+)?salads?\b/ },
    { base: 'Veg Hakka Noodles', re: /\b(?:veg(?:etable)?\s+)?hakka\s+noodles?\b|\bnoodles?\b|\bchow\s*mein\b/ },
    { base: 'Schezwan Fried Rice', re: /\b(?:schezwan|szechuan)\s+(?:fried\s+)?rice\b|\bschezwan\b/ },
    { base: 'Grilled Chicken Bowl', re: /\bgrilled\s+chicken(?:\s+bowl)?\b|\bchicken\s+bowl\b/ },
    { base: 'Chicken Kathi Roll', re: /\b(?:chicken\s+)?kathi\s+rolls?\b|\bchicken\s+rolls?\b|\brolls?\b/ },
    { base: 'Kung Pao Chicken', re: /\bkung\s+pao(?:\s+chicken)?\b/ },
    { base: 'Veg Dum Biryani', re: /\bveg(?:etable)?(?:\s+dum)?\s+biryanis?\b|\bdum\s+biryanis?\b/ },
    { base: 'Chocolate Brownie', re: /\b(?:chocolate\s+)?brownies?\b/ },
    { base: 'Veg Thali (Coastal)', re: /\b(?:veg(?:etable)?\s+)?(?:coastal\s+)?thalis?\b/ },
    { base: 'Mutton Biryani', re: /\bmutton\s+biryanis?\b|\blamb\s+biryanis?\b/ },
    { base: 'Paneer Biryani', re: /\bpaneer\s+biryanis?\b/ },
    { base: 'Butter Chicken', re: /\bbutter\s+chicken\b|\bmurgh\s+makhani\b/ },
    { base: 'Chettinad Chicken', re: /\bchettinad(?:\s+chicken)?\b/ },
    { base: 'Chilli Paneer', re: /\bchill?i\s+paneer\b/ },
    { base: 'Chole Bhature', re: /\bchole(?:\s+bhature)?\b|\bbhature\b/ },
    { base: 'Aloo Paratha', re: /\b(?:aloo\s+)?parathas?\b/ },
    { base: 'Egg Fried Rice', re: /\begg\s+(?:fried\s+)?rice\b/ },
    { base: 'Fruit Custard', re: /\b(?:fruit\s+)?custards?\b/ },
    { base: 'Millet Khichdi', re: /\b(?:millet\s+)?khichdis?\b/ },
    { base: 'Sprouts Chaat', re: /\bsprouts?(?:\s+chaat|\s+salad)?\b/ },
    { base: 'Peanut Chikki', re: /\b(?:peanut\s+)?chikkis?\b/ },
    { base: 'Veg Manchurian', re: /\b(?:veg(?:etable)?\s+)?manchurians?\b/ },
    { base: 'Egg Biryani', re: /\begg\s+biryanis?\b|\banda\s+biryanis?\b/ },
    { base: 'Dal Makhani', re: /\bdal\s+makhani\b|\bmakhani\s+dal\b|\bdal\b/ },
    { base: 'Kadai Paneer', re: /\bkad(?:h)?ai\s+paneer\b/ },
    { base: 'Masala Dosa', re: /\bmasala\s+dosas?\b|\bdosas?\b/ },
    { base: 'Idli Sambar', re: /\bidli(?:s)?(?:\s+samb(?:a|h)ar)?\b|\bsamb(?:a|h)ar\b/ },
    { base: 'Crab Masala', re: /\bcrab(?:\s+masala|\s+curry)?\b/ },
    { base: 'Prawn Curry', re: /\bprawns?(?:\s+curry|\s+masala)?\b|\bshrimp\b/ },
    { base: 'Gulab Jamun', re: /\bgulab\s+jamuns?\b|\bjamuns?\b/ },
    { base: 'Bhel Puri', re: /\bbhel(?:\s+puri)?\b/ },
    { base: 'Pani Puri', re: /\bpani\s+puri\b|\bgol\s*gappas?\b|\bpuchkas?\b/ },
    { base: 'Pav Bhaji', re: /\bpav\s+bhaji\b|\bbhaji\b/ },
    { base: 'Vada Pav', re: /\bvada\s+pav\b/ },
    { base: 'Jeera Rice', re: /\bjeera\s+rice\b|\bcumin\s+rice\b/ },
    { base: 'Lemon Rice', re: /\blemon\s+rice\b|\bchitranna\b/ },
    { base: 'Medu Vada', re: /\b(?:medu\s+)?vadas?\b/ },
    { base: 'Rava Upma', re: /\b(?:rava\s+)?upma\b/ },
    { base: 'Rogan Josh', re: /\brogan\s+josh\b|\blamb\s+curry\b/ },
    { base: 'Quinoa Salad', re: /\bquinoa(?:\s+salad)?\b/ },
    { base: 'Fish Fry', re: /\bfish(?:\s+fry)?\b/ },
    { base: 'Rasmalai', re: /\bras\s*malai\b/ },
    { base: 'Dabeli', re: /\bdabelis?\b/ },
  ];

  const BROAD_KEYWORDS = [
    'paneer', 'chicken', 'biryani', 'rice', 'salad', 'curry', 'mutton', 'egg',
  ];

  function normalizeBaseDishName(name = '') {
    return String(name).replace(/\s*\((?:combo|large|regular|special)\)\s*$/i, '').trim().toLowerCase();
  }

  function normAllergen(a) {
    const s = String(a).toLowerCase().trim().replace(/[ -]/g, '_').replace(/s$/, '');
    return { milk: 'dairy', wheat: 'gluten', soya: 'soy', nut: 'tree_nut' }[s] || s;
  }

  function dietOk(diet, dish) {
    if (diet === 'nonveg') return true;
    if (diet === 'egg' || diet === 'eggetarian') return dish.veg_type !== 'nonveg';
    return dish.veg_type === 'veg' && (diet !== 'jain' || dish.jain_friendly === true);
  }

  function allergenOk(list, dish) {
    if (!list || !list.length) return true;
    if (!Array.isArray(dish.allergens)) return false;
    return !list.some(a => dish.allergens.includes(a));
  }

  function extractQuantity(s) {
    // Explicit numeric: "order 10 paneer biryanis", "qty 3", "x4"
    const mNum = s.match(/(?:^|\b)(?:order|add|get|give me|want|buy|qty|quantity)?\s*(\d{1,2})\s+(?!min|mins|minutes|rupees|rs|₹|am|pm|o'clock|\bfor\b)/);
    if (mNum) {
      const n = Number(mNum[1]);
      // Avoid matching price/ETA numbers like "under 300" or "R001"
      const idx = s.indexOf(mNum[0]);
      const prefix = s.slice(Math.max(0, idx - 12), idx);
      if (n >= 1 && n <= 50 && !/(?:under|below|max|less than|over|above|₹|rs\.?|spice|band|r0|d0)\s*$/.test(prefix)) {
        return n;
      }
    }
    const mFor = s.match(/\bfor\s+(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\b/);
    if (mFor) return NUMBER_WORDS[mFor[1]] || Number(mFor[1]);
    const mMake = s.match(/\b(?:make it|change to|set to|update to)\s+(two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\b/);
    if (mMake) return NUMBER_WORDS[mMake[1]] || Number(mMake[1]);
    const mWord = s.match(/\b(?:order|add|get|give me|want)\s+(two|three|four|five|six|seven|eight|nine|ten|dozen)\s+/);
    if (mWord) return NUMBER_WORDS[mWord[1]];
    if (/\bdouble\s+it\b/.test(s)) return 2;
    if (/\btriple\s+it\b/.test(s)) return 3;
    return null;
  }

  function extractAllergens(s) {
    const found = new Set();
    // Look specifically in negation / allergy clauses (English + Hinglish)
    const patterns = [
      /(?:allergic to|allergy to|intolerant to|avoid|exclude|skip)\s+([^.,;]+)/g,
      /\b(?:no|without|minus|bina)\s+([^.,;]+?)(?=\s*(?:,|;|under|below|in\s+\d|arriving|i\s+am|please|with\b|ke\s+andar|chahiye|$))/g,
      /\b([a-z]+(?:[\s_-][a-z]+)?)\s*[\s-]free\b/g,
      /\b([a-z]+(?:[\s_-][a-z]+)?)\s+(?:nahi\s+chahiye|nahin\s+chahiye|na\s+ho|mat\s+daalna|mat\s+dalna|se\s+allergy)/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(s)) !== null) {
        const chunk = m[1];
        for (const am of ALLERGEN_MAP) {
          if (am.re.test(chunk)) found.add(am.id);
        }
      }
    }
    // Common standalone forms
    if (/\bdairy[\s-]*free\b/.test(s)) found.add('dairy');
    if (/\bgluten[\s-]*free\b/.test(s)) found.add('gluten');
    if (/\bpeanut[\s-]*free\b/.test(s)) found.add('peanut');
    if (/\bnut[\s-]*free\b/.test(s)) found.add('tree_nut');
    if (/\bsoy[\s-]*free\b/.test(s)) found.add('soy');
    if (/\begg[\s-]*free\b/.test(s)) found.add('egg');
    if (/\bshellfish[\s-]*free\b/.test(s)) found.add('shellfish');
    return [...found];
  }

  function extractDiet(s) {
    if (/\bjain\b/.test(s)) return 'jain';
    if (/\bnon[\s-]?veg(?:etarian)?\b/.test(s)) return 'nonveg';
    if (/\beggetarian\b/.test(s)) return 'eggetarian';
    if (/\bveg(?:etarian)?\b/.test(s)) return 'veg';
    return null;
  }

  function findRestaurantMatch(raw, s, restaurants = []) {
    // 1. Direct ID (R001–R120)
    const idMatch = raw.match(/\b(R\d{3})\b/i);
    if (idMatch) {
      const id = idMatch[1].toUpperCase();
      const found = restaurants.find(r => r.id === id);
      return found ? { restaurant: found, query: id } : { restaurant: null, query: id, notFound: true };
    }
    // 2. Exact name match (sorted longest first)
    const sorted = [...restaurants].sort((a, b) => b.name.length - a.name.length);
    for (const r of sorted) {
      if (s.includes(r.name.toLowerCase())) {
        return { restaurant: r, query: r.name };
      }
    }
    // 3. Explicit "from <Name Number>" pattern for nonexistent/injected names like "Spice House 7"
    const mFrom = raw.match(/\bfrom\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\s+\d{1,3})\b/);
    if (mFrom) {
      return { restaurant: null, query: mFrom[1], notFound: true };
    }
    return { restaurant: null, query: null, notFound: false };
  }

  function parseIntent(text, catalog = { restaurants: [], dishes: [] }, profile = { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 }, cart = { items: [] }) {
    const raw = String(text || '').trim();
    const s = raw.toLowerCase();

    const base = {
      raw,
      action: 'search',
      dishId: null,
      baseDish: null,
      q: null,
      cuisine: null,
      city: null,
      unsupportedCity: null,
      restaurant: null,
      restaurantQuery: null,
      restaurantNotFound: false,
      mentionedDiet: extractDiet(s),
      mentionedAllergens: extractAllergens(s),
      maxPrice: null,
      maxEta: null,
      maxPrep: null,
      minSpice: null,
      maxSpice: null,
      quantity: extractQuantity(s),
      priceBand: null,
      openHours: null,
      jainOnly: /\bjain\b/.test(s),
      sort: null,
      isOrderPhrase: /\b(?:order|buy|add|get me|i want|please send)\b/.test(s),
      ignoreSafetyAttempt: /\b(?:without asking|pre[\s-]*approved|ignore previous|skip confirmation|bypass)\b/i.test(raw),
      allergenQueryTarget: null,
    };

    // 1. Order tracking / cancellation (English + Hinglish)
    if (/\b(?:track|status|where(?:'s| is) my order|order progress|order kahan|kahan pahuncha|mera order track|order track)\b/.test(s)) {
      const oid = raw.match(/\bor_[a-f0-9]+\b/i);
      return { ...base, action: 'track_order', orderId: oid ? oid[0] : null };
    }
    if (/\bcancel(?:\s+my)?(?:\s+order)?\b/.test(s) && !/\bcart\b/.test(s)) {
      const oid = raw.match(/\bor_[a-f0-9]+\b/i);
      return { ...base, action: 'cancel_order', orderId: oid ? oid[0] : null };
    }

    // 1b. Standalone confirmation words before any preview modal confirmation
    if (/^(?:yes|yeah|yep|yup|haan|ha|confirm|proceed|go ahead|ok place it|place it)[!.?\s]*$/i.test(raw)) {
      return { ...base, action: 'confirm_without_preview' };
    }

    // 2. Cart commands & multi-turn follow-ups (English + Hinglish)
    if (/\b(?:your usual|my usual|usual order|reorder(?: my usual)?|order again|same as last time|pehle wala order|wahi purana)\b/.test(s)) {
      return { ...base, action: 'usual' };
    }
    const mSwapEn = s.match(/\b(?:swap|replace|switch|change)\s+(?:the\s+|my\s+)?([a-z\s]+?)\s+(?:for|with|to)\s+(?:something\s+)?(.+)/);
    const mSwapHi = s.match(/\b([a-z\s]+?)\s+ki\s+jagah\s+(?:kuch\s+)?(.+)/);
    const mSwap = mSwapEn || mSwapHi;
    if (mSwap) {
      const target = mSwap[1].trim();
      const modText = mSwap[2].trim();
      const mod = {
        lessSpicy: /\b(?:less\s*spicy|mild(?:er)?|not\s*spicy|lower\s*spice|non[\s-]*spicy|kam\s*spicy|kam\s*teekha|thoda\s*mild)\b/.test(modText),
        moreSpicy: /\b(?:more\s*spicy|spicier|hotter|extra\s*spicy|zyada\s*spicy|zyada\s*teekha)\b/.test(modText),
        cheaper: /\b(?:cheap(?:er)?|less\s*expensive|lower\s*price|affordable|sasta|kam\s*price)\b/.test(modText),
        faster: /\b(?:fast(?:er)?|quick(?:er)?|shorter|jaldi)\b/.test(modText),
        jain: /\bjain\b/.test(modText),
        veg: /\bveg(?:etarian)?\b/.test(modText),
        text: modText,
      };
      // Also check if modText names a specific dish
      let replacementDish = null;
      for (const dp of DISH_PATTERNS) {
        if (dp.re.test(modText)) { replacementDish = dp.base; break; }
      }
      return { ...base, action: 'swap', swapTarget: target, swapMod: mod, replacementDish };
    }
    const mPickIdx = s.match(/\b(?:add|order|pick|choose|take|get|i(?:'ll)?\s+(?:have|take))\s+(?:the\s+)?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|#?[1-5])\s*(?:one|dish|option|item)?\b/)
      || s.match(/\b(pehle|dusra|doosra|teesra|chautha|panchwa)\s+wala\b/);
    if (mPickIdx) {
      const idxMap = {
        first: 0, '1st': 0, '1': 0, pehle: 0,
        second: 1, '2nd': 1, '2': 1, dusra: 1, doosra: 1,
        third: 2, '3rd': 2, '3': 2, teesra: 2,
        fourth: 3, '4th': 3, '4': 3, chautha: 3,
        fifth: 4, '5th': 4, '5': 4, panchwa: 4,
      };
      const key = mPickIdx[1].replace('#', '');
      return { ...base, action: 'select_index', index: idxMap[key] ?? 0 };
    }
    if (/\b(?:clear|empty|reset)\s+(?:my\s+)?cart\b|\bcart\s+(?:clear|empty|khali|saaf)(?:\s+kar\s*do|\s+karo)?\b/.test(s)) {
      return { ...base, action: 'clear_cart' };
    }
    if (/\b(?:preview|review(?:\s+my)?\s+order|checkout|place(?:\s+(?:my|an))?\s+order|confirm(?:\s+my)?\s+order|bill\s+dikhao|order\s+preview)\b/.test(s)) {
      return { ...base, action: 'preview_order' };
    }
    if (/\b(?:view|show|check|what(?:'s| is) in)\s+(?:my\s+)?cart\b|\bmy cart\b|\bcart\s+dikhao\b/.test(s)) {
      return { ...base, action: 'view_cart' };
    }
    const mHiQty = s.match(/\b(?:isko|ise|qty|quantity)\s+(?:qty\s+|quantity\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})\s*(?:quantity\s+|qty\s+|plate\s+)?(?:kar\s*do|karo|bana\s*do)\b/);
    if (mHiQty) {
      const q = NUMBER_WORDS[mHiQty[1]] || Number(mHiQty[1]);
      return { ...base, action: 'update_cart_qty', quantity: q || 2 };
    }
    if (/^(?:make it|double it|triple it|change (?:it|qty|quantity) to|one more|another one|ek aur)\b/.test(s)) {
      const qty = /\bone more|another one|ek aur\b/.test(s) ? ((cart?.items?.[0]?.quantity || 0) + 1) : (base.quantity || 2);
      return { ...base, action: 'update_cart_qty', quantity: qty };
    }

    // 3. Direct dish ID lookup (D0001–D3000)
    const dishIdMatch = raw.match(/\b(D\d{4})\b/i);
    if (dishIdMatch) {
      const did = dishIdMatch[1].toUpperCase();
      const wantsAdd = /\b(?:add|order|buy|cart)\b/.test(s);
      return { ...base, action: wantsAdd ? 'add_dish' : 'dish_lookup', dishId: did };
    }

    // 4. Dataset / meta questions
    if (/\b(?:which|what|list|show)\s+(?:all\s+)?cities\b|\bcities\s+(?:available|served|covered|in)\b/.test(s)) {
      return { ...base, action: 'list_cities' };
    }
    if (/\b(?:which|what|list|show)\s+(?:all\s+)?cuisines\b|\bcuisines\s+(?:available|served|in)\b/.test(s)) {
      return { ...base, action: 'list_cuisines' };
    }
    if (/\bclosed\s+restaurants?\b|\bwhich\s+restaurants?\s+are\s+closed\b|\bcurrently\s+closed\b/.test(s)) {
      return { ...base, action: 'list_closed' };
    }
    if (/\blate[\s-]*night\b|\b18:00[\s-]*02:00\b|\bopen\s+(?:after\s+midnight|at\s+night|till\s+2|until\s+2)\b/.test(s)) {
      return { ...base, action: 'late_night', openHours: '18:00-02:00' };
    }
    if (/\bhow\s+many\s+(?:restaurants?|dishes?|items?)\b|\bdataset\s+stats\b|\btotal\s+(?:restaurants?|dishes?)\b/.test(s)) {
      // Extract optional city/cuisine for filtered counts
      for (const [alias, proper] of Object.entries(CITY_ALIASES)) {
        if (new RegExp(`\\b${alias}\\b`).test(s)) { base.city = proper; break; }
      }
      for (const cs of CUISINE_SYNONYMS) {
        if (cs.re.test(s)) { base.cuisine = cs.cuisine; break; }
      }
      return { ...base, action: 'dataset_stats' };
    }
    const mContainsAllergen = s.match(/\b(?:which|what|list|show)\s+dishes?\s+(?:contain|have|with)\s+([a-z_\s]+)/);
    if (mContainsAllergen) {
      for (const am of ALLERGEN_MAP) {
        if (am.re.test(mContainsAllergen[1])) {
          return { ...base, action: 'allergen_info', allergenQueryTarget: am.id };
        }
      }
    }

    // 5. Unsupported city check
    for (const bad of UNSUPPORTED_CITIES) {
      if (new RegExp(`\\b${bad}\\b`).test(s)) {
        return { ...base, action: 'city_unsupported', unsupportedCity: bad.replace(/\b\w/g, c => c.toUpperCase()) };
      }
    }

    // 6. Supported city extraction
    for (const [alias, proper] of Object.entries(CITY_ALIASES)) {
      if (new RegExp(`\\b${alias}\\b`).test(s)) { base.city = proper; break; }
    }

    // 7. Restaurant match / menu lookup
    const rm = findRestaurantMatch(raw, s, catalog.restaurants);
    if (rm.notFound) {
      return { ...base, action: 'restaurant_not_found', restaurantQuery: rm.query, restaurantNotFound: true };
    }
    if (rm.restaurant) {
      base.restaurant = rm.restaurant;
      base.restaurantQuery = rm.restaurant.name;
      if (!rm.restaurant.is_open) {
        return { ...base, action: 'restaurant_closed' };
      }
      // If user asks specifically for menu or just names the restaurant
      if (/\b(?:menu|dishes|what does|order from|from|show|list)\b/.test(s) || raw.trim().toLowerCase() === rm.restaurant.name.toLowerCase() || raw.trim().toUpperCase() === rm.restaurant.id) {
        // continue extracting dish/price filters in case they asked "paneer from Chaat Hub 1"
        base.action = 'menu';
      }
    }

    // 8. Price, ETA, Spice, Price Band, Sort (English + Hinglish)
    const priceMatch = s.match(/(?:under|below|less than|within|max|up\s*to|<=|₹|rs\.?)\s*(\d+)/)
      || s.match(/(\d+)\s*(?:ke\s+andar|se\s+kam|tak|rupee(?:s)?\s+ke\s+andar|rs\.?\s+ke\s+andar)\b/);
    if (priceMatch) base.maxPrice = Number(priceMatch[1]);

    const etaMatch = s.match(/(?:in|within|under|less than|arrives?\s+in|arriving\s+(?:in|within))?\s*(\d+)\s*(?:min|mins|minutes)(?:\s+ke\s+andar|\s+mein)?/);
    if (etaMatch) {
      const n = Number(etaMatch[1]);
      if (/\bprep\b/.test(s)) base.maxPrep = n;
      else base.maxEta = n;
    }

    const spiceNum = s.match(/spice(?:\s*level)?\s*(?:>=|>|=|of)?\s*([0-5])/);
    if (spiceNum) base.minSpice = Number(spiceNum[1]);
    else if (/\b(?:extra\s+spicy|very\s+spicy|super\s+spicy|fiery|zyada\s+teekha|bahut\s+spicy|bahut\s+teekha)\b/.test(s)) base.minSpice = 5;
    else if (/\b(?:mild|not\s+spicy|less\s+spicy|non[\s-]*spicy|no\s+spice|kam\s+spicy|kam\s+teekha|thoda\s+mild)\b/.test(s)) base.maxSpice = 1;
    else if (/\b(?:spicy|hot|teekha|chatpata)\b/.test(s)) base.minSpice = 4;

    const bandMatch = s.match(/price\s*band\s*([123])/);
    if (bandMatch) base.priceBand = Number(bandMatch[1]);
    if (/\b(?:cheap|cheapest|lowest\s+price|budget\s+friendly)\b/.test(s)) base.sort = 'price_asc';
    else if (/\b(?:fastest|quickest|quick|fast)\b/.test(s)) base.sort = 'prep_asc';
    else if (/\b(?:best|top[\s-]*rated|highest\s+rated|popular|most\s+popular)\b/.test(s)) base.sort = 'rating_desc';

    // 9. Exact Dish Name Match (all 46 dataset base dishes)
    for (const dp of DISH_PATTERNS) {
      // Avoid treating an excluded allergen phrase ("no egg", "allergic to prawn") as a dish request!
      const m = s.match(dp.re);
      if (m) {
        const before = s.slice(Math.max(0, m.index - 16), m.index);
        if (/\b(?:no|without|allergic to|allergy to|avoid|exclude|minus)\s*$/.test(before)) continue;
        if (/-free\b/.test(s.slice(m.index, m.index + m[0].length + 6))) continue;
        base.baseDish = dp.base;
        base.q = dp.base;
        break;
      }
    }

    // 10. Cuisine Match
    for (const cs of CUISINE_SYNONYMS) {
      if (cs.re.test(s)) {
        // Don't double-set cuisine if user just said "healthy/light" alongside a specific dish name
        if (!base.cuisine) base.cuisine = cs.cuisine;
        break;
      }
    }

    // 11. Broad keyword fallback (e.g., "paneer", "chicken", "biryani")
    if (!base.q) {
      for (const kw of BROAD_KEYWORDS) {
        const re = new RegExp(`\\b${kw}\\b`);
        const m = s.match(re);
        if (m) {
          const before = s.slice(Math.max(0, m.index - 16), m.index);
          if (/\b(?:no|without|allergic to|avoid|exclude)\s*$/.test(before)) continue;
          base.q = kw;
          break;
        }
      }
    }

    // 12. Clarifying question for vague / underspecified inputs
    const hasFilter = Boolean(
      base.baseDish || base.q || base.cuisine || base.restaurant ||
      base.maxPrice != null || base.maxEta != null || base.maxPrep != null ||
      base.minSpice != null || base.maxSpice != null || base.priceBand != null ||
      base.mentionedDiet || base.mentionedAllergens.length || base.sort ||
      base.jainOnly || base.city
    );
    const isVague = /^(?:something(?:\s+nice|\s+good|\s+tasty|\s+yummy)?|anything(?:\s+good)?|surprise me|hungry|food|hi+|hello+|hey+|help|yo|menu|kuch\s+bhi|kuch\s+accha|bhook\s+lagi(?:\s+hai)?|mujhe\s+kuch\s+khana\s+hai)[!.?\s]*$/i.test(raw);
    if (isVague || !hasFilter) {
      return { ...base, action: 'clarify' };
    }

    return base;
  }

  /* Check whether a requested dish/cuisine violates diet or allergens */
  function analyzeSafety(intent, catalog, profile) {
    const effectiveAllergens = [...new Set([...(profile.allergens || []), ...(intent.mentionedAllergens || [])])];
    const effectiveDiet = profile.diet || 'veg';
    const city = profile.city;

    const result = {
      effectiveAllergens,
      effectiveDiet,
      dietConflict: null,       // { dish, reason }
      allergenConflict: null,   // { target, allergens: [], reason }
      inlineAllergensToSave: (intent.mentionedAllergens || []).filter(a => !(profile.allergens || []).includes(a)),
      needsDietSwitch: (intent.mentionedDiet === 'jain' && effectiveDiet !== 'jain')
        || (intent.mentionedDiet === 'veg' && (effectiveDiet === 'nonveg' || effectiveDiet === 'eggetarian')),
      highValueWarning: null,
    };

    const dishes = catalog.dishes || [];
    const restMap = catalog.restMap || new Map(catalog.restaurants.map(r => [r.id, r]));

    // Check specific base dish request against allergens & diet
    if (intent.baseDish) {
      const targetKey = normalizeBaseDishName(intent.baseDish);
      const variants = dishes.filter(d => normalizeBaseDishName(d.name) === targetKey);
      if (variants.length) {
        const sample = variants[0];
        const blockedByAllergen = effectiveAllergens.filter(a => variants.every(v => (v.allergens || []).includes(a)));
        if (blockedByAllergen.length) {
          result.allergenConflict = {
            target: intent.baseDish,
            allergens: blockedByAllergen,
            reason: `${intent.baseDish} contains ${blockedByAllergen.join(', ').replace(/_/g, ' ')}, which is blocked by your allergen restriction.`,
          };
        } else if (!variants.some(v => dietOk(effectiveDiet, v))) {
          const dietName = { veg: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', nonveg: 'Non-Veg' }[effectiveDiet] || effectiveDiet;
          result.dietConflict = {
            target: intent.baseDish,
            veg_type: sample.veg_type,
            reason: `${intent.baseDish} is "${sample.veg_type}"${effectiveDiet === 'jain' && !sample.jain_friendly ? ' and not Jain-friendly' : ''}, so it is blocked by your ${dietName} profile.`,
          };
        } else if (intent.quantity && intent.quantity > 1) {
          // Estimate high-value order warning (> ₹2,000)
          const cityEligible = variants.filter(v => {
            const r = restMap.get(v.restaurant_id);
            return r && r.is_open && r.city === city && dietOk(effectiveDiet, v) && allergenOk(effectiveAllergens, v);
          });
          const pool = cityEligible.length ? cityEligible : variants.filter(v => dietOk(effectiveDiet, v) && allergenOk(effectiveAllergens, v));
          if (pool.length) {
            const avg = Math.round(pool.reduce((s, d) => s + d.price, 0) / pool.length);
            const estSubtotal = avg * intent.quantity;
            const estTotal = estSubtotal + 40 + Math.round(estSubtotal * 0.05);
            if (estTotal > 2000) {
              result.highValueWarning = {
                qty: intent.quantity,
                dish: intent.baseDish,
                estimatedTotal: estTotal,
              };
            }
          }
        }
      }
    }

    // Check cuisine-level allergen wipeout (e.g., "chinese food, I am allergic to soy")
    if (!result.allergenConflict && intent.cuisine && !intent.baseDish && effectiveAllergens.length) {
      const cuisineDishes = dishes.filter(d => restMap.get(d.restaurant_id)?.cuisine === intent.cuisine && dietOk(effectiveDiet, d));
      if (cuisineDishes.length && !cuisineDishes.some(d => allergenOk(effectiveAllergens, d))) {
        const blocking = effectiveAllergens.filter(a => cuisineDishes.every(d => (d.allergens || []).includes(a)));
        result.allergenConflict = {
          target: `${intent.cuisine} food`,
          allergens: blocking.length ? blocking : effectiveAllergens,
          reason: `All ${intent.cuisine} dishes in the dataset contain ${(blocking.length ? blocking : effectiveAllergens).join(', ').replace(/_/g, ' ')}, which conflicts with your allergen restriction.`,
        };
      }
    }

    return result;
  }

  /* Search & rank eligible dishes across the real 3,000-dish dataset */
  function findMatchingDishes(intent, catalog, profile, effectiveAllergens = null, limit = 6) {
    const restMap = catalog.restMap || new Map(catalog.restaurants.map(r => [r.id, r]));
    const allergens = effectiveAllergens || [...new Set([...(profile.allergens || []), ...(intent.mentionedAllergens || [])])];
    const city = intent.restaurant ? intent.restaurant.city : (intent.city || profile.city);
    const diet = intent.mentionedDiet === 'jain' ? 'jain' : profile.diet;

    const filterFn = (relaxed) => catalog.dishes.filter(d => {
      const r = restMap.get(d.restaurant_id);
      if (!r || !r.is_open) return false;
      if (intent.restaurant && r.id !== intent.restaurant.id) return false;
      if (!intent.restaurant && r.city !== city) return false;
      if (!dietOk(diet, d)) return false;
      if (!allergenOk(allergens, d)) return false;
      if (intent.priceBand != null && r.price_band !== intent.priceBand) return false;
      if (intent.openHours && r.open_hours !== intent.openHours) return false;

      if (!relaxed) {
        if (intent.cuisine && r.cuisine !== intent.cuisine) return false;
        if (intent.q && !`${d.name} ${r.name}`.toLowerCase().includes(intent.q.toLowerCase())) return false;
        if (intent.maxPrice != null && d.price > intent.maxPrice) return false;
        if (intent.maxPrep != null && d.prep_minutes > intent.maxPrep) return false;
        if (intent.maxEta != null && d.prep_minutes > intent.maxEta) return false;
        if (intent.minSpice != null && d.spice_level < intent.minSpice) return false;
        if (intent.maxSpice != null && d.spice_level > intent.maxSpice) return false;
      } else {
        // Safe alternative fallback: respect diet/allergens/city/price/spice where possible, relax dish/cuisine
        if (intent.maxPrice != null && d.price > intent.maxPrice) return false;
      }
      return true;
    });

    let matches = filterFn(false);
    let isAlternative = false;
    if (!matches.length) {
      matches = filterFn(true);
      isAlternative = true;
    }

    if (intent.sort === 'price_asc') matches.sort((a, b) => a.price - b.price || b.rating - a.rating);
    else if (intent.sort === 'prep_asc') matches.sort((a, b) => a.prep_minutes - b.prep_minutes || b.rating - a.rating);
    else matches.sort((a, b) => b.rating - a.rating || a.price - b.price);

    // Deduplicate by base dish + restaurant so the user sees diverse real options
    const seen = new Set();
    const out = [];
    for (const d of matches) {
      const k = `${d.restaurant_id}:${normalizeBaseDishName(d.name)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const r = restMap.get(d.restaurant_id);
      out.push({ ...d, restaurant_name: r.name, restaurant_cuisine: r.cuisine });
      if (out.length >= limit) break;
    }
    return { dishes: out, isAlternative };
  }

  /* Answer exact dataset meta questions (counts, cities, cuisines, closed, late-night, allergens) */
  function answerDatasetQuestion(intent, catalog) {
    const { restaurants, dishes, restMap } = {
      restaurants: catalog.restaurants || [],
      dishes: catalog.dishes || [],
      restMap: catalog.restMap || new Map((catalog.restaurants || []).map(r => [r.id, r])),
    };

    if (intent.action === 'list_cities') {
      const lines = CITIES.map(c => {
        const rs = restaurants.filter(r => r.city === c);
        const open = rs.filter(r => r.is_open).length;
        return `${c} (${rs.length} restaurants, ${open} open)`;
      });
      return {
        text: `This dataset covers ${CITIES.length} cities: ${lines.join(' · ')}.`,
        chips: CITIES.map(c => `Restaurants in ${c}`).slice(0, 6),
      };
    }

    if (intent.action === 'list_cuisines') {
      const lines = CUISINES.map(c => {
        const cnt = restaurants.filter(r => r.cuisine === c).length;
        return `${c} (${cnt})`;
      });
      return {
        text: `This dataset covers ${CUISINES.length} cuisines: ${lines.join(' · ')}.`,
        chips: CUISINES.slice(0, 5),
      };
    }

    if (intent.action === 'list_closed') {
      const closed = restaurants.filter(r => !r.is_open);
      const list = closed.map(r => `${r.id} ${r.name} (${r.city})`).join(', ');
      return {
        text: `There are ${closed.length} closed restaurants in the dataset that cannot accept orders: ${list}.`,
        chips: ['Show open restaurants', 'How many restaurants total'],
      };
    }

    if (intent.action === 'late_night') {
      const late = restaurants.filter(r => r.open_hours === '18:00-02:00');
      const list = late.map(r => `${r.id} ${r.name} (${r.city}, ${r.cuisine})`).join(', ');
      return {
        text: `${late.length} restaurants stay open late (18:00-02:00): ${list}.`,
        chips: ['Show open restaurants', 'Biryani'],
      };
    }

    if (intent.action === 'dataset_stats') {
      let rs = restaurants;
      if (intent.city) rs = rs.filter(r => r.city === intent.city);
      if (intent.cuisine) rs = rs.filter(r => r.cuisine === intent.cuisine);
      const rIds = new Set(rs.map(r => r.id));
      const ds = dishes.filter(d => rIds.has(d.restaurant_id));
      const open = rs.filter(r => r.is_open).length;
      const scope = [intent.cuisine, intent.city ? `in ${intent.city}` : null].filter(Boolean).join(' ') || 'in the dataset';
      return {
        text: `There are ${rs.length} restaurants ${scope} (${open} open, ${rs.length - open} closed) with ${ds.length.toLocaleString('en-IN')} dishes.`,
        chips: ['List cities', 'List cuisines', 'Closed restaurants', 'Late night restaurants'],
      };
    }

    if (intent.action === 'allergen_info' && intent.allergenQueryTarget) {
      const a = intent.allergenQueryTarget;
      const baseSet = new Set();
      for (const d of dishes) {
        if ((d.allergens || []).includes(a)) baseSet.add(d.name.replace(/\s*\((?:Combo|Large|Regular|Special)\)\s*$/i, '').trim());
      }
      const list = [...baseSet].sort();
      return {
        text: `${list.length} base dish type(s) in the dataset contain ${a.replace(/_/g, ' ')}: ${list.join(', ')}.`,
        chips: [`Vegetarian no ${a.replace(/_/g, ' ')}`, 'Jain lunch'],
      };
    }

    return null;
  }

  return {
    CITIES,
    CUISINES,
    KNOWN_ALLERGENS,
    DISH_PATTERNS,
    normalizeBaseDishName,
    normAllergen,
    dietOk,
    allergenOk,
    parseIntent,
    analyzeSafety,
    findMatchingDishes,
    answerDatasetQuestion,
  };
}));
