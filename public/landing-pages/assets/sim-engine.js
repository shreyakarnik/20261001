/* =====================================================================
   PFX Kiosk Simulator: the time engine
   ---------------------------------------------------------------------
   No DOM here. The game runs on a fixed step of one game minute, so the
   result never depends on frame rate or speed: the same seed and the same
   player choices give the same run.

   At 1x a game day lasts cfg.time.realSecondsPerDay real seconds (60 by
   default: 30 days = 30 minutes). advance(realSeconds) turns real time
   into whole game minutes and runs them.

   The business rules (demand, stock, hygiene, breakdowns) plug in as
   "systems": objects with any of onStart / onMinute / onHour / onDay,
   added with engine.use(system). Each gets (state, engine).
   ===================================================================== */
(function () {
  'use strict';

  /* the same small seeded generator the homepage uses */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var MPD = 1440;                                   /* minutes per day */
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function create(cfg, opts) {
    opts = opts || {};
    var seed = opts.seed != null ? opts.seed : cfg.time.seed;
    var rng = mulberry32(seed);
    var total = cfg.time.days * MPD;
    var perRealSec = MPD / cfg.time.realSecondsPerDay;           /* game minutes per real second at 1x */
    var listeners = {}, systems = [], acc = 0;

    var s = {
      seed: seed,
      minute: cfg.time.startHour * 60,     /* game minutes since midnight of day 1 */
      day: 1, minuteOfDay: cfg.time.startHour * 60, weekday: cfg.time.startWeekday,
      speed: 1, paused: true, ended: false, started: false,
      weather: null,
      cash: cfg.startingCash,
      today: { revenue: 0, sold: 0, missed: 0 },
      days: [],                            /* one summary per finished day */
      costs: { running: 0, stock: 0, waste: 0, repairs: 0, cleaning: 0, cardFees: 0 },
      totals: { revenue: 0, tax: 0, sold: 0, missed: 0, downMinutes: 0, openMinutes: 0 },
      slots: new Array(cfg.stock.slotCapacity).fill(null),   /* the rack: null or { type, at } (at = minute loaded) */
      stockCount: 0, inService: false, visitLoaded: 0,
      hygiene: 100, rating: cfg.rating.start,
      alerts: [], log: []
    };

    function emit(ev, data) { (listeners[ev] || []).forEach(function (fn) { fn(data, s); }); }
    function log(text, kind) {
      var e = { minute: s.minute, day: s.day, text: text, kind: kind || 'info' };
      s.log.push(e); if (s.log.length > 300) s.log.shift();
      emit('log', e);
      return e;
    }
    function pick(list) {                                  /* weighted by .chance */
      var r = rng() * list.reduce(function (a, w) { return a + w.chance; }, 0);
      for (var i = 0; i < list.length; i++) { r -= list[i].chance; if (r <= 0) return list[i]; }
      return list[list.length - 1];
    }
    function money(v) { return '$' + v.toFixed(2); }
    var menu = cfg.menu.filter(function (m) { return m.enabled !== false; });
    function item(id) { for (var i = 0; i < menu.length; i++) if (menu[i].id === id) return menu[i]; return null; }
    function count() { s.stockCount = s.slots.reduce(function (n, x) { return n + (x ? 1 : 0); }, 0); return s.stockCount; }

    /* day 1's stock: spread over the menu by popularity, loaded fresh, already paid for */
    function initialStock() {
      var n = Math.min(cfg.stock.startingStock, s.slots.length), tot = menu.reduce(function (a, m) { return a + m.popularity; }, 0), k = 0;
      menu.forEach(function (m) { var c = Math.round(n * m.popularity / tot); for (var j = 0; j < c && k < n; j++) s.slots[k++] = { type: m.id, at: s.minute }; });
      while (k < n && menu.length) s.slots[k++] = { type: menu[k % menu.length].id, at: s.minute };
      count();
    }
    /* stock older than its shelf life is thrown away, at its cost */
    function expire() {
      var life = cfg.stock.shelfLifeHours * 60, n = 0, lost = 0;
      s.slots.forEach(function (x, i) {
        if (x && s.minute - x.at >= life) { var it = item(x.type); lost += it ? it.cost : 0; n++; s.slots[i] = null; }
      });
      if (n) {
        s.costs.waste += lost; count();
        log(n + (n === 1 ? ' pizza' : ' pizzas') + ' passed ' + cfg.stock.shelfLifeHours + ' hours and went in the bin (' + money(lost) + ' wasted).', 'bad');
        emit('stock', s);
      }
    }
    /* the operator steps in (the visit fee is charged once per visit) and loads boxes */
    function serviceStart() {
      if (s.inService || s.ended || !s.started) return;
      s.inService = true; s.visitLoaded = 0;
      var fee = cfg.stock.restockFee; s.cash -= fee; s.costs.stock += fee;
      log('Service visit: the operator is in the machine room (' + money(fee) + ' visit cost).', 'info');
      emit('change', s);
    }
    function serviceEnd() {
      if (!s.inService) return;
      s.inService = false;
      log(s.visitLoaded ? 'Visit over: loaded ' + s.visitLoaded + (s.visitLoaded === 1 ? ' pizza.' : ' pizzas.') : 'Visit over: nothing loaded.', 'info');
      emit('change', s);
    }
    function restock(type) {
      var it = item(type);
      if (!it) return { slot: -1, msg: 'That pizza is not on your menu.' };
      if (s.ended) return { slot: -1, msg: 'The run is over.' };
      var i = s.slots.indexOf(null);
      if (i < 0) return { slot: -1, msg: 'The rack is full (' + s.slots.length + ' pizzas).' };
      if (s.cash < it.cost) return { slot: -1, msg: 'Not enough cash to buy another ' + it.name + '.' };
      if (!s.inService) serviceStart();
      s.slots[i] = { type: type, at: s.minute };
      s.cash -= it.cost; s.costs.stock += it.cost; s.visitLoaded++; count();
      emit('stock', s);
      return { slot: i, msg: 'Loaded a ' + it.name + ' (' + money(it.cost) + '). ' + s.stockCount + ' of ' + s.slots.length + ' slots full.' };
    }
    function stockByType() {
      var c = {}; menu.forEach(function (m) { c[m.id] = 0; });
      s.slots.forEach(function (x) { if (x) c[x.type] = (c[x.type] || 0) + 1; });
      return c;
    }

    /* ---- a new day: weather, the day's share of the monthly running costs */
    function startDay() {
      s.weather = pick(cfg.demand.weather);
      var R = cfg.running, daily = (R.power + R.locationFee + R.servicing + R.connectivity) / 30;
      s.cash -= daily; s.costs.running += daily;
      log('Day ' + s.day + ', ' + DAYS[s.weekday] + '. ' + s.weather.label + '. Running costs ' + money(daily) + '.', 'day');
      systems.forEach(function (sy) { if (sy.onDay) sy.onDay(s, api); });
      emit('day', s);
    }
    function endDay() {
      s.days.push({ day: s.day, weekday: s.weekday, weather: s.weather && s.weather.id,
        revenue: s.today.revenue, sold: s.today.sold, missed: s.today.missed, cash: s.cash });
      s.today = { revenue: 0, sold: 0, missed: 0 };
    }

    /* ---- one game minute */
    function step() {
      systems.forEach(function (sy) { if (sy.onMinute) sy.onMinute(s, api); });
      s.minute++;
      s.minuteOfDay = s.minute % MPD;
      if (s.minute >= total) { endDay(); s.ended = true; s.paused = true; log('Day ' + cfg.time.days + ' is over. Your 30 days are up.', 'end'); emit('end', s); return; }
      if (s.minuteOfDay === 0) {
        endDay();
        s.day++; s.weekday = (s.weekday + 1) % 7;
        startDay();
      }
      if (s.minuteOfDay % 60 === 0) {
        expire();
        systems.forEach(function (sy) { if (sy.onHour) sy.onHour(s, api); });
        emit('hour', s);
      }
    }

    /* real seconds in, whole game minutes out (capped so a stalled tab can't run away) */
    function advance(realSec) {
      if (!s.started || s.paused || s.ended) return 0;
      acc += Math.max(0, realSec) * perRealSec * s.speed;
      var n = Math.floor(acc); acc -= n;
      n = Math.min(n, 600);
      for (var i = 0; i < n && !s.ended; i++) step();
      return n;
    }
    function start() {
      if (s.started) return;
      s.started = true; s.paused = false;
      initialStock();
      systems.forEach(function (sy) { if (sy.onStart) sy.onStart(s, api); });
      startDay();
      emit('change', s);
    }
    function setSpeed(v) {
      if (cfg.time.speeds.indexOf(v) < 0) return;
      s.speed = v; s.paused = false; emit('change', s);
    }
    function setPaused(p) { if (s.ended) return; s.paused = !!p; emit('change', s); }

    var api = {
      state: s, cfg: cfg, rng: rng, log: log, emit: emit,
      on: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return api; },
      use: function (sy) { systems.push(sy); return api; },
      start: start, advance: advance, setSpeed: setSpeed, setPaused: setPaused,
      restock: restock, serviceStart: serviceStart, serviceEnd: serviceEnd, stockByType: stockByType, menu: menu, item: item,
      /* time helpers for the HUD */
      hourOfDay: function () { return s.minuteOfDay / 60; },
      progress: function () { return Math.min(1, s.minute / total); },
      clock: function () {
        var h = Math.floor(s.minuteOfDay / 60), m = s.minuteOfDay % 60, ap = h < 12 ? 'AM' : 'PM', h12 = h % 12 || 12;
        return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
      },
      weekdayName: function (short) { var n = DAYS[s.weekday]; return short ? n.slice(0, 3) : n; },
      /* how dark it is outside, 0 day … 1 night: dawn 5-7 am, dusk 6-9 pm */
      night: function () {
        var h = s.minuteOfDay / 60;
        if (h < 5 || h >= 21) return 1;
        if (h < 7) return 1 - (h - 5) / 2;
        if (h >= 18) return (h - 18) / 3;
        return 0;
      }
    };
    return api;
  }

  window.PFX_SIM_Engine = { create: create, mulberry32: mulberry32, MINUTES_PER_DAY: MPD };
})();
