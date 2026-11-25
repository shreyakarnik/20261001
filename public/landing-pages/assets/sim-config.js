/* =====================================================================
   PFX Kiosk Simulator: every number the simulator uses, in one place.
   ---------------------------------------------------------------------
   How to edit:
     - Change a value, save, reload /simulator. Nothing else needs touching.
     - Money is in US dollars. Times are in hours unless the name says days.
     - Values marked  PLACEHOLDER  are guesses so the game runs. Replace them
       with real PFX figures. Values marked  CONFIRMED  came from PFX.

   Loading from Supabase later:
     The simulator never reads window.PFX_SIM_DEFAULTS directly. It calls
     PFX_SIM_loadConfig(), which today returns these defaults. To serve the
     numbers from a database instead, make that function fetch a row (for
     example a `sim_config` table holding this same object as JSON) and
     return it merged over the defaults. See SIMULATOR-README.md.
   ===================================================================== */
window.PFX_SIM_DEFAULTS = {
  version: 1,

  /* ---------------------------------------------------------- the menu
     Prices are per whole pizza, before tax.                              */
  menu: [
    /* id            name             price  CONFIRMED   cost    PLACEHOLDER  popularity: share of orders, relative  */
    { id: 'cheese',     name: 'Cheese',       price: 12.50, cost: 4.10, popularity: 1.00 },
    { id: 'veggie',     name: 'Vegetarian',   price: 12.50, cost: 4.60, popularity: 0.70 },
    { id: 'pepperoni',  name: 'Pepperoni',    price: 14.50, cost: 4.80, popularity: 1.45 },
    { id: 'meat',       name: 'Meat Lovers',  price: 14.50, cost: 5.60, popularity: 0.95 },
    { id: 'bbq',        name: 'BBQ Chicken',  price: 14.50, cost: 5.40, popularity: 0.80 },
    { id: 'supreme',    name: 'Supreme',      price: 14.50, cost: 5.50, popularity: 0.85 }
  ],
  /* Individual 18" slices. price CONFIRMED (average). slicesPerPizza and
     sliceShare (the fraction of customers who buy a slice instead of a whole
     pie) are PLACEHOLDERS. */
  slices: { enabled: true, price: 8.00, slicesPerPizza: 8, sliceShare: 0.18 },

  /* Sales tax added at the till. CONFIRMED starting rate: 5.5%.
     Tax is collected for the government, so the report shows it but does not
     count it as revenue or profit. */
  taxRate: 0.055,

  /* ---------------------------------------------------------- stock */
  stock: {
    slotCapacity: 70,          /* PLACEHOLDER: pizzas the machine holds when full */
    shelfLifeHours: 72,        /* CONFIRMED: about 72 hours for every pizza; older stock is thrown away */
    restockLeadHours: 0,       /* a restock arrives this many game hours after ordering */
    restockFee: 25,            /* PLACEHOLDER: delivery / labour per restock visit */
    startingStock: 40          /* pizzas loaded on day 1 */
  },

  /* ---------------------------------------------------------- the kiosks
     purchase: what the operator pays for the unit (for ROI and payback).
     demandFactor: how busy each kind of site is, relative to outdoor.     */
  kiosks: {
    outdoor: { name: 'Outdoor Kiosk', purchase: 85000, demandFactor: 1.00 },   /* PLACEHOLDER */
    indoor:  { name: 'Indoor Kiosk',  purchase: 65000, demandFactor: 0.85 },   /* PLACEHOLDER */
    atm:     { name: 'ATM Kiosk',     purchase: 70000, demandFactor: 0.90 }    /* PLACEHOLDER */
  },

  /* Cash in the till on day 1, after buying the kiosk: working capital for stock
     and repairs. PLACEHOLDER. The kiosk's price is counted separately, in ROI. */
  startingCash: 3000,

  /* ---------------------------------------------------------- running costs (per month) */
  running: {
    power: 280,                /* PLACEHOLDER: electricity, oven and refrigeration */
    locationFee: 600,          /* PLACEHOLDER: rent or revenue-share floor for the site */
    servicing: 250,            /* PLACEHOLDER: scheduled maintenance contract */
    connectivity: 45,          /* PLACEHOLDER: cellular / internet */
    cardFeesPct: 0.029         /* PLACEHOLDER: card processing, share of each sale */
  },

  /* ---------------------------------------------------------- demand
     Customers who walk up per hour on an average weekday at a typical site,
     before price, hygiene, rating and weather adjust it. 24 values, hour 0 = midnight. */
  demand: {
    hourly: [0.6, 0.4, 0.3, 0.2, 0.1, 0.1, 0.2, 0.4, 0.6, 0.8, 1.2, 2.6,
             3.4, 2.4, 1.2, 1.0, 1.4, 2.6, 3.8, 3.2, 2.2, 1.6, 1.2, 0.9],   /* PLACEHOLDER: lunch and dinner peaks */
    weekday: [1.25, 0.85, 0.85, 0.90, 1.00, 1.30, 1.40],   /* Sun, Mon … Sat. PLACEHOLDER */
    weather: [                                            /* picked at random each day. PLACEHOLDER */
      { id: 'sunny',  label: 'Sunny',  chance: 0.45, factor: 1.05 },
      { id: 'cloudy', label: 'Cloudy', chance: 0.30, factor: 1.00 },
      { id: 'rain',   label: 'Rain',   chance: 0.18, factor: 0.80 },
      { id: 'storm',  label: 'Storm',  chance: 0.07, factor: 0.55 }
    ],
    /* How each customer picks, once they decide to buy:
         cheapestShare  CONFIRMED "most": buys the cheapest whole pizza in stock (0.60 is a PLACEHOLDER for "most")
         splurgeShare   CONFIRMED: 15% splurge on a pizza priced over splurgeOver, if one is on the menu and in stock
         everyone else  picks by each pizza's popularity
       A customer whose pick is sold out takes the next choice; if nothing suits, they walk away (a missed customer). */
    customers: { cheapestShare: 0.60, splurgeShare: 0.15, splurgeOver: 18.00 },
    popularityDrift: 0.04,     /* how far each pizza's popularity can wander per day (±4%) */
    priceElasticity: 1.4,      /* 1% above the base price loses about 1.4% of buyers */
    priceMinFactor: 0.6,       /* the player can price from 60% … */
    priceMaxFactor: 1.6        /* … to 160% of the base price */
  },

  /* ---------------------------------------------------------- hygiene */
  hygiene: {
    drainPerSale: 0.9,         /* points lost per pizza sold (meter runs 0-100) */
    drainPerHour: 0.15,        /* points lost per hour regardless */
    lowAt: 45,                 /* below this, demand and rating start to fall */
    shutdownAt: 12,            /* below this, the kiosk closes until cleaned */
    cleanCost: 15,             /* PLACEHOLDER: supplies per clean */
    cleanHoldSeconds: 1.5      /* how long the player holds the Clean button */
  },

  /* ---------------------------------------------------------- breakdowns
     chancePerDay: the odds this fault strikes on any given day.
     Each fix: cost ($), hours the kiosk stays down while fixing, chance it works.  */
  breakdowns: {
    faults: [
      { id: 'card',   label: 'Card reader offline',  chancePerDay: 0.035 },
      { id: 'oven',   label: 'Oven temperature fault', chancePerDay: 0.020 },
      { id: 'door',   label: 'Delivery door jam',    chancePerDay: 0.025 },
      { id: 'screen', label: 'Screen frozen',        chancePerDay: 0.030 },
      { id: 'net',    label: 'Low connectivity',     chancePerDay: 0.040 }
    ],
    fixes: [
      { id: 'reset', label: 'Quick remote reset', cost: 0,   hours: 0.5, success: 0.55 },   /* PLACEHOLDER */
      { id: 'tech',  label: 'Call a technician',  cost: 180, hours: 4,   success: 0.92 },   /* PLACEHOLDER */
      { id: 'part',  label: 'Replace the part',   cost: 420, hours: 8,   success: 0.99 }    /* PLACEHOLDER */
    ]
  },

  /* ---------------------------------------------------------- rating (1-5 stars) */
  rating: { start: 4.3, missedCustomerHit: 0.004, lowHygieneHitPerHour: 0.01, recoverPerSale: 0.002 },

  /* ---------------------------------------------------------- the clock */
  time: {
    days: 30,                  /* length of a run */
    startHour: 6,              /* day 1 opens at 6 am */
    startWeekday: 1,           /* 0 = Sunday … 6 = Saturday; day 1 is a Monday */
    realSecondsPerDay: 60,     /* at 1x: 30 days = 30 real minutes */
    speeds: [0.5, 1, 2, 4, 8],
    seed: 20261119             /* same seed + same choices = same run */
  },

  /* ---------------------------------------------------------- the customiser */
  design: {
    primarySwatches: ['#c00022', '#0b0f13', '#f1f4f1', '#1f6b3a', '#123e7a', '#f2a900', '#6b2fa0', '#e85d1a'],
    accentSwatches:  ['#f1f4f1', '#0b0f13', '#c00022', '#f2c45a', '#9aa3af', '#2ec27e'],
    defaultPrimary: '#c00022',
    defaultAccent: '#f1f4f1',
    defaultFinish: 'gloss',
    defaultBrand: 'Your Pizzeria',
    brandMaxLength: 24,
    /* limits on what visitors can type in the Menu & pricing panel */
    priceMin: 1, priceMax: 60, taxMinPct: 0, taxMaxPct: 20,
    logoMaxBytes: 2 * 1024 * 1024,
    logoMaxPixels: 1024
  },

  /* ---------------------------------------------------------- integrations (both OFF until set up) */
  integrations: {
    hubspot: {
      enabled: false,
      portalId: 'HUBSPOT_PORTAL_ID',        /* REPLACE: the same portal as talk-modal.js */
      formGuid: 'HUBSPOT_SIM_FORM_GUID'     /* REPLACE: a form made for simulator reports */
    },
    supabase: {
      enabled: false,
      url: 'https://YOUR-PROJECT.supabase.co',   /* REPLACE */
      anonKey: 'YOUR-ANON-KEY',                  /* REPLACE: the public anon key only, never the service key */
      table: 'sim_runs',
      logoBucket: 'sim-logos'
    }
  }
};

/* The one door the simulator uses to get its numbers (see the note at the top). */
window.PFX_SIM_loadConfig = function () {
  return Promise.resolve(JSON.parse(JSON.stringify(window.PFX_SIM_DEFAULTS)));
};
