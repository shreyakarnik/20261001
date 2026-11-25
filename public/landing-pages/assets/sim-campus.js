/* =====================================================================
   PFX Kiosk Simulator: the college campus around the kiosk
   ---------------------------------------------------------------------
   The kiosk stands on a paved plaza in a campus quad, in the same spirit
   as the homepage: a cream, columned University hall across the lawn,
   red-brick wings either side, paths, trees, lamp posts and benches, all
   under a sky that runs from day to night (windows and lamps light up).

   Everything is generated here: no image files. Kept light enough for
   phones: simple boxes, instanced trees, one shadow-casting light.

   PFX_SIM_Campus.build(THREE, scene, renderer) -> { setNight(n, overcast), sunDir, envMap, materials }
   ===================================================================== */
(function () {
  'use strict';

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function cvs(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function build(T, scene, renderer) {
    var rnd = mulberry32(2026);
    var root = new T.Group(); root.name = 'campus'; scene.add(root);
    var lit = [];                                   /* materials whose windows / globes glow at night */
    function tex(c, rx, ry, srgb) {
      var t = new T.CanvasTexture(c); t.anisotropy = 8;
      t.encoding = srgb === false ? T.LinearEncoding : T.sRGBEncoding;
      if (rx) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry || rx); }
      return t;
    }
    function jitter(hex, amt) {
      var v = parseInt(hex.slice(1), 16), r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255, k = 1 + (rnd() - 0.5) * amt;
      return 'rgb(' + Math.min(255, r * k | 0) + ',' + Math.min(255, g * k | 0) + ',' + Math.min(255, b * k | 0) + ')';
    }

    /* ------------------------------------------------------------ sky */
    var SUN = new T.Vector3(-0.42, 0.62, 0.66).normalize();
    var skyU = {
      uNight: { value: 0 }, uOver: { value: 0 }, uSun: { value: SUN },
      uDayTop: { value: new T.Color('#5f93c9') }, uDayHor: { value: new T.Color('#cfe0ea') },
      uNightTop: { value: new T.Color('#050a17') }, uNightHor: { value: new T.Color('#1b2740') },
      uOverTop: { value: new T.Color('#8c96a0') }, uOverHor: { value: new T.Color('#c3c8cc') }
    };
    var sky = new T.Mesh(new T.SphereGeometry(450, 32, 16), new T.ShaderMaterial({
      uniforms: skyU, side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform float uNight, uOver; uniform vec3 uSun, uDayTop, uDayHor, uNightTop, uNightHor, uOverTop, uOverHor; varying vec3 vD;',
        'float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }',
        'void main(){',
        '  float y = max(vD.y, 0.0), t = pow(y, 0.55);',
        '  vec3 day = mix(mix(uDayHor, uDayTop, t), mix(uOverHor, uOverTop, t), uOver);',
        '  vec3 night = mix(uNightHor, uNightTop, t);',
        '  vec3 c = mix(day, night, uNight);',
        /* the sun: a soft glow by day, warmer and larger near dusk */
        '  float s = max(dot(vD, uSun), 0.0);',
        '  c += vec3(1.0, 0.86, 0.62) * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.18) * (1.0 - uNight) * (1.0 - 0.8 * uOver);',
        /* a little warmth along the horizon at dusk */
        '  c += vec3(0.45, 0.22, 0.08) * exp(-y * 9.0) * uNight * (1.0 - uNight) * 2.2;',
        /* stars */
        '  vec3 q = floor(vD * 260.0); float st = step(0.9985, h(q)) * smoothstep(0.08, 0.4, y);',
        '  c += vec3(st) * uNight * (1.0 - uOver) * 0.9;',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'].join('\n')
    }));
    sky.renderOrder = -1; sky.frustumCulled = false; root.add(sky);
    scene.fog = new T.Fog(0xcfe0ea, 40, 230);

    /* ------------------------------------------------------------ ground: lawn, plaza, paths */
    var grassTex = (function () {
      var S = 512, c = cvs(S, S), x = c.getContext('2d'); x.fillStyle = '#4f7a35'; x.fillRect(0, 0, S, S);
      for (var i = 0; i < 9000; i++) {
        var g = 90 + rnd() * 60 | 0; x.fillStyle = 'rgba(' + (40 + rnd() * 50 | 0) + ',' + g + ',' + (30 + rnd() * 25 | 0) + ',' + (.25 + rnd() * .5) + ')';
        x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 2 + rnd() * 4);
      }
      for (i = 0; i < 40; i++) {                                  /* soft patches so the tiling doesn't show */
        var gr = x.createRadialGradient(0, 0, 0, 0, 0, 60), px = rnd() * S, py = rnd() * S;
        gr.addColorStop(0, rnd() < .5 ? 'rgba(110,140,60,.25)' : 'rgba(40,70,30,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        x.save(); x.translate(px, py); x.fillStyle = gr; x.fillRect(-60, -60, 120, 120); x.restore();
      }
      return tex(c, 60, 60);
    })();
    var lawn = new T.Mesh(new T.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: grassTex, roughness: 1, color: 0xd8e8c8 }));
    lawn.position.y = -0.02; lawn.receiveShadow = true; root.add(lawn);

    function paverTex(size, base) {                                /* square pavers with joints and a little staining */
      var S = 512, c = cvs(S, S), x = c.getContext('2d'), n = 8, s = S / n;
      for (var a = 0; a < n; a++) for (var b = 0; b < n; b++) {
        x.fillStyle = jitter(base, 0.09); x.fillRect(a * s, b * s, s, s);
        for (var k = 0; k < 40; k++) { x.fillStyle = 'rgba(0,0,0,' + (rnd() * .05) + ')'; x.fillRect(a * s + rnd() * s, b * s + rnd() * s, 2 + rnd() * 6, 2 + rnd() * 6); }
      }
      x.strokeStyle = 'rgba(60,58,52,.55)'; x.lineWidth = 3;
      for (var i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, S); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(S, i * s); x.stroke(); }
      return tex(c);
    }
    var paveMat = new T.MeshStandardMaterial({ map: paverTex(0.6, '#b3ab9c'), roughness: 0.95, color: 0xbdb7ab });
    function slab(x0, x1, z0, z1, y, mat) {                       /* a paved area, its texture tiling at 0.6 m pavers */
      var w = x1 - x0, d = z1 - z0, geo = new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
      var uv = geo.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4.8, uv.getY(i) * d / 4.8);
      var m = new T.Mesh(geo, mat); m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; root.add(m);
      return m;
    }
    paveMat.map.wrapS = paveMat.map.wrapT = T.RepeatWrapping;
    slab(-9, 9, -7, 9, 0.0, paveMat);                              /* the plaza the kiosk stands on */
    slab(-2.2, 2.2, -24, -7, 0.001, paveMat);                      /* to the hall's steps */
    slab(-26, -9, -1.6, 1.6, 0.001, paveMat); slab(9, 26, -1.6, 1.6, 0.001, paveMat);   /* across the quad */
    slab(-1.8, 1.8, 9, 40, 0.001, paveMat);                        /* out the front */
    /* a low kerb round the plaza */
    var stone = new T.MeshStandardMaterial({ color: 0xd9d1c0, roughness: 0.85 });
    [[-9, 9, -7.1, -6.9], [-9, 9, 8.9, 9.1]].forEach(function (k) {
      [[k[0], -2.2], [2.2, k[1]]].forEach(function (seg) {
        var b = new T.Mesh(new T.BoxGeometry(seg[1] - seg[0], 0.12, 0.2), stone); b.position.set((seg[0] + seg[1]) / 2, 0.06, (k[2] + k[3]) / 2);
        b.castShadow = b.receiveShadow = true; root.add(b);
      });
    });

    /* ------------------------------------------------------------ buildings */
    /* a facade drawn to the face's real size, with a matching "lit windows" map for night */
    function facade(wm, hm, o) {
      var ppm = Math.min(40, 2048 / Math.max(wm, hm)), W = Math.round(wm * ppm), H = Math.round(hm * ppm);
      var c = cvs(W, H), x = c.getContext('2d'), L = cvs(W, H), l = L.getContext('2d');
      l.fillStyle = '#000'; l.fillRect(0, 0, W, H);
      x.fillStyle = o.wall; x.fillRect(0, 0, W, H);
      if (o.brick) {
        var bh = 0.075 * ppm, bw = 0.24 * ppm;
        for (var r = 0; r * bh < H; r++) for (var q = -1; q * bw < W; q++) {
          x.fillStyle = jitter(o.wall, 0.18); x.fillRect(q * bw + (r % 2) * bw / 2, r * bh, bw - 1, bh - 1);
        }
      } else {
        for (var y = 0; y < H; y += 0.6 * ppm) { x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(0, y, W, 1); }
        for (var k = 0; k < W * H / 80; k++) { x.fillStyle = 'rgba(' + (rnd() < .5 ? '0,0,0' : '255,255,255') + ',' + rnd() * .05 + ')'; x.fillRect(rnd() * W, rnd() * H, 2, 2); }
      }
      x.fillStyle = o.trim; x.fillRect(0, 0, W, 0.5 * ppm);                   /* cornice band */
      x.fillStyle = o.base || 'rgba(0,0,0,.18)'; x.fillRect(0, H - 0.8 * ppm, W, 0.8 * ppm);   /* plinth */
      var floors = o.floors, fh = (hm - 1.6) / floors, bays = Math.max(1, Math.floor(wm / o.bay)), bw2 = wm / bays;
      for (var f = 0; f < floors; f++) for (var b = 0; b < bays; b++) {
        var cx = (b + 0.5) * bw2 * ppm, top = (0.6 + f * fh + fh * 0.18) * ppm, ww = Math.min(bw2 * 0.42, 1.4) * ppm, wh = fh * 0.58 * ppm;
        if (o.door && f === floors - 1 && b === Math.floor(bays / 2)) {          /* the ground floor's door */
          x.fillStyle = o.trim; x.fillRect(cx - ww * 0.75, H - 0.8 * ppm - fh * 0.82 * ppm, ww * 1.5, fh * 0.82 * ppm);
          x.fillStyle = '#3b2a20'; x.fillRect(cx - ww * 0.6, H - 0.8 * ppm - fh * 0.74 * ppm, ww * 1.2, fh * 0.74 * ppm);
          continue;
        }
        x.fillStyle = o.trim; x.fillRect(cx - ww / 2 - 0.08 * ppm, top - 0.08 * ppm, ww + 0.16 * ppm, wh + 0.2 * ppm);
        var g = x.createLinearGradient(0, top, 0, top + wh); g.addColorStop(0, '#9fb3c4'); g.addColorStop(1, '#3d4c5a');
        x.fillStyle = g; x.fillRect(cx - ww / 2, top, ww, wh);
        x.fillStyle = o.trim; x.fillRect(cx - 0.03 * ppm, top, 0.06 * ppm, wh); x.fillRect(cx - ww / 2, top + wh * 0.45, ww, 0.05 * ppm);
        if (rnd() < 0.5) { l.fillStyle = rnd() < .2 ? '#cfe0ff' : '#ffd39a'; l.fillRect(cx - ww / 2, top, ww, wh); }
      }
      return { map: tex(c), lit: tex(L) };
    }
    var roofMat = new T.MeshStandardMaterial({ color: 0x55585c, roughness: 0.95 });
    function building(o) {
      var front = facade(o.w, o.h, o), side = facade(o.d, o.h, Object.assign({}, o, { door: false }));
      function m(f) { var mm = new T.MeshStandardMaterial({ map: f.map, emissiveMap: f.lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9 }); lit.push(mm); return mm; }
      var fm = m(front), sm = m(side);
      var g = new T.Group(), body = new T.Mesh(new T.BoxGeometry(o.w, o.h, o.d), [sm, sm, roofMat, roofMat, fm, fm]);
      body.position.y = o.h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
      var cor = new T.Mesh(new T.BoxGeometry(o.w + 0.5, 0.45, o.d + 0.5), new T.MeshStandardMaterial({ color: o.trim, roughness: 0.8 }));
      cor.position.y = o.h + 0.1; cor.castShadow = true; g.add(cor);
      if (o.pitch) {                                                   /* a slate roof */
        var sh = new T.Shape(); sh.moveTo(-o.d / 2 - 0.3, 0); sh.lineTo(0, o.pitch); sh.lineTo(o.d / 2 + 0.3, 0); sh.closePath();
        var rg = new T.ExtrudeGeometry(sh, { depth: o.w + 0.4, bevelEnabled: false }).translate(0, 0, -(o.w + 0.4) / 2).rotateY(Math.PI / 2);
        var rf = new T.Mesh(rg, new T.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.85 })); rf.position.y = o.h + 0.3; rf.castShadow = true; g.add(rf);
      }
      g.position.set(o.x, 0, o.z); g.rotation.y = o.ry || 0; root.add(g);
      return g;
    }

    /* the University hall across the quad (cream stone, a columned portico, a pediment) */
    var CREAM = '#e8dfcb', CREAM_TRIM = '#f4eee0';
    (function () {
      var z = -30, hallH = 11;
      building({ w: 46, h: hallH, d: 14, x: 0, z: z, wall: CREAM, trim: CREAM_TRIM, floors: 3, bay: 3.6, door: false, base: 'rgba(120,110,90,.25)' });
      var stoneM = new T.MeshStandardMaterial({ color: 0xece4d2, roughness: 0.8 });
      var P = { w: 17, d: 4.5, z: z + 7 + 2.25 };
      for (var s = 0; s < 4; s++) {                                    /* the steps */
        var st = new T.Mesh(new T.BoxGeometry(P.w + 2 - s * 0.6, 0.3, P.d + 2.4 - s * 0.6), stoneM);
        st.position.set(0, 0.15 + s * 0.3, P.z + 0.6 - s * 0.3); st.castShadow = st.receiveShadow = true; root.add(st);
      }
      var colGeo = new T.CylinderGeometry(0.42, 0.5, 8.4, 20), base = 1.2;
      for (var i = 0; i < 6; i++) {
        var c = new T.Mesh(colGeo, stoneM); c.position.set(-P.w / 2 + 1.3 + i * (P.w - 2.6) / 5, base + 4.2, P.z + 1.4);
        c.castShadow = true; c.receiveShadow = true; root.add(c);
      }
      var ent = (function () {                                         /* the frieze, lettered */
        var cw = 1024, ch = 96, c = cvs(cw, ch), x = c.getContext('2d'); x.fillStyle = CREAM_TRIM; x.fillRect(0, 0, cw, ch);
        x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, ch - 8, cw, 8); x.fillRect(0, 0, cw, 6);
        x.fillStyle = '#6f6656'; x.font = '600 46px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText('U N I V E R S I T Y', cw / 2, ch / 2 + 2);
        return tex(c);
      })();
      var e = new T.Mesh(new T.BoxGeometry(P.w + 0.6, 1.3, P.d + 0.4), [stoneM, stoneM, stoneM, stoneM, new T.MeshStandardMaterial({ map: ent, roughness: 0.8 }), stoneM]);
      e.position.set(0, base + 8.4 + 0.65, P.z); e.castShadow = true; root.add(e);
      var ped = new T.Shape(); ped.moveTo(-P.w / 2 - 0.5, 0); ped.lineTo(0, 3.2); ped.lineTo(P.w / 2 + 0.5, 0); ped.closePath();
      var pg = new T.ExtrudeGeometry(ped, { depth: P.d + 0.4, bevelEnabled: false }).translate(0, 0, -(P.d + 0.4) / 2);
      var pm = new T.Mesh(pg, stoneM); pm.position.set(0, base + 8.4 + 1.3, P.z); pm.castShadow = true; root.add(pm);
      var dm = new T.Mesh(new T.CircleGeometry(0.7, 32), new T.MeshStandardMaterial({ color: 0xd8cfba, roughness: 0.8 }));
      dm.position.set(0, base + 8.4 + 2.5, P.z + P.d / 2 + 0.21); root.add(dm);
      /* the portico's back wall and its doors */
      var door = new T.Mesh(new T.PlaneGeometry(2.4, 4.2), new T.MeshStandardMaterial({ color: 0x4a3627, roughness: 0.7 }));
      door.position.set(0, base + 2.1, z + 7.02); root.add(door);
    })();
    /* red-brick wings, facing into the quad, and one more behind the camera's usual side */
    var BRICK = '#9a4a36', BRICK_TRIM = '#efe8da';
    building({ w: 26, h: 10, d: 12, x: -30, z: -4, ry: Math.PI / 2, wall: BRICK, trim: BRICK_TRIM, brick: true, floors: 3, bay: 3.2, door: true, pitch: 3.4 });
    building({ w: 26, h: 10, d: 12, x: 30, z: -4, ry: -Math.PI / 2, wall: BRICK, trim: BRICK_TRIM, brick: true, floors: 3, bay: 3.2, door: true, pitch: 3.4 });
    building({ w: 30, h: 9, d: 12, x: 0, z: 44, ry: Math.PI, wall: '#a65a40', trim: BRICK_TRIM, brick: true, floors: 2, bay: 3.4, door: true, pitch: 3 });
    building({ w: 18, h: 13, d: 14, x: -30, z: 32, ry: Math.PI * 0.75, wall: CREAM, trim: CREAM_TRIM, floors: 4, bay: 3.4, door: true });
    building({ w: 20, h: 8, d: 12, x: 32, z: 30, ry: -Math.PI * 0.72, wall: BRICK, trim: BRICK_TRIM, brick: true, floors: 2, bay: 3.2, door: true, pitch: 3 });
    /* a clock tower on the west wing */
    (function () {
      var t = new T.Group(), brick = new T.MeshStandardMaterial({ color: 0x934634, roughness: 0.9 }), cr = new T.MeshStandardMaterial({ color: 0xefe8da, roughness: 0.8 });
      var shaft = new T.Mesh(new T.BoxGeometry(4, 9, 4), brick); shaft.position.y = 4.5; shaft.castShadow = true; t.add(shaft);
      var c = cvs(256, 256), x = c.getContext('2d'); x.fillStyle = '#efe8da'; x.beginPath(); x.arc(128, 128, 120, 0, 6.283); x.fill();
      x.strokeStyle = '#2b2b2b'; x.lineWidth = 6; x.stroke(); for (var i = 0; i < 12; i++) { var a = i / 12 * 6.283; x.fillStyle = '#2b2b2b'; x.fillRect(128 + Math.cos(a) * 96 - 4, 128 + Math.sin(a) * 96 - 4, 8, 8); }
      x.lineWidth = 8; x.beginPath(); x.moveTo(128, 128); x.lineTo(128, 62); x.moveTo(128, 128); x.lineTo(172, 140); x.stroke();
      var face = new T.MeshStandardMaterial({ map: tex(c), transparent: true, roughness: 0.6 });
      [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach(function (r) { var f = new T.Mesh(new T.PlaneGeometry(2.6, 2.6), face); f.position.set(Math.sin(r) * 2.02, 7, Math.cos(r) * 2.02); f.rotation.y = r; t.add(f); });
      var cap = new T.Mesh(new T.BoxGeometry(4.6, 0.5, 4.6), cr); cap.position.y = 9.2; t.add(cap);
      var sp = new T.Mesh(new T.ConeGeometry(3.1, 5, 4).rotateY(Math.PI / 4), new T.MeshStandardMaterial({ color: 0x4f6f63, roughness: 0.7, metalness: 0.2 }));
      sp.position.y = 11.9; sp.castShadow = true; t.add(sp);
      t.position.set(-30, 13.4, -4); root.add(t);
    })();

    /* ------------------------------------------------------------ trees */
    var leafMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    var barkMat = new T.MeshStandardMaterial({ color: 0x5a4532, roughness: 1 });
    var blob = new T.SphereGeometry(1, 14, 10);
    (function () { var p = blob.attributes.position, v = new T.Vector3();                /* lumpy, not perfect spheres */
      for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); var k = 1 + 0.16 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 - v.y * 1.9); p.setXYZ(i, v.x * k, v.y * k * 0.85, v.z * k); }
      blob.computeVertexNormals(); })();
    var deciduous = [], conifers = [];
    function far(x, z) { return Math.hypot(x, z) > 16; }               /* clear of where the camera orbits */
    [[-6, -12], [6, -12], [-6, -19], [6, -19], [-15, 13], [15, 13], [-16, -12], [16, -12], [-19, 4], [19, -6], [-12, 22], [12, 22], [22, 16], [-22, -18], [22, -20], [7, 30], [-7, 30]]
      .forEach(function (p) { if (far(p[0], p[1]) || Math.abs(p[0]) > 5) deciduous.push(p); });
    for (var i = 0; i < 90; i++) {                                     /* a belt of conifers beyond the buildings */
      var a = rnd() * 6.283, r = 62 + rnd() * 40; conifers.push([Math.cos(a) * r, Math.sin(a) * r, 0.8 + rnd() * 0.7]);
    }
    (function () {
      var per = 4, leaves = new T.InstancedMesh(blob, leafMat, deciduous.length * per), trunks = new T.InstancedMesh(new T.CylinderGeometry(0.16, 0.26, 1, 8).translate(0, 0.5, 0), barkMat, deciduous.length);
      var m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), col = new T.Color(), k = 0;
      deciduous.forEach(function (t, n) {
        var hgt = 3 + rnd() * 1.6, sc = 1.6 + rnd() * 0.9;
        m.compose(p.set(t[0], 0, t[1]), q.identity(), s.set(1, hgt + 0.8, 1)); trunks.setMatrixAt(n, m);
        for (var j = 0; j < per; j++) {
          var a = j / per * 6.283 + rnd(), d = j === 0 ? 0 : sc * 0.55, r = sc * (j === 0 ? 1.15 : 0.8 + rnd() * 0.25);
          m.compose(p.set(t[0] + Math.cos(a) * d, hgt + sc * 0.5 + (j === 0 ? sc * 0.35 : rnd() * sc * 0.4), t[1] + Math.sin(a) * d), q.setFromAxisAngle(s.set(0, 1, 0), rnd() * 6), s.set(r, r, r));
          leaves.setMatrixAt(k, m); leaves.setColorAt(k, col.setHSL(0.24 + rnd() * 0.06, 0.42 + rnd() * 0.15, 0.24 + rnd() * 0.1)); k++;
        }
      });
      leaves.castShadow = trunks.castShadow = true; leaves.receiveShadow = true; root.add(leaves); root.add(trunks);
      var cone = new T.ConeGeometry(1, 1, 9).translate(0, 0.5, 0), cm = new T.InstancedMesh(cone, leafMat, conifers.length * 2);
      conifers.forEach(function (c, n) {
        var h = 9 * c[2];
        m.compose(p.set(c[0], 0.6, c[1]), q.identity(), s.set(h * 0.32, h, h * 0.32)); cm.setMatrixAt(n * 2, m);
        m.compose(p.set(c[0], h * 0.45, c[1]), q.identity(), s.set(h * 0.24, h * 0.7, h * 0.24)); cm.setMatrixAt(n * 2 + 1, m);
        col.setHSL(0.36 + rnd() * 0.05, 0.3, 0.17 + rnd() * 0.06); cm.setColorAt(n * 2, col); cm.setColorAt(n * 2 + 1, col);
      });
      root.add(cm);
    })();

    /* ------------------------------------------------------------ lamp posts and benches */
    var postMat = new T.MeshStandardMaterial({ color: 0x1f2522, roughness: 0.55, metalness: 0.4 });
    var globeMat = new T.MeshStandardMaterial({ color: 0xf6f1e6, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.95 });
    var LAMPS = [[-8, -6], [8, -6], [-8, 8], [8, 8], [-3, -16], [3, -16], [-17, 2], [17, 2]];
    LAMPS.forEach(function (l) {
      var post = new T.Mesh(new T.CylinderGeometry(0.06, 0.09, 3.6, 10), postMat); post.position.set(l[0], 1.8, l[1]); post.castShadow = true; root.add(post);
      var cap = new T.Mesh(new T.CylinderGeometry(0.16, 0.12, 0.12, 12), postMat); cap.position.set(l[0], 3.62, l[1]); root.add(cap);
      var gl = new T.Mesh(new T.SphereGeometry(0.24, 16, 12), globeMat); gl.position.set(l[0], 3.92, l[1]); root.add(gl);
    });
    var plazaLights = [[-8, 8], [8, -6]].map(function (l) {         /* the two nearest lamps really light the plaza at night */
      var pl = new T.PointLight(0xffd9a0, 0, 14, 2); pl.position.set(l[0], 3.7, l[1]); root.add(pl); return pl;
    });
    var woodMat = new T.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.8 });
    [[-5.5, 6.5, 0], [5.5, 6.5, 0], [-6.5, -4.5, Math.PI / 2]].forEach(function (b) {
      var g = new T.Group();
      for (var s = 0; s < 3; s++) { var sl = new T.Mesh(new T.BoxGeometry(1.8, 0.04, 0.12), woodMat); sl.position.set(0, 0.45, -0.16 + s * 0.16); g.add(sl); }
      for (s = 0; s < 2; s++) { var bk = new T.Mesh(new T.BoxGeometry(1.8, 0.1, 0.04), woodMat); bk.position.set(0, 0.62 + s * 0.16, -0.27); bk.rotation.x = -0.15; g.add(bk); }
      [-0.8, 0.8].forEach(function (x) { var lg = new T.Mesh(new T.BoxGeometry(0.06, 0.45, 0.5), postMat); lg.position.set(x, 0.225, -0.05); g.add(lg); });
      g.traverse(function (o) { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      g.position.set(b[0], 0, b[1]); g.rotation.y = b[2]; root.add(g);
    });

    /* ------------------------------------------------------------ what shiny things reflect: this campus, roughly */
    var envMap = (function () {
      var W = 1024, H = 512, c = cvs(W, H), x = c.getContext('2d');
      var g = x.createLinearGradient(0, 0, 0, H / 2); g.addColorStop(0, '#5f93c9'); g.addColorStop(1, '#d6e4ec');
      x.fillStyle = g; x.fillRect(0, 0, W, H / 2);
      x.fillStyle = '#5c7a45'; x.fillRect(0, H / 2, W, H / 2);                                /* lawn */
      x.fillStyle = '#c9c2b4'; x.fillRect(0, H / 2 + 50, W, H / 2);                           /* paving close by */
      for (var i = 0; i < 40; i++) { x.fillStyle = rnd() < .5 ? '#2f4a2c' : '#3b5a33'; var tw = 20 + rnd() * 40; x.beginPath(); x.ellipse(rnd() * W, H / 2 - 18, tw, 26 + rnd() * 18, 0, 0, 6.283); x.fill(); }
      [[380, 260, '#e8dfcb'], [80, 150, '#9a4a36'], [700, 150, '#9a4a36'], [900, 110, '#a65a40']].forEach(function (b) {
        x.fillStyle = b[2]; x.fillRect(b[0], H / 2 - 60, b[1], 60);
      });
      var sg = x.createRadialGradient(330, 120, 2, 330, 120, 70); sg.addColorStop(0, 'rgba(255,248,230,1)'); sg.addColorStop(1, 'rgba(255,248,230,0)');
      x.fillStyle = sg; x.fillRect(240, 40, 180, 160);
      var t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.encoding = T.sRGBEncoding;
      var pm = new T.PMREMGenerator(renderer), env = pm.fromEquirectangular(t).texture; t.dispose(); pm.dispose();
      return env;
    })();

    /* ------------------------------------------------------------ day and night */
    var fogDay = new T.Color('#cfe0ea'), fogOver = new T.Color('#c3c8cc'), fogNight = new T.Color('#141c2c');
    function setNight(n, over) {
      over = over || 0;
      skyU.uNight.value = n; skyU.uOver.value = over;
      scene.fog.color.copy(fogDay).lerp(fogOver, over).lerp(fogNight, n);
      var glow = Math.max(0, (n - 0.35) / 0.65);
      lit.forEach(function (m) { m.emissiveIntensity = glow * 0.9; });
      globeMat.emissiveIntensity = glow * 2.2;
      plazaLights.forEach(function (l) { l.intensity = glow * 1.1; });
      lawn.material.color.setHSL(0.26, 0.25, 0.85 - 0.5 * n);
    }
    setNight(0, 0);

    return { setNight: setNight, sunDir: SUN, envMap: envMap, root: root };
  }

  window.PFX_SIM_Campus = { build: build };
})();
