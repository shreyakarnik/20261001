/* =====================================================================
   PFX Kiosk Simulator: part 2, running the kiosk
   ---------------------------------------------------------------------
   Switches the page into run mode (the dashboard takes the design panel's
   place beside the same 3-D kiosk), drives the engine from the frame
   loop, and keeps the clock, speed controls, day/night and dashboard in
   step with it. All text goes in with textContent.
   ===================================================================== */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var cfg = null, eng = null, raf = 0, prev = 0, lastHud = 0, lastNight = -1, restartArmed = 0;
  var cur = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  var cur0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var DESKTOP = window.matchMedia('(min-width:1025px)');

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function viewer() { return window.PFX_SIM && window.PFX_SIM.viewer; }

  /* ------------------------------------------------------------ modes */
  function setMode(mode) {
    var run = mode === 'run';
    document.body.setAttribute('data-sim-mode', mode);
    $('simPanel').hidden = run; $('simHud').hidden = !run; $('simRunbar').hidden = !run;
    $('design').setAttribute('aria-label', run ? 'Run your kiosk' : 'Design your kiosk');
    [].forEach.call(document.querySelectorAll('.sim-steps li'), function (li) {
      var on = li.getAttribute('data-step') === (run ? 'run' : 'design');
      li.classList.toggle('on', on);
      if (on) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    if (!run) $('simStage').style.removeProperty('--day');
  }

  /* ------------------------------------------------------------ a run */
  function newRun() {
    /* the run uses the operator's own menu, prices and tax from the design panel */
    var rc = JSON.parse(JSON.stringify(cfg)), cd = window.PFX_SIM.currentDesign && window.PFX_SIM.currentDesign();
    if (cd) { rc.menu = cd.menu; rc.taxRate = cd.design.taxRate; rc.slices.price = cd.design.slicePrice; }
    eng = window.PFX_SIM_Engine.create(rc);
    window.PFX_SIM.engine = eng;
    eng.on('stock', syncStock);
    $('logList').textContent = ''; $('simEnd').hidden = true;
    eng.on('log', addLog);
    eng.on('change', syncSpeed);
    eng.on('end', function () { $('simEnd').hidden = false; syncSpeed(); hud(); });
    eng.start();
    attach(); buildStockList(); syncStock();
    lastNight = -1; hud(); syncSpeed();
  }
  function enterRun() {
    /* keep the saved design current: the report uses its picture */
    $('simSave').click();
    var v = viewer(); if (v) { if (v.isDoorOpen()) $('simDoor').click(); v.resetView(); }
    setMode('run');
    if (!eng || eng.state.ended) newRun();
    else { attach(); syncStock(); eng.setPaused(false); }
    $('simStage').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    kick();
  }

  /* ------------------------------------------------------------ the loop */
  function frame(now) {
    raf = 0;
    if (!eng || document.body.getAttribute('data-sim-mode') !== 'run') return;
    var dt = Math.min(0.25, Math.max(0, (now - prev) / 1000)); prev = now;
    eng.advance(dt);
    if (now - lastHud > 100) { lastHud = now; hud(); }
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { prev = performance.now(); raf = requestAnimationFrame(frame); } }
  /* leaving the tab pauses the run, so nothing happens behind your back */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && eng && !eng.state.paused && !eng.state.ended) {
      eng.setPaused(true); eng.log('Paused while you were away.', 'info');
    }
    if (!document.hidden) kick();
  });

  /* ------------------------------------------------------------ stock */
  /* in a run, a tapped box is bought and loaded by the engine */
  function attach() {
    var v = viewer();
    if (v && v.setPickHandler) v.setPickHandler(function (type) { var r = eng.restock(type); hud(); return r; });
  }
  function buildStockList() {
    var ul = $('stockList'), v = viewer(); ul.textContent = '';
    eng.menu.forEach(function (m) {
      var li = el('li'), dot = el('i', 'sim-dot'); dot.style.background = v && v.typeColor ? v.typeColor(m.id) : '#999';
      li.appendChild(dot); li.appendChild(el('span', null, m.name)); li.appendChild(el('b', null, '0')); li.setAttribute('data-id', m.id);
      ul.appendChild(li);
    });
  }
  function syncStock() {
    if (!eng) return;
    var v = viewer(); if (v && v.setSlots) v.setSlots(eng.state.slots);
    var c = eng.stockByType();
    [].forEach.call($('stockList').children, function (li) { li.lastChild.textContent = String(c[li.getAttribute('data-id')] || 0); });
  }
  /* stepping out of the machine room ends the service visit */
  document.addEventListener('pfx-sim:door', function (e) {
    if (!eng || document.body.getAttribute('data-sim-mode') !== 'run') return;
    if (!e.detail.open) eng.serviceEnd();
  });

  /* ------------------------------------------------------------ the dashboard */
  function hud() {
    if (!eng) return;
    var s = eng.state, cap = cfg.stock.slotCapacity;
    $('clkDay').textContent = 'Day ' + s.day + ' of ' + cfg.time.days + ' · ' + eng.weekdayName(true);
    $('clkTime').textContent = eng.clock();
    $('clkWeather').textContent = s.weather ? s.weather.label : '';
    $('clkProg').style.width = (s.minuteOfDay / 14.4).toFixed(2) + '%';
    $('kCash').textContent = cur0.format(s.cash);
    $('kCash').classList.toggle('neg', s.cash < 0);
    $('kToday').textContent = cur0.format(s.today.revenue);
    $('kStock').textContent = s.stockCount + ' / ' + cap;
    $('kRating').textContent = s.rating.toFixed(1) + ' ★';
    meter('mHygiene', 'vHygiene', s.hygiene, 100, Math.round(s.hygiene) + '%', s.hygiene < cfg.hygiene.lowAt);
    meter('mStock', 'vStock', s.stockCount, cap, s.stockCount + ' of ' + cap, s.stockCount < cap * 0.15);
    $('fOpen').textContent = s.ended ? 'Run finished' : (s.paused ? 'Open (game paused)' : 'Open');
    $('fWeather').textContent = s.weather ? s.weather.label : '–';
    $('fRevenue').textContent = cur.format(s.totals.revenue);
    $('fRunning').textContent = cur.format(s.costs.running);
    alerts(s.alerts);
    /* day and night: the scene's light and the sky behind it */
    var n = eng.night(), od = s.weather && (s.weather.id === 'rain' || s.weather.id === 'storm') ? (s.weather.id === 'storm' ? 0.5 : 0.3) : 0;
    var light = n + od * 0.37;                       /* a change key: the sky moves with either */
    if (Math.abs(light - lastNight) > 0.004) {
      lastNight = light;
      var v = viewer(); if (v && v.setNight) v.setNight(n, od);
      $('simStage').style.setProperty('--day', (1 - n).toFixed(3));
      $('simStage').style.setProperty('--overcast', od.toFixed(2));
    }
  }
  function meter(id, valId, v, max, label, low) {
    var m = $(id), pct = Math.max(0, Math.min(100, v / max * 100));
    m.firstElementChild.style.width = pct.toFixed(1) + '%';
    m.setAttribute('aria-valuenow', String(Math.round(v))); m.setAttribute('aria-valuemax', String(max));
    m.setAttribute('aria-valuetext', label);
    m.classList.toggle('low', !!low);
    $(valId).textContent = label;
  }
  var shownAlerts = '';
  function alerts(list) {
    var key = list.map(function (a) { return a.id; }).join('|');
    if (key === shownAlerts) return; shownAlerts = key;
    var ul = $('alertList'); ul.textContent = '';
    list.forEach(function (a) { ul.appendChild(el('li', 'sim-alert ' + (a.kind || ''), a.text)); });
    $('alertEmpty').hidden = list.length > 0;
    $('alertCount').hidden = !list.length; $('alertCount').textContent = String(list.length);
  }
  function addLog(e) {
    var li = el('li', 'k-' + e.kind), t = el('time', null, 'D' + e.day + ' ' + clockAt(e.minute));
    li.appendChild(t); li.appendChild(document.createTextNode(' ' + e.text));
    var ol = $('logList'); ol.insertBefore(li, ol.firstChild);
    while (ol.children.length > 120) ol.removeChild(ol.lastChild);
  }
  function clockAt(min) {
    var m = min % 1440, h = Math.floor(m / 60), mm = m % 60;
    return (h % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + (h < 12 ? 'a' : 'p');
  }

  /* ------------------------------------------------------------ speed */
  function syncSpeed() {
    if (!eng) return;
    var s = eng.state;
    [].forEach.call($('simSpeed').children, function (b) {
      var v = Number(b.getAttribute('data-speed'));
      var on = s.paused ? v === 0 : v === s.speed;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
      b.disabled = s.ended;
    });
  }
  function wireSpeed() {
    var g = $('simSpeed');
    [].forEach.call(g.children, function (b) {
      b.addEventListener('click', function () {
        if (!eng) return;
        var v = Number(b.getAttribute('data-speed'));
        if (v === 0) eng.setPaused(true); else eng.setSpeed(v);
        kick();
      });
    });
    g.addEventListener('keydown', function (e) {
      var k = e.key; if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(k) < 0) return;
      var items = [].slice.call(g.children), i = items.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      var n = items[(i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : items.length - 1)) % items.length]; n.focus(); n.click();
    });
    /* space bar: pause / play, when nothing else wants the key */
    document.addEventListener('keydown', function (e) {
      if (e.key !== ' ' || !eng || document.body.getAttribute('data-sim-mode') !== 'run') return;
      var a = document.activeElement, tag = a && a.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || (a && a.isContentEditable)) return;
      e.preventDefault(); eng.setPaused(!eng.state.paused); kick();
    });
  }

  /* ------------------------------------------------------------ tabs (phone and tablet) */
  function wireTabs() {
    var tabs = [].slice.call(document.querySelectorAll('.sim-tabs [role="tab"]'));
    function show(t) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1;
        $(x.getAttribute('aria-controls')).hidden = !on;
      });
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(t); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
        e.preventDefault(); var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); show(n);
      });
    });
  }

  /* ------------------------------------------------------------ start */
  function boot() {
    if (!window.PFX_SIM_loadConfig || !window.PFX_SIM_Engine) return;
    window.PFX_SIM_loadConfig().then(function (c) {
      cfg = c; window.PFX_SIM = window.PFX_SIM || {};
      wireSpeed(); wireTabs();
      $('simNext').addEventListener('click', enterRun);
      $('simBack').addEventListener('click', function () {
        if (eng && !eng.state.ended) eng.setPaused(true);
        if (eng) eng.serviceEnd();
        var vv = viewer(); if (vv && vv.setPickHandler) vv.setPickHandler(null);
        setMode('design');
        $('simNext').textContent = eng && !eng.state.ended ? 'Back to your run →' : 'Run your kiosk →';
        var v = viewer(); if (v && v.setNight) v.setNight(0, 0); lastNight = -1;
        $('simStage').scrollIntoView({ block: 'start' });
      });
      $('simRestart').addEventListener('click', function () {
        var b = $('simRestart');
        if (Date.now() - restartArmed > 3000) { restartArmed = Date.now(); b.textContent = 'Tap again to restart'; setTimeout(function () { b.textContent = 'Restart the 30 days'; }, 3000); return; }
        restartArmed = 0; b.textContent = 'Restart the 30 days'; newRun(); kick();
      });
      $('simAgain').addEventListener('click', function () { newRun(); kick(); });
      setMode('design');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
