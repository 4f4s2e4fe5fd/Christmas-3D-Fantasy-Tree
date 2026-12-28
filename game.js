/* ============================================================
   圣诞 3D 奇幻树 v2  ·  Christmas Tree 3D
   真 3D 自由视角 · 起伏雪原 · 丢雪球 · 局部积雪 · 灯光秀 · 圣诞老人 · 水晶球
   ============================================================ */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function rndi(a, b) { return Math.floor(rnd(a, b + 1)); }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  var UP = { x: 0, y: 1, z: 0 };

  /* ---------------- 主题（全部围绕圣诞） ---------------- */
  var THEMES = [
    { name: '圣诞夜', skyTop: 0x03050e, skyBot: 0x1a2c56, fog: 0x081026, ground: 0xdbe9fb, snowShade: 0x9fbde4,
      hemi: 0x9cc0ff, dir: 0xffe9c4, treeDark: 0x12481f, treeLight: 0x3da05d, treeSnow: 0xe8f7ef,
      orn: [0xff5252, 0xffd166, 0x5ad2ff, 0xff86d8, 0x9dff9d], star: 0xffe08a },
    { name: '极光', skyTop: 0x02100f, skyBot: 0x0f5f5a, fog: 0x06272a, ground: 0xe4fbfd, snowShade: 0x9edcd8,
      hemi: 0x8ff0e0, dir: 0xd8fff4, treeDark: 0x1c6a5b, treeLight: 0x45b796, treeSnow: 0xf0fffb,
      orn: [0x7fffd4, 0xa6f0ff, 0xfff2a0, 0xff9de0], star: 0xa8ffe8 },
    { name: '糖果', skyTop: 0x250a1c, skyBot: 0x821a45, fog: 0x310c24, ground: 0xffeaf4, snowShade: 0xe6b9cd,
      hemi: 0xffc0da, dir: 0xffe0ee, treeDark: 0x256b57, treeLight: 0x5ccaa3, treeSnow: 0xfff7fb,
      orn: [0xff8fbf, 0xfff2a8, 0xa8ffe0, 0xffffff], star: 0xffd0e6 },
    { name: '金色圣夜', skyTop: 0x1a0e02, skyBot: 0x74450b, fog: 0x241306, ground: 0xfff6e2, snowShade: 0xdcc09a,
      hemi: 0xffd9a0, dir: 0xffe6b0, treeDark: 0x5b3f0d, treeLight: 0xb8932f, treeSnow: 0xfffaea,
      orn: [0xffd166, 0xfff4c2, 0xff9f43, 0xfffaf0], star: 0xfff0b8 },
    { name: '冰晶', skyTop: 0x04122b, skyBot: 0x2e79b3, fog: 0x0a2a44, ground: 0xf2fdff, snowShade: 0xb2d6ef,
      hemi: 0xa8dcff, dir: 0xe8f7ff, treeDark: 0x22688d, treeLight: 0x5aa8cd, treeSnow: 0xfbffff,
      orn: [0x9fe6ff, 0xffffff, 0x6fb8ff, 0xd6b3ff], star: 0xd8f4ff }
  ];

  var GIFT_COLORS = [0xd62b3d, 0x1f8f5f, 0x2b5fd6, 0xb03ad6, 0xd68a1f, 0x1f9fa8, 0xe0567a];

  /* ---------------- 全局 ---------------- */
  var renderer, scene, camera, clock, dom;
  var skyMat, starA, starB, moonSprite, moonGlow, hemiLight, dirLight, rimLight, frontLight, treeLightP;
  var terrainMesh, terrainMat, driftGroup, pineGroup, pineMat, pineTrunkMat;
  var world, treeGroup, treePivot, giftLayer, santaLayer, santa, starHit;
  var snowGeo, snowMat, snowPos, snowSp, snowPh, snowPoints;
  var ornMesh, ornGlow, garlandBulbs, garlandMesh, garlandMesh2, lightsBalls;
  var foliage = [], snowLumps, branchMesh, branchSnow, starMesh, starGlow, starLight, starHalo;
  var crystalGroup = null, crystalGlass = null, backdropGlow = null;
  var bursts = [], meteors = [], rings = [], gifts = [], snowmen = [], balls = [];
  var tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

  var TREE = { baseY: 1.02, topY: 8.5, rBase: 2.82, rTop: 0.36, tiers: 16 };

  var S = {
    count: 0, firstGift: true, theme: 0, crystal: false,
    sound: true, snowBoost: 1, snowT: 0, t: 0, hits: 0, snowCover: 0,
    milestones: {}, santaCd: 0, nextSanta: 10,
    intro: 0, fpsAcc: 0, fpsN: 0, tuned: false
  };

  var themeNow = null, themeTarget = null;

  var orbit = { theta: 0.62, phi: 1.10, radius: 25, tTheta: 0.62, tPhi: 1.10, tRadius: 25,
    target: new THREE.Vector3(0, 4.0, 0), tTarget: new THREE.Vector3(0, 4.0, 0), idle: 0 };
  var tilt = { x: 0, z: 0, vx: 0, vz: 0 };

  /* ---------------- 设置 ---------------- */
  var SET = { quality: 'mid', fov: 50, sens: 1.0, bright: 1.0 };
  var QP = {
    low:  { pr: 1.0, shadow: 0,    snow: 620,  bloom: 0.0,  radial: 54, hs: 9 },
    mid:  { pr: 1.6, shadow: 1024, snow: 1050, bloom: 0.5,  radial: 62, hs: 11 },
    high: { pr: 2.0, shadow: 2048, snow: 1600, bloom: 1.0,  radial: 74, hs: 13 },
    ultra:{ pr: 2.3, shadow: 4096, snow: 2100, bloom: 1.35, radial: 88, hs: 16 }
  };
  function loadSettings() {
    try {
      var raw = localStorage.getItem('xmas3d.set');
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o.quality && QP[o.quality]) SET.quality = o.quality;
      if (typeof o.fov === 'number') SET.fov = clamp(o.fov, 40, 80);
      if (typeof o.sens === 'number') SET.sens = clamp(o.sens, 0.3, 2.2);
      if (typeof o.bright === 'number') SET.bright = clamp(o.bright, 0.6, 1.5);
    } catch (e) {}
  }
  function saveSettings() {
    try { localStorage.setItem('xmas3d.set', JSON.stringify(SET)); } catch (e) {}
  }
  function applySettings() {
    var q = QP[SET.quality] || QP.mid;
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pr));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      renderer.toneMappingExposure = 1.03 * SET.bright;
      renderer.shadowMap.enabled = q.shadow > 0;
    }
    if (dirLight) {
      dirLight.castShadow = q.shadow > 0;
      if (q.shadow > 0) {
        dirLight.shadow.mapSize.width = q.shadow;
        dirLight.shadow.mapSize.height = q.shadow;
        if (dirLight.shadow.map) { dirLight.shadow.map.dispose(); dirLight.shadow.map = null; }
      }
    }
    if (camera) { camera.fov = SET.fov; camera.updateProjectionMatrix(); }
    if (snowGeo) snowGeo.setDrawRange(0, Math.min(q.snow, snowPos.length / 3));
    setupPostSize();
  }

  /* ---------------- 音频 ---------------- */
  var actx = null;
  function AC() {
    if (!S.sound) return null;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, gain, delay, slideTo) {
    var ac = AC(); if (!ac) return;
    var t0 = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.16, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function sfxChime() { tone(1180, 0.45, 'sine', 0.09); tone(1760, 0.4, 'sine', 0.05, 0.02); }
  function sfxGift() {
    tone(660, 0.22, 'triangle', 0.11); tone(990, 0.3, 'triangle', 0.09, 0.07);
    tone(1320, 0.45, 'sine', 0.07, 0.15);
  }
  function sfxSanta() {
    [1046, 1318, 1568, 2093].forEach(function (f, i) { tone(f, 0.3, 'sine', 0.07, i * 0.06); });
    tone(523, 0.5, 'triangle', 0.05, 0.02);
  }
  function sfxMilestone() {
    [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.75, 'sine', 0.1, i * 0.11); });
    [261, 392].forEach(function (f, i) { tone(f, 1.2, 'triangle', 0.05, i * 0.05); });
  }
  function sfxBoom() { tone(120, 0.5, 'sawtooth', 0.06, 0, 40); tone(70, 0.7, 'sine', 0.07); }
  function sfxSnowHit() {
    if (playSfxFile('sfx_snowball.mp3', 0.95)) return;
    tone(210, 0.16, 'triangle', 0.1, 0, 90);
    tone(430, 0.09, 'sine', 0.05, 0.01);
  }
  var sfxFiles = {};
  function playSfxFile(src, vol) {
    if (!S.sound) return false;
    try {
      var a = sfxFiles[src];
      if (!a) { a = new Audio(src); a.preload = 'auto'; sfxFiles[src] = a; }
      try { a.currentTime = 0; } catch (e) {}
      a.volume = vol === undefined ? 0.95 : vol;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      return true;
    } catch (e) { return false; }
  }
  function sfxSnowSoft() { tone(300, 0.12, 'sine', 0.05, 0, 140); }

  /* ---------------- 背景音乐（开场.mp3） ---------------- */
  var bgmAudio = null, bgmDuck = 1, bgmWant = false;
  function bgmStart() {
    bgmWant = true;
    if (!S.sound) return;
    try {
      if (!bgmAudio) {
        bgmAudio = new Audio('sfx_intro.mp3');
        bgmAudio.loop = true;
        bgmAudio.preload = 'auto';
        bgmAudio.volume = 0.45 * bgmDuck;
      }
      if (bgmAudio.paused) {
        var p = bgmAudio.play();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }
  function bgmPause() { if (bgmAudio) { try { bgmAudio.pause(); } catch (e) {} } }
  function bgmVoice(v) {
    bgmDuck = v;
    if (bgmAudio) { try { bgmAudio.volume = 0.45 * bgmDuck; } catch (e) {} }
  }

  // 铃儿响叮当（完整 8 小节，约 10 秒）
  var NOTE = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00 };
  var JINGLE = [
    ['E4', .5], ['E4', .5], ['E4', 1],
    ['E4', .5], ['E4', .5], ['E4', 1],
    ['E4', .5], ['G4', .5], ['C4', .75], ['D4', .25], ['E4', 2],
    ['F4', .5], ['F4', .5], ['F4', .75], ['F4', .25],
    ['F4', .5], ['E4', .5], ['E4', .5], ['E4', .25], ['E4', .25],
    ['E4', .5], ['D4', .5], ['D4', .5], ['E4', .5], ['D4', 1], ['G4', 1],
    ['E4', .5], ['E4', .5], ['E4', 1],
    ['E4', .5], ['E4', .5], ['E4', 1],
    ['E4', .5], ['G4', .5], ['C4', .75], ['D4', .25], ['E4', 2],
    ['F4', .5], ['F4', .5], ['F4', .75], ['F4', .25],
    ['F4', .5], ['E4', .5], ['E4', .5], ['E4', .25], ['E4', .25],
    ['G4', .5], ['G4', .5], ['F4', .5], ['D4', .5], ['C4', 2]
  ];
  function playJingle() {
    bgmVoice(0.3);
    setTimeout(function () { bgmVoice(1); }, 10600);
    var beat = 0.19, t = 0;
    for (var i = 0; i < JINGLE.length; i++) {
      var f = NOTE[JINGLE[i][0]], d = JINGLE[i][1] * beat;
      tone(f, Math.max(0.16, d * 0.95), 'triangle', 0.075, t);
      tone(f * 2, Math.max(0.1, d * 0.5), 'sine', 0.024, t);
      t += d;
    }
    // 铃铛点缀
    for (var k = 0; k < 12; k++) tone(1568 + (k % 3) * 120, 0.3, 'sine', 0.02, 0.3 + k * 0.72);
    return t;
  }

  /* ---------------- 纹理 ---------------- */
  function radialTex(stops, size) {
    var s = size || 128, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    var tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  }
  var TEX_GLOW = radialTex([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,0.72)'],
    [0.45, 'rgba(255,255,255,0.2)'], [1, 'rgba(255,255,255,0)']], 128);
  var TEX_SOFT = radialTex([[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,0.8)'],
    [1, 'rgba(255,255,255,0)']], 64);

  /* 针叶镂空贴图：值噪声腐蚀出毛边，让锥体轮廓不再是光滑盘子 */
  function needleAlphaTex() {
    var s = 256, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(s, s);
    function grid(n) {
      var g = new Float32Array(n * n);
      for (var i = 0; i < n * n; i++) g[i] = Math.random();
      return g;
    }
    var g1 = grid(12), g2 = grid(28), g3 = grid(56);
    function sample(g, n, u, v) {
      var fx = u * n, fy = v * n;
      var x0 = Math.floor(fx) % n, y0 = Math.floor(fy) % n;
      var x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      var tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      var a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], d = g[y1 * n + x1];
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    }
    for (var y = 0; y < s; y++) {
      for (var x = 0; x < s; x++) {
        var u = x / s, v = y / s;
        var n1 = sample(g1, 12, u, v), n2 = sample(g2, 28, u, v), n3 = sample(g3, 56, u, v);
        var val = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
        // 竖向纤维：让空隙沿枝干方向拉长
        var fib = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 34 + n1 * 9);
        val = val * 0.78 + fib * 0.22;
        var k = smoothstep(0.25, 0.35, val) * 255;
        var o = (y * s + x) * 4;
        img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255; img.data[o + 3] = k;
      }
    }
    ctx.putImageData(img, 0, 0);
    var tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(1.7, 1.15);
    tx.anisotropy = 4;
    tx.needsUpdate = true;
    return tx;
  }
  var TEX_NEEDLE = needleAlphaTex();

  /* ---------------- 颜色工具 ---------------- */
  function col(v) { return new THREE.Color(v); }
  function snapTheme(i) {
    var t = THEMES[i];
    return {
      skyTop: col(t.skyTop), skyBot: col(t.skyBot), fog: col(t.fog), ground: col(t.ground), snowShade: col(t.snowShade),
      hemi: col(t.hemi), dir: col(t.dir),
      treeDark: col(t.treeDark), treeLight: col(t.treeLight), treeSnow: col(t.treeSnow),
      star: col(t.star), orn: t.orn.slice()
    };
  }
  function applyThemeColors() {
    skyMat.uniforms.topColor.value.copy(themeNow.skyTop);
    skyMat.uniforms.bottomColor.value.copy(themeNow.skyBot);
    scene.fog.color.copy(themeNow.fog);
    terrainMat.color.copy(themeNow.ground);
    hemiLight.color.copy(themeNow.hemi);
    dirLight.color.copy(themeNow.dir);
    rimLight.color.copy(themeNow.hemi);
    moonSprite.material.color.copy(themeNow.star);
    moonGlow.material.color.copy(themeNow.star);
    if (starMesh) {
      starMesh.material.color.copy(themeNow.star);
      starMesh.material.emissive.copy(themeNow.star);
      starHalo.material.color.copy(themeNow.star);
      starGlow.material.color.copy(themeNow.star);
      starLight.color.copy(themeNow.star);
    }
    if (terrainColorsDirty) { terrainColorsDirty = false; }
  }
  var terrainColorsDirty = false;

  function updateFoliageColors() {
    var g = S.snowCover;
    for (var i = 0; i < foliage.length; i++) {
      var f = foliage[i], geo = f.geo, mask = f.mask, ca = geo.attributes.color, arr = ca.array;
      for (var v = 0; v < f.n; v++) {
        var m = mask[v];
        var ef = clamp(m + g * (0.25 + 0.75 * m), 0, 1);
        var sh = f.shade || 1;
        var cr = lerp(themeNow.treeDark.r, themeNow.treeLight.r, f.baseTint[v]) * sh;
        var cg = lerp(themeNow.treeDark.g, themeNow.treeLight.g, f.baseTint[v]) * sh;
        var cb = lerp(themeNow.treeDark.b, themeNow.treeLight.b, f.baseTint[v]) * sh;
        arr[v * 3] = lerp(cr, themeNow.treeSnow.r, ef);
        arr[v * 3 + 1] = lerp(cg, themeNow.treeSnow.g, ef);
        arr[v * 3 + 2] = lerp(cb, themeNow.treeSnow.b, ef);
      }
      ca.needsUpdate = true;
    }
  }
  function recolorOrnaments() {
    if (!ornMesh) return;
    var pal = THEMES[S.theme].orn, c = new THREE.Color();
    for (var i = 0; i < ornMesh.count; i++) {
      c.set(pal[i % pal.length]);
      ornMesh.setColorAt(i, c);
    }
    if (ornMesh.instanceColor) ornMesh.instanceColor.needsUpdate = true;
    if (ornGlow) {
      var arr = ornGlow.geometry.attributes.color.array;
      for (var k = 0; k < arr.length / 3; k++) {
        var cc = new THREE.Color(pal[k % pal.length]);
        arr[k * 3] = cc.r * 0.9; arr[k * 3 + 1] = cc.g * 0.9; arr[k * 3 + 2] = cc.b * 0.9;
      }
      ornGlow.geometry.attributes.color.needsUpdate = true;
    }
  }
  function setTheme(i, announce) {
    S.theme = i;
    themeTarget = snapTheme(i);
    recolorOrnaments();
    if (announce) toast('🎨 主题切换：' + THEMES[i].name);
  }

  /* ---------------- 提示条 ---------------- */
  var toastEl, toastT = 0;
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 1800);
  }
  var bannerEl, bannerT = 0;
  function banner(title, sub) {
    bannerEl.querySelector('.bt').textContent = title;
    bannerEl.querySelector('.bs').textContent = sub || '';
    bannerEl.classList.add('show');
    clearTimeout(bannerT);
    bannerT = setTimeout(function () { bannerEl.classList.remove('show'); }, 2800);
  }

  /* ---------------- 计数器 ---------------- */
  var countEl, barEl, counterEl, hintEl, titleEl;
  var MILESTONES = [
    { n: 10, t: '🎄 圣诞快乐！', s: '10 次祝福 · 树梢的星星为你而亮' },
    { n: 100, t: '🌟 星光为你闪烁', s: '100 次祝福 · 好运正在悄悄聚集' },
    { n: 1000, t: '👑 传奇点灯人', s: '1000 次祝福 · 整片雪原为你欢庆' }
  ];
  function nextGoal(c) { if (c < 10) return 10; if (c < 100) return 100; if (c < 1000) return 1000; return 10000; }
  function prevGoal(c) { if (c < 10) return 0; if (c < 100) return 10; if (c < 1000) return 100; return 1000; }
  function refreshCount() {
    countEl.textContent = S.count;
    var g = nextGoal(S.count), p = prevGoal(S.count);
    barEl.style.width = (clamp((S.count - p) / (g - p), 0, 1) * 100).toFixed(1) + '%';
  }
  function addCount(n) {
    S.count += n;
    refreshCount();
    for (var i = 0; i < MILESTONES.length; i++) {
      var m = MILESTONES[i];
      if (S.count >= m.n && !S.milestones[m.n]) {
        S.milestones[m.n] = true;
        banner(m.t, m.s); sfxMilestone(); celebrate();
      }
    }
    if (S.count >= 10000 && !S.crystal) enterCrystal();
  }
  function celebrate() {
    for (var i = 0; i < 5; i++) {
      bursts.push(new Burst(new THREE.Vector3(rnd(-6, 6), rnd(4.5, 9), rnd(-4, 4)),
        { color: pick([0xffd166, 0xff6b82, 0x7fffd4, 0x9fd8ff]), count: 26, speed: 5, size: 0.55, life: 1.4, grav: -3 }));
    }
  }

  /* ---------------- 粒子爆发 ---------------- */
  function Burst(pos, o) {
    o = o || {};
    var n = o.count || 34;
    var geo = new THREE.BufferGeometry();
    var p = new Float32Array(n * 3), c = new Float32Array(n * 3), v = new Float32Array(n * 3);
    var base = new THREE.Color(o.color !== undefined ? o.color : 0xffe9a8);
    for (var i = 0; i < n; i++) {
      p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
      var d = new THREE.Vector3(rnd(-1, 1), rnd(-0.45, 1), rnd(-1, 1)).normalize()
        .multiplyScalar(rnd(0.3, 1) * (o.speed || 4));
      v[i * 3] = d.x; v[i * 3 + 1] = d.y; v[i * 3 + 2] = d.z;
      var cc = base.clone().offsetHSL(rnd(-0.04, 0.04), 0, rnd(-0.12, 0.1));
      c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    var mat = new THREE.PointsMaterial({ size: o.size || 0.5, map: TEX_GLOW, vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, opacity: 1 });
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    this.obj = pts; this.geo = geo; this.mat = mat; this.vel = v;
    this.life = 0; this.dur = o.life || 1.1; this.grav = (o.grav === undefined ? -5 : o.grav);
    this.base = c.slice();
  }
  Burst.prototype.update = function (dt) {
    this.life += dt;
    var k = 1 - this.life / this.dur;
    if (k <= 0) return false;
    var p = this.geo.attributes.position.array, c = this.geo.attributes.color.array, v = this.vel;
    var f = Math.pow(k, 1.7);
    for (var i = 0; i < v.length; i += 3) {
      v[i + 1] += this.grav * dt;
      v[i] *= 0.985; v[i + 2] *= 0.985;
      p[i] += v[i] * dt; p[i + 1] += v[i + 1] * dt; p[i + 2] += v[i + 2] * dt;
      c[i] = this.base[i] * f; c[i + 1] = this.base[i + 1] * f; c[i + 2] = this.base[i + 2] * f;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    return true;
  };
  Burst.prototype.dispose = function () { scene.remove(this.obj); this.geo.dispose(); this.mat.dispose(); };

  /* ---------------- 初始化 ---------------- */
  function init() {
    dom = document.getElementById('c');
    loadSettings();

    renderer = new THREE.WebGLRenderer({ canvas: dom, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QP[SET.quality].pr));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03 * SET.bright;
    renderer.shadowMap.enabled = QP[SET.quality].shadow > 0;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x081026, 0.0102);

    camera = new THREE.PerspectiveCamera(SET.fov, window.innerWidth / window.innerHeight, 0.08, 900);
    camera.position.set(0, 9, 27);

    clock = new THREE.Clock();
    toastEl = document.getElementById('toast');
    bannerEl = document.getElementById('banner');
    countEl = document.getElementById('count');
    barEl = document.getElementById('bar');
    counterEl = document.getElementById('counter');
    hintEl = document.getElementById('hint');
    titleEl = document.getElementById('title');

    themeNow = snapTheme(0);
    themeTarget = snapTheme(0);

    buildSky();
    buildLights();
    buildWorld();
    buildTree();
    buildSanta();
    buildSnow();
    addSnowman();
    addSnowman();
    bindInput();
    bindUI();
    bindSettings();
    refreshCount();
    setTheme(0, false);
    applyThemeColors();
    updateFoliageColors();
    applySettings();
    if ((QP[SET.quality] || QP.mid).bloom > 0) buildEnv();
    initPost();

    window.addEventListener('resize', onResize);

    var ld = document.getElementById('loading');
    setTimeout(function () { ld.classList.add('hide'); }, 420);

    animate();

  }

  /* ---------------- 天空 ---------------- */
  function buildSky() {
    var geo = new THREE.SphereGeometry(420, 32, 20);
    skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x040814) },
        bottomColor: { value: new THREE.Color(0x1d3160) }
      },
      vertexShader: [
        'varying vec3 vWP;',
        'void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWP = wp.xyz;',
        'gl_Position = projectionMatrix * viewMatrix * wp; }'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vWP;',
        'void main(){',
        '  float h = normalize(vWP + vec3(0.0, 46.0, 0.0)).y;',
        '  float t = pow(clamp(h, 0.0, 1.0), 0.58);',
        '  vec3 c = mix(bottomColor, topColor, t);',
        '  c += vec3(0.05,0.02,0.0) * pow(max(0.0, 1.0 - abs(h) * 3.0), 3.0);',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    var sky = new THREE.Mesh(geo, skyMat);
    sky.frustumCulled = false;
    scene.add(sky);

    starA = makeStars(760, 260, 2.3, 0.9);
    starB = makeStars(980, 250, 1.2, 0.7);
    scene.add(starA); scene.add(starB);

    moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xfff2c8,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, fog: false }));
    moonGlow.scale.set(136, 136, 1);
    moonGlow.position.set(-96, 104, -240);
    scene.add(moonGlow);

    moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xfff6dc,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 1, fog: false }));
    moonSprite.scale.set(24, 24, 1);
    moonSprite.position.copy(moonGlow.position);
    scene.add(moonSprite);
  }
  function makeStars(n, radius, size, opacity) {
    var p = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var u = Math.random() * TAU, v = Math.random();
      var y = Math.pow(v, 0.7) * 0.95 + 0.03;
      var r = Math.sqrt(1 - y * y);
      p[i * 3] = Math.cos(u) * r * radius;
      p[i * 3 + 1] = y * radius;
      p[i * 3 + 2] = Math.sin(u) * r * radius;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    var m = new THREE.PointsMaterial({ size: size, map: TEX_GLOW, color: 0xffffff,
      transparent: true, opacity: opacity, blending: THREE.AdditiveBlending,
      depthWrite: false, sizeAttenuation: false, fog: false });
    var pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    return pts;
  }

  /* ---------------- 灯光 ---------------- */
  function buildLights() {
    hemiLight = new THREE.HemisphereLight(0x9cc2ff, 0x162238, 0.74);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xfff6e2, 2.15);
    dirLight.position.set(-15, 24, 13);
    dirLight.castShadow = QP[SET.quality].shadow > 0;
    var TOUCHNOW = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    var shSize = Math.min(QP[SET.quality].shadow || 1024, TOUCHNOW ? 1024 : 2048);
    dirLight.shadow.mapSize.width = shSize;
    dirLight.shadow.mapSize.height = shSize;
    dirLight.shadow.camera.left = -16;
    dirLight.shadow.camera.right = 16;
    dirLight.shadow.camera.top = 18;
    dirLight.shadow.camera.bottom = -10;
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 70;
    dirLight.shadow.bias = -0.0007;
    dirLight.shadow.normalBias = 0.05;
    scene.add(dirLight);
    scene.add(dirLight.target);

    rimLight = new THREE.DirectionalLight(0x8fb8ff, 0.7);
    rimLight.position.set(16, 11, -18);
    scene.add(rimLight);

    frontLight = new THREE.DirectionalLight(0xffd7a6, 0.62);
    frontLight.position.set(6, 7, 14);
    scene.add(frontLight);

    treeLightP = new THREE.PointLight(0xffb066, 22, 17, 2);
    treeLightP.position.set(0, 3.6, 0);
    scene.add(treeLightP);
  }

  /* ---------------- 地形：起伏雪原 ---------------- */
  function groundH(x, z) {
    var d = Math.sqrt(x * x + z * z);
    var slope = x * 0.030 - z * 0.016;
    var n = Math.sin(x * 0.105 + 1.3) * Math.cos(z * 0.088 - 0.6) * 1.05
      + Math.sin(x * 0.041 - 2.1) * Math.cos(z * 0.052 + 1.7) * 2.05
      + Math.sin((x * 0.19 + z * 0.17) + 0.4) * 0.28;
    var flat = smoothstep(3.2, 12.0, d);
    var h = (slope + n) * flat;
    h += 0.44 * Math.exp(-(d * d) / 15);
    return h;
  }

  function buildWorld() {
    world = new THREE.Group();
    scene.add(world);

    // --- 雪原 ---
    var W = 200, SEG = 100;
    var gg = new THREE.PlaneGeometry(W, W, SEG, SEG);
    gg.rotateX(-Math.PI / 2);
    var pos = gg.attributes.position;
    var cnt = pos.count;
    var colors = new Float32Array(cnt * 3);
    var cS = new THREE.Color(0xeef7ff), cD = new THREE.Color(0x9fbde4), cB = new THREE.Color(0xd3e6fb);
    var tc = new THREE.Color();
    for (var i = 0; i < cnt; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var y = groundH(x, z);
      pos.setY(i, y);
      var d = Math.sqrt(x * x + z * z);
      // 雪面明暗：低洼偏蓝、迎光面更亮
      var shade = smoothstep(-1.6, 1.8, y) * 0.85;
      var grain = 0.5 + 0.5 * Math.sin(x * 2.7 + z * 1.9) * Math.cos(x * 1.3 - z * 2.3);
      shade = clamp(shade + (grain - 0.5) * 0.09, 0, 1);
      // 树周围被踩踏/暖光浸染
      var warm = Math.exp(-(d * d) / 26) * 0.10;
      tc.copy(cD).lerp(cS, shade);
      tc.lerp(cB, 0.18 * (1 - shade));
      tc.r = clamp(tc.r + warm, 0, 1); tc.g = clamp(tc.g + warm * 0.72, 0, 1);
      colors[i * 3] = tc.r; colors[i * 3 + 1] = tc.g; colors[i * 3 + 2] = tc.b;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    gg.computeVertexNormals();
    terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.03,
      map: snowTex(), bumpMap: snowTex(), bumpScale: 0.12, envMapIntensity: 0.7 });
    terrainMat.color = new THREE.Color(0xffffff);
    terrainMesh = new THREE.Mesh(gg, terrainMat);
    terrainMesh.receiveShadow = true;
    world.add(terrainMesh);

    // --- 雪堆（低矮雪垄，让地面不是死平）---
    var driftGeo = new THREE.IcosahedronGeometry(1, 3);
    var driftMat = new THREE.MeshStandardMaterial({ color: 0xe6f0ff, roughness: 0.86, metalness: 0.02, flatShading: false, envMapIntensity: 0.6 });
    var ND = 16;
    var drifts = new THREE.InstancedMesh(driftGeo, driftMat, ND);
    drifts.receiveShadow = true; drifts.castShadow = false;
    var dm = new THREE.Object3D();
    for (var k = 0; k < ND; k++) {
      var a = rnd(0, TAU), r = rnd(9.5, 44);
      var dx = Math.cos(a) * r, dz = Math.sin(a) * r;
      dm.position.set(dx, groundH(dx, dz) - 0.36, dz);
      dm.rotation.set(0, rnd(0, TAU), 0);
      var sc = rnd(0.5, 1.15);
      var hY = sc * rnd(0.42, 0.62);          // 雪堆做成圆润的鼓包，不是贴地的白饼
      dm.position.set(dx, groundH(dx, dz) - hY * 0.68, dz);   // 大半个埋在雪里，只露出一截弧面
      dm.rotation.set(0, rnd(0, TAU), 0);
      dm.scale.set(sc * rnd(1.15, 1.85), hY, sc * rnd(1.15, 1.85));
      dm.updateMatrix();
      drifts.setMatrixAt(k, dm.matrix);
    }
    drifts.instanceMatrix.needsUpdate = true;
    driftGroup = drifts;
    world.add(drifts);

    // --- 远处雪山剪影 ---
    var mtnMat = new THREE.MeshStandardMaterial({ color: 0xa9c2df, roughness: 1, metalness: 0, flatShading: true,
      emissive: 0x3d5c85, emissiveIntensity: 0.55 });
    var mg = new THREE.Group();
    for (var m = 0; m < 11; m++) {
      var ang = (m / 11) * TAU + rnd(-0.16, 0.16);
      var rad = rnd(104, 150);
      var hgt = rnd(16, 32), wid = rnd(26, 48);
      var cone = new THREE.Mesh(new THREE.ConeGeometry(wid, hgt, 16, 3), mtnMat);
      cone.position.set(Math.cos(ang) * rad, hgt * 0.42 - 2, Math.sin(ang) * rad);
      cone.rotation.y = rnd(0, TAU);
      mg.add(cone);
    }
    world.add(mg);

    // --- 远处松林 ---
    pineGroup = new THREE.Group();
    pineMat = new THREE.MeshStandardMaterial({ color: 0x27614a, roughness: 0.92, metalness: 0, flatShading: true,
      emissive: 0x132f26, emissiveIntensity: 0.55 });
    pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.95 });
    var coneGeo = new THREE.ConeGeometry(1, 1.7, 12, 2);
    var trunkGeo = new THREE.CylinderGeometry(0.09, 0.13, 0.9, 5);
    var N = 40;
    var cones = new THREE.InstancedMesh(coneGeo, pineMat, N * 4);
    var trunks = new THREE.InstancedMesh(trunkGeo, pineTrunkMat, N);
    cones.castShadow = false;
    var dummy = new THREE.Object3D();
    var ci = 0;
    for (var t = 0; t < N; t++) {
      var ang2 = (t / N) * TAU + rnd(-0.13, 0.13);
      var rad2 = rnd(20, 62);
      var sx = Math.cos(ang2) * rad2, sz = Math.sin(ang2) * rad2;
      var baseY = groundH(sx, sz);
      var sc2 = rnd(0.9, 2.3);
      for (var kk = 0; kk < 4; kk++) {
        dummy.position.set(sx, baseY + (0.5 + kk * 0.95) * sc2, sz);
        dummy.rotation.set(0, rnd(0, TAU), 0);
        var rr = sc2 * (1.42 - kk * 0.26);
        dummy.scale.set(rr, sc2 * 1.05, rr);
        dummy.updateMatrix();
        cones.setMatrixAt(ci++, dummy.matrix);
      }
      dummy.position.set(sx, baseY + 0.3 * sc2, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sc2, sc2, sc2);
      dummy.updateMatrix();
      trunks.setMatrixAt(t, dummy.matrix);
    }
    cones.instanceMatrix.needsUpdate = true;
    trunks.instanceMatrix.needsUpdate = true;
    pineGroup.add(cones); pineGroup.add(trunks);
    world.add(pineGroup);

    // --- 地面雪闪 ---
    var sp = new Float32Array(300 * 3);
    for (var s = 0; s < 300; s++) {
      var a3 = Math.random() * TAU, r3 = rnd(2.6, 38);
      var gx = Math.cos(a3) * r3, gz = Math.sin(a3) * r3;
      sp[s * 3] = gx;
      sp[s * 3 + 1] = groundH(gx, gz) + 0.06;
      sp[s * 3 + 2] = gz;
    }
    var sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    var sm = new THREE.PointsMaterial({ size: 0.5, map: TEX_GLOW, color: 0xcfefff,
      transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false });
    world.add(new THREE.Points(sg, sm));

    giftLayer = new THREE.Group();
    world.add(giftLayer);
    santaLayer = new THREE.Group();
    scene.add(santaLayer);
  }

  /* ---------------- 圣诞树 ---------------- */
  function treeRadius(y) {
    var t = clamp((y - TREE.baseY) / (TREE.topY - TREE.baseY), 0, 1);
    return lerp(TREE.rBase, TREE.rTop, Math.pow(t, 0.86));
  }

  function buildTree() {
    treePivot = new THREE.Group();
    treePivot.position.y = groundH(0, 0);
    treeGroup = new THREE.Group();
    treePivot.add(treeGroup);
    world.add(treePivot);

    // --- 树干 ---
    var trunkGeo = new THREE.CylinderGeometry(0.30, 0.60, 3.1, 18, 6);
    var tp = trunkGeo.attributes.position;
    for (var i = 0; i < tp.count; i++) {
      var vx = tp.getX(i), vy = tp.getY(i), vz = tp.getZ(i);
      var a = Math.atan2(vz, vx);
      var f = 1 + 0.035 * Math.sin(a * 7) + 0.02 * Math.sin(a * 13 + vy);
      tp.setX(i, vx * f); tp.setZ(i, vz * f);
    }
    trunkGeo.computeVertexNormals();
    var trunkMatT = new THREE.MeshStandardMaterial({ color: 0x412716, roughness: 0.95, metalness: 0.02 });
    var trunk = new THREE.Mesh(trunkGeo, trunkMatT);
    trunk.position.y = 1.5;
    trunk.castShadow = true; trunk.receiveShadow = true;
    treeGroup.add(trunk);

    // --- 树裙（红布 + 金边）---
    var skirtGeo = new THREE.CircleGeometry(3.05, 64, 0, TAU);
    var sp2 = skirtGeo.attributes.position;
    for (var s = 0; s < sp2.count; s++) {
      var px = sp2.getX(s), pz = sp2.getZ(s);
      var rr = Math.sqrt(px * px + pz * pz);
      if (rr > 0.01) {
        var ang = Math.atan2(pz, px);
        var wob = 1 + 0.045 * Math.sin(ang * 9) + 0.03 * Math.sin(ang * 5 + 1.2);
        sp2.setX(s, px * wob); sp2.setZ(s, pz * wob);
        sp2.setY(s, 0.02 + Math.sin(ang * 9) * 0.012);
      }
    }
    skirtGeo.computeVertexNormals();
    var skirtMat = new THREE.MeshStandardMaterial({ color: 0x9c1b28, roughness: 0.78, metalness: 0.06,
      side: THREE.DoubleSide, emissive: 0x360509, emissiveIntensity: 0.5 });
    var skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.03;
    skirt.receiveShadow = true;
    treeGroup.add(skirt);

    // --- 树叶层 ---
    var tiers = TREE.tiers;
    var lumpData = [], branchData = [], branchSnowData = [];
    for (var ti = 0; ti < tiers; ti++) {
      var p = ti / (tiers - 1);
      var yb = lerp(TREE.baseY - 0.62, TREE.topY - 1.18, Math.pow(p, 0.95));
      var h = lerp(2.55, 1.05, p);
      var r = treeRadius(yb + h * 0.34) * rnd(0.97, 1.045);
      var radial = (QP[SET.quality] || QP.mid).radial, hs = (QP[SET.quality] || QP.mid).hs;
      var geo = new THREE.ConeGeometry(r, h, radial, hs, true);
      var pp = geo.attributes.position;
      var seed = ti * 1.73;
      for (var v = 0; v < pp.count; v++) {
        var x = pp.getX(v), y = pp.getY(v), z = pp.getZ(v);
        var rr = Math.sqrt(x * x + z * z);
        if (rr > 0.015) {
          var ang = Math.atan2(z, x);
          var wob = 1 + 0.062 * Math.sin(ang * 9 + seed) + 0.038 * Math.sin(ang * 17 - seed * 2.1)
            + 0.018 * Math.sin(ang * 29 + seed * 3.3);
          pp.setX(v, x * wob); pp.setZ(v, z * wob);
        }
        // 底部边缘下垂（裙摆感）
        var down = (y / (h / 2));          // -1 底 .. 1 顶
        if (down < -0.72) {
          var dd = (-0.72 - down) / 0.28;
          pp.setY(v, y - dd * 0.30 * rnd(0.5, 1.1));
        }
        pp.setY(v, pp.getY(v) + rnd(-0.02, 0.02));
      }
      geo.computeVertexNormals();

      var count = pp.count;
      var mask = new Float32Array(count), baseTint = new Float32Array(count), arr = new Float32Array(count * 3);
      for (var v2 = 0; v2 < count; v2++) {
        var x2 = pp.getX(v2), z2 = pp.getZ(v2), y2 = pp.getY(v2);
        var rad = Math.sqrt(x2 * x2 + z2 * z2) / Math.max(r, 0.001);
        var up = clamp((y2 + h / 2) / h, 0, 1);
        // 顶面积雪多、外缘略扫雪
        var ang2 = Math.atan2(z2, x2);
        var streak = 0.5 + 0.5 * Math.sin(ang2 * 5.0 + seed) * Math.cos(ang2 * 2.4 - seed * 0.7);
        var m = smoothstep(0.24, 0.90, up) * (0.24 + 0.60 * streak) + smoothstep(0.90, 1.0, rad) * 0.10;
        mask[v2] = clamp(m + rnd(-0.07, 0.07), 0, 1);
        baseTint[v2] = clamp(up * 0.62 + rnd(-0.07, 0.07), 0, 1);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      var mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02,
        side: THREE.DoubleSide, flatShading: false, alphaMap: TEX_NEEDLE, alphaTest: 0.5, transparent: false });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = yb + h / 2;
      mesh.rotation.y = rnd(0, TAU);
      mesh.castShadow = true; mesh.receiveShadow = true;
      treeGroup.add(mesh);
      foliage.push({ geo: geo, mask: mask, baseTint: baseTint, n: count, shade: rnd(0.84, 1.10) });

      // 该层积雪块 & 枝条分布数据
      var nl = 2 + ((Math.random() * 2) | 0);
      for (var li = 0; li < nl; li++) {
        var la = rnd(0, TAU);
        var lf = rnd(0.46, 0.80);
        var ly = yb + h * lf;
        var lr = treeRadius(ly) * rnd(0.72, 0.94);
        lumpData.push({ a: la, y: ly, r: lr, s: rnd(0.10, 0.19) });
      }
      var nb = 8;
      for (var bi = 0; bi < nb; bi++) {
        var ba = (bi / nb) * TAU + rnd(-0.18, 0.18) + ti * 0.42;
        var by = yb + h * rnd(0.02, 0.16);
        var br = treeRadius(by) * rnd(0.92, 1.02);
        branchData.push({ a: ba, y: by, r: br, s: rnd(0.55, 1.0) });
        if (Math.random() < 0.3) branchSnowData.push({ a: ba, y: by + 0.06, r: br * 0.96, s: rnd(0.4, 0.75) });
      }
    }

    // --- 积雪块（实例化）---
    var lumpGeo = new THREE.IcosahedronGeometry(1, 1);
    var lumpMat = new THREE.MeshStandardMaterial({ color: 0xe4f1fd, roughness: 0.95, metalness: 0,
      emissive: 0x6d90b8, emissiveIntensity: 0.03, flatShading: true });
    snowLumps = new THREE.InstancedMesh(lumpGeo, lumpMat, lumpData.length);
    snowLumps.castShadow = false; snowLumps.receiveShadow = true;
    var dummy2 = new THREE.Object3D();
    for (var q = 0; q < lumpData.length; q++) {
      var L = lumpData[q];
      dummy2.position.set(Math.cos(L.a) * L.r, L.y, Math.sin(L.a) * L.r);
      dummy2.rotation.set(rnd(-0.4, 0.4), rnd(0, TAU), rnd(-0.4, 0.4));
      dummy2.scale.set(L.s * rnd(1.2, 1.9), L.s * rnd(0.28, 0.42), L.s * rnd(1.2, 1.9));
      dummy2.updateMatrix();
      snowLumps.setMatrixAt(q, dummy2.matrix);
    }
    snowLumps.instanceMatrix.needsUpdate = true;
    treeGroup.add(snowLumps);

    // --- 伸出的枝条 ---
    var brGeo = new THREE.ConeGeometry(0.032, 0.62, 5, 1);
    brGeo.translate(0, 0.31, 0);
    brGeo.rotateX(Math.PI / 2);
    var brMat = new THREE.MeshStandardMaterial({ color: 0x1a5533, roughness: 0.9, metalness: 0, alphaMap: TEX_NEEDLE, alphaTest: 0.5, side: THREE.DoubleSide });
    branchMesh = new THREE.InstancedMesh(brGeo, brMat, branchData.length);
    branchMesh.castShadow = false;
    var dummy3 = new THREE.Object3D(), tgt = new THREE.Vector3();
    for (var b = 0; b < branchData.length; b++) {
      var B = branchData[b];
      var bx = Math.cos(B.a) * B.r, bz = Math.sin(B.a) * B.r;
      dummy3.position.set(bx, B.y, bz);
      tgt.set(bx + Math.cos(B.a) * 0.8, B.y - 0.62, bz + Math.sin(B.a) * 0.8);
      dummy3.lookAt(tgt);
      dummy3.scale.set(1, 1, B.s * rnd(0.85, 1.25));
      dummy3.updateMatrix();
      branchMesh.setMatrixAt(b, dummy3.matrix);
    }
    branchMesh.instanceMatrix.needsUpdate = true;
    treeGroup.add(branchMesh);

    // 枝条上的雪
    var bsGeo = new THREE.ConeGeometry(0.062, 0.55, 5, 1);
    bsGeo.translate(0, 0.28, 0);
    bsGeo.rotateX(Math.PI / 2);
    var bsMat = new THREE.MeshStandardMaterial({ color: 0xf8feff, roughness: 0.85, metalness: 0,
      emissive: 0x9dc6ff, emissiveIntensity: 0.08, flatShading: true });
    branchSnow = new THREE.InstancedMesh(bsGeo, bsMat, Math.max(1, branchSnowData.length));
    for (var bs = 0; bs < branchSnowData.length; bs++) {
      var BS = branchSnowData[bs];
      var sx2 = Math.cos(BS.a) * BS.r, sz2 = Math.sin(BS.a) * BS.r;
      dummy3.position.set(sx2, BS.y, sz2);
      tgt.set(sx2 + Math.cos(BS.a), BS.y - 0.28, sz2 + Math.sin(BS.a));
      dummy3.lookAt(tgt);
      dummy3.scale.set(1, 1, BS.s);
      dummy3.updateMatrix();
      branchSnow.setMatrixAt(bs, dummy3.matrix);
    }
    branchSnow.instanceMatrix.needsUpdate = true;
    treeGroup.add(branchSnow);

    // --- 树顶星 ---
    starMesh = new THREE.Mesh(makeStarGeom(), new THREE.MeshStandardMaterial({
      color: 0xffd873, emissive: 0xffb02e, emissiveIntensity: 1.35, metalness: 0.75, roughness: 0.2
    }));
    starMesh.position.y = TREE.topY + 0.30;
    starMesh.scale.setScalar(0.86);
    starMesh.castShadow = false;
    treeGroup.add(starMesh);

    starHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xffe08a,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.34 }));
    starHalo.scale.set(4.6, 4.6, 1);
    starHalo.position.copy(starMesh.position);
    treeGroup.add(starHalo);

    starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xfff4cf,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }));
    starGlow.scale.set(2.4, 2.4, 1);
    starGlow.position.copy(starMesh.position);
    treeGroup.add(starGlow);

    // 星星点击热区（避免光晕精灵把整棵树都吃掉）
    starHit = new THREE.Mesh(new THREE.SphereGeometry(0.78, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }));
    starHit.position.copy(starMesh.position);
    starHit.name = 'starHit';
    treeGroup.add(starHit);

    // 光晕不参与点击命中
    starHalo.raycast = function () {};
    starGlow.raycast = function () {};

    starLight = new THREE.PointLight(0xffd27a, 16, 20, 2);
    starLight.position.copy(starMesh.position);
    treeGroup.add(starLight);

    // 树尖补锥
    var tipGeo = new THREE.ConeGeometry(0.46, 1.15, 26, 4, false);
    var tipMat = new THREE.MeshStandardMaterial({ color: 0x2a7a48, roughness: 0.9, metalness: 0.02, alphaMap: TEX_NEEDLE, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide });
    var tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.y = TREE.topY - 0.28;
    tip.castShadow = true;
    treeGroup.add(tip);

    buildOrnaments();
    buildGarland();
  }

  function makeStarGeom() {
    var shape = new THREE.Shape();
    var spikes = 5, outer = 1.0, inner = 0.46;
    for (var i = 0; i < spikes * 2; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / spikes;
      var r = (i % 2 === 0) ? outer : inner;
      var x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true,
      bevelThickness: 0.04, bevelSize: 0.026, bevelSegments: 1, curveSegments: 1 });
    geo.center();
    return geo;
  }

  function buildOrnaments() {
    var N = 96;
    var geo = new THREE.SphereGeometry(0.135, 14, 11);
    var mat = new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.86,
      emissive: 0xffffff, emissiveIntensity: 0.1 });
    ornMesh = new THREE.InstancedMesh(geo, mat, N);
    ornMesh.castShadow = false;
    var dummy = new THREE.Object3D();
    var glowPos = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      var y = rnd(TREE.baseY + 0.45, TREE.topY - 0.55);
      var r = treeRadius(y) * rnd(0.84, 1.0);
      var a = rnd(0, TAU);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      glowPos[i * 3] = x; glowPos[i * 3 + 1] = y; glowPos[i * 3 + 2] = z;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(rnd(0.7, 1.35));
      dummy.updateMatrix();
      ornMesh.setMatrixAt(i, dummy.matrix);
    }
    ornMesh.instanceMatrix.needsUpdate = true;
    treeGroup.add(ornMesh);

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    ornGlow = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.8, map: TEX_GLOW, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6
    }));
    ornGlow.frustumCulled = false;
    treeGroup.add(ornGlow);

    // 小灯珠（实体）
    var lbGeo = new THREE.SphereGeometry(0.062, 8, 6);
    var lbMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffcf72, emissiveIntensity: 2.2,
      roughness: 0.4, metalness: 0 });
    lightsBalls = new THREE.InstancedMesh(lbGeo, lbMat, 64);
    var d4 = new THREE.Object3D();
    for (var k = 0; k < 64; k++) {
      var t2 = (k + 0.5) / 64;
      var y2 = lerp(TREE.baseY + 0.5, TREE.topY - 0.5, t2);
      var a2 = t2 * TAU * 6.5;
      var r2 = treeRadius(y2) * 1.015;
      d4.position.set(Math.cos(a2) * r2, y2, Math.sin(a2) * r2);
      d4.rotation.set(0, 0, 0);
      d4.scale.setScalar(rnd(0.8, 1.25));
      d4.updateMatrix();
      lightsBalls.setMatrixAt(k, d4.matrix);
    }
    lightsBalls.instanceMatrix.needsUpdate = true;
    treeGroup.add(lightsBalls);
  }

  function buildGarland() {
    // 金链 ×2
    function spiral(turns, y0, y1, phase) {
      var pts = [], steps = 240;
      for (var i = 0; i <= steps; i++) {
        var t = i / steps;
        var y = lerp(y0, y1, t);
        var ang = phase + t * TAU * turns;
        var r = treeRadius(y) * 1.03;
        pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
      }
      var curve = new THREE.CatmullRomCurve3(pts);
      var geo = new THREE.TubeGeometry(curve, 340, 0.038, 6, false);
      var mat = new THREE.MeshStandardMaterial({ color: 0xffd479, emissive: 0xffab30,
        emissiveIntensity: 0.55, metalness: 0.92, roughness: 0.28 });
      return new THREE.Mesh(geo, mat);
    }
    garlandMesh = spiral(6.4, TREE.baseY + 0.55, TREE.topY - 0.55, 0);
    garlandMesh2 = spiral(5.2, TREE.baseY + 0.9, TREE.topY - 0.9, Math.PI * 0.8);
    treeGroup.add(garlandMesh);
    treeGroup.add(garlandMesh2);

    // 灯串光点
    var N = 190;
    var bulbs = new Float32Array(N * 3);
    for (var b = 0; b < N; b++) {
      var t2 = b / N;
      var y2 = lerp(TREE.baseY + 0.55, TREE.topY - 0.55, t2);
      var a2 = t2 * TAU * 6.4;
      var r2 = treeRadius(y2) * 1.035;
      bulbs[b * 3] = Math.cos(a2) * r2;
      bulbs[b * 3 + 1] = y2;
      bulbs[b * 3 + 2] = Math.sin(a2) * r2;
    }
    var bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bulbs, 3));
    garlandBulbs = new THREE.Points(bg, new THREE.PointsMaterial({
      size: 0.62, map: TEX_GLOW, color: 0xfff0c0, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
    }));
    garlandBulbs.frustumCulled = false;
    treeGroup.add(garlandBulbs);
  }

  /* ---------------- 雪球 ---------------- */
  var snowballGeo = new THREE.SphereGeometry(0.17, 14, 11);
  var snowballMat = new THREE.MeshStandardMaterial({ color: 0xf6fcff, roughness: 0.9, metalness: 0,
    emissive: 0x8fc0ff, emissiveIntensity: 0.16 });

  function throwSnowball(target, onTree, whom) {
    var dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    var right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    var start = camera.position.clone().addScaledVector(dir, 1.15).addScaledVector(right, 0.42);
    start.y -= 0.85;

    var mesh = new THREE.Mesh(snowballGeo, snowballMat);
    mesh.castShadow = false;
    mesh.position.copy(start);
    mesh.scale.setScalar(rnd(0.9, 1.15));
    scene.add(mesh);

    var dist = start.distanceTo(target);
    var mid = start.clone().lerp(target, 0.52);
    mid.y += Math.max(1.0, dist * 0.20);

    balls.push({
      mesh: mesh, p0: start.clone(), p1: mid, p2: target.clone(),
      t: 0, dur: clamp(0.16 + dist / 46, 0.26, 0.46), tree: !!onTree, whom: whom || null,
      spin: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9))
    });
    sfxSnowSoft();
  }

  function updateBalls(dt) {
    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i];
      b.t += dt;
      var k = clamp(b.t / b.dur, 0, 1);
      // 二次贝塞尔
      var ik = 1 - k;
      var x = ik * ik * b.p0.x + 2 * ik * k * b.p1.x + k * k * b.p2.x;
      var y = ik * ik * b.p0.y + 2 * ik * k * b.p1.y + k * k * b.p2.y;
      var z = ik * ik * b.p0.z + 2 * ik * k * b.p1.z + k * k * b.p2.z;
      b.mesh.position.set(x, y, z);
      b.mesh.rotation.x += b.spin.x * dt;
      b.mesh.rotation.y += b.spin.y * dt;
      // 飞散雪粒
      if (Math.random() < 0.7) {
        bursts.push(new Burst(b.mesh.position.clone(), { color: 0xdcefff, count: 2, speed: 0.9,
          size: 0.22, life: 0.35, grav: -1.5 }));
      }
      if (k >= 1) {
        onBallHit(b);
        scene.remove(b.mesh);
        balls.splice(i, 1);
      }
    }
  }

  function onBallHit(b) {
    var p = b.p2.clone();
    if (b.whom) { knockSnowman(b.whom, p); return; }
    if (b.tree) {
      // 白色雪爆
      bursts.push(new Burst(p.clone(), { color: 0xffffff, count: 30, speed: 4.2, size: 0.42, life: 0.85, grav: -4 }));
      bursts.push(new Burst(p.clone(), { color: 0xd6ecff, count: 18, speed: 2.4, size: 0.6, life: 1.1, grav: -2.2 }));
      sfxSnowHit();
      addSnowAt(p);
      tiltImpulse(1.0);
      S.hits++;
      // 整体积雪感缓慢上升
      if (S.hits % 6 === 0) {
        S.snowCover = clamp(S.snowCover + 0.045, 0, 0.62);
        updateFoliageColors();
      }
      addCount(1);
      if (hintEl && !hintEl.classList.contains('hide')) hintEl.classList.add('hide');
      if (titleEl && !titleEl.classList.contains('hide')) titleEl.classList.add('hide');
      if (S.firstGift) { S.firstGift = false; spawnGiftFromTree(); return; }
      if (gifts.length < 9 && Math.random() < 0.5) spawnGiftFromTree();
    } else {
      bursts.push(new Burst(p.clone(), { color: 0xdcefff, count: 14, speed: 2.6, size: 0.34, life: 0.7, grav: -4 }));
      sfxSnowSoft();
      // 砸到雪人附近也算击倒
      for (var si = 0; si < snowmen.length; si++) {
        var sm = snowmen[si];
        var ddx = sm.position.x - p.x, ddz = sm.position.z - p.z;
        if (Math.hypot(ddx, ddz) < 0.95 && p.y < sm.position.y + 2.2) { knockSnowman(sm, p); break; }
      }
    }
  }

  /* ---------------- 局部积雪（树上） ---------------- */
  var patches = [], patchMesh = null, PATCH_CAP = 130, PATCH_LIFE = 3.0;
  var patchGeo = new THREE.IcosahedronGeometry(1, 1);
  var patchMat = new THREE.MeshStandardMaterial({ color: 0xdcecfb, roughness: 1.0, metalness: 0,
    emissive: 0x4b6f96, emissiveIntensity: 0.02 });

  function ensurePatchMesh() {
    if (patchMesh) return;
    patchMesh = new THREE.InstancedMesh(patchGeo, patchMat, PATCH_CAP);
    patchMesh.count = 0;
    patchMesh.castShadow = false;
    patchMesh.frustumCulled = false;
    treeGroup.add(patchMesh);
  }

  function addSnowAt(worldPoint) {
    ensurePatchMesh();
    var local = treeGroup.worldToLocal(worldPoint.clone());
    // 找附近已有的雪斑（复用并刷新存活时间）
    var best = -1, bd = 1e9;
    for (var i = 0; i < patches.length; i++) {
      var q = patches[i];
      var dx = q.x - local.x, dy = q.y - local.y, dz = q.z - local.z;
      var d2 = dx * dx + dy * dy * 0.45 + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
    if (best >= 0 && bd < 0.30) {
      var pt = patches[best];
      pt.n = Math.min(pt.n + 1, 7);
      pt.born = ta;
    } else if (patches.length < PATCH_CAP) {
      patches.push({ x: local.x, y: local.y, z: local.z, n: 1, born: ta,
        rx: rnd(-0.6, 0.6), ry: rnd(0, TAU), rz: rnd(-0.6, 0.6),
        sx: rnd(0.9, 1.35), sz: rnd(0.9, 1.35) });
    } else {
      // 满了就顶掉最老的一块
      var oldest = 0;
      for (var j = 1; j < patches.length; j++) if (patches[j].born < patches[oldest].born) oldest = j;
      var p0 = patches[oldest];
      p0.x = local.x; p0.y = local.y; p0.z = local.z; p0.n = 1; p0.born = ta;
    }
    meltPatches();
  }

  /* 雪斑 3 秒自动融化：先缩小再消失 */
  var patchDummy = new THREE.Object3D();
  function meltPatches() {
    if (!patchMesh) return;
    var i = 0;
    while (i < patches.length) {
      if (ta - patches[i].born >= PATCH_LIFE) {
        patches[i] = patches[patches.length - 1];
        patches.pop();
      } else i++;
    }
    for (var k = 0; k < patches.length; k++) {
      var pt = patches[k];
      var age = ta - pt.born;
      var fade = 1 - smoothstep(PATCH_LIFE * 0.62, PATCH_LIFE, age);
      var sc = (0.20 + pt.n * 0.062) * Math.max(fade, 0.02);
      patchDummy.position.set(pt.x, pt.y, pt.z);
      patchDummy.rotation.set(pt.rx, pt.ry, pt.rz);
      patchDummy.scale.set(sc * pt.sx * 1.5, sc * 0.20, sc * pt.sz * 1.5);
      patchDummy.updateMatrix();
      patchMesh.setMatrixAt(k, patchDummy.matrix);
    }
    patchMesh.count = patches.length;
    patchMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------------- 礼盒 ---------------- */
  function makeGiftMesh(color, scale) {
    var g = new THREE.Group();
    var bodyMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.34, metalness: 0.24,
      emissive: color, emissiveIntensity: 0.26 });
    var ribMat = new THREE.MeshStandardMaterial({ color: 0xffd76a, roughness: 0.18, metalness: 0.85,
      emissive: 0xffa62e, emissiveIntensity: 0.5 });

    var body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), bodyMat);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);

    var r1 = new THREE.Mesh(new THREE.BoxGeometry(1.035, 1.035, 0.17), ribMat);
    var r2 = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.035, 1.035), ribMat);
    g.add(r1); g.add(r2);

    var bowGeo = new THREE.TorusGeometry(0.2, 0.062, 6, 14);
    for (var i = 0; i < 2; i++) {
      var bow = new THREE.Mesh(bowGeo, ribMat);
      bow.position.set(i === 0 ? -0.18 : 0.18, 0.52, 0);
      bow.rotation.set(Math.PI / 2, 0, i === 0 ? 0.7 : -0.7);
      bow.scale.set(1, 1, 0.75);
      g.add(bow);
    }
    var knot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), ribMat);
    knot.position.y = 0.53;
    g.add(knot);

    var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xffe6a8,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    glow.scale.set(3.1, 3.1, 1);
    glow.raycast = function () {};
    g.add(glow);

    var decal = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({ map: TEX_GLOW, color: 0xffd98a, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.46 }));
    decal.rotation.x = -Math.PI / 2;
    decal.position.y = -1.02;
    decal.raycast = function () {};
    g.add(decal);

    if (scale) g.scale.setScalar(scale);
    return g;
  }

  function spawnGiftFromTree() {
    var a = rnd(0, TAU), r = rnd(4.4, 6.3);
    var pos = new THREE.Vector3(Math.cos(a) * r, rnd(8.0, 11.0), Math.sin(a) * r);
    var dirx = Math.cos(a), dirz = Math.sin(a);
    spawnGift(pos, new THREE.Vector3(dirx * rnd(1.4, 2.4), rnd(-0.6, 0.2), dirz * rnd(1.4, 2.4)));
  }

  function spawnGift(pos, vel) {
    if (gifts.length >= 10) removeGift(gifts[0]);
    var g = makeGiftMesh(pick(GIFT_COLORS));
    g.position.copy(pos || new THREE.Vector3(rnd(-2.4, 2.4), rnd(6, 10), rnd(-2.4, 2.4)));
    g.scale.setScalar(0.02);
    g.userData = {
      t: 0, state: 'fall', vy: vel ? vel.y : 0,
      vx: vel ? vel.x : 0, vz: vel ? vel.z : 0,
      phase: rnd(0, TAU), homeY: 1.05
    };
    giftLayer.add(g);
    gifts.push(g);
    return g;
  }

  function removeGift(g) {
    var i = gifts.indexOf(g);
    if (i >= 0) gifts.splice(i, 1);
    giftLayer.remove(g);
    g.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }

  function updateGifts(dt) {
    for (var i = gifts.length - 1; i >= 0; i--) {
      var g = gifts[i], u = g.userData;
      u.t += dt;
      if (g.scale.x < 1.05) g.scale.setScalar(Math.min(1.05, g.scale.x + dt * 3.0));

      if (u.state === 'fall') {
        u.vy -= 15 * dt;
        g.position.x += u.vx * dt;
        g.position.z += u.vz * dt;
        g.position.y += u.vy * dt;
        u.vx *= 0.99; u.vz *= 0.99;
        g.rotation.x += dt * 1.8;
        g.rotation.z += dt * 1.2;
        var floor = groundH(g.position.x, g.position.z) + 0.56;
        if (g.position.y <= floor) {
          g.position.y = floor;
          if (Math.abs(u.vy) > 3.4) {
            u.vy = -u.vy * 0.42;
            u.vx *= 0.7; u.vz *= 0.7;
            g.rotation.x *= 0.4; g.rotation.z *= 0.4;
          } else {
            u.state = 'rise';
            u.riseT = 0;
            u.homeY = floor + 0.02;
            g.rotation.set(0, rnd(0, TAU), 0);
          }
        }
      } else if (u.state === 'rise') {
        u.riseT += dt;
        g.position.y = lerp(g.position.y, u.homeY, 1 - Math.exp(-dt * 5));
        g.rotation.y += dt * 1.6;
        if (u.riseT > 0.55) u.state = 'hover';
      } else {
        g.position.y = u.homeY + Math.sin(ta + u.phase) * 0.04;
        g.rotation.y += dt * 0.55;
      }
    }
  }

  /* ---------------- 雪人 ---------------- */
  function makeSnowman() {
    var g = new THREE.Group();
    var snowMatS = new THREE.MeshStandardMaterial({ color: 0xf9feff, roughness: 0.72, metalness: 0.0,
      emissive: 0x9dc6ff, emissiveIntensity: 0.05 });
    var coal = new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.5 });
    var carrot = new THREE.MeshStandardMaterial({ color: 0xff8c1a, roughness: 0.55, emissive: 0xd85c00, emissiveIntensity: 0.25 });
    var redM = new THREE.MeshStandardMaterial({ color: 0xd02b2b, roughness: 0.6 });

    var b1 = new THREE.Mesh(new THREE.SphereGeometry(0.62, 22, 16), snowMatS);
    b1.position.y = 0.6; b1.castShadow = true; b1.receiveShadow = true; g.add(b1);
    var b2 = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 14), snowMatS);
    b2.position.y = 1.42; b2.castShadow = true; g.add(b2);
    var b3 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 14), snowMatS);
    b3.position.y = 1.99; b3.castShadow = true; g.add(b3);

    for (var e = 0; e < 2; e++) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), coal);
      eye.position.set(e === 0 ? -0.11 : 0.11, 2.05, 0.29);
      g.add(eye);
    }
    for (var m = 0; m < 5; m++) {
      var mouth = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), coal);
      var ang = -0.5 + m * 0.25;
      mouth.position.set(Math.sin(ang) * 0.19, 1.9 - Math.cos(ang) * 0.02, 0.285);
      g.add(mouth);
    }
    var nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 10), carrot);
    nose.position.set(0, 1.99, 0.36);
    nose.rotation.x = Math.PI / 2;
    g.add(nose);

    var brim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 18), coal);
    brim.position.y = 2.24; g.add(brim);
    var crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.36, 18), coal);
    crown.position.y = 2.43; g.add(crown);

    var scarf = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.075, 8, 20), redM);
    scarf.position.y = 1.74;
    scarf.rotation.x = Math.PI / 2;
    scarf.scale.set(1, 1, 0.75);
    g.add(scarf);
    var scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.07), redM);
    scarfTail.position.set(0.26, 1.52, 0.2);
    scarfTail.rotation.z = 0.25;
    g.add(scarfTail);

    var armMat = new THREE.MeshStandardMaterial({ color: 0x4a2f19, roughness: 0.95 });
    for (var a = 0; a < 2; a++) {
      var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.7, 6), armMat);
      arm.position.set((a === 0 ? -0.55 : 0.55), 1.5, 0);
      arm.rotation.z = (a === 0 ? 1 : -1) * 1.05;
      g.add(arm);
    }
    return g;
  }

  function addSnowman() {
    if (snowmen.length >= 5) return null;
    var g = makeSnowman();
    var a = rnd(0, TAU), r = rnd(4.6, 6.6);
    var px = Math.cos(a) * r, pz = Math.sin(a) * r;
    g.position.set(px, groundH(px, pz), pz);
    g.rotation.y = -a + Math.PI;
    g.scale.setScalar(0.01);
    world.add(g);
    g.userData = { t: 0, phase: rnd(0, TAU), baseScale: rnd(0.92, 1.25), baseY: g.position.y };
    snowmen.push(g);
    return g;
  }
  function knockSnowman(g, p) {
    var u = g.userData;
    if (!u || u.down) return;
    u.down = true;
    u.downT = 0;
    u.fall = u.fall || 0;
    var dx = g.position.x - camera.position.x, dz = g.position.z - camera.position.z;
    var L = Math.hypot(dx, dz) || 1;
    u.fdir = { x: dx / L, z: dz / L };
    bursts.push(new Burst(p.clone(), { color: 0xffffff, count: 26, speed: 4.0, size: 0.42, life: 0.9, grav: -4.2 }));
    bursts.push(new Burst(new THREE.Vector3(g.position.x, g.position.y + 1.2, g.position.z),
      { color: 0xd6ecff, count: 16, speed: 2.6, size: 0.55, life: 1.1, grav: -2.4 }));
    sfxSnowHit();
    addCount(1);
    if (Math.random() < 0.5) toast('⛄ 雪人被砸倒了！他 5 秒后自己爬起来', 1900);
  }

  function updateSnowmen(dt) {
    for (var i = 0; i < snowmen.length; i++) {
      var g = snowmen[i], u = g.userData;
      u.t += dt;
      if (u.target) g.position.lerp(u.target, 1 - Math.exp(-dt * 1.6));
      // 被雪球击倒 / 站起
      if (u.down) {
        u.downT += dt;
        if (u.downT > 5.0) u.down = false;
      }
      var tf = u.down ? 1 : 0;
      u.fall = lerp(u.fall || 0, tf, 1 - Math.exp(-dt * (u.down ? 8.0 : 3.6)));
      var fd = u.fdir || { x: 0, z: 1 };
      g.rotation.x = fd.z * 1.42 * u.fall;
      g.rotation.z = -fd.x * 1.42 * u.fall + (1 - u.fall) * Math.sin(ta * 0.9 + u.phase) * 0.032;
      g.position.y = u.baseY - 0.12 * u.fall;
      var k = Math.min(1, u.t * 1.6);
      var sc = u.baseScale * (k < 1 ? (0.6 + 0.5 * k) : 1 + Math.sin(ta * 1.2 + u.phase) * 0.015);
      g.scale.setScalar(Math.max(0.01, sc));
    }
  }

  /* ---------------- 驯鹿 ---------------- */
  function makeDeer(opt) {
    opt = opt || {};
    var g = new THREE.Group();
    var fur = new THREE.MeshStandardMaterial({ color: opt.color || 0x96602f, roughness: 0.82 });
    var furDark = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.86 });
    var antlerMat = new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 0.7 });

    var body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 11), fur);
    body.scale.set(1.5, 1.02, 0.92);
    body.position.set(-0.1, 1.02, 0);
    body.castShadow = true;
    g.add(body);

    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, 0.52, 9), fur);
    neck.position.set(0.44, 1.22, 0);
    neck.rotation.z = -0.5;
    g.add(neck);

    var head = new THREE.Group();
    head.position.set(0.62, 1.44, 0);
    var skull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), fur);
    skull.scale.set(1.35, 1.0, 0.9);
    head.add(skull);
    var muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), furDark);
    muzzle.position.set(0.19, -0.04, 0);
    muzzle.scale.set(1.35, 0.85, 0.9);
    head.add(muzzle);
    for (var e = 0; e < 2; e++) {
      var ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 6), fur);
      ear.position.set(-0.03, 0.17, (e ? 1 : -1) * 0.13);
      ear.rotation.set((e ? 1 : -1) * 0.5, 0, -0.35);
      head.add(ear);
    }
    for (var a = 0; a < 2; a++) {
      var sv = (a ? 1 : -1);
      var main = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.4, 5), antlerMat);
      main.position.set(-0.03, 0.3, sv * 0.08);
      main.rotation.set(sv * 0.32, 0, -0.12);
      head.add(main);
      for (var t = 0; t < 2; t++) {
        var tine = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.024, 0.2, 5), antlerMat);
        tine.position.set(0.03, 0.3 + t * 0.08, sv * 0.1);
        tine.rotation.set(sv * 0.3, 0, -1.0 + t * 0.55);
        head.add(tine);
      }
    }
    var noseMat = opt.redNose
      ? new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2a1a, emissiveIntensity: 2.8 })
      : new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.6 });
    var nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), noseMat);
    nose.position.set(0.3, -0.05, 0);
    head.add(nose);
    if (opt.redNose) {
      var ng = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xff5a4a,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85, fog: false }));
      ng.scale.set(0.55, 0.55, 1);
      ng.position.copy(nose.position);
      head.add(ng);
    }
    g.add(head);

    var legs = [];
    for (var l = 0; l < 4; l++) {
      var leg = new THREE.Group();
      leg.position.set(l < 2 ? 0.26 : -0.46, 0.82, (l % 2 ? 1 : -1) * 0.2);
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.044, 0.82, 7), fur);
      shaft.position.y = -0.41;
      leg.add(shaft);
      var hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 7), furDark);
      hoof.position.y = -0.8;
      leg.add(hoof);
      g.add(leg);
      legs.push(leg);
    }

    var tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 6), furDark);
    tail.position.set(-0.72, 1.16, 0);
    tail.rotation.z = 1.0;
    g.add(tail);

    g.userData.legs = legs;
    g.userData.head = head;
    return g;
  }

  /* ---------------- 圣诞老人 ---------------- */
  function buildSanta() {
    santa = new THREE.Group();
    var red = new THREE.MeshStandardMaterial({ color: 0xd3261f, roughness: 0.45, metalness: 0.1,
      emissive: 0x5a0805, emissiveIntensity: 0.42 });
    var white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    var gold = new THREE.MeshStandardMaterial({ color: 0xffd479, roughness: 0.28, metalness: 0.9,
      emissive: 0xffa93a, emissiveIntensity: 0.5 });
    var skin = new THREE.MeshStandardMaterial({ color: 0xf3c39b, roughness: 0.75 });
    var brown = new THREE.MeshStandardMaterial({ color: 0x6b4326, roughness: 0.9 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.7 });

    for (var i = 0; i < 2; i++) {
      var zz = (i === 0 ? 0.6 : -0.6);
      var pts = [
        new THREE.Vector3(-1.45, -0.34, zz), new THREE.Vector3(-0.7, -0.52, zz),
        new THREE.Vector3(0.25, -0.56, zz), new THREE.Vector3(1.0, -0.52, zz),
        new THREE.Vector3(1.32, -0.36, zz), new THREE.Vector3(1.3, -0.08, zz)
      ];
      var runner = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.052, 6, false), gold);
      santa.add(runner);
      for (var k = 0; k < 3; k++) {
        var sup = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.07), gold);
        sup.position.set(-1.0 + k * 0.85, -0.24, zz);
        santa.add(sup);
      }
    }
    var body = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.5, 1.12), red);
    body.position.set(-0.08, 0.02, 0);
    body.castShadow = true;
    santa.add(body);
    var topRail = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.07, 1.18), gold);
    topRail.position.set(-0.08, 0.3, 0);
    santa.add(topRail);
    var back = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 1.12), red);
    back.position.set(-1.24, 0.42, 0);
    santa.add(back);
    var backTop = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.14, 10), gold);
    backTop.rotation.x = Math.PI / 2;
    backTop.position.set(-1.24, 0.92, 0);
    santa.add(backTop);
    var cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.1, 16, 1, true, 0, Math.PI), red);
    cowl.rotation.x = Math.PI / 2;
    cowl.rotation.z = Math.PI;
    cowl.position.set(1.02, 0.14, 0);
    santa.add(cowl);
    var cowlLip = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 1.12, 16, 1, true, 0, Math.PI), gold);
    cowlLip.rotation.x = Math.PI / 2;
    cowlLip.rotation.z = Math.PI;
    cowlLip.scale.set(1.02, 1.02, 0.12);
    cowlLip.position.set(1.02, 0.14, 0);
    santa.add(cowlLip);
    var seat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.92), dark);
    seat.position.set(-0.45, 0.32, 0);
    santa.add(seat);

    var sack = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), brown);
    sack.scale.set(1.0, 1.15, 1.0);
    sack.position.set(-1.0, 0.62, 0);
    sack.castShadow = true;
    santa.add(sack);
    var sackTie = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 6, 12), gold);
    sackTie.rotation.x = Math.PI / 2;
    sackTie.position.set(-1.0, 0.94, 0);
    santa.add(sackTie);
    var miniGift = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x1f6fd6, roughness: 0.5 }));
    miniGift.position.set(-0.62, 0.5, 0.42);
    miniGift.rotation.y = 0.4;
    santa.add(miniGift);

    var sg = new THREE.Group();
    sg.position.set(-0.42, 0.72, 0);
    sg.rotation.y = Math.PI / 2;
    sg.scale.setScalar(1.12);
    var sBody = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), red);
    sBody.scale.set(1, 1.12, 0.95);
    sBody.castShadow = true;
    sg.add(sBody);
    var hem = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.43, 0.11, 16), white);
    hem.position.y = -0.36; sg.add(hem);
    var belt = new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.425, 0.15, 16), dark);
    belt.position.y = -0.02; sg.add(belt);
    var buckle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.05), gold);
    buckle.position.set(0, -0.02, 0.41); sg.add(buckle);
    for (var arm = 0; arm < 2; arm++) {
      var sv2 = (arm ? 1 : -1);
      var aM = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 4, 8), red);
      aM.position.set(0, 0.1, sv2 * 0.33);
      aM.rotation.x = sv2 * 0.85;
      sg.add(aM);
      var glove = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), white);
      glove.position.set(0.02, 0.26, sv2 * 0.44);
      sg.add(glove);
    }
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), skin);
    head.position.y = 0.6; sg.add(head);
    var beard = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 11), white);
    beard.position.set(0.03, 0.48, 0.08); beard.scale.set(1.05, 1.0, 0.9); sg.add(beard);
    var stache = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), white);
    stache.position.set(0.04, 0.58, 0.24); stache.scale.set(1.7, 0.6, 0.8); sg.add(stache);
    var hat = new THREE.Mesh(new THREE.ConeGeometry(0.265, 0.6, 14), red);
    hat.position.set(0.06, 0.95, -0.02); hat.rotation.z = -0.26; sg.add(hat);
    var hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.1, 14), white);
    hatBand.position.set(0.02, 0.77, -0.02); sg.add(hatBand);
    var pom = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), white);
    pom.position.set(0.24, 1.2, -0.02); sg.add(pom);
    santa.add(sg);

    var deerList = [];
    var deerDefs = [[1.8, 0.36], [1.8, -0.36], [2.72, 0.36], [2.72, -0.36]];
    for (var r = 0; r < deerDefs.length; r++) {
      var deer = makeDeer({ redNose: r === 0, color: r < 2 ? 0x9a6232 : 0x83512a });
      deer.position.set(deerDefs[r][0], 0.1, deerDefs[r][1]);
      deer.scale.setScalar(0.66);
      santa.add(deer);
      deerList.push(deer);
    }

    for (var rz = 0; rz < 2; rz++) {
      var zc = (rz === 0 ? 0.42 : -0.42);
      var rp = [
        new THREE.Vector3(-0.3, 0.95, zc * 0.8), new THREE.Vector3(0.6, 0.62, zc),
        new THREE.Vector3(1.62, 0.5, zc), new THREE.Vector3(1.78, 0.6, zc)
      ];
      var rein = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), 24, 0.022, 5, false), gold);
      santa.add(rein);
    }

    var halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xffe0a0,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, fog: false }));
    halo.scale.set(10, 6, 1);
    halo.position.set(1.4, 0.3, 0);
    santa.add(halo);

    var hitM = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.8, 2.4),
      new THREE.MeshBasicMaterial({ visible: false }));
    hitM.position.set(1.0, 0.9, 0);
    santa.add(hitM);

    santa.scale.setScalar(1.05);
    santa.visible = false;
    santaLayer.add(santa);

    var N = 70;
    var tp = new Float32Array(N * 3), tc = new Float32Array(N * 3);
    var tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    var tm = new THREE.PointsMaterial({ size: 0.9, map: TEX_GLOW, vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85, fog: false });
    var trail = new THREE.Points(tg, tm);
    trail.frustumCulled = false;
    scene.add(trail);

    santa.userData = { active: false, t: 0, dur: 3.5, trail: trail, trailPos: tp, trailCol: tc, N: N, deer: deerList };
  }

  function launchSanta() {
    if (santa.userData.active) return;
    var u = santa.userData;
    u.active = true; u.t = 0;

    var dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    var right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    right.normalize();
    var up = new THREE.Vector3().crossVectors(right, dir).normalize();

    var dist = 26;
    var halfH = Math.tan(camera.fov * Math.PI / 360) * dist;
    var halfW = halfH * camera.aspect;
    var center = camera.position.clone().addScaledVector(dir, dist).addScaledVector(up, halfH * 0.36);
    var halfLen = Math.max(2.4, Math.min(halfW * 0.95, 11));

    u.from = center.clone().addScaledVector(right, -halfLen);
    u.to = center.clone().addScaledVector(right, halfLen).add(new THREE.Vector3(0, 0.6, 0));
    u.baseRot = Math.atan2(-right.z, right.x);
    u.gone = false;

    santa.rotation.y = u.baseRot;
    santa.visible = true;
    santa.position.copy(u.from);
    toast('🎅 圣诞老人飞过夜空！点他试试', 2600);
    for (var i = 0; i < u.N; i++) {
      u.trailPos[i * 3] = u.from.x; u.trailPos[i * 3 + 1] = u.from.y; u.trailPos[i * 3 + 2] = u.from.z;
      u.trailCol[i * 3] = 0; u.trailCol[i * 3 + 1] = 0; u.trailCol[i * 3 + 2] = 0;
    }
    sfxSanta();
  }
  function updateSanta(dt) {
    var u = santa.userData;
    if (!u.active) return;
    u.t += dt;
    var p = clamp(u.t / u.dur, 0, 1);
    santa.position.lerpVectors(u.from, u.to, p);
    santa.position.y += Math.sin(p * Math.PI) * 1.6 + Math.sin(ta * 4) * 0.28;
    santa.rotation.y = (u.baseRot || 0) + Math.sin(ta * 3) * 0.05;
    santa.rotation.z = Math.sin(ta * 2.2) * 0.055;

    if (u.deer) {
      for (var di = 0; di < u.deer.length; di++) {
        var dg = u.deer[di], dph = di * 1.1;
        var legs = dg.userData.legs;
        for (var li = 0; li < legs.length; li++) {
          legs[li].rotation.z = Math.sin(ta * 11 + dph + (li % 2 ? Math.PI : 0) + (li < 2 ? 0 : 0.7)) * 0.6;
        }
        dg.position.y = 0.1 + Math.abs(Math.sin(ta * 5.5 + dph)) * 0.1;
        dg.userData.head.rotation.z = Math.sin(ta * 5.5 + dph) * 0.09;
      }
    }
    var tp = u.trailPos, tc = u.trailCol, N = u.N;
    for (var i = N - 1; i > 0; i--) {
      tp[i * 3] = tp[(i - 1) * 3];
      tp[i * 3 + 1] = tp[(i - 1) * 3 + 1];
      tp[i * 3 + 2] = tp[(i - 1) * 3 + 2];
    }
    tp[0] = santa.position.x; tp[1] = santa.position.y - 0.6; tp[2] = santa.position.z;
    for (var k = 0; k < N; k++) {
      var f = Math.pow(1 - k / N, 1.8) * 0.9;
      tc[k * 3] = f; tc[k * 3 + 1] = f * 0.85; tc[k * 3 + 2] = f * 0.6;
    }
    u.trail.geometry.attributes.position.needsUpdate = true;
    u.trail.geometry.attributes.color.needsUpdate = true;

    if (p >= 1) {
      u.active = false;
      santa.visible = false;
      for (var z = 0; z < N; z++) { tc[z * 3] = tc[z * 3 + 1] = tc[z * 3 + 2] = 0; }
      u.trail.geometry.attributes.color.needsUpdate = true;
    }
  }

  /* ---------------- 雪 ---------------- */
  function buildSnow() {
    var N = 1900;
    snowPos = new Float32Array(N * 3);
    snowSp = new Float32Array(N);
    snowPh = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      snowPos[i * 3] = rnd(-32, 32);
      snowPos[i * 3 + 1] = rnd(0, 32);
      snowPos[i * 3 + 2] = rnd(-32, 32);
      snowSp[i] = rnd(0.9, 2.6);
      snowPh[i] = rnd(0, TAU);
    }
    snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    snowMat = new THREE.PointsMaterial({ size: 0.3, map: TEX_SOFT, color: 0xffffff,
      transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
    var pts = new THREE.Points(snowGeo, snowMat);
    pts.frustumCulled = false;
    scene.add(pts);
    snowPoints = pts;
  }

  function updateSnow(dt) {
    var N = snowPos.length / 3;
    var mul = S.snowBoost;
    snowMat.size = lerp(snowMat.size, S.snowBoost > 1.5 ? 0.58 : 0.34, dt * 3);
    for (var i = 0; i < N; i++) {
      var ix = i * 3;
      snowPos[ix + 1] -= snowSp[i] * mul * dt;
      snowPos[ix] += Math.sin(ta * 0.8 + snowPh[i]) * 0.42 * dt;
      snowPos[ix + 2] += Math.cos(ta * 0.6 + snowPh[i]) * 0.42 * dt;
      if (S.crystal) {
        var cx = snowPos[ix], cy = snowPos[ix + 1] - 5.4, cz = snowPos[ix + 2];
        var d = Math.sqrt(cx * cx + cy * cy + cz * cz);
        if (d > 5.0) {
          var f2 = 5.0 / d;
          snowPos[ix] *= f2;
          snowPos[ix + 1] = 5.4 + cy * f2;
          snowPos[ix + 2] *= f2;
        }
        if (snowPos[ix + 1] < 0.2) {
          snowPos[ix] = rnd(-2.0, 2.0);
          snowPos[ix + 1] = rnd(7.4, 9.9);
          snowPos[ix + 2] = rnd(-2.0, 2.0);
        }
      } else if (snowPos[ix + 1] < -2) {
        snowPos[ix] = rnd(-32, 32);
        snowPos[ix + 1] = rnd(28, 36);
        snowPos[ix + 2] = rnd(-32, 32);
      }
    }
    snowGeo.attributes.position.needsUpdate = true;
  }

  /* ---------------- 事件 ---------------- */
  var EVENTS = [
    { id: 'snow', run: function () { S.snowBoost = 2.6; toast('❄️ 暴雪降临 · 雪落满枝'); } },
    { id: 'theme', run: function () {
        var n = S.theme;
        while (n === S.theme) n = (Math.random() * THEMES.length) | 0;
        setTheme(n, true);
        bursts.push(new Burst(new THREE.Vector3(0, 6, 0), { color: THEMES[n].orn[0], count: 44, speed: 7, size: 0.7, life: 1.5, grav: -2 }));
      } },
    { id: 'snowman', run: function () {
        var s = addSnowman();
        if (s) toast('⛄ 雪人来陪你过节啦');
        else toast('⛄ 雪人已经堆满雪原啦');
      } },
    { id: 'giftRain', run: function () { rainGifts(5); toast('🎁 礼物雨！圣诞老人撒下了礼物'); } },
    { id: 'firework', run: function () { fireworks(); toast('🎆 圣诞烟花在夜空绽放'); } },
    { id: 'meteor', run: function () { meteorShower(); toast('🌠 流星划过圣诞夜'); } },
    { id: 'sparkle', run: function () {
        toast('✨ 星尘洒落 · 树梢在发光');
        for (var i = 0; i < 3; i++) {
          bursts.push(new Burst(new THREE.Vector3(rnd(-2, 2), rnd(4, 8), rnd(-2, 2)),
            { color: 0xfff0b0, count: 30, speed: 3.4, size: 0.5, life: 1.6, grav: -0.6 }));
        }
      } },
    { id: 'bell', run: function () { bellRing(); toast('🔔 教堂钟声响起 · 圣诞快乐'); } },
    { id: 'carol', run: function () { playJingle(); toast('🎵 铃儿响叮当 · 一起唱吧'); } }
  ];

  function randomEvent() {
    var e = EVENTS[(Math.random() * EVENTS.length) | 0];
    e.run();
  }

  function rainGifts(n) {
    for (var i = 0; i < n; i++) {
      setTimeout(function () {
        var aa = rnd(0, TAU), rr2 = rnd(4.3, 6.2), x = Math.cos(aa) * rr2, z = Math.sin(aa) * rr2;
        var g = spawnGift(new THREE.Vector3(x, rnd(9, 14), z), new THREE.Vector3(0, -1, 0));
        if (g) g.scale.setScalar(1);
      }, i * 130);
    }
  }

  function fireworks() {
    var colors = [0xffd166, 0xff6b82, 0x7fffd4, 0x9fd8ff, 0xffb0e0];
    for (var i = 0; i < 6; i++) {
      (function (k) {
        setTimeout(function () {
          var p = new THREE.Vector3(rnd(-16, 16), rnd(14, 24), rnd(-26, -8));
          bursts.push(new Burst(p, { color: colors[k % colors.length], count: 60, speed: 10, size: 0.85, life: 1.9, grav: -1.2 }));
          bursts.push(new Burst(p, { color: 0xffffff, count: 12, speed: 3, size: 1.4, life: 0.6, grav: 0 }));
          sfxBoom();
        }, k * 260);
      })(i);
    }
  }

  function meteorShower() {
    for (var i = 0; i < 5; i++) {
      (function (k) { setTimeout(function () { createMeteor(); }, k * 320); })(i);
    }
  }

  function createMeteor() {
    var N = 26;
    var p = new Float32Array(N * 3), c = new Float32Array(N * 3);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    var m = new THREE.PointsMaterial({ size: 0.75, map: TEX_GLOW, vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95, fog: false });
    var pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
    var start = new THREE.Vector3(rnd(-40, 10), rnd(28, 40), rnd(-70, -40));
    var dir = new THREE.Vector3(rnd(0.4, 0.9), rnd(-0.55, -0.3), rnd(-0.2, 0.2)).normalize();
    meteors.push({ obj: pts, geo: g, mat: m, head: start.clone(), dir: dir, t: 0, dur: rnd(1.1, 1.7), N: N });
  }

  function updateMeteors(dt) {
    for (var i = meteors.length - 1; i >= 0; i--) {
      var mt = meteors[i];
      mt.t += dt;
      var k = mt.t / mt.dur;
      if (k >= 1) {
        scene.remove(mt.obj); mt.geo.dispose(); mt.mat.dispose();
        meteors.splice(i, 1);
        continue;
      }
      mt.head.addScaledVector(mt.dir, dt * 42);
      var p = mt.geo.attributes.position.array, c = mt.geo.attributes.color.array;
      for (var j = 0; j < mt.N; j++) {
        var f = j / mt.N;
        p[j * 3] = mt.head.x - mt.dir.x * f * 9;
        p[j * 3 + 1] = mt.head.y - mt.dir.y * f * 9;
        p[j * 3 + 2] = mt.head.z - mt.dir.z * f * 9;
        var b = Math.pow(1 - f, 1.7) * Math.min(1, k * 6);
        c[j * 3] = b; c[j * 3 + 1] = b * 0.95; c[j * 3 + 2] = b * 0.8;
      }
      mt.geo.attributes.position.needsUpdate = true;
      mt.geo.attributes.color.needsUpdate = true;
    }
  }

  function bellRing() {
    var geo = new THREE.TorusGeometry(1, 0.055, 8, 60);
    var mat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false });
    var m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = groundH(0, 0) + 0.3;
    scene.add(m);
    rings.push({ obj: m, t: 0, dur: 2.2, mat: mat, geo: geo });
    tone(392, 1.6, 'sine', 0.14); tone(587, 1.6, 'sine', 0.09, 0.03); tone(784, 1.4, 'sine', 0.06, 0.06);
  }
  function updateRings(dt) {
    for (var i = rings.length - 1; i >= 0; i--) {
      var r = rings[i];
      r.t += dt;
      var k = r.t / r.dur;
      if (k >= 1) { scene.remove(r.obj); r.geo.dispose(); r.mat.dispose(); rings.splice(i, 1); continue; }
      var sc = 1 + k * 11;
      r.obj.scale.set(sc, sc, 1);
      r.mat.opacity = (1 - k) * 0.75;
    }
  }

  /* ---------------- 水晶球 ---------------- */
  function enterCrystal() {
    if (S.crystal) return;
    S.crystal = true;
    addCount(0);
    banner('❄ 水晶圣诞球 ❄', '10000 次祝福 · 整个圣诞被装进了水晶球');
    sfxMilestone();
    setTimeout(function () { tone(1046, 2.2, 'sine', 0.09); tone(1568, 2.4, 'sine', 0.05, 0.1); }, 700);

    WORLD_SCALE_T = 0.72;
    WORLD_Y_T = 0.6;
    orbit.tRadius = 18.5;
    orbit.tPhi = 1.18;
    orbit.tTheta = 0.5;
    orbit.tTarget.set(0, 4.4, 0);

    for (var si = 0; si < snowmen.length; si++) {
      var sm = snowmen[si];
      var sa = Math.atan2(sm.position.z, sm.position.x);
      var sr = rnd(1.3, 2.4);
      sm.userData.target = new THREE.Vector3(Math.cos(sa) * sr, groundH(Math.cos(sa) * sr, Math.sin(sa) * sr) * 0.6, Math.sin(sa) * sr);
    }

    titleEl.querySelector('h1').textContent = '水晶圣诞球';
    titleEl.querySelector('p').textContent = '拖动旋转 · 双指缩放 · 雪花在水晶球里飞旋';
    titleEl.classList.add('hide');
    hintEl.classList.add('hide');

    crystalGroup = new THREE.Group();
    scene.add(crystalGroup);

    var discMat = new THREE.MeshStandardMaterial({ color: 0xf2fbff, roughness: 0.6, metalness: 0.02 });
    var disc = new THREE.Mesh(new THREE.CircleGeometry(2.45, 64), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.6;
    disc.receiveShadow = true;
    crystalGroup.add(disc);
    var dome = new THREE.Mesh(new THREE.SphereGeometry(2.45, 48, 16, 0, TAU, 0, Math.PI / 2), discMat);
    dome.scale.set(1, 0.26, 1);
    dome.position.y = 0.56;
    crystalGroup.add(dome);

    var glassMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0xbfe6ff) }, uPower: { value: 2.6 } },
      vertexShader: [
        'varying vec3 vN; varying vec3 vV;',
        'void main(){ vec4 wp = modelMatrix * vec4(position,1.0);',
        'vN = normalize(mat3(modelMatrix) * normal);',
        'vV = normalize(cameraPosition - wp.xyz);',
        'gl_Position = projectionMatrix * viewMatrix * wp; }'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor; uniform float uPower; varying vec3 vN; varying vec3 vV;',
        'void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);',
        'float spec = pow(max(dot(normalize(vN), normalize(vec3(0.4,0.8,0.6))), 0.0), 40.0);',
        'vec3 c = uColor * (f * 0.85 + 0.04) + vec3(1.0) * spec * 0.6;',
        'gl_FragColor = vec4(c, clamp(f * 0.85 + 0.05 + spec * 0.5, 0.0, 1.0));',
        '#include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    var glass = new THREE.Mesh(new THREE.SphereGeometry(4.8, 64, 48), glassMat);
    glass.position.y = 4.7;
    glass.renderOrder = 3;
    crystalGroup.add(glass);
    crystalGlass = glass;

    var hi = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xffffff,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, fog: false }));
    hi.scale.set(2.6, 2.6, 1);
    hi.position.set(-1.7, 6.9, 3.4);
    crystalGroup.add(hi);

    var baseMat = new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.35, metalness: 0.55 });
    var base = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.42, 1.3, 64), baseMat);
    base.position.y = -0.68;
    base.castShadow = true; base.receiveShadow = true;
    crystalGroup.add(base);
    var ringMat = new THREE.MeshStandardMaterial({ color: 0xffd479, roughness: 0.2, metalness: 1.0,
      emissive: 0xffa93a, emissiveIntensity: 0.6 });
    var ring1 = new THREE.Mesh(new THREE.TorusGeometry(3.01, 0.07, 10, 80), ringMat);
    ring1.rotation.x = Math.PI / 2; ring1.position.y = -0.06; crystalGroup.add(ring1);
    var ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.43, 0.07, 10, 80), ringMat);
    ring2.rotation.x = Math.PI / 2; ring2.position.y = -1.3; crystalGroup.add(ring2);

    backdropGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0x88ccff,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.28, fog: false }));
    backdropGlow.scale.set(21, 21, 1);
    backdropGlow.position.set(0, 4.2, -5.5);
    scene.add(backdropGlow);

    bursts.push(new Burst(new THREE.Vector3(0, 6, 0), { color: 0xbfe6ff, count: 90, speed: 9, size: 0.9, life: 2.2, grav: -0.8 }));
    bursts.push(new Burst(new THREE.Vector3(0, 4, 0), { color: 0xffe9a8, count: 60, speed: 6, size: 0.8, life: 2.4, grav: -0.4 }));

    pineMat.transparent = true; pineTrunkMat.transparent = true;
    terrainMat.transparent = true;
    FADE_OUT = 1;
  }

  var WORLD_SCALE_T = 1, WORLD_SCALE = 1, FADE_OUT = 0, WORLD_Y_T = 0, WORLD_Y = 0;

  /* ---------------- 输入 ---------------- */
  var raycaster, pointers = {}, drag = null, pinchDist = 0, holdTimer = null, wasPinch = false;
  var starHoldT = null, starHolding = false, suppressTap = false;

  function bindInput() {
    raycaster = new THREE.Raycaster();
    dom.style.touchAction = 'none';

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    dom.addEventListener('touchstart', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    dom.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    dom.addEventListener('wheel', function (e) {
      e.preventDefault();
      orbit.tRadius = clamp(orbit.tRadius + e.deltaY * 0.012, 9, 34);
    }, { passive: false });
    window.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function ptrDist() {
    var k = Object.keys(pointers);
    if (k.length < 2) return 0;
    var a = pointers[k[0]], b = pointers[k[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function pickRay(cx, cy) {
    var r = dom.getBoundingClientRect();
    var ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster;
  }

  function onDown(e) {
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var n = Object.keys(pointers).length;
    if (n === 1) {
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0, t0: performance.now() };
      wasPinch = false;
      suppressTap = false;
      // 长按树顶星
      if (!S.crystal) {
        pickRay(e.clientX, e.clientY);
        var hit = raycaster.intersectObject(starHit);
        if (hit.length) {
          starHolding = true;
          clearTimeout(starHoldT);
          starHoldT = setTimeout(function () {
            if (starHolding) { runLightShow(); suppressTap = true; }
          }, 400);
        }
      }
    } else if (n === 2) {
      wasPinch = true;
      pinchDist = ptrDist();
    }
    orbit.idle = 0;
  }

  function onMove(e) {
    if (!pointers[e.pointerId]) return;
    var prev = pointers[e.pointerId];
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var n = Object.keys(pointers).length;
    if (n >= 2) {
      var d = ptrDist();
      if (pinchDist > 0) {
        var f = pinchDist / Math.max(d, 1);
        orbit.tRadius = clamp(orbit.tRadius * (1 + (f - 1) * 0.55), 8.5, 36);
      }
      pinchDist = d;
      drag = null;
      starHolding = false; clearTimeout(starHoldT);
      return;
    }
    if (drag) {
      var dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 10) { starHolding = false; clearTimeout(starHoldT); }
      orbit.tTheta -= dx * 0.0072 * SET.sens;
      orbit.tPhi = clamp(orbit.tPhi - dy * 0.0058 * SET.sens, 0.46, 1.46);
      orbit.idle = 0;
    }
  }

  function onUp(e) {
    var had = pointers[e.pointerId];
    delete pointers[e.pointerId];
    var n = Object.keys(pointers).length;
    if (n < 2) pinchDist = 0;
    starHolding = false; clearTimeout(starHoldT);
    if (!had) return;
    if (drag && !wasPinch && n === 0) {
      var dtm = performance.now() - drag.t0;
      if (!suppressTap && drag.moved < 12 && dtm < 520) {
        handleTap(had.x !== undefined ? had.x : e.clientX, had.y !== undefined ? had.y : e.clientY);
      }
      drag = null;
    }
    if (n === 0) drag = null;
    suppressTap = false;
  }

  function handleTap(cx, cy) {
    var r = pickRay(cx, cy);

    // 1. 礼盒
    var giftHit = null, gd = 1e9;
    for (var i = 0; i < gifts.length; i++) {
      var hits = raycaster.intersectObject(gifts[i], true);
      if (hits.length && hits[0].distance < gd) { gd = hits[0].distance; giftHit = gifts[i]; }
    }
    if (giftHit) { openGift(giftHit, raycaster.ray.at(gd, new THREE.Vector3())); return; }

    // 2. 圣诞老人
    if (santa.userData.active) {
      var sh = raycaster.intersectObject(santa, true);
      if (sh.length) { tapSanta(sh[0].point); return; }
    }

    // 3. 星星（点一下：星光）
    var sth = raycaster.intersectObject(starHit);
    if (sth.length) {
      bursts.push(new Burst(sth[0].point.clone(), { color: 0xfff0c0, count: 18, speed: 3, size: 0.45, life: 0.9, grav: -1.2 }));
      sfxChime();
      return;
    }

    // 3.5 雪人 → 一球砸倒
    var smHit = null, smD = 1e9;
    for (var qi = 0; qi < snowmen.length; qi++) {
      var qh = raycaster.intersectObject(snowmen[qi], true);
      if (qh.length && qh[0].distance < smD) { smD = qh[0].distance; smHit = snowmen[qi]; }
    }
    if (smHit) {
      throwSnowball(raycaster.ray.at(Math.max(smD - 0.18, 0.5), new THREE.Vector3()), false, smHit);
      return;
    }

    // 4. 圣诞树 → 丢雪球
    var th = raycaster.intersectObject(treeGroup, true);
    if (th.length) { throwSnowball(th[0].point, true); return; }

    // 5. 空地 → 雪球砸地
    var gh = raycaster.intersectObject(terrainMesh);
    if (gh.length) { throwSnowball(gh[0].point, false); }
  }

  function tiltImpulse(power) {
    var a = rnd(0, TAU);
    var p = rnd(0.75, 1.25) * (power || 1);
    tilt.vx += Math.cos(a) * p;
    tilt.vz += Math.sin(a) * p;
  }

  function openGift(g, point) {
    addCount(1);
    sfxGift();
    bursts.push(new Burst(point, { color: 0xffe9a8, count: 42, speed: 6, size: 0.6, life: 1.2, grav: -3 }));
    bursts.push(new Burst(point, { color: 0xffffff, count: 16, speed: 3, size: 0.9, life: 0.7, grav: 0 }));
    removeGift(g);
    randomEvent();
  }

  function tapSanta(p) {
    var u = santa.userData;
    addCount(1);
    sfxSanta();
    for (var i = 0; i < 3; i++) {
      bursts.push(new Burst(p.clone(), { color: [0xffe0a0, 0xffffff, 0xff8a5a][i], count: 40,
        speed: 7 + i * 2, size: 0.7 + i * 0.2, life: 1.2, grav: -1.2 }));
    }
    spawnSantaPoof(p);
    u.active = false;
    santa.visible = false;
    for (var k = 0; k < u.N; k++) { u.trailCol[k * 3] = u.trailCol[k * 3 + 1] = u.trailCol[k * 3 + 2] = 0; }
    u.trail.geometry.attributes.color.needsUpdate = true;
    toast('🎅 圣诞老人化作一片金光 · 掉落了礼物！', 2400);
    var a1 = rnd(0, TAU), r1 = rnd(4.6, 6.2);
    var g1 = spawnGift(new THREE.Vector3(Math.cos(a1) * r1, rnd(11, 13), Math.sin(a1) * r1), new THREE.Vector3(Math.cos(a1) * 0.6, -1.2, Math.sin(a1) * 0.6));
    if (g1) g1.scale.setScalar(1);
    setTimeout(function () {
      var a2 = rnd(0, TAU), r2 = rnd(4.6, 6.4);
      var g2 = spawnGift(new THREE.Vector3(Math.cos(a2) * r2, rnd(12, 14), Math.sin(a2) * r2), new THREE.Vector3(Math.cos(a2) * 0.6, -1, Math.sin(a2) * 0.6));
      if (g2) g2.scale.setScalar(1);
    }, 220);
  }

  var santaPoof = null, santaPoofT = -1, santaPoofPos = new THREE.Vector3();
  function spawnSantaPoof(p) {
    if (!santaPoof) {
      santaPoof = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xfff0c0,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 1, fog: false }));
      scene.add(santaPoof);
      santaPoof.visible = false;
    }
    santaPoofPos.copy(p);
    santaPoof.position.copy(p);
    santaPoofT = 0;
    santaPoof.visible = true;
  }
  function updatePoof(dt) {
    if (santaPoofT < 0) return;
    santaPoofT += dt;
    var k = santaPoofT / 0.6;
    if (k >= 1) { santaPoofT = -1; santaPoof.visible = false; return; }
    santaPoof.position.copy(santaPoofPos);
    santaPoof.scale.setScalar(2 + k * 16);
    santaPoof.material.opacity = (1 - k) * 0.95;
  }

  /* ---------------- 灯光秀 ---------------- */
  var show = { on: false, t: 0 };
  function runLightShow() {
    if (show.on) return;
    show.on = true; show.t = 0;
    toast('✨ 灯闪两下…然后熄灭，再全亮！', 2600);
    playJingle();
    bursts.push(new Burst(new THREE.Vector3(0, 7, 0), { color: 0xffe9a8, count: 54, speed: 7, size: 0.8, life: 1.7, grav: -1 }));
    sfxMilestone();
  }

  /* ---------------- UI ---------------- */
  function bindUI() {
    document.getElementById('btnReset').addEventListener('click', function () {
      orbit.tTheta = 0.62; orbit.tPhi = 1.12;
      orbit.tRadius = S.crystal ? 19.5 : 18.5;
      orbit.tTarget.copy(S.crystal ? new THREE.Vector3(0, 4.6, 0) : new THREE.Vector3(0, 4.0, 0));
      toast('视角已重置');
    });
    var bs = document.getElementById('btnSound');
    bs.addEventListener('click', function () {
      S.sound = !S.sound;
      bs.classList.toggle('off', !S.sound);
      bs.textContent = S.sound ? '🔊' : '🔇';
      if (S.sound) { sfxChime(); bgmStart(); } else { bgmPause(); }
    });

    counterEl.addEventListener('pointerdown', function () {
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        if (!S.crystal) { toast('✨ 彩蛋：预览水晶球结局'); enterCrystal(); }
      }, 1000);
    });
    counterEl.addEventListener('pointerup', function () { clearTimeout(holdTimer); });
    counterEl.addEventListener('pointerleave', function () { clearTimeout(holdTimer); });
  }

  function bindSettings() {
    var panel = document.getElementById('settings');
    var btn = document.getElementById('btnSettings');
    var close = document.getElementById('sClose');
    var segQ = document.getElementById('segQ');
    var sFov = document.getElementById('sFov'), sFovV = document.getElementById('sFovV');
    var sSens = document.getElementById('sSens'), sSensV = document.getElementById('sSensV');
    var sBri = document.getElementById('sBri'), sBriV = document.getElementById('sBriV');

    function openPanel(v) {
      panel.classList.toggle('show', v);
      btn.classList.toggle('on', v);
    }
    btn.addEventListener('click', function () { openPanel(!panel.classList.contains('show')); });
    close.addEventListener('click', function () { openPanel(false); });
    dom.addEventListener('pointerdown', function () {
      if (panel.classList.contains('show')) openPanel(false);
    });

    function markQ() {
      var bs = segQ.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('sel', bs[i].getAttribute('data-v') === SET.quality);
    }
    segQ.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var v = t.getAttribute('data-v');
      if (!v) return;
      SET.quality = v; markQ(); applySettings(); saveSettings();
      toast('画质：' + (v === 'low' ? '低（省电流畅）' : v === 'mid' ? '中（均衡）' : '高（细腻）'));
    });

    sFov.value = SET.fov; sFovV.textContent = SET.fov + '°';
    sFov.addEventListener('input', function () {
      SET.fov = +sFov.value; sFovV.textContent = SET.fov + '°';
      camera.fov = SET.fov; camera.updateProjectionMatrix(); saveSettings();
    });
    sSens.value = Math.round(SET.sens * 100); sSensV.textContent = SET.sens.toFixed(1) + '×';
    sSens.addEventListener('input', function () {
      SET.sens = +sSens.value / 100; sSensV.textContent = SET.sens.toFixed(1) + '×'; saveSettings();
    });
    sBri.value = Math.round(SET.bright * 100); sBriV.textContent = Math.round(SET.bright * 100) + '%';
    sBri.addEventListener('input', function () {
      SET.bright = +sBri.value / 100; sBriV.textContent = Math.round(SET.bright * 100) + '%';
      renderer.toneMappingExposure = 1.03 * SET.bright; saveSettings();
    });

    markQ();
  }

  /* ---------------- 主循环 ---------------- */
  var ta = 0;
  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    ta += dt;
    S.snowT += dt;

    S.fpsAcc += dt; S.fpsN++;
    // 帧率看门狗：两档降级（先降采样，再关阴影），只在确实跑不动时动
    if (S.fpsAcc > 2.0) {
      var avg = S.fpsAcc / S.fpsN;
      S.tune = S.tune || 0;
      if (avg > 0.030 && S.tune < 2) {
        S.tune++;
        if (S.tune === 1) {
          if (renderer.getPixelRatio() > 1.25) renderer.setPixelRatio(1.25);
        } else {
          renderer.setPixelRatio(1.0);
          renderer.shadowMap.enabled = false;
          if (dirLight) dirLight.castShadow = false;
        }
      }
      S.fpsAcc = 0; S.fpsN = 0;
      S.tuned = true;
    }

    // 主题过渡
    var kk = 1 - Math.exp(-dt * 3.2);
    themeNow.skyTop.lerp(themeTarget.skyTop, kk);
    themeNow.skyBot.lerp(themeTarget.skyBot, kk);
    themeNow.fog.lerp(themeTarget.fog, kk);
    themeNow.ground.lerp(themeTarget.ground, kk);
    themeNow.hemi.lerp(themeTarget.hemi, kk);
    themeNow.dir.lerp(themeTarget.dir, kk);
    themeNow.treeDark.lerp(themeTarget.treeDark, kk);
    themeNow.treeLight.lerp(themeTarget.treeLight, kk);
    themeNow.treeSnow.lerp(themeTarget.treeSnow, kk);
    themeNow.star.lerp(themeTarget.star, kk);
    applyThemeColors();
    if (Math.abs(themeNow.treeDark.r - themeTarget.treeDark.r) + Math.abs(themeNow.treeDark.g - themeTarget.treeDark.g) +
        Math.abs(themeNow.treeDark.b - themeTarget.treeDark.b) > 0.003) updateFoliageColors();

    // 树倾斜（阻尼弹簧）
    var K = 58, C = 4.4;
    tilt.vx += (-K * tilt.x - C * tilt.vx) * dt;
    tilt.vz += (-K * tilt.z - C * tilt.vz) * dt;
    tilt.x += tilt.vx * dt;
    tilt.z += tilt.vz * dt;
    tilt.x = clamp(tilt.x, -0.14, 0.14);
    tilt.z = clamp(tilt.z, -0.14, 0.14);
    treePivot.rotation.set(tilt.z * 0.9, 0, -tilt.x * 0.9);

    // 树上积雪融化（3 秒）
    meltPatches();
    if (S.snowCover > 0) {
      var scPrev = S.snowCover;
      S.snowCover = Math.max(0, S.snowCover - dt * 0.20);
      if (Math.abs(scPrev - S.snowCover) > 0.0015) updateFoliageColors();
    }

    // 树顶星
    var pulse = 0.85 + Math.sin(ta * 1.7) * 0.15;
    if (starGlow) starGlow.scale.setScalar(2.4 * pulse);
    if (starHalo) starHalo.scale.setScalar(4.6 * (0.9 + Math.sin(ta * 1.1) * 0.1));
    starMesh.getWorldPosition(tmpV);
    starMesh.rotation.y = Math.atan2(camera.position.x - tmpV.x, camera.position.z - tmpV.z);

    // 灯光秀状态机
    var lv = 1;
    if (show.on) {
      show.t += dt;
      var t = show.t;
      if (t < 1.25) {
        lv = (Math.sin(t * 26.0) > 0) ? 1 : 0.06;      // 闪两下
      } else if (t < 3.25) {
        lv = 0.0;                                       // 熄灭 2 秒
      } else if (t < 13.4) {
        lv = 1;                                         // 全亮
      } else {
        show.on = false; lv = 1;
      }
    }
    var breath = 0.72 + Math.sin(ta * 2.6) * 0.22;
    garlandBulbs.material.opacity = (show.on ? lv : breath) * 0.98;
    ornGlow.material.opacity = (show.on ? lv : 0.6) * 0.62;
    lightsBalls.material.emissiveIntensity = 0.15 + 2.2 * lv;
    garlandMesh.material.emissiveIntensity = 0.08 + 0.5 * lv;
    garlandMesh2.material.emissiveIntensity = 0.08 + 0.5 * lv;
    treeLightP.intensity = 3 + 19 * lv * (0.92 + Math.sin(ta * 2.2) * 0.08);
    starLight.intensity = 4 + 14 * lv;
    if (starGlow) starGlow.material.opacity = 0.12 + 0.45 * lv;

    // 圣诞老人
    S.santaCd += dt;
    if (!santa.userData.active && S.santaCd > S.nextSanta) {
      S.santaCd = 0;
      S.nextSanta = rnd(12, 22);
      if (Math.random() < 0.2) launchSanta();
    }
    updateSanta(dt);
    updatePoof(dt);

    // 世界缩放（水晶球）
    WORLD_SCALE = lerp(WORLD_SCALE, WORLD_SCALE_T, 1 - Math.exp(-dt * 2.2));
    world.scale.setScalar(WORLD_SCALE);
    WORLD_Y = lerp(WORLD_Y, WORLD_Y_T, 1 - Math.exp(-dt * 2.2));
    world.position.y = WORLD_Y;
    if (S.crystal) {
      if (FADE_OUT > 0.001) {
        FADE_OUT = lerp(FADE_OUT, 0, 1 - Math.exp(-dt * 2.6));
        pineMat.opacity = FADE_OUT;
        pineTrunkMat.opacity = FADE_OUT;
        terrainMat.opacity = FADE_OUT * 0.9;
      } else {
        pineGroup.visible = false;
        terrainMesh.visible = false;
        driftGroup.visible = false;
      }
      if (backdropGlow) backdropGlow.material.opacity = 0.22 + Math.sin(ta * 0.8) * 0.05;
    }

    updateBalls(dt);
    updateGifts(dt);
    updateSnowmen(dt);
    updateSnow(dt);
    updateMeteors(dt);
    updateRings(dt);

    for (var i = bursts.length - 1; i >= 0; i--) {
      if (!bursts[i].update(dt)) { bursts[i].dispose(); bursts.splice(i, 1); }
    }

    S.snowBoost = lerp(S.snowBoost, 1, 1 - Math.exp(-dt * 0.35));

    starA.material.opacity = 0.72 + Math.sin(ta * 1.1) * 0.16;
    starB.material.opacity = 0.55 + Math.sin(ta * 0.7 + 1.3) * 0.14;

    // 相机
    orbit.idle += dt;
    if (orbit.idle > 7 && !drag) orbit.tTheta += dt * 0.055;
    orbit.theta = lerp(orbit.theta, orbit.tTheta, 1 - Math.exp(-dt * 8));
    orbit.phi = lerp(orbit.phi, orbit.tPhi, 1 - Math.exp(-dt * 8));
    orbit.radius = lerp(orbit.radius, orbit.tRadius, 1 - Math.exp(-dt * 3.4));
    orbit.target.lerp(orbit.tTarget, 1 - Math.exp(-dt * 3));
    var sp = Math.sin(orbit.phi), cp = Math.cos(orbit.phi);
    camera.position.set(
      orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
      orbit.target.y + orbit.radius * cp,
      orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(orbit.target);

    renderFrame();
  }

  function snowTex() {
    var s = 512, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#f4f9ff'; ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 11000; i++) {
      ctx.globalAlpha = 0.05 + Math.random() * 0.3;
      ctx.fillStyle = Math.random() > 0.5 ? '#ffffff' : '#c4d6ee';
      var w = 1 + Math.random() * 2;
      ctx.fillRect(Math.random() * s, Math.random() * s, w, w);
    }
    ctx.globalAlpha = 1;
    for (var k = 0; k < 55; k++) {
      var x0 = Math.random() * s, y0 = Math.random() * s, len = rnd(40, 180);
      var lg = ctx.createLinearGradient(x0, y0, x0 + len, y0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,' + rnd(0.1, 0.35).toFixed(2) + ')');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = lg; ctx.lineWidth = rnd(1, 4);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + len, y0 + rnd(-5, 5)); ctx.stroke();
    }
    for (var b = 0; b < 60; b++) {
      var bx = Math.random() * s, by = Math.random() * s, br = rnd(8, 60);
      var rg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      rg.addColorStop(0, 'rgba(180,204,236,' + rnd(0.04, 0.11).toFixed(2) + ')');
      rg.addColorStop(1, 'rgba(180,204,236,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill();
    }
    for (var c = 0; c < 700; c++) {
      ctx.fillStyle = 'rgba(255,255,255,' + rnd(0.5, 1).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(Math.random() * s, Math.random() * s, rnd(0.6, 1.6), 0, TAU); ctx.fill();
    }
    var tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(22, 22);
    tx.anisotropy = 4;
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  /* ---------------- 环境反射贴图 ---------------- */
  function buildEnv() {
    try {
      var w = 512, h = 256, cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d');
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#02040e');
      g.addColorStop(0.38, '#0a1633');
      g.addColorStop(0.52, '#1a2c56');
      g.addColorStop(0.6, '#243a63');
      g.addColorStop(1, '#0a1020');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // 月亮
      var mg = ctx.createRadialGradient(w * 0.7, h * 0.22, 0, w * 0.7, h * 0.22, 80);
      mg.addColorStop(0, 'rgba(255,252,240,.95)');
      mg.addColorStop(0.3, 'rgba(200,220,255,.4)');
      mg.addColorStop(1, 'rgba(120,150,220,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(w * 0.7, h * 0.22, 80, 0, TAU); ctx.fill();
      // 雪地反光带
      var sg = ctx.createLinearGradient(0, h * 0.58, 0, h);
      sg.addColorStop(0, 'rgba(140,175,225,.2)');
      sg.addColorStop(1, 'rgba(200,220,245,.4)');
      ctx.fillStyle = sg; ctx.fillRect(0, h * 0.58, w, h * 0.42);
      var tex = new THREE.CanvasTexture(cv);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      var pm = new THREE.PMREMGenerator(renderer);
      pm.compileEquirectangularShader();
      var env = pm.fromEquirectangular(tex).texture;
      scene.environment = env;
      try { scene.environmentIntensity = 0.55; } catch (e) {}
      tex.dispose();
      pm.dispose();
    } catch (e) {}
  }

  /* ---------------- 后处理：泛光 + 暗角 + 颗粒 ---------------- */
  var PP = { s: null, cam: null, mB: null, mBl: null, mC: null, rt: null, b1: null, b2: null, k: 0, t: 0, mesh: null };
  function initPost() {
    PP.s = new THREE.Scene();
    PP.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position,1.0); }';
    PP.mB = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, th: { value: 0.84 } },
      vertexShader: vs,
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD; uniform float th;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec3 c = texture2D(tD, vUv).rgb;',
        '  float l = max(max(c.r,c.g),c.b);',
        '  gl_FragColor = vec4(c * smoothstep(th, th + 0.32, l), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    PP.mBl = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, dir: { value: new THREE.Vector2(1, 0) }, rad: { value: 1.15 } },
      vertexShader: vs,
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD; uniform vec2 dir; uniform float rad;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec2 o = dir * rad;',
        '  vec3 c = texture2D(tD, vUv).rgb * 0.227027;',
        '  c += texture2D(tD, vUv + o * 1.3846).rgb * 0.316216;',
        '  c += texture2D(tD, vUv - o * 1.3846).rgb * 0.316216;',
        '  c += texture2D(tD, vUv + o * 3.2308).rgb * 0.070270;',
        '  c += texture2D(tD, vUv - o * 3.2308).rgb * 0.070270;',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    PP.mC = new THREE.ShaderMaterial({
      uniforms: {
        tD: { value: null }, tB: { value: null },
        bloom: { value: 0 }, vign: { value: 0.45 }, grain: { value: 0.009 },
        gain: { value: 1.62 }, time: { value: 0 }, sat: { value: 1.12 }
      },
      vertexShader: vs,
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD; uniform sampler2D tB;',
        'uniform float bloom, vign, grain, gain, time, sat;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec3 col = texture2D(tD, vUv).rgb * gain;',
        '  col += texture2D(tB, vUv).rgb * bloom;',
        '  float l = dot(col, vec3(0.299, 0.587, 0.114));',
        '  col = mix(vec3(l), col, sat);',
        '  vec2 d = vUv - vec2(0.5);',
        '  float rr = length(d) * 1.45;',
        '  float v = 1.0 - smoothstep(0.45, 1.15, rr);',
        '  col *= mix(1.0, 0.5 + 0.5 * v, vign);',
        '  float g = fract(sin(dot(vUv * 1024.0 + time, vec2(12.9898, 78.233))) * 43758.5453);',
        '  col += (g - 0.5) * grain * (0.3 + 0.9 * max(max(col.r, col.g), col.b));',
        '  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    PP.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), PP.mC);
    PP.s.add(PP.mesh);
    setupPostSize();
  }
  function setupPostSize() {
    if (!renderer || !PP.s) return;
    var dbs = renderer.getDrawingBufferSize(new THREE.Vector2());
    var w = Math.max(64, Math.round(dbs.x));
    var h = Math.max(64, Math.round(dbs.y));
    var bw = Math.max(32, Math.round(w * 0.5)), bh = Math.max(32, Math.round(h * 0.5));
    if (!PP.rt) {
      PP.rt = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
      PP.rt.texture.colorSpace = THREE.SRGBColorSpace;
      PP.b1 = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
      PP.b2 = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
      PP.b1.texture.colorSpace = THREE.SRGBColorSpace;
      PP.b2.texture.colorSpace = THREE.SRGBColorSpace;
    } else {
      if (PP.rt.width !== w || PP.rt.height !== h) PP.rt.setSize(w, h);
      if (PP.b1.width !== bw || PP.b1.height !== bh) { PP.b1.setSize(bw, bh); PP.b2.setSize(bw, bh); }
    }
  }
  function ppPass(mat, dst) {
    PP.mesh.material = mat;
    renderer.setRenderTarget(dst);
    renderer.render(PP.s, PP.cam);
  }
  function renderFrame() {
    if (!renderer) return;
    PP.k = (QP[SET.quality] || QP.mid).bloom || 0;
    if (PP.k < 0.02 || !PP.rt) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    renderer.setRenderTarget(PP.rt);
    renderer.clear();
    renderer.render(scene, camera);
    PP.mB.uniforms.tD.value = PP.rt.texture;
    ppPass(PP.mB, PP.b1);
    for (var it = 0; it < 2; it++) {
      PP.mBl.uniforms.tD.value = PP.b1.texture;
      PP.mBl.uniforms.dir.value.set(1, 0);
      ppPass(PP.mBl, PP.b2);
      PP.mBl.uniforms.tD.value = PP.b2.texture;
      PP.mBl.uniforms.dir.value.set(0, 1);
      ppPass(PP.mBl, PP.b1);
    }
    PP.mC.uniforms.tD.value = PP.rt.texture;
    PP.mC.uniforms.tB.value = PP.b1.texture;
    PP.mC.uniforms.bloom.value = PP.k * 0.3;
    PP.mC.uniforms.time.value = (PP.t += 0.017) % 100;
    PP.mesh.material = PP.mC;
    renderer.setRenderTarget(null);
    // setViewport 内部会再乘一次 pixelRatio：这里必须传 CSS 像素，否则高 DPI 手机上画面比例会错
    var _svPr = renderer.getPixelRatio() || 1;
    renderer.setViewport(0, 0, renderer.domElement.width / _svPr, renderer.domElement.height / _svPr);
    renderer.render(PP.s, PP.cam);
  }

  function onResize() {
    if (!renderer) return;
    var cvNow = $('c');
    var w = Math.max(2, Math.round(window.innerWidth));
    var h = Math.max(2, Math.round(window.innerHeight));
    camera.aspect = w / h;
    camera.fov = SET.fov;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    setupPostSize();
  }

  setTimeout(function () { orbit.tRadius = 18.5; }, 300);

  function boot() {
    // 背景音乐：首次交互后开始循环，之后一直挂着
    window.addEventListener('pointerdown', bgmStart, { passive: true });
    window.addEventListener('keydown', bgmStart);
    window.addEventListener('touchstart', bgmStart, { passive: true });
    setTimeout(function () {
      try { init(); }
      catch (err) {
        var t = document.querySelector('#loading .lg-txt');
        if (t) t.textContent = '此设备不支持 WebGL，无法运行 3D 场景';
        if (window.console) console.error(err);
      }
      bgmStart();
    }, 30);
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();


















