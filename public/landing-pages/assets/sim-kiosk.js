/* =====================================================================
   PFX Kiosk Simulator: the 3-D kiosk viewer
   ---------------------------------------------------------------------
   The outdoor kiosk as it is built: a cladded booth with a branded roof
   fascia, an open front onto a diamond-plate floor, the operator's door
   and the machine face on the back wall, and printed wraps on the inside
   walls. Behind the door is the machine room: step in, tap a box on the
   delivery cart and it is loaded into the pizza rack.

   Every body panel is a plain MeshPhysicalMaterial so it can be recoloured
   and given a finish; nothing is a photo. Prints (fascia, door, machine face, menu
   board) are drawn on canvases, so the brand name and logo go straight on.

   Local axes: the open front faces +z, the floor is y = 0, metres.
   Uses the site's own assets/three.min.js.
   ===================================================================== */
(function () {
  'use strict';
  var T = window.THREE;
  if (!T) return;
  /* hex colours are sRGB: have three convert them (r149 still defaults to the
     legacy mode, which would wash every brand colour out). Page-local only. */
  if (T.ColorManagement) { if ('legacyMode' in T.ColorManagement) T.ColorManagement.legacyMode = false; else T.ColorManagement.enabled = true; }

  /* ------------------------------------------------------------ sizes (m) */
  var K = { W: 1.89, D: 2.44, BODY: 2.06, TOP: 2.44, A: 1.0, FL: 0.12, T: 0.05, OVER: 0.06 };
  K.CE = K.BODY;                             /* the opening runs up to the fascia */
  K.ZB = K.D / 2 - K.A;                      /* the back wall (machine face) */
  K.WW = K.W - 2 * K.T;                      /* inside width */
  K.WH = K.CE - K.FL;                        /* inside height */
  /* the operator door, in back-wall fractions (u across from the left, v up) */
  var DOOR = { u0: 0.61, u1: 0.955, v1: 0.953 };   /* right of the machine face, hinged on its left edge */

  /* ------------------------------------------------------------ helpers */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function cvs(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function hexToRgb(h) { var v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function lum(h) {
    var c = hexToRgb(h).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
  /* text on a colour: the accent if it reads, else white or near-black */
  function inkOn(bg, prefer) {
    if (prefer && contrast(bg, prefer) >= 3) return prefer;
    return contrast(bg, '#ffffff') >= contrast(bg, '#111315') ? '#ffffff' : '#111315';
  }
  /* a deeper (or, for near-black, lighter) tone of the same colour: separate panels in one paint */
  function shade(c, k) { return lum(c) < 0.03 ? mix(c, '#ffffff', k * 0.7) : mix(c, '#000000', k); }
  function mix(a, b, t) {
    var x = hexToRgb(a), y = hexToRgb(b);
    return '#' + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0'); }).join('');
  }
  function tex(c, repeat) {
    var t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding; t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
    return t;
  }
  var FONT = "'Inter', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
  function font(px, w) { return (w || 700) + ' ' + Math.round(px) + 'px ' + FONT; }
  /* shrink a line until it fits */
  function fitText(x, s, maxW, px, w) {
    x.font = font(px, w);
    while (px > 8 && x.measureText(s).width > maxW) { px *= 0.92; x.font = font(px, w); }
    return px;
  }
  /* box UVs in metres, so finish textures tile at the same size on every panel */
  function worldUV(geo, tile) {
    var p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (var i = 0; i < p.count; i++) {
      var ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), u, v;
      if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
      else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
      else { u = p.getX(i); v = p.getY(i); }
      uv.setXY(i, u / tile, v / tile);
    }
    uv.needsUpdate = true;
    return geo;
  }
  function box(w, h, d, x, y, z) { return worldUV(new T.BoxGeometry(w, h, d).translate(x, y, z), 0.6); }

  /* ------------------------------------------------------------ pizzas
     Drawn, not photographed, so all six menu items have their own look.
     Exposed for the game's HUD. */
  var TOPPINGS = {
    cheese:    { cheese: 1.4 },
    veggie:    { pepper: 9, olive: 10, onion: 7, mush: 6 },
    pepperoni: { pep: 16 },
    meat:      { pep: 10, sausage: 14, bacon: 6 },
    bbq:       { chicken: 14, onion: 8, drizzle: true },
    supreme:   { pep: 9, pepper: 6, olive: 8, sausage: 8 }
  };
  function drawPizza(x, cx, cy, R, type, rot) {
    var top = TOPPINGS[type] || TOPPINGS.cheese, r = mulberry32((type || 'x').length * 977 + 13);
    x.save(); x.translate(cx, cy); x.rotate(rot || 0);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.arc(R * .04, R * .08, R, 0, 6.283); x.fill();
    var g = x.createRadialGradient(0, 0, R * .7, 0, 0, R);
    g.addColorStop(0, '#e1ac62'); g.addColorStop(.7, '#d39a4d'); g.addColorStop(1, '#a8682c');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, R, 0, 6.283); x.fill();
    x.fillStyle = '#b8321f'; x.beginPath(); x.arc(0, 0, R * .86, 0, 6.283); x.fill();
    var cheeseN = Math.round(26 * (top.cheese || 1));
    for (var i = 0; i < cheeseN; i++) {
      var a = r() * 6.283, d = Math.sqrt(r()) * R * .74;
      x.fillStyle = i % 3 ? '#f4d27c' : '#f8e3a2';
      x.beginPath(); x.ellipse(Math.cos(a) * d, Math.sin(a) * d, R * (.12 + r() * .1), R * (.09 + r() * .07), r() * 3, 0, 6.283); x.fill();
    }
    function scatter(n, fn) { for (var k = 0; k < n; k++) { var a2 = r() * 6.283, d2 = Math.sqrt(r()) * R * .72; fn(Math.cos(a2) * d2, Math.sin(a2) * d2); } }
    if (top.pep) scatter(top.pep, function (px, py) {
      x.fillStyle = '#a3261b'; x.beginPath(); x.arc(px, py, R * .1, 0, 6.283); x.fill();
      x.fillStyle = '#7d1a12'; x.beginPath(); x.arc(px + R * .03, py - R * .02, R * .018, 0, 6.283); x.fill();
    });
    if (top.sausage) scatter(top.sausage, function (px, py) { x.fillStyle = '#6e3b22'; x.beginPath(); x.arc(px, py, R * .045, 0, 6.283); x.fill(); });
    if (top.bacon) scatter(top.bacon, function (px, py) { x.strokeStyle = '#8c2f22'; x.lineWidth = R * .04; x.beginPath(); x.moveTo(px - R * .08, py); x.quadraticCurveTo(px, py - R * .05, px + R * .08, py); x.stroke(); });
    if (top.chicken) scatter(top.chicken, function (px, py) { x.fillStyle = '#ecc996'; x.fillRect(px - R * .05, py - R * .04, R * .1, R * .08); });
    if (top.pepper) scatter(top.pepper, function (px, py) { x.strokeStyle = '#3c8d2f'; x.lineWidth = R * .03; x.beginPath(); x.arc(px, py, R * .07, r() * 3, r() * 3 + 2.6); x.stroke(); });
    if (top.onion) scatter(top.onion, function (px, py) { x.strokeStyle = '#9b4f8f'; x.lineWidth = R * .018; x.beginPath(); x.arc(px, py, R * .06, 0, 3.4); x.stroke(); });
    if (top.olive) scatter(top.olive, function (px, py) { x.strokeStyle = '#1d1d1d'; x.lineWidth = R * .022; x.beginPath(); x.arc(px, py, R * .03, 0, 6.283); x.stroke(); });
    if (top.mush) scatter(top.mush, function (px, py) { x.fillStyle = '#cdb594'; x.beginPath(); x.arc(px, py, R * .05, 3.14, 6.283); x.fill(); x.fillRect(px - R * .012, py, R * .024, R * .04); });
    if (top.drizzle) { x.strokeStyle = '#5a2b14'; x.lineWidth = R * .025; x.beginPath(); for (var t = 0; t < 40; t++) { var aa = t * .45, dd = R * .08 + t * R * .016; x.lineTo(Math.cos(aa) * dd, Math.sin(aa) * dd); } x.stroke(); }
    x.restore();
  }

  /* ------------------------------------------------------------ finish textures (generated, 512 px) */
  var FINISH_TEX = {};
  function finishTex(kind) {
    if (FINISH_TEX[kind]) return FINISH_TEX[kind];
    var S = 512, c = cvs(S, S), x = c.getContext('2d'), r = mulberry32(kind.length * 31), i;
    if (kind === 'paint') {                                    /* orange peel: a soft, uneven roughness, as real paint has */
      x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, S, S);
      for (i = 0; i < 6000; i++) { var pv = 170 + r() * 80 | 0; x.fillStyle = 'rgba(' + pv + ',' + pv + ',' + pv + ',.18)'; x.beginPath(); x.arc(r() * S, r() * S, 2 + r() * 6, 0, 6.283); x.fill(); }
    } else if (kind === 'brushed') {
      x.fillStyle = '#d6d6d6'; x.fillRect(0, 0, S, S);
      for (i = 0; i < 2600; i++) {
        var y = r() * S, v = 170 + r() * 85 | 0;
        x.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (.25 + r() * .4) + ')';
        x.lineWidth = .6 + r() * 1.2; x.beginPath(); x.moveTo(-10, y); x.lineTo(S + 10, y + (r() - .5) * 2); x.stroke();
      }
    } else if (kind === 'carbon') {
      var n = 16, s = S / n;
      for (var a = 0; a < n; a++) for (var b = 0; b < n; b++) {
        var horiz = ((a + b) >> 1) % 2 === 0;           /* 2x2 twill */
        var g = horiz ? x.createLinearGradient(0, b * s, 0, b * s + s) : x.createLinearGradient(a * s, 0, a * s + s, 0);
        g.addColorStop(0, '#3a3d42'); g.addColorStop(.5, horiz ? '#9aa0a8' : '#6d7279'); g.addColorStop(1, '#2b2e32');
        x.fillStyle = g; x.fillRect(a * s, b * s, s, s);
        x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 1; x.strokeRect(a * s + .5, b * s + .5, s - 1, s - 1);
      }
    } else if (kind === 'wood') {
      x.fillStyle = '#b5824f'; x.fillRect(0, 0, S, S);
      for (i = 0; i < 140; i++) {
        var yy = r() * S, amp = 2 + r() * 8, f = .01 + r() * .02, ph = r() * 6;
        x.strokeStyle = r() < .5 ? 'rgba(120,72,36,' + (.25 + r() * .35) + ')' : 'rgba(214,166,112,' + (.2 + r() * .3) + ')';
        x.lineWidth = .8 + r() * 3; x.beginPath();
        for (var px = -4; px <= S + 4; px += 8) x.lineTo(px, yy + Math.sin(px * f + ph) * amp);
        x.stroke();
      }
      for (i = 0; i < 6; i++) {                          /* a few knots */
        var kx = r() * S, ky = r() * S;
        for (var k = 6; k > 0; k--) { x.strokeStyle = 'rgba(96,56,26,.35)'; x.lineWidth = 1.2; x.beginPath(); x.ellipse(kx, ky, k * 5, k * 2.2, 0, 0, 6.283); x.stroke(); }
      }
    }
    var t = tex(c, true);
    if (kind === 'carbon') t.repeat.set(3, 3);                    /* a fine weave, ~1.25 cm */
    if (kind === 'paint') t.repeat.set(2, 2);
    if (kind !== 'wood' && kind !== 'carbon') t.encoding = T.LinearEncoding;
    FINISH_TEX[kind] = t;
    return t;
  }
  /* set a material to a finish, in a colour */
  function applyFinish(m, finish, color, isAccent) {
    var f = finish;
    if (isAccent && f === 'wood') f = 'satin';                   /* trim stays painted on the textured wraps */
    if (isAccent && f === 'carbon') f = 'gloss';
    m.map = null; m.roughnessMap = finishTex('paint'); m.bumpMap = null;
    m.metalness = 0; m.clearcoat = 0; m.clearcoatRoughness = 0.1; m.bumpScale = 0;
    var col = color;
    if (f === 'gloss') { m.roughness = 0.34; m.clearcoat = 0.75; m.clearcoatRoughness = 0.14; }
    else if (f === 'matte') { m.roughness = 0.95; }
    else if (f === 'satin') { m.roughness = 0.58; }
    else if (f === 'brushed') {
      m.metalness = 0.92; m.roughness = 0.42; col = mix(color, '#c9cdd2', 0.55);
      m.map = finishTex('brushed'); m.roughnessMap = finishTex('brushed');
    } else if (f === 'carbon') {
      m.roughness = 0.38; m.clearcoat = 0.9; m.clearcoatRoughness = 0.12; col = mix(color, '#ffffff', 0.35);
      m.map = finishTex('carbon'); m.bumpMap = finishTex('carbon'); m.bumpScale = 0.004;
    } else if (f === 'wood') {
      m.roughness = 0.62; col = mix('#ffffff', color, 0.12);
      m.map = finishTex('wood'); m.bumpMap = finishTex('wood'); m.bumpScale = 0.002;
    }
    m.color.set(col);
    m.needsUpdate = true;
  }

  /* ------------------------------------------------------------ the environment the finishes reflect */
  function envTexture(renderer) {
    var c = cvs(1024, 512), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#dfe7f0'); g.addColorStop(.42, '#9aa6b2'); g.addColorStop(.5, '#4a5058'); g.addColorStop(.62, '#2a2c2f'); g.addColorStop(1, '#141516');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    /* softboxes */
    [[140, 150, 150, 70], [600, 120, 220, 60], [880, 190, 90, 120]].forEach(function (b) {
      var sg = x.createRadialGradient(b[0] + b[2] / 2, b[1] + b[3] / 2, 4, b[0] + b[2] / 2, b[1] + b[3] / 2, b[2] * .7);
      sg.addColorStop(0, 'rgba(255,255,255,1)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = sg; x.fillRect(b[0] - 60, b[1] - 60, b[2] + 120, b[3] + 120);
    });
    var t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.encoding = T.sRGBEncoding;
    var pm = new T.PMREMGenerator(renderer), env = pm.fromEquirectangular(t).texture;
    t.dispose(); pm.dispose();
    return env;
  }

  /* ------------------------------------------------------------ the viewer */
  function create(canvas, opts) {
    opts = opts || {};
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    var scene = new T.Scene();
    /* the surroundings: a college campus (assets/sim-campus.js), or a plain studio if it isn't loaded */
    var campus = window.PFX_SIM_Campus ? window.PFX_SIM_Campus.build(T, scene, renderer) : null;
    scene.environment = campus ? campus.envMap : envTexture(renderer);
    var camera = new T.PerspectiveCamera(32, 1, 0.05, 600);

    /* lights */
    /* daylight: sky and bounce from the lawn, and the sun where the sky draws it */
    var hemi = new T.HemisphereLight(0xc4daf2, 0x6b6a4c, 0.62); scene.add(hemi);
    var key = new T.DirectionalLight(0xfff0dc, 1.45); key.castShadow = true;
    if (campus) key.position.copy(campus.sunDir).multiplyScalar(14); else key.position.set(-4, 7, 6);
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.025;
    var sc = key.shadow.camera; sc.left = -7; sc.right = 7; sc.top = 7; sc.bottom = -7; sc.near = 1; sc.far = 40;
    scene.add(key);
    var fill = new T.DirectionalLight(0xc8d8ff, 0.22); fill.position.set(5, 3, -2); scene.add(fill);
    var alcove = new T.PointLight(0xfff1dc, 0.55, 3.2, 2); alcove.position.set(0, K.CE - 0.15, K.ZB + K.A * 0.55); scene.add(alcove);
    var roomLight = new T.PointLight(0xfff6ea, 0, 3, 1.5); roomLight.position.set(0.35, K.CE - 0.25, -0.45); scene.add(roomLight);

    var g = new T.Group(); scene.add(g);
    var MAT = {
      primary: new T.MeshPhysicalMaterial({ color: 0xc00022 }),
      accent: new T.MeshPhysicalMaterial({ color: 0xf1f4f1 }),
      steel: new T.MeshPhysicalMaterial({ color: 0xbfc4ca, metalness: 0.9, roughness: 0.35 }),
      dark: new T.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 }),
      ceiling: new T.MeshStandardMaterial({ color: 0xe8eae8, roughness: 0.8 }),
      concrete: new T.MeshStandardMaterial({ color: 0x9a9893, roughness: 0.95 })
    };
    function add(geo, mat, shadow) {
      var m = new T.Mesh(geo, mat); m.castShadow = shadow !== false; m.receiveShadow = true; g.add(m); return m;
    }

    var W = K.W, D = K.D, Tk = K.T, FL = K.FL, CE = K.CE, ZB = K.ZB, WW = K.WW, WH = K.WH, BODY = K.BODY, TOP = K.TOP, O = K.OVER;

    /* ---- shell: two side walls, the back, the roof slab */
    [-1, 1].forEach(function (s) { add(box(Tk, BODY, D, s * (W / 2 - Tk / 2), BODY / 2, 0), MAT.primary); });
    add(box(W - 2 * Tk, BODY, Tk, 0, BODY / 2, -D / 2 + Tk / 2), MAT.primary);
    add(box(W + 2 * O, TOP - BODY, D + 2 * O, 0, (BODY + TOP) / 2, 0), MAT.primary);
    /* trim: the opening's edge (posts and header) and the fascia's top and bottom bands */
    var tr = 0.035;
    [-1, 1].forEach(function (s) { add(box(Tk + 0.02, BODY - 0.002, tr, s * (W / 2 - (Tk + 0.02) / 2 + 0.004), BODY / 2, D / 2 + tr / 2), MAT.accent); });
    add(box(W + 2 * O + 0.004, 0.035, 0.012, 0, BODY + 0.0175, D / 2 + O + 0.006), MAT.accent);
    add(box(W + 2 * O + 0.004, 0.025, 0.012, 0, TOP - 0.0125, D / 2 + O + 0.006), MAT.accent);
    add(box(WW, 0.03, tr, 0, CE - 0.015, D / 2 + tr / 2), MAT.accent);

    /* ---- the floor: steel diamond plate on a platform, kick plate in front */
    var diamond = (function () {
      var S = 256, c = cvs(S, S), x = c.getContext('2d');
      x.fillStyle = '#9ea3a8'; x.fillRect(0, 0, S, S);
      for (var a = 0; a < 8; a++) for (var b = 0; b < 8; b++) {
        var cx = a * 32 + (b % 2) * 16, cy = b * 32 + 16, ang = (b % 2 ? 1 : -1) * 0.7;
        x.save(); x.translate(cx, cy); x.rotate(ang);
        var gg = x.createLinearGradient(-10, 0, 10, 0); gg.addColorStop(0, '#d9dde0'); gg.addColorStop(1, '#6f7479');
        x.fillStyle = gg; x.beginPath(); x.ellipse(0, 0, 11, 2.6, 0, 0, 6.283); x.fill(); x.restore();
      }
      var t = tex(c, true); t.repeat.set(1, 1); return t;
    })();
    var floorMat = new T.MeshPhysicalMaterial({ color: 0xffffff, map: diamond, bumpMap: diamond, bumpScale: 0.003, metalness: 0.85, roughness: 0.38 });
    add(worldUV(new T.BoxGeometry(W, FL, D).translate(0, FL / 2, 0), 0.5), floorMat, false);
    add(box(W - 0.02, FL - 0.02, 0.01, 0, FL / 2, D / 2 + 0.005), MAT.steel, false);

    /* ---- ceiling with an LED strip, the alcove's light */
    var ceil = add(new T.PlaneGeometry(WW, K.A).rotateX(Math.PI / 2).translate(0, CE - 0.002, ZB + K.A / 2), MAT.primary, false);   /* the alcove's ceiling: the brand colour and finish */
    var led = new T.Mesh(new T.PlaneGeometry(WW * 0.7, 0.03).rotateX(Math.PI / 2).translate(0, CE - 0.004, ZB + K.A * 0.45),
      new T.MeshBasicMaterial({ color: 0xfff8ec, toneMapped: false })); g.add(led);

    /* ---- the back wall: the machine face, with a hole for the door */
    var dx0 = -WW / 2 + DOOR.u0 * WW, dx1 = -WW / 2 + DOOR.u1 * WW, dh = DOOR.v1 * WH, dw = dx1 - dx0;
    var backShape = new T.Shape();
    backShape.moveTo(-WW / 2, FL); backShape.lineTo(WW / 2, FL); backShape.lineTo(WW / 2, CE); backShape.lineTo(-WW / 2, CE); backShape.closePath();
    var hole = new T.Path(); hole.moveTo(dx0, FL); hole.lineTo(dx0, FL + dh); hole.lineTo(dx1, FL + dh); hole.lineTo(dx1, FL); hole.closePath();
    backShape.holes.push(hole);
    var backGeo = new T.ShapeGeometry(backShape);
    (function () { var p = backGeo.attributes.position, uv = backGeo.attributes.uv;
      for (var i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + WW / 2) / WW, (p.getY(i) - FL) / WH); })();
    backGeo.translate(0, 0, ZB);
    var BC = cvs(1024, Math.round(1024 * WH / WW)), backTex = tex(BC);
    var backMat = new T.MeshPhysicalMaterial({ map: backTex, roughness: 0.5 });
    add(backGeo, backMat, false);
    /* the door frame */
    [[dx0 - 0.012, FL + dh / 2, 0.024, dh + 0.024], [dx1 + 0.012, FL + dh / 2, 0.024, dh + 0.024], [(dx0 + dx1) / 2, FL + dh + 0.012, dw + 0.048, 0.024]].forEach(function (f) {
      add(new T.BoxGeometry(f[2], f[3], 0.03).translate(f[0], f[1], ZB + 0.012), MAT.steel);
    });

    /* where things sit on the back wall, as fractions */
    var at = function (u, v) { return [-WW / 2 + u * WW, FL + v * WH]; };
    var SCR = { u0: 0.105, u1: 0.465, v0: 0.505, v1: 0.745 };
    var PANEL = { u0: 0.04, u1: 0.53, v0: 0.02, v1: 0.44 };

    /* the screen's recess and bezel, the card reader and the pickup slot, standing off the wall */
    (function () {
      var a = at(SCR.u0 - 0.03, SCR.v0 - 0.035), b = at(SCR.u1 + 0.03, SCR.v1 + 0.03);
      var bw = b[0] - a[0], bh = b[1] - a[1];
      add(new T.BoxGeometry(bw, bh, 0.05).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ZB + 0.025), MAT.dark);
      var r0 = at(0.32, 0.455), r1 = at(0.38, 0.49);                         /* card reader */
      add(new T.BoxGeometry(r1[0] - r0[0], r1[1] - r0[1], 0.04).translate((r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2, ZB + 0.02), MAT.dark);
      var s0 = at(0.14, 0.458), s1 = at(0.26, 0.485);                        /* pickup slot lip */
      add(new T.BoxGeometry(s1[0] - s0[0], s1[1] - s0[1], 0.03).translate((s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, ZB + 0.015), MAT.steel);
      var h0 = at(0.545, 0.70), h1 = at(0.595, 0.80);                        /* sanitizer */
      add(new T.BoxGeometry(h1[0] - h0[0], h1[1] - h0[1], 0.07).translate((h0[0] + h1[0]) / 2, (h0[1] + h1[1]) / 2, ZB + 0.035), MAT.dark);
    })();
    /* the screen itself: a live canvas */
    var SC = cvs(640, Math.round(640 * (SCR.v1 - SCR.v0) * WH / ((SCR.u1 - SCR.u0) * WW))), scrTex = tex(SC);
    (function () {
      var a = at(SCR.u0, SCR.v0), b = at(SCR.u1, SCR.v1);
      var m = new T.Mesh(new T.PlaneGeometry(b[0] - a[0], b[1] - a[1]).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ZB + 0.052),
        new T.MeshBasicMaterial({ map: scrTex, toneMapped: false }));
      g.add(m);
    })();
    /* the front-panel decal (logo) over the machine's lower panel */
    var PC = cvs(1024, Math.round(1024 * (PANEL.v1 - PANEL.v0) * WH / ((PANEL.u1 - PANEL.u0) * WW))), panelTex = tex(PC);
    var decalMat = function (t) { return new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }); };
    (function () {
      var a = at(PANEL.u0, PANEL.v0), b = at(PANEL.u1, PANEL.v1);
      var m = new T.Mesh(new T.PlaneGeometry(b[0] - a[0], b[1] - a[1]).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ZB + 0.003), decalMat(panelTex));
      m.receiveShadow = true; g.add(m);
    })();

    /* ---- the operator door: hinged on its left edge, opens out into the alcove */
    var DC = cvs(512, Math.round(512 * dh / dw)), doorTex = tex(DC);
    var doorPivot = new T.Group(); doorPivot.position.set(dx0, FL, ZB); g.add(doorPivot);
    var doorFace = new T.MeshPhysicalMaterial({ map: doorTex, roughness: 0.4, clearcoat: 0.4 });
    var doorEdge = new T.MeshStandardMaterial({ color: 0xd9dcda, roughness: 0.6 });
    var doorBack = new T.MeshStandardMaterial({ color: 0xb9bdbf, roughness: 0.7 });
    var doorMesh = new T.Mesh(new T.BoxGeometry(dw - 0.006, dh - 0.004, 0.04).translate(dw / 2, dh / 2, 0.005),
      [doorEdge, doorEdge, doorEdge, doorEdge, doorFace, doorBack]);
    doorMesh.castShadow = true; doorMesh.receiveShadow = true; doorPivot.add(doorMesh);
    var handle = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.22, 16).translate(dw - 0.06, dh * 0.5, 0.06), MAT.steel);
    handle.castShadow = true; doorPivot.add(handle);
    [-1, 1].forEach(function (s) {
      var st = new T.Mesh(new T.BoxGeometry(0.012, 0.012, 0.04).translate(dw - 0.06, dh * 0.5 + s * 0.1, 0.04), MAT.steel); doorPivot.add(st);
    });

    /* ---- the service room behind the back wall, and the machine's inside */
    var roomD = ZB - (-D / 2 + Tk);
    var room = new T.Mesh(new T.BoxGeometry(WW - 0.004, WH, roomD - 0.004).translate(0, FL + WH / 2, -D / 2 + Tk + roomD / 2),
      new T.MeshStandardMaterial({ color: 0x8e9295, roughness: 0.85, side: T.BackSide }));
    room.receiveShadow = true; g.add(room);
    /* ---- the machine room. The operator comes in through the door and turns
       left: the machine's open service side faces them (+x), with the pizza
       rack nearest the screen, then the electrics, service screen, oven and
       computer. A delivery cart holds a stack of boxes per pizza; tap a box
       and it is loaded into the next free slot in the rack. */
    var ZR = -D / 2 + Tk;                                     /* the room's back */
    var XF = -0.06;                                           /* the machine's service face */
    var inside = new T.Group(); g.add(inside);
    var steelLight = new T.MeshStandardMaterial({ color: 0xd8dbdd, metalness: 0.2, roughness: 0.5 });
    var cabMat = new T.MeshStandardMaterial({ color: 0xe9ebea, roughness: 0.7 });
    function ibox(w, h, d, x, y, z, m) { var o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; inside.add(o); return o; }
    function facePlane(w, h, x, y, z, map, basic) {           /* a print facing the operator (+x) */
      var m = new T.Mesh(new T.PlaneGeometry(w, h).rotateY(Math.PI / 2),
        basic ? new T.MeshBasicMaterial({ map: map, toneMapped: false }) : new T.MeshStandardMaterial({ map: map, roughness: 0.5 }));
      m.position.set(x, y, z); inside.add(m); return m;
    }
    /* the cabinet: back, sides, top, the divider between rack and equipment */
    ibox(0.02, WH, ZB - ZR, -WW / 2 + 0.01, FL + WH / 2, (ZB + ZR) / 2, cabMat);
    var RACK = { z0: ZB - 0.035, z1: -0.53, y0: FL + 0.1, rows: 35, pitch: 0.0486, bw: 0.29, bd: 0.36, bh: 0.04 };
    ibox(XF + WW / 2, 0.03, ZB - ZR, (XF - WW / 2) / 2, CE - 0.015, (ZB + ZR) / 2, cabMat);
    [RACK.z0 + 0.01, RACK.z1 - 0.01, ZR + 0.015].forEach(function (z) { ibox(XF + WW / 2, WH, 0.02, (XF - WW / 2) / 2, FL + WH / 2, z, cabMat); });
    /* fans along the top of the rack */
    (function () {
      var c = cvs(512, 64), x = c.getContext('2d'); x.fillStyle = '#d9dcdc'; x.fillRect(0, 0, 512, 64);
      for (var i = 0; i < 8; i++) { var cx = 32 + i * 64; x.fillStyle = '#222'; x.beginPath(); x.arc(cx, 32, 26, 0, 6.283); x.fill(); x.strokeStyle = '#555'; x.lineWidth = 3; x.beginPath(); x.arc(cx, 32, 16, 0, 6.283); x.stroke(); }
      facePlane(RACK.z0 - RACK.z1, 0.08, XF + 0.002, CE - 0.08, (RACK.z0 + RACK.z1) / 2, tex(c));
    })();
    /* rack posts and the green index rail between the two columns */
    var colZ = [RACK.z0 - 0.02 - RACK.bw / 2, RACK.z1 + 0.02 + RACK.bw / 2];
    [RACK.z0 - 0.005, RACK.z1 + 0.005].forEach(function (z) { ibox(0.03, WH - 0.12, 0.012, XF - 0.02, FL + (WH - 0.12) / 2, z, steelLight); });
    (function () {
      var c = cvs(32, 512), x = c.getContext('2d'); x.fillStyle = '#eef0ee'; x.fillRect(0, 0, 32, 512);
      for (var i = 0; i < 36; i++) { x.fillStyle = i % 2 ? '#2e9e57' : '#1f7d43'; x.fillRect(6, i * 14.2 + 2, 20, 8); }
      var m = new T.Mesh(new T.BoxGeometry(0.03, RACK.rows * RACK.pitch, 0.035), [steelLight, steelLight, steelLight, steelLight, steelLight, steelLight]);
      m.material = [new T.MeshStandardMaterial({ map: tex(c), roughness: 0.5 }), steelLight, steelLight, steelLight, steelLight, steelLight];
      m.position.set(XF - 0.02, RACK.y0 + RACK.rows * RACK.pitch / 2, (colZ[0] + colZ[1]) / 2); inside.add(m);
    })();
    /* the shelf runners: one thin rail per row and column */
    (function () {
      var n = RACK.rows * 2, im = new T.InstancedMesh(new T.BoxGeometry(RACK.bd, 0.004, RACK.bw + 0.02), steelLight, n), m4 = new T.Matrix4();
      for (var i = 0; i < n; i++) { m4.makeTranslation(XF - 0.01 - RACK.bd / 2, RACK.y0 + Math.floor(i / 2) * RACK.pitch - 0.002, colZ[i % 2]); im.setMatrixAt(i, m4); }
      inside.add(im);
    })();
    /* the gantry that carries a pizza from the rack to the oven */
    ibox(0.04, 0.035, RACK.z0 - ZR - 0.1, XF + 0.03, FL + 0.62, (RACK.z0 + ZR) / 2 + 0.02, steelLight);
    ibox(0.08, 0.07, 0.12, XF + 0.04, FL + 0.62, -0.15, MAT.dark);

    /* the equipment side, top to bottom */
    /* a strip light inside the rack, so the trays read */
    var rackLight = new T.PointLight(0xf4f8ff, 0.7, 1.6, 1.5); rackLight.position.set(XF - 0.05, FL + 1.2, (RACK.z0 + RACK.z1) / 2); inside.add(rackLight);
    var EQ = { z0: RACK.z1 - 0.03, z1: ZR + 0.04 }; EQ.w = EQ.z0 - EQ.z1; EQ.c = (EQ.z0 + EQ.z1) / 2;
    (function () {                                                         /* electrical panel */
      var c = cvs(512, 320), x = c.getContext('2d'); x.fillStyle = '#c9ccce'; x.fillRect(0, 0, 512, 320);
      x.fillStyle = '#ecefee'; x.fillRect(20, 20, 472, 280);
      for (var r = 0; r < 3; r++) for (var i = 0; i < 14; i++) {
        x.fillStyle = (i % 5 === 3) ? '#2f6fd0' : '#f4f4f4'; x.fillRect(34 + i * 32, 40 + r * 90, 24, 56);
        x.fillStyle = '#555'; x.fillRect(40 + i * 32, 52 + r * 90, 12, 16);
        x.fillStyle = i % 4 === 0 ? '#c0392b' : '#333'; x.fillRect(34 + i * 32, 100 + r * 90, 24, 4);
      }
      ibox(0.2, 0.42, EQ.w, XF - 0.1, CE - 0.27, EQ.c, steelLight);
      facePlane(EQ.w - 0.04, 0.38, XF + 0.002, CE - 0.27, EQ.c, tex(c));
    })();
    var SVC = cvs(640, 400), svcTex = tex(SVC);                             /* the service screen: live stock */
    ibox(0.03, 0.34, EQ.w - 0.02, XF + 0.01, FL + 1.25, EQ.c, MAT.dark);
    facePlane(EQ.w - 0.06, 0.3, XF + 0.027, FL + 1.25, EQ.c, svcTex, true);
    (function () {                                                         /* the oven */
      var c = cvs(512, 256), x = c.getContext('2d');
      var gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#d7dadc'); gr.addColorStop(1, '#a9aeb2'); x.fillStyle = gr; x.fillRect(0, 0, 512, 256);
      x.fillStyle = '#1b1b1d'; x.fillRect(40, 50, 432, 150);
      var gl = x.createRadialGradient(256, 170, 10, 256, 170, 220); gl.addColorStop(0, 'rgba(255,120,30,.85)'); gl.addColorStop(1, 'rgba(255,90,20,0)');
      x.fillStyle = gl; x.fillRect(40, 50, 432, 150);
      x.fillStyle = '#2b2b2b'; x.fillRect(40, 214, 432, 14);
      ibox(0.5, 0.36, EQ.w, XF - 0.25, FL + 0.82, EQ.c, steelLight);
      facePlane(EQ.w - 0.02, 0.34, XF + 0.002, FL + 0.82, EQ.c, tex(c));
    })();
    (function () {                                                         /* computer and power */
      var c = cvs(512, 320), x = c.getContext('2d'); x.fillStyle = '#26282b'; x.fillRect(0, 0, 512, 320);
      x.fillStyle = '#8fb7ff'; x.fillRect(110, 40, 330, 34); x.fillStyle = '#e02525'; x.beginPath(); x.arc(70, 57, 14, 0, 6.283); x.fill();
      x.fillStyle = '#3a3d41'; x.fillRect(30, 120, 452, 70); x.fillStyle = '#111'; [140, 300].forEach(function (cx) { x.beginPath(); x.arc(cx, 255, 44, 0, 6.283); x.fill(); });
      ibox(0.45, 0.44, EQ.w, XF - 0.225, FL + 0.27, EQ.c, MAT.dark);
      facePlane(EQ.w - 0.04, 0.4, XF + 0.002, FL + 0.27, EQ.c, tex(c));
    })();

    /* ---- the stock: one box per rack slot (instanced), with its pizza's colour on the front label */
    var TYPE_COLOR = { cheese: '#f2c45a', veggie: '#3c9a3a', pepperoni: '#c0392b', meat: '#7a3b1e', bbq: '#e07a26', supreme: '#5b3fa8' };
    function typeColor(t) { return TYPE_COLOR[t] || '#9aa3af'; }
    var cardboard = new T.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.85 });
    var NSLOT = RACK.rows * 2;
    var slotBox = new T.InstancedMesh(new T.BoxGeometry(RACK.bd, RACK.bh, RACK.bw), cardboard, NSLOT);
    var slotLabel = new T.InstancedMesh(new T.PlaneGeometry(0.16, 0.022).rotateY(Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), NSLOT);
    slotBox.castShadow = true; inside.add(slotBox); inside.add(slotLabel);
    for (var ci = 0; ci < NSLOT; ci++) slotLabel.setColorAt(ci, new T.Color(1, 1, 1));   /* so the label shader is built with colours */
    function slotPos(i) { return new T.Vector3(XF - 0.012 - RACK.bd / 2, RACK.y0 + Math.floor(i / 2) * RACK.pitch + RACK.bh / 2, colZ[i % 2]); }
    var shown = new Array(NSLOT).fill(null), reserved = {}, flights = [];
    var _m = new T.Matrix4(), _c = new T.Color(), ZERO = new T.Matrix4().makeScale(0, 0, 0);
    function paintSlot(i) {
      var t = reserved[i] ? null : shown[i];
      if (!t) { slotBox.setMatrixAt(i, ZERO); slotLabel.setMatrixAt(i, ZERO); }
      else {
        var p = slotPos(i); _m.makeTranslation(p.x, p.y, p.z); slotBox.setMatrixAt(i, _m);
        _m.makeTranslation(p.x + RACK.bd / 2 + 0.001, p.y, p.z); slotLabel.setMatrixAt(i, _m);
        slotLabel.setColorAt(i, _c.set(t.expired ? '#8a8f94' : typeColor(t.type)));
      }
    }
    function paintSlots() {
      for (var i = 0; i < NSLOT; i++) paintSlot(i);
      slotBox.instanceMatrix.needsUpdate = true; slotLabel.instanceMatrix.needsUpdate = true;
      if (slotLabel.instanceColor) slotLabel.instanceColor.needsUpdate = true;
      drawService(); dirty = true;
    }

    /* ---- the delivery cart: two shelves, a stack of boxes for each pizza on the menu */
    var CART = { x0: 0.06, x1: WW / 2 - 0.04, z: ZR + 0.24, tiers: [FL + 0.28, FL + 0.78] };
    (function () {
      var w = CART.x1 - CART.x0, cx = (CART.x0 + CART.x1) / 2;
      CART.tiers.forEach(function (y) { ibox(w, 0.025, 0.42, cx, y - 0.0125, CART.z, MAT.steel); });
      [[CART.x0 + 0.02, -1], [CART.x1 - 0.02, -1], [CART.x0 + 0.02, 1], [CART.x1 - 0.02, 1]].forEach(function (p) {
        ibox(0.02, CART.tiers[1] - FL + 0.06, 0.02, p[0], FL + (CART.tiers[1] - FL + 0.06) / 2, CART.z + p[1] * 0.2, MAT.steel);
      });
      ibox(w, 0.02, 0.02, cx, CART.tiers[1] + 0.05, CART.z + 0.2, MAT.steel);       /* handle */
    })();
    var stacks = [], pickables = [];
    var CB = { w: 0.24, d: 0.3, h: 0.045, n: 3 };                         /* cart boxes: w along x, d along z */
    for (var si = 0; si < 6; si++) {
      var grp = new T.Group(), col = si % 3, tier = Math.floor(si / 3);
      var sx = CART.x0 + 0.04 + CB.w / 2 + col * ((CART.x1 - CART.x0 - 0.08 - CB.w) / 2);
      grp.position.set(sx, CART.tiers[tier], CART.z); inside.add(grp);
      var lc = cvs(256, 64), lt = tex(lc);
      var labelMat = new T.MeshBasicMaterial({ map: lt, toneMapped: false });
      for (var b = 0; b < CB.n; b++) {
        var bm = new T.Mesh(new T.BoxGeometry(CB.w, CB.h, CB.d), [cardboard, cardboard, cardboard, cardboard, labelMat, cardboard]);
        bm.position.y = CB.h / 2 + b * (CB.h + 0.002); bm.castShadow = true; grp.add(bm); pickables.push(bm);
        bm.userData.stack = si;
      }
      stacks.push({ group: grp, canvas: lc, tex: lt, type: null });
    }
    function drawStacks() {
      var items = state.menu.filter(function (m) { return m.enabled !== false; }).slice(0, 6);
      stacks.forEach(function (st, i) {
        var it = items[i]; st.type = it ? it.id : null; st.group.visible = !!it;
        if (!it) return;
        var x = st.canvas.getContext('2d'), w = st.canvas.width, h = st.canvas.height;
        x.fillStyle = '#d8b98a'; x.fillRect(0, 0, w, h);
        x.fillStyle = typeColor(it.id); x.fillRect(0, 0, w, h * 0.3);
        x.fillStyle = '#1b1b1b'; x.textAlign = 'center'; x.textBaseline = 'middle';
        fitText(x, it.name.toUpperCase(), w * 0.92, h * 0.5, 800); x.fillText(it.name.toUpperCase(), w / 2, h * 0.66);
        st.tex.needsUpdate = true;
      });
    }
    function drawService() {
      var x = SVC.getContext('2d'), w = SVC.width, h = SVC.height;
      x.fillStyle = '#f4f5f4'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#c4161c'; x.fillRect(0, 0, w, h * 0.13);
      x.fillStyle = '#fff'; x.font = font(h * 0.07, 700); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('SERVICE  ·  STOCK', w * 0.04, h * 0.065);
      var counts = {}, total = 0, exp = 0;
      shown.forEach(function (s) { if (s) { total++; if (s.expired) exp++; else counts[s.type] = (counts[s.type] || 0) + 1; } });
      x.textAlign = 'right'; x.fillText(total + ' / ' + NSLOT, w * 0.96, h * 0.065);
      var items = state.menu.filter(function (m) { return m.enabled !== false; }), rowH = (h * 0.74) / Math.max(items.length + (exp ? 1 : 0), 1);
      items.concat(exp ? [{ id: '_exp', name: 'Expired' }] : []).forEach(function (it, i) {
        var y = h * 0.18 + i * rowH + rowH / 2, n = it.id === '_exp' ? exp : (counts[it.id] || 0);
        x.fillStyle = '#222'; x.textAlign = 'left'; x.font = font(rowH * 0.42, 600); x.fillText(it.name, w * 0.04, y);
        x.fillStyle = '#e3e5e4'; x.fillRect(w * 0.36, y - rowH * 0.22, w * 0.5, rowH * 0.44);
        x.fillStyle = it.id === '_exp' ? '#8a8f94' : typeColor(it.id); x.fillRect(w * 0.36, y - rowH * 0.22, w * 0.5 * Math.min(1, n / 20), rowH * 0.44);
        x.fillStyle = '#222'; x.textAlign = 'right'; x.fillText(String(n), w * 0.96, y);
      });
      x.fillStyle = '#2e9e57'; x.textAlign = 'left'; x.font = font(h * 0.05, 600); x.fillText('● Oven 425°F ready', w * 0.04, h * 0.95);
      svcTex.needsUpdate = true;
    }

    /* ---- loading a box: what happens is up to the page (the game charges for it);
       without a handler the kiosk keeps its own demo stock */
    var pickHandler = null, toast = opts.onToast || function () {};
    function demoPick(type) {
      var i = shown.findIndex(function (s, k) { return !s && !reserved[k]; });
      if (i < 0) return { slot: -1, msg: 'The rack is full.' };
      var it = state.menu.find(function (m) { return m.id === type; });
      return { slot: i, msg: 'Loaded a ' + (it ? it.name : 'pizza') + '.' };
    }
    function pickStack(si) {
      var st = stacks[si]; if (!st || !st.type) return;
      var r = (pickHandler || demoPick)(st.type) || {};
      if (r.msg) toast(r.msg, r.slot < 0);
      if (r.slot == null || r.slot < 0) return;
      var from = new T.Vector3(); st.group.children[CB.n - 1].getWorldPosition(from); g.worldToLocal(from);
      var fly = new T.Mesh(new T.BoxGeometry(CB.w, CB.h, CB.d), cardboard); fly.position.copy(from); g.add(fly);
      reserved[r.slot] = true; paintSlot(r.slot); slotBox.instanceMatrix.needsUpdate = true; slotLabel.instanceMatrix.needsUpdate = true;
      flights.push({ mesh: fly, from: from, to: slotPos(r.slot), t: 0, slot: r.slot, type: st.type });
      if (!pickHandler) shown[r.slot] = { type: st.type };
    }
    function stepFlights(dt) {
      for (var i = flights.length - 1; i >= 0; i--) {
        var f = flights[i]; f.t = Math.min(1, f.t + dt / (reduce ? 0.01 : 0.55));
        var e = f.t < .5 ? 2 * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 2) / 2;
        f.mesh.position.lerpVectors(f.from, f.to, e); f.mesh.position.y += Math.sin(e * Math.PI) * 0.25;
        f.mesh.rotation.y = e * Math.PI / 2;
        if (f.t >= 1) {
          g.remove(f.mesh); f.mesh.geometry.dispose(); delete reserved[f.slot];
          if (!shown[f.slot]) shown[f.slot] = { type: f.type };
          paintSlot(f.slot); slotBox.instanceMatrix.needsUpdate = true; slotLabel.instanceMatrix.needsUpdate = true;
          if (slotLabel.instanceColor) slotLabel.instanceColor.needsUpdate = true;
          drawService(); flights.splice(i, 1);
        }
        dirty = true;
      }
    }
    /* demo stock on first load: 40 boxes, mixed */
    (function () { var ids = ['pepperoni', 'cheese', 'pepperoni', 'meat', 'supreme', 'veggie', 'bbq', 'cheese'];
      for (var i = 0; i < 40; i++) shown[i] = { type: ids[i % ids.length] }; })();

    /* ---- the menu board on the left inside wall, the wrap on the right one */
    var MB = { w: 0.66, h: 0.98, y: 1.28, z: ZB + K.A * 0.52 };
    var MC = cvs(660, 980), menuTex = tex(MC);
    var menu = new T.Mesh(new T.BoxGeometry(0.02, MB.h, MB.w), [new T.MeshStandardMaterial({ map: menuTex, roughness: 0.35 }), MAT.dark, MAT.dark, MAT.dark, MAT.dark, MAT.dark]);
    menu.position.set(-W / 2 + Tk + 0.012, MB.y, MB.z); menu.castShadow = true; g.add(menu);
    var RW = { w: K.A - 0.12, h: 1.55 };
    var RC = cvs(560, Math.round(560 * RW.h / RW.w)), wrapTex = tex(RC);
    var wrap = new T.Mesh(new T.PlaneGeometry(RW.w, RW.h).rotateY(-Math.PI / 2).translate(W / 2 - Tk - 0.003, FL + 0.12 + RW.h / 2, ZB + K.A / 2), decalMat(wrapTex));
    wrap.receiveShadow = true; g.add(wrap);

    /* ---- the fascia print: logo and brand name across the roof front */
    var FW = W + 2 * O - 0.06, FH = TOP - BODY - 0.08;
    var FC = cvs(1400, Math.round(1400 * FH / FW)), fasciaTex = tex(FC);
    var fascia = new T.Mesh(new T.PlaneGeometry(FW, FH).translate(0, (BODY + TOP) / 2, D / 2 + O + 0.002), decalMat(fasciaTex));
    g.add(fascia);
    /* and the same on the two roof sides, smaller */
    var SFC = cvs(1400, Math.round(1400 * FH / (D * 0.8))), sideFasciaTex = tex(SFC);
    [-1, 1].forEach(function (s) {
      var m = new T.Mesh(new T.PlaneGeometry(D * 0.8, FH).rotateY(s * Math.PI / 2).translate(s * (W / 2 + O + 0.002), (BODY + TOP) / 2, 0.1), decalMat(sideFasciaTex));
      g.add(m);
    });

    /* ---- where it meets the ground: a soft contact shadow (the light that can't get under a heavy box) */
    (function () {
      var S = 256, c = cvs(S, S), x = c.getContext('2d'), pad = 0.45, fw = W + 2 * pad, fd = D + 2 * pad;
      var bx = pad / fw * S, bz = pad / fd * S;
      for (var i = 0; i < 18; i++) {
        var k = i / 17; x.fillStyle = 'rgba(0,0,0,' + (0.07 * (1 - k * 0.6)) + ')';
        x.fillRect(bx * k, bz * k, S - 2 * bx * k, S - 2 * bz * k);
      }
      var sh = new T.Mesh(new T.PlaneGeometry(fw, fd).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, toneMapped: false }));
      sh.position.y = 0.006; sh.renderOrder = 1; g.add(sh);
      if (!campus) {                                                 /* no campus: a plain dark floor */
        var ground = new T.Mesh(new T.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x24272a, roughness: 0.95 }));
        ground.receiveShadow = true; g.add(ground);
      }
    })();

    /* ------------------------------------------------------------ prints */
    var state = {
      primary: '#c00022', accent: '#f1f4f1', finish: 'gloss', brand: 'Your Pizzeria',
      logo: null, logoScale: 1, logoX: 0, logoY: 0, menu: opts.menu || [], slicePrice: opts.slicePrice
    };
    function drawLogo(x, cx, cy, maxW, maxH) {
      var L = state.logo; if (!L) return false;
      var s = Math.min(maxW / L.width, maxH / L.height), w = L.width * s, h = L.height * s;
      x.drawImage(L, cx - w / 2, cy - h / 2, w, h); return true;
    }
    /* a stand-in mark when no logo is uploaded: a pizza slice in a circle */
    function drawMark(x, cx, cy, R, col, bg) {
      x.save(); x.fillStyle = bg; x.beginPath(); x.arc(cx, cy, R, 0, 6.283); x.fill();
      x.fillStyle = col; x.beginPath(); x.moveTo(cx - R * .5, cy - R * .38); x.quadraticCurveTo(cx, cy - R * .62, cx + R * .5, cy - R * .38);
      x.lineTo(cx, cy + R * .58); x.closePath(); x.fill();
      x.fillStyle = bg; [[-.15, -.2], [.16, -.12], [0, .15]].forEach(function (p) { x.beginPath(); x.arc(cx + p[0] * R, cy + p[1] * R, R * .09, 0, 6.283); x.fill(); });
      x.restore();
    }
    function drawFascia() {
      var x = FC.getContext('2d'), w = FC.width, h = FC.height, ink = inkOn(state.primary, state.accent);
      x.clearRect(0, 0, w, h);
      var lh = h * 0.78 * Math.min(state.logoScale, 1.25), gap = h * 0.18;
      x.textBaseline = 'middle';
      var px = fitText(x, state.brand, w * 0.62, h * 0.5, 800), tw = x.measureText(state.brand).width;
      var lw = state.logo ? Math.min(lh * state.logo.width / state.logo.height, w * 0.3) : lh;
      var total = lw + gap + tw, x0 = (w - total) / 2;
      if (!drawLogo(x, x0 + lw / 2, h / 2, lw, lh)) drawMark(x, x0 + lw / 2, h / 2, lh / 2, state.primary, ink);
      x.fillStyle = ink; x.textAlign = 'left'; x.font = font(px, 800);
      x.fillText(state.brand, x0 + lw + gap, h / 2 + px * 0.04);
      fasciaTex.needsUpdate = true;
      /* the roof sides: brand name only */
      var s = SFC.getContext('2d'); s.clearRect(0, 0, SFC.width, SFC.height);
      var p2 = fitText(s, state.brand, SFC.width * 0.8, SFC.height * 0.46, 800);
      s.fillStyle = ink; s.textAlign = 'center'; s.textBaseline = 'middle'; s.fillText(state.brand, SFC.width / 2, SFC.height / 2);
      sideFasciaTex.needsUpdate = true;
    }
    function drawBack() {
      var x = BC.getContext('2d'), w = BC.width, h = BC.height;
      var R = function (u0, v0, u1, v1) { return [u0 * w, (1 - v1) * h, (u1 - u0) * w, (v1 - v0) * h]; };
      var fillR = function (col, r) { x.fillStyle = col; x.fillRect(r[0], r[1], r[2], r[3]); };
      fillR(state.primary, [0, 0, w, h]);
      /* panel seams */
      x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2;
      [0.60, 0.535, 0.035].forEach(function (u) { x.beginPath(); x.moveTo(u * w, 0); x.lineTo(u * w, h); x.stroke(); });
      /* the header panel and the screen's surround: the brand colour, a tone deeper, trimmed in the accent */
      var paper = shade(state.primary, 0.14), surround = shade(state.primary, 0.26);
      fillR(paper, R(0.04, 0.78, 0.53, 0.95));
      fillR(surround, R(0.07, 0.45, 0.50, 0.78));
      fillR(state.accent, R(0.04, 0.442, 0.53, 0.452));
      fillR(state.accent, R(0.04, 0.775, 0.53, 0.782));
      var hr = R(0.04, 0.78, 0.53, 0.95), ink = inkOn(paper, state.accent);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      var px = fitText(x, 'Order Now!', hr[2] * 0.62, hr[3] * 0.34, 800);
      x.fillStyle = ink; x.fillText('Order Now!', hr[0] + hr[2] * 0.56, hr[1] + hr[3] * 0.66);
      if (!drawLogo(x, hr[0] + hr[2] * 0.5, hr[1] + hr[3] * 0.28, hr[2] * 0.3, hr[3] * 0.34)) drawMark(x, hr[0] + hr[2] * 0.5, hr[1] + hr[3] * 0.28, hr[3] * 0.15, paper, ink);
      /* a small "pick up here" sign by the slot, and the sanitizer's backing */
      var sr = R(0.10, 0.40, 0.30, 0.43); x.fillStyle = inkOn(state.primary); x.font = font(sr[3] * 0.7, 600);
      x.fillText('PICK UP HERE ↑', sr[0] + sr[2] / 2, sr[1] + sr[3] / 2);
      backTex.needsUpdate = true;
    }
    function drawPanel() {
      var x = PC.getContext('2d'), w = PC.width, h = PC.height, ink = inkOn(state.primary, state.accent);
      x.clearRect(0, 0, w, h);
      var base = Math.min(w, h) * 0.5 * state.logoScale;
      var cx = w / 2 + state.logoX * (w - base) / 2, cy = h * 0.44 - state.logoY * (h * 0.7 - base) / 2;
      if (!drawLogo(x, cx, cy, base * 1.4, base)) drawMark(x, cx, cy, base / 2, state.primary, ink);
      x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle';
      var handle = '@' + state.brand.toLowerCase().replace(/[^a-z0-9]+/g, '');
      fitText(x, handle, w * 0.8, h * 0.075, 600); x.fillText(handle, w / 2, h * 0.9);
      panelTex.needsUpdate = true;
    }
    function drawDoor() {
      var x = DC.getContext('2d'), w = DC.width, h = DC.height, paper = shade(state.primary, 0.07), ink = inkOn(paper, state.accent);
      doorEdge.color.set(shade(state.primary, 0.25));
      x.fillStyle = paper; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(0, 0, w, 6); x.fillRect(0, h - 6, w, 6);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = ink;
      fitText(x, state.brand, w * 0.8, w * 0.1, 800); x.fillText(state.brand, w / 2, h * 0.17);
      x.font = font(w * 0.105, 800); x.fillText('Tap Screen', w / 2, h * 0.33);
      x.save(); x.translate(w * 0.62, h * 0.4); x.strokeStyle = ink; x.lineWidth = w * 0.035; x.lineCap = 'round';
      x.beginPath(); x.moveTo(-w * 0.2, w * 0.06); x.quadraticCurveTo(-w * 0.18, -w * 0.08, w * 0.05, -w * 0.08); x.stroke();
      x.beginPath(); x.moveTo(-w * 0.01, -w * 0.15); x.lineTo(w * 0.07, -w * 0.08); x.lineTo(-w * 0.01, -w * 0.01); x.stroke(); x.restore();
      x.font = font(w * 0.105, 800); x.fillText('Get Pizza', w / 2, h * 0.47);
      x.font = font(w * 0.04, 500); x.fillText('(Yes, from this machine!)', w / 2, h * 0.51);
      if (!drawLogo(x, w / 2, h * 0.68, w * 0.5, h * 0.12)) drawMark(x, w / 2, h * 0.68, w * 0.14, paper, ink);
      x.font = font(w * 0.045, 600); x.fillStyle = ink; x.globalAlpha = 0.6; x.fillText('STAFF ONLY', w / 2, h * 0.9); x.globalAlpha = 1;
      doorTex.needsUpdate = true;
    }
    function drawMenu() {
      var x = MC.getContext('2d'), w = MC.width, h = MC.height, head = h * 0.16, ink = inkOn(state.primary, state.accent);
      x.fillStyle = '#121416'; x.fillRect(0, 0, w, h);
      x.fillStyle = state.primary; x.fillRect(0, 0, w, head);
      x.textBaseline = 'middle';
      var lw = 0;
      if (state.logo) { lw = head * 0.7 * state.logo.width / state.logo.height; lw = Math.min(lw, w * 0.3); drawLogo(x, w * 0.06 + lw / 2, head / 2, lw, head * 0.7); }
      x.fillStyle = ink; x.textAlign = state.logo ? 'left' : 'center';
      fitText(x, state.brand, w * (state.logo ? 0.84 : 0.9) - lw, head * 0.42, 800);
      x.fillText(state.brand, state.logo ? w * 0.06 + lw + w * 0.04 : w / 2, head / 2);
      x.textAlign = 'left'; x.fillStyle = '#f1f4f1'; x.font = font(h * 0.032, 600);
      x.fillText('WHOLE PIZZAS', w * 0.07, head + h * 0.05);
      var items = state.menu.filter(function (m) { return m.enabled !== false; }), row = (h * 0.62) / Math.max(items.length, 1);
      items.forEach(function (it, i) {
        var y = head + h * 0.1 + i * row + row / 2;
        drawPizza(x, w * 0.12, y, row * 0.36, it.id, 0);
        x.fillStyle = '#ffffff'; x.textAlign = 'left'; x.font = font(row * 0.36, 700); x.fillText(it.name, w * 0.22, y);
        x.fillStyle = state.accent === '#0b0f13' ? '#f2c45a' : (contrast(state.accent, '#121416') >= 3 ? state.accent : '#f2c45a');
        x.textAlign = 'right'; x.fillText('$' + it.price.toFixed(2), w * 0.93, y);
        x.strokeStyle = 'rgba(255,255,255,.1)'; x.lineWidth = 1; x.beginPath(); x.moveTo(w * 0.07, y + row / 2); x.lineTo(w * 0.93, y + row / 2); x.stroke();
      });
      var y2 = head + h * 0.1 + items.length * row + h * 0.05;
      if (state.slicePrice) {
        x.fillStyle = '#ffffff'; x.textAlign = 'left'; x.font = font(h * 0.032, 700); x.fillText('Slices', w * 0.07, y2);
        x.textAlign = 'right'; x.fillText('$' + state.slicePrice.toFixed(2), w * 0.93, y2);
      }
      x.fillStyle = 'rgba(255,255,255,.55)'; x.textAlign = 'center'; x.font = font(h * 0.022, 500);
      x.fillText('Prices before tax  ·  Open 24/7', w / 2, h * 0.95);
      menuTex.needsUpdate = true;
    }
    function drawWrap() {
      var x = RC.getContext('2d'), w = RC.width, h = RC.height, ink = inkOn(state.primary, state.accent);
      x.clearRect(0, 0, w, h);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = ink;
      x.font = font(w * 0.3, 900); x.fillText('24/7', w / 2, h * 0.14);
      x.font = font(w * 0.085, 700); x.fillText('HOT PIZZA', w / 2, h * 0.27); x.fillText('IN MINUTES', w / 2, h * 0.32);
      if (!drawLogo(x, w / 2, h * 0.55, w * 0.6, h * 0.2)) drawMark(x, w / 2, h * 0.55, w * 0.2, state.primary, ink);
      x.strokeStyle = ink; x.globalAlpha = 0.5; x.lineWidth = 3; x.beginPath(); x.moveTo(w * 0.2, h * 0.72); x.lineTo(w * 0.8, h * 0.72); x.stroke(); x.globalAlpha = 1;
      fitText(x, state.brand, w * 0.8, w * 0.08, 600); x.fillText(state.brand, w / 2, h * 0.8);
      wrapTex.needsUpdate = true;
    }
    /* the screen: brand bar, a pizza turning, its name and price, an order button */
    var screenT = 0, screenLast = -1;
    function drawScreen(t) {
      var x = SC.getContext('2d'), w = SC.width, h = SC.height, items = state.menu.filter(function (m) { return m.enabled !== false; }); if (!items.length) items = [{ id: 'cheese', name: 'Cheese', price: 12.5 }];
      t = Math.max(0, t);
      var LAP = 4, i = Math.floor(t / LAP) % items.length, f = (t % LAP) / LAP, a = Math.min(1, t < LAP ? 1 : f / .12, (1 - f) / .12);
      var bg = x.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#1d0b0c'); bg.addColorStop(1, '#0c0506');
      x.fillStyle = bg; x.fillRect(0, 0, w, h);
      var bar = h * 0.15; x.fillStyle = state.primary; x.fillRect(0, 0, w, bar);
      x.fillStyle = inkOn(state.primary, state.accent); x.textAlign = 'center'; x.textBaseline = 'middle';
      fitText(x, state.brand, w * 0.8, bar * 0.5, 800); x.fillText(state.brand, w / 2, bar / 2);
      x.globalAlpha = a;
      drawPizza(x, w * 0.3, bar + (h - bar) * 0.5, (h - bar) * 0.36, items[i].id, t * 0.35);
      x.fillStyle = '#fff'; x.textAlign = 'left'; fitText(x, items[i].name, w * 0.4, h * 0.09, 800); x.fillText(items[i].name, w * 0.56, h * 0.44);
      x.fillStyle = '#f2c45a'; x.font = font(h * 0.075, 700); x.fillText('$' + items[i].price.toFixed(2), w * 0.56, h * 0.57);
      x.globalAlpha = 1;
      x.fillStyle = state.accent; x.fillRect(w * 0.56, h * 0.7, w * 0.34, h * 0.13);
      x.fillStyle = inkOn(state.accent); x.textAlign = 'center'; x.font = font(h * 0.055, 800); x.fillText('TAP TO ORDER', w * 0.73, h * 0.765);
      scrTex.needsUpdate = true;
    }
    function redrawPrints() { drawFascia(); drawBack(); drawPanel(); drawDoor(); drawMenu(); drawWrap(); drawScreen(screenT); drawStacks(); drawService(); dirty = true; }

    function applyMaterials() {
      applyFinish(MAT.primary, state.finish, state.primary, false);
      applyFinish(MAT.accent, state.finish, state.accent, true);
      var r = { gloss: 0.25, matte: 0.85, brushed: 0.45, carbon: 0.35, wood: 0.6 }[state.finish] || 0.5;
      backMat.roughness = r; backMat.clearcoat = state.finish === 'gloss' ? 0.8 : 0;
      backMat.metalness = state.finish === 'brushed' ? 0.35 : 0;
      dirty = true;
    }

    /* ------------------------------------------------------------ camera: orbit by drag, zoom by wheel/pinch */
    var TARGET = new T.Vector3(0, 1.45, 0.1);
    var HOME = { th: -0.3, ph: 1.42 };                              /* front three-quarter: the machine face and a side */
    var view = { th: HOME.th, ph: HOME.ph, r: 7, tx: TARGET.clone() };   /* current */
    var goal = { th: HOME.th, ph: HOME.ph, r: 7, tx: TARGET.clone() };   /* where it's easing to */
    var limits = { rMin: 2.4, rMax: 12 };
    var lastInput = performance.now(), dirty = true, doorOpen = false, doorA = 0;
    function fitRadius() {
      var asp = camera.aspect, fov = 32 * Math.PI / 180,   /* the outside lens, whatever the camera is using now */ fovH = 2 * Math.atan(Math.tan(fov / 2) * asp);
      return 2.05 / Math.sin(Math.min(fov, fovH) / 2) * (asp < 1 ? 0.92 : 0.8);   /* portrait: room for the controls over the roof */
    }
    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      var fr = fitRadius(); limits.rMax = fr * 1.6;
      if (!doorOpen) { goal.r = fr; if (!resize.done) { view.r = fr; resize.done = true; } }
      dirty = true;
    }
    /* inside the machine room: the camera stands just in from the door and
       looks around (drag), the zoom changes its field of view, a tap loads a box */
    var IN_POS = new T.Vector3(WW / 2 - 0.22, 1.34, 0.08);   /* just in from the door */
    var IN_HOME = { yaw: -1.95, pitch: -0.18, fov: 74 };
    var look = { yaw: IN_HOME.yaw, pitch: IN_HOME.pitch, fov: IN_HOME.fov };
    var lookGoal = { yaw: IN_HOME.yaw, pitch: IN_HOME.pitch, fov: IN_HOME.fov };
    var inB = 0, inGoal = 0;                                     /* 0 outside … 1 inside */
    var ray = new T.Raycaster(), ndc = new T.Vector2();
    function hitStack(e) {
      var r = canvas.getBoundingClientRect();
      ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      var h = ray.intersectObjects(pickables, false).filter(function (x) { return x.object.parent.visible; })[0];
      return h ? h.object.userData.stack : -1;
    }

    var ptrs = new Map(), pinch0 = 0, r0 = 0, f0 = 0, down = null, hoverT = 0;
    canvas.addEventListener('pointerdown', function (e) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not capturable: carry on */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      down = ptrs.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 } : null;
      if (ptrs.size === 2) { var p = Array.from(ptrs.values()); pinch0 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); r0 = goal.r; f0 = lookGoal.fov; }
      lastInput = performance.now(); canvas.classList.add('grabbing');
    });
    canvas.addEventListener('pointermove', function (e) {
      var p = ptrs.get(e.pointerId);
      if (!p) {                                                  /* mouse hover: show a hand over the boxes */
        if (inGoal && e.pointerType === 'mouse' && performance.now() - hoverT > 60) { hoverT = performance.now(); canvas.style.cursor = hitStack(e) >= 0 ? 'pointer' : ''; }
        return;
      }
      var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (down) down.moved += Math.abs(dx) + Math.abs(dy);
      if (ptrs.size === 1) {
        if (inGoal) {
          lookGoal.yaw = Math.max(-3.5, Math.min(-0.5, lookGoal.yaw + dx * 0.005));
          lookGoal.pitch = Math.max(-1.0, Math.min(0.8, lookGoal.pitch + dy * 0.004));
        } else { goal.th -= dx * 0.008; goal.ph = Math.max(0.45, Math.min(1.55, goal.ph - dy * 0.006)); }
      } else if (ptrs.size === 2 && pinch0) {
        var q = Array.from(ptrs.values()), d = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y);
        if (inGoal) lookGoal.fov = Math.max(42, Math.min(85, f0 * pinch0 / d));
        else goal.r = Math.max(limits.rMin, Math.min(limits.rMax, r0 * pinch0 / d));
      }
      lastInput = performance.now(); dirty = true;
    });
    function up(e) {
      var tap = down && e.type === 'pointerup' && ptrs.size === 1 && down.moved < 8 && performance.now() - down.t < 700;
      ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; if (!ptrs.size) canvas.classList.remove('grabbing');
      if (tap && inB > 0.9) { var si = hitStack(e); if (si >= 0) pickStack(si); }
      down = null;
    }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (inGoal) lookGoal.fov = Math.max(42, Math.min(85, lookGoal.fov * Math.exp(e.deltaY * 0.0008)));
      else goal.r = Math.max(limits.rMin, Math.min(limits.rMax, goal.r * Math.exp(e.deltaY * 0.0012)));
      lastInput = performance.now(); dirty = true;
    }, { passive: false });

    function zoomBy(f) {
      if (inGoal) lookGoal.fov = Math.max(42, Math.min(85, lookGoal.fov * f));
      else goal.r = Math.max(limits.rMin, Math.min(limits.rMax, goal.r * f));
      lastInput = performance.now(); dirty = true;
    }
    function frontish(a) { return view.th + ((a - ((view.th % 6.283) + 6.283) % 6.283 + 9.425) % 6.283) - 3.1416; }
    function resetView() {
      if (doorOpen) { lookGoal.yaw = IN_HOME.yaw; lookGoal.pitch = IN_HOME.pitch; lookGoal.fov = IN_HOME.fov; }
      else { goal.th = frontish(HOME.th); goal.ph = HOME.ph; goal.r = fitRadius(); goal.tx.copy(TARGET); }
      lastInput = performance.now(); dirty = true;
    }
    /* open: swing the door and step inside; close: step out, then shut it */
    function setDoor(open) {
      doorOpen = !!open; inGoal = doorOpen ? 1 : 0;
      if (doorOpen) {
        roomLight.intensity = 1.0;
        goal.th = frontish(0.3); goal.ph = 1.42; goal.r = fitRadius() * 0.8; goal.tx.copy(TARGET);   /* outside view to leave from */
        lookGoal.yaw = IN_HOME.yaw; lookGoal.pitch = IN_HOME.pitch; lookGoal.fov = IN_HOME.fov;
      } else {
        goal.tx.copy(TARGET); goal.r = fitRadius(); goal.ph = HOME.ph;
      }
      lastInput = performance.now(); dirty = true;
      return doorOpen;
    }

    /* ------------------------------------------------------------ day and night (0 day … 1 night), for the game */
    var night = 0;
    /* n: 0 day … 1 night; over: 0 clear … 1 heavy cloud (rain, storms) */
    var envMats = null;
    function setNight(n, over) {
      night = Math.max(0, Math.min(1, n)); over = Math.max(0, Math.min(1, over || 0));
      var sun = (1 - night) * (1 - 0.75 * over);
      hemi.intensity = 0.12 + 0.5 * (1 - night) * (1 - 0.2 * over);
      hemi.color.setHSL(0.6, 0.5 - 0.3 * over, 0.85 - 0.45 * night);
      key.intensity = 1.45 * sun; fill.intensity = 0.06 + 0.16 * (1 - night);
      key.color.setHSL(0.08, 0.35 + 0.35 * night, 0.9 - 0.15 * night);
      alcove.intensity = 0.55 + 1.1 * night;
      renderer.toneMappingExposure = 1.0 - 0.12 * night;
      if (!envMats) { envMats = []; scene.traverse(function (o) { if (o.isMesh) [].concat(o.material).forEach(function (m) { if (m.isMeshStandardMaterial && envMats.indexOf(m) < 0) envMats.push(m); }); }); }
      envMats.forEach(function (m) { m.envMapIntensity = 1 - 0.85 * night - 0.3 * over; });
      if (campus) campus.setNight(night, over);
      dirty = true;
    }

    /* ------------------------------------------------------------ loop */
    var visible = true, raf = 0, prev = performance.now();
    var _out = new T.Vector3(), _lookIn = new T.Vector3(), _look = new T.Vector3(), VIA = new T.Vector3(0.52, 1.3, 0.95);
    function placeCamera() {
      var sp = Math.sin(view.ph);
      _out.set(view.tx.x + view.r * sp * Math.sin(view.th), view.tx.y + view.r * Math.cos(view.ph), view.tx.z + view.r * sp * Math.cos(view.th));
      if (_out.y < 0.15) _out.y = 0.15;
      var e = inB * inB * (3 - 2 * inB);
      if (e < 1e-4) { camera.position.copy(_out); camera.fov = 32; camera.updateProjectionMatrix(); camera.lookAt(view.tx); return; }
      /* the walk in: a curve from outside, through the alcove and the doorway, to the spot inside */
      var u = 1 - e;
      camera.position.set(u * u * _out.x + 2 * u * e * VIA.x + e * e * IN_POS.x,
                          u * u * _out.y + 2 * u * e * VIA.y + e * e * IN_POS.y,
                          u * u * _out.z + 2 * u * e * VIA.z + e * e * IN_POS.z);
      var cp = Math.cos(look.pitch);
      _lookIn.set(IN_POS.x + Math.sin(look.yaw) * cp, IN_POS.y + Math.sin(look.pitch), IN_POS.z + Math.cos(look.yaw) * cp);
      _look.copy(view.tx).lerp(_lookIn, Math.min(1, e * 1.4));
      camera.fov = 32 + (look.fov - 32) * e; camera.updateProjectionMatrix();
      camera.lookAt(_look);
    }
    function frame(now) {
      raf = 0; if (!visible || document.hidden) return;
      var dt = Math.max(0, Math.min(0.05, (now - prev) / 1000)); prev = Math.max(prev, now);   /* rAF's stamp can be older than the kick */
      var k = reduce ? 1 : 1 - Math.exp(-dt * 7);
      view.th += (goal.th - view.th) * k; view.ph += (goal.ph - view.ph) * k; view.r += (goal.r - view.r) * k;
      view.tx.lerp(goal.tx, k);
      look.yaw += (lookGoal.yaw - look.yaw) * k; look.pitch += (lookGoal.pitch - look.pitch) * k; look.fov += (lookGoal.fov - look.fov) * k;
      /* the door opens before you walk in, and shuts after you're out */
      var wantOpen = doorOpen || inB > 0.3;
      var dA = (wantOpen ? -1.5 : 0) - doorA;
      if (Math.abs(dA) > 1e-4) { doorA += dA * (reduce ? 1 : 1 - Math.exp(-dt * 4)); doorPivot.rotation.y = doorA; dirty = true; }
      var bGoal = inGoal && doorA < -0.7 ? 1 : (inGoal ? inB : 0);
      if (Math.abs(bGoal - inB) > 1e-4) { inB += (bGoal - inB) * (reduce ? 1 : 1 - Math.exp(-dt * 2.6)); if (Math.abs(bGoal - inB) < 1e-3) inB = bGoal; dirty = true; }
      roomLight.intensity = wantOpen || inB > 0 ? 1.0 : 0;
      var moving = Math.abs(goal.th - view.th) + Math.abs(goal.ph - view.ph) + Math.abs(goal.r - view.r) + view.tx.distanceTo(goal.tx) +
                   Math.abs(lookGoal.yaw - look.yaw) + Math.abs(lookGoal.pitch - look.pitch) + Math.abs(lookGoal.fov - look.fov) > 1e-4;
      if (flights.length) stepFlights(dt);
      screenT += dt;
      if (!reduce && screenT - screenLast > 0.1) { screenLast = screenT; drawScreen(screenT); dirty = true; }
      if (moving || dirty) { placeCamera(); renderer.render(scene, camera); dirty = false; }
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && visible && !document.hidden) { prev = performance.now(); raf = requestAnimationFrame(frame); } }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }).observe(canvas);
    }
    document.addEventListener('visibilitychange', kick);
    var ro = 'ResizeObserver' in window ? new ResizeObserver(function () { resize(); kick(); }) : null;
    if (ro) ro.observe(canvas); else window.addEventListener('resize', resize);

    /* ------------------------------------------------------------ public */
    function setDesign(d) {
      var printsChanged = false, matsChanged = false;
      ['primary', 'accent'].forEach(function (k) { if (d[k] && d[k] !== state[k]) { state[k] = d[k]; printsChanged = matsChanged = true; } });
      if (d.finish && d.finish !== state.finish) { state.finish = d.finish; matsChanged = true; }
      ['brand', 'logoScale', 'logoX', 'logoY', 'menu', 'slicePrice'].forEach(function (k) { if (k in d && d[k] !== state[k]) { state[k] = d[k]; printsChanged = true; } });
      if ('logo' in d && d.logo !== state.logo) { state.logo = d.logo; printsChanged = true; }
      if (matsChanged) applyMaterials();
      if (printsChanged) redrawPrints();
      kick();
    }
    /* a still for the save: the kiosk from its home angle, door shut
       (current: true keeps today's camera and door instead) */
    function snapshot(width, o) {
      width = width || 900; o = o || {};
      var keep = { w: canvas.width, h: canvas.height, pos: camera.position.clone(), asp: camera.aspect, door: doorPivot.rotation.y };
      var h = Math.round(width * 0.75);
      renderer.setSize(width, h, false); camera.aspect = width / h; camera.updateProjectionMatrix();
      if (!o.current) {
        doorPivot.rotation.y = 0; camera.fov = 32; camera.updateProjectionMatrix();
        var r = 2.05 / Math.sin(32 * Math.PI / 360) * 1.0, sp = Math.sin(HOME.ph);
        camera.position.set(TARGET.x + r * sp * Math.sin(HOME.th), TARGET.y + r * Math.cos(HOME.ph), TARGET.z + r * sp * Math.cos(HOME.th));
        camera.lookAt(TARGET);
      }
      renderer.setClearColor(0x0b0f13, 1);
      renderer.render(scene, camera);
      var url = canvas.toDataURL('image/png');
      renderer.setClearColor(0x000000, 0);
      doorPivot.rotation.y = keep.door;
      resize(); placeCamera(); dirty = true; kick();
      return url;
    }

    applyMaterials(); redrawPrints(); paintSlots(); resize(); setNight(0); kick();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { redrawPrints(); kick(); });

    return {
      setDesign: setDesign, setDoor: setDoor, isDoorOpen: function () { return doorOpen; },
      isInside: function () { return inB > 0.9; },
      /* the machine's stock. slots: one entry per rack slot, null or { type, expired } */
      setSlots: function (slots) {
        for (var i = 0; i < NSLOT; i++) { var v = slots[i]; shown[i] = v ? { type: v.type, expired: !!v.expired } : null; }
        paintSlots(); kick();
      },
      slotCount: NSLOT,
      /* fn(type) -> { slot, msg }: decides what a tapped box does (the game charges for it) */
      setPickHandler: function (fn) { pickHandler = fn; },
      typeColor: typeColor,
      resetView: resetView, zoomBy: zoomBy, snapshot: snapshot, setNight: setNight,
      /* jump to where the camera and door are heading (tests, reduced motion) */
      settle: function () {
        view.th = goal.th; view.ph = goal.ph; view.r = goal.r; view.tx.copy(goal.tx);
        look.yaw = lookGoal.yaw; look.pitch = lookGoal.pitch; look.fov = lookGoal.fov;
        inB = inGoal; doorA = doorOpen ? -1.5 : 0; doorPivot.rotation.y = doorA;
        roomLight.intensity = doorOpen ? 1.0 : 0;
        placeCamera(); dirty = true;
      },
      renderer: renderer, scene: scene, camera: camera
    };
  }

  window.PFX_SIM_Kiosk = { create: create, drawPizza: drawPizza, inkOn: inkOn };
})();
