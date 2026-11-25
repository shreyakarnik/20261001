/* =====================================================================
   PFX Kiosk Simulator: part 1, the customiser
   ---------------------------------------------------------------------
   Wires the design panel to the 3-D kiosk (assets/sim-kiosk.js) and saves
   the design (config + a PNG snapshot) for the game and the report.

   Safety:
     - user text only ever goes in with textContent / value, or onto a canvas
     - logos: PNG, JPG or WebP only, checked by MIME type AND file signature,
       2 MB max, no SVG; redrawn through a canvas (drops metadata and anything
       embedded) and scaled to 1024 px at most
   ===================================================================== */
(function () {
  'use strict';
  var STORE_KEY = 'pfx_sim_design_v1';
  var FINISHES = [
    { id: 'gloss',   label: 'Gloss' },
    { id: 'matte',   label: 'Matte' },
    { id: 'brushed', label: 'Brushed Steel' },
    { id: 'carbon',  label: 'Carbon' },
    { id: 'wood',    label: 'Wood Wrap' }
  ];
  var HEX = /^#[0-9a-f]{6}$/i;
  var $ = function (id) { return document.getElementById(id); };

  function store(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function cleanText(s, max) {
    return String(s || '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trimStart().slice(0, max);
  }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function say(msg, bad) { var s = $('simStatus'); s.textContent = msg; s.classList.toggle('bad', !!bad); }
  /* a short message on the stage itself (loading boxes, a full rack) */
  var toastT = 0;
  function toast(msg, bad) {
    var t = $('simToast'); t.textContent = msg; t.classList.toggle('bad', !!bad); t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  /* ------------------------------------------------------------ logo checks */
  function sniff(b) {
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 && b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A) return 'image/png';
    if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
    return null;
  }
  function loadImage(src) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('decode')); };
      im.src = src;
    });
  }
  /* draw it fresh onto a canvas: the only thing that survives is pixels */
  function redraw(im, maxPx) {
    var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    if (!w || !h || w > 12000 || h > 12000) throw new Error('size');
    var s = Math.min(1, maxPx / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    return c;
  }
  function readLogo(file, cfg) {
    var OK = { 'image/png': 1, 'image/jpeg': 1, 'image/webp': 1 };
    if (!file) return Promise.reject(new Error('none'));
    if (!OK[file.type]) return Promise.reject(new Error('Please choose a PNG, JPG or WebP image (SVG is not accepted).'));
    if (file.size > cfg.logoMaxBytes) return Promise.reject(new Error('That image is over 2 MB. Please choose a smaller file.'));
    if (file.size < 16) return Promise.reject(new Error('That file is empty.'));
    return file.slice(0, 12).arrayBuffer().then(function (buf) {
      var kind = sniff(new Uint8Array(buf));
      if (!kind || kind !== file.type) throw new Error("That file isn't a real PNG, JPG or WebP image.");
      var url = URL.createObjectURL(file);
      return loadImage(url).then(function (im) { URL.revokeObjectURL(url); return redraw(im, cfg.logoMaxPixels); },
        function (e) { URL.revokeObjectURL(url); throw new Error("That image couldn't be read."); });
    });
  }

  /* ------------------------------------------------------------ start */
  function start(cfg) {
    var D = cfg.design;
    var design = {
      model: 'outdoor', primary: D.defaultPrimary, accent: D.defaultAccent, finish: D.defaultFinish,
      brand: D.defaultBrand, logoScale: 1, logoX: 0, logoY: 0,
      /* the operator's own menu: which pizzas, at what price (before tax) */
      menu: cfg.menu.map(function (m) { return { id: m.id, price: m.price, enabled: true }; }),
      slicePrice: cfg.slices.price, taxRate: cfg.taxRate
    };
    function cents(v) { return Math.round(v * 100) / 100; }
    function okPrice(v) { return typeof v === 'number' && isFinite(v) && v >= D.priceMin && v <= D.priceMax; }
    function okTax(v) { return typeof v === 'number' && isFinite(v) && v * 100 >= D.taxMinPct && v * 100 <= D.taxMaxPct; }
    /* the full menu items (names, costs, popularity) with the operator's choices on top */
    function fullMenu() {
      return cfg.menu.map(function (m) {
        var o = design.menu.filter(function (x) { return x.id === m.id; })[0] || {};
        return Object.assign({}, m, { price: okPrice(o.price) ? o.price : m.price, enabled: o.enabled !== false });
      });
    }
    var logoCanvas = null;

    var viewer;
    try {
      viewer = window.PFX_SIM_Kiosk.create($('simCanvas'), {
        menu: cfg.menu, slicePrice: cfg.slices && cfg.slices.enabled ? cfg.slices.price : null,
        onToast: function (msg, bad) { toast(msg, bad); }
      });
    } catch (e) {
      $('simStage').classList.add('no-gl');
      $('simLoading').textContent = 'Your browser could not start the 3-D view. You can still pick colours and save a design.';
      viewer = { setDesign: function () {}, setDoor: function () { return false; }, resetView: function () {}, zoomBy: function () {}, snapshot: function () { return null; } };
    }
    $('simStage').classList.add('ready');
    window.PFX_SIM = window.PFX_SIM || {};
    window.PFX_SIM.viewer = viewer;                            /* the game drives the same kiosk */

    /* ---- restore a saved design (checked field by field) */
    var restoring = Promise.resolve();
    var saved = load(STORE_KEY);
    if (saved) {
      try {
        var s = JSON.parse(saved), d = s.design || {};
        if (HEX.test(d.primary)) design.primary = d.primary;
        if (HEX.test(d.accent)) design.accent = d.accent;
        if (FINISHES.some(function (f) { return f.id === d.finish; })) design.finish = d.finish;
        if (typeof d.brand === 'string') design.brand = cleanText(d.brand, D.brandMaxLength) || D.defaultBrand;
        ['logoScale', 'logoX', 'logoY'].forEach(function (k) { var v = Number(d[k]); if (isFinite(v)) design[k] = Math.max(-2, Math.min(2, v)); });
        if (Array.isArray(d.menu)) design.menu.forEach(function (m) {
          var o = d.menu.filter(function (x) { return x && x.id === m.id; })[0];
          if (o) { if (okPrice(Number(o.price))) m.price = cents(Number(o.price)); m.enabled = o.enabled !== false; }
        });
        if (!design.menu.some(function (m) { return m.enabled; })) design.menu[0].enabled = true;
        if (okPrice(Number(d.slicePrice))) design.slicePrice = cents(Number(d.slicePrice));
        if (okTax(Number(d.taxRate))) design.taxRate = Number(d.taxRate);
        if (typeof s.logo === 'string' && s.logo.indexOf('data:image/png;base64,') === 0 && s.logo.length < 4e6) {
          restoring = loadImage(s.logo).then(function (im) { logoCanvas = redraw(im, D.logoMaxPixels); showLogo(); }, function () {});
        }
        if (typeof s.snapshot === 'string' && s.snapshot.indexOf('data:image/png;base64,') === 0) showSaved(s.snapshot, s.savedAt);
        window.PFX_SIM.saved = { v: 1, savedAt: s.savedAt, design: design, snapshot: s.snapshot || null, logo: null };
      } catch (e) { /* ignore a damaged save */ }
    }

    /* ---- swatches */
    function swatches(holder, list, key, picker, label) {
      holder.textContent = '';
      list.forEach(function (hex) {
        var b = el('button', { type: 'button', class: 'sw', 'data-hex': hex, 'aria-label': label + ' ' + hex, 'aria-pressed': 'false' });
        b.style.setProperty('--sw', hex);
        b.addEventListener('click', function () { set(key, hex); });
        holder.appendChild(b);
      });
      picker.addEventListener('input', function () { if (HEX.test(picker.value)) set(key, picker.value.toLowerCase()); });
    }
    swatches($('swPrimary'), D.primarySwatches, 'primary', $('cPrimary'), 'Primary colour');
    swatches($('swAccent'), D.accentSwatches, 'accent', $('cAccent'), 'Accent colour');

    /* ---- finishes */
    FINISHES.forEach(function (f) {
      var b = el('button', { type: 'button', role: 'radio', class: 'fin fin-' + f.id, 'data-finish': f.id, 'aria-checked': 'false' });
      b.appendChild(el('i', { 'aria-hidden': 'true' }));
      b.appendChild(el('span', null, f.label));
      b.addEventListener('click', function () { set('finish', f.id); });
      $('finishes').appendChild(b);
    });
    /* arrow keys move through a radio group */
    function arrows(group, sel) {
      group.addEventListener('keydown', function (e) {
        if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(e.key) < 0) return;
        var items = [].slice.call(group.querySelectorAll(sel)).filter(function (b) { return !b.disabled; });
        var i = items.indexOf(document.activeElement); if (i < 0) return;
        e.preventDefault();
        var n = items[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
        n.focus(); n.click();
      });
    }
    arrows($('finishes'), '.fin'); arrows($('simModels'), 'button');

    /* ---- brand name */
    var brand = $('brandName');
    brand.maxLength = D.brandMaxLength;
    brand.addEventListener('input', function () {
      var v = cleanText(brand.value, D.brandMaxLength);
      if (v !== brand.value) brand.value = v;
      set('brand', v.trim() || D.defaultBrand);
    });

    /* ---- logo */
    function showLogo() {
      var has = !!logoCanvas;
      $('logoPreview').hidden = !has; $('logoRemove').hidden = !has;
      if (has) $('logoPreview').src = logoCanvas.toDataURL('image/png');
      viewer.setDesign({ logo: logoCanvas });
    }
    $('logoFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      say('Checking your logo…');
      readLogo(f, D).then(function (c) { logoCanvas = c; showLogo(); say('Logo added. Use the sliders to place it on the front panel.'); },
        function (err) { say(err.message === 'none' ? '' : err.message, true); });
    });
    $('logoRemove').addEventListener('click', function () { logoCanvas = null; showLogo(); say('Logo removed.'); });
    [['logoScale', 'logoScale'], ['logoX', 'logoX'], ['logoY', 'logoY']].forEach(function (p) {
      $(p[0]).addEventListener('input', function (e) { set(p[1], Number(e.target.value)); });
    });

    /* ---- menu & pricing: a row per pizza (tick to sell it, its price) */
    function menuMsg(t, bad) { $('menuMsg').textContent = t || ''; $('menuMsg').classList.toggle('bad', !!bad); }
    function pushMenu() { viewer.setDesign({ menu: fullMenu(), slicePrice: design.slicePrice }); }
    cfg.menu.forEach(function (m) {
      var mine = design.menu.filter(function (x) { return x.id === m.id; })[0];
      var row = el('div', { class: 'sim-menu-row' });
      var lab = el('label', { class: 'sim-check' });
      var cb = el('input', { type: 'checkbox', id: 'mOn-' + m.id });
      lab.appendChild(cb); lab.appendChild(el('span', null, m.name));
      var wrap = el('span', { class: 'sim-money' });
      var pr = el('input', { class: 'sim-input', type: 'number', id: 'mPrice-' + m.id, inputmode: 'decimal', step: '0.25',
        min: String(D.priceMin), max: String(D.priceMax), 'aria-label': m.name + ' price in dollars' });
      wrap.appendChild(pr); row.appendChild(lab); row.appendChild(wrap); $('menuRows').appendChild(row);
      cb.addEventListener('change', function () {
        if (!cb.checked && design.menu.filter(function (x) { return x.enabled; }).length === 1) {
          cb.checked = true; menuMsg('Keep at least one pizza on the menu.', true); return;
        }
        mine.enabled = cb.checked; pr.disabled = !cb.checked; menuMsg(''); pushMenu();
      });
      pr.addEventListener('input', function () {
        var v = Number(pr.value), ok = pr.value !== '' && okPrice(v);
        pr.setAttribute('aria-invalid', String(!ok));
        if (ok) { mine.price = cents(v); menuMsg(''); pushMenu(); }
        else menuMsg('Prices go from $' + D.priceMin + ' to $' + D.priceMax + '.', true);
      });
      pr.addEventListener('blur', function () { pr.value = mine.price.toFixed(2); pr.setAttribute('aria-invalid', 'false'); });
    });
    var sp = $('slicePrice'), tx = $('taxRate');
    sp.min = String(D.priceMin); sp.max = String(D.priceMax); tx.min = String(D.taxMinPct); tx.max = String(D.taxMaxPct);
    sp.addEventListener('input', function () {
      var v = Number(sp.value), ok = sp.value !== '' && okPrice(v); sp.setAttribute('aria-invalid', String(!ok));
      if (ok) { design.slicePrice = cents(v); menuMsg(''); pushMenu(); } else menuMsg('Prices go from $' + D.priceMin + ' to $' + D.priceMax + '.', true);
    });
    sp.addEventListener('blur', function () { sp.value = design.slicePrice.toFixed(2); sp.setAttribute('aria-invalid', 'false'); });
    tx.addEventListener('input', function () {
      var v = Number(tx.value) / 100, ok = tx.value !== '' && okTax(v); tx.setAttribute('aria-invalid', String(!ok));
      if (ok) { design.taxRate = Math.round(v * 10000) / 10000; menuMsg(''); } else menuMsg('Tax goes from ' + D.taxMinPct + '% to ' + D.taxMaxPct + '%.', true);
    });
    tx.addEventListener('blur', function () { tx.value = +(design.taxRate * 100).toFixed(2); tx.setAttribute('aria-invalid', 'false'); });
    function syncMenu() {
      design.menu.forEach(function (m) {
        var cb = $('mOn-' + m.id), pr = $('mPrice-' + m.id);
        cb.checked = m.enabled; pr.disabled = !m.enabled;
        if (document.activeElement !== pr) pr.value = m.price.toFixed(2);
      });
      if (document.activeElement !== sp) sp.value = design.slicePrice.toFixed(2);
      if (document.activeElement !== tx) tx.value = +(design.taxRate * 100).toFixed(2);
    }

    /* ---- the stage's buttons */
    $('simDoor').addEventListener('click', function () {
      var open = viewer.setDoor(!viewer.isDoorOpen || !viewer.isDoorOpen());
      $('simDoor').setAttribute('aria-pressed', String(open));
      $('simDoor').textContent = open ? 'Step out' : 'Step inside';
      $('simDoorNote').hidden = !open;
      document.dispatchEvent(new CustomEvent('pfx-sim:door', { detail: { open: open } }));
    });
    $('simReset').addEventListener('click', function () {
      viewer.resetView();
    });
    $('simZoomIn').addEventListener('click', function () { viewer.zoomBy(0.85); });
    $('simZoomOut').addEventListener('click', function () { viewer.zoomBy(1 / 0.85); });

    /* ---- one setter keeps the panel and the kiosk in step */
    function set(key, val) {
      design[key] = val;
      var patch = {}; patch[key] = val; viewer.setDesign(patch);
      sync();
    }
    function sync() {
      [['swPrimary', 'primary'], ['swAccent', 'accent']].forEach(function (p) {
        [].forEach.call($(p[0]).children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-hex') === design[p[1]])); });
      });
      $('cPrimary').value = design.primary; $('cAccent').value = design.accent;
      [].forEach.call($('finishes').children, function (b) {
        var on = b.getAttribute('data-finish') === design.finish;
        b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
      });
      if (document.activeElement !== brand) brand.value = design.brand === D.defaultBrand && !brand.value ? '' : design.brand;
      $('logoScale').value = design.logoScale; $('logoX').value = design.logoX; $('logoY').value = design.logoY;
      syncMenu();
    }

    /* ---- save */
    function showSaved(src, when) {
      $('simSavedImg').src = src;
      $('simSavedWhen').textContent = when ? 'Saved ' + new Date(when).toLocaleString() : 'Saved';
      $('simSaved').hidden = false;
    }
    /* the game asks for the current design (and the full menu items) here */
    window.PFX_SIM.currentDesign = function () { return { design: design, menu: fullMenu() }; };
    $('simSave').addEventListener('click', function () {
      var snap = null;
      try { snap = viewer.snapshot(720); } catch (e) { snap = null; }   /* PNG, kept modest so it fits in browser storage */
      var record = {
        v: 1, savedAt: new Date().toISOString(),
        design: { model: design.model, primary: design.primary, accent: design.accent, finish: design.finish,
                  brand: design.brand, logoScale: design.logoScale, logoX: design.logoX, logoY: design.logoY, hasLogo: !!logoCanvas,
                  menu: design.menu.map(function (m) { return { id: m.id, price: m.price, enabled: m.enabled }; }),
                  slicePrice: design.slicePrice, taxRate: design.taxRate },
        logo: logoCanvas ? logoCanvas.toDataURL('image/png') : null,
        snapshot: snap
      };
      window.PFX_SIM = window.PFX_SIM || {};
      window.PFX_SIM.saved = record;                           /* the game and report read it from here */
      var ok = store(STORE_KEY, JSON.stringify(record));
      if (!ok) {                                               /* too big for this browser's storage: keep the design, drop the pictures */
        ok = store(STORE_KEY, JSON.stringify({ v: 1, savedAt: record.savedAt, design: record.design }));
        say(ok ? 'Design saved. Your browser had no room for the logo and picture, so they are kept for this visit only.' :
                 'Design kept for this visit. Your browser is not letting this page store it.', !ok);
      } else say('Design saved.');
      if (snap) showSaved(snap, record.savedAt);
      document.dispatchEvent(new CustomEvent('pfx-sim:design-saved', { detail: record }));
    });

    /* ---- go */
    viewer.setDesign({ primary: design.primary, accent: design.accent, finish: design.finish, brand: design.brand,
      logoScale: design.logoScale, logoX: design.logoX, logoY: design.logoY });
    pushMenu();
    restoring.then(sync);
    sync();
    if (design.brand !== D.defaultBrand) brand.value = design.brand;
  }

  function boot() {
    if (!window.PFX_SIM_loadConfig || !window.PFX_SIM_Kiosk) return;
    window.PFX_SIM_loadConfig().then(start);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
