/* 追逐战 · 迷失森林  —  第一人称 / 冬季森林 / 圣诞树追逐
   纯 three.js，无外部资源 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  var TAU = Math.PI * 2;

  /* ================= 设置（与主菜单 / 圣诞树共用一份） ================= */
  var KEY = 'xmas3d.set';
  function loadSet() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  var SET = loadSet();
  var BRIGHT = SET.bright || 1;
  var SENS = SET.sens || 1;
  var QP = {
    low: { pr: 1.0, shadow: 0, trees: 82, snow: 260, fog: 0.0290, bloom: 0.0, gifts: true, rocks: 0 },
    mid: { pr: 1.5, shadow: 1024, trees: 124, snow: 500, fog: 0.0235, bloom: 0.55, gifts: true, rocks: 40 },
    high: { pr: 2.1, shadow: 2048, trees: 176, snow: 820, fog: 0.0195, bloom: 1.0, gifts: true, rocks: 90 },
    ultra: { pr: 2.3, shadow: 4096, trees: 210, snow: 1000, fog: 0.0175, bloom: 1.3, gifts: true, rocks: 130 }
  };
  var q = QP[SET.quality] || QP.mid;
  if (!QP[SET.quality]) SET.quality = 'mid';
  if (typeof SET.fov !== 'number') SET.fov = 68;
  if (typeof SET.sens !== 'number') SET.sens = 1;
  if (typeof SET.bright !== 'number') SET.bright = 1;
  if (SET.res !== 'low' && SET.res !== 'mid' && SET.res !== 'high') SET.res = 'high';
  var sun = null;

  /* ---------- 设置：应用 / 保存 ---------- */
  function saveSet() {
    try { localStorage.setItem(KEY, JSON.stringify(SET)); } catch (e) {}
  }
  function applySet() {
    BRIGHT = SET.bright;
    SENS = SET.sens;
    q = QP[SET.quality] || QP.mid;
    if (renderer) {
      applySize();
      renderer.toneMappingExposure = 1.02 * BRIGHT;
      renderer.shadowMap.enabled = q.shadow > 0;
    }
    if (camera) { camera.fov = SET.fov; camera.updateProjectionMatrix(); }
    if (scene && scene.fog) scene.fog.density = q.fog;
    if (sun) {
      sun.castShadow = q.shadow > 0;
      if (q.shadow > 0) {
        var smq = Math.min(q.shadow, isTouch ? 1024 : 2048); sun.shadow.mapSize.width = sun.shadow.mapSize.height = smq;
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    }
  }

  /* ================= 常量 ================= */
  var WORLD_R = 51;          // 可走半径
  var WALL_R = 55;
  var IDLE_TIME = 30;        // 树先睡 30 秒
  var GIFT_FREEZE = 10;      // 拿到礼盒冻结 10 秒
  var GIFT_CD = 60;          // 礼盒冻结冷却 60 秒
  var MANUAL_FREEZE = 30;    // 手动冻结 30 秒（仅一次）
  var ESCAPE_TIME = 5;       // 躲在树后 5 秒没被发现即脱险
  var SPD_SEARCH = 1.55;
  var SPD_CHASE = 3.55 * 1.05;
  var SPD_PLAYER = 4.0;
  var SPD_PLAYER_CHASE = 4.0 * 1.10;
  var CATCH_DIS = 3.0;
  var VIEW_DIS = 30;
  var VIEW_COS = 0.55;

  /* ================= 工具 ================= */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function distXZ(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

  // 地形：缓起伏，保证能走
  function gh(x, z) {
    return 0.62 * Math.sin(x * 0.062) * Math.cos(z * 0.055)
      + 0.34 * Math.sin(x * 0.131 + z * 0.091)
      + 0.20 * Math.cos(z * 0.171 - x * 0.113);
  }

  /* ================= 状态 ================= */
  var G = {
    running: false, over: false, win: false, t: 0,
    total: 10, found: 0, manual: 1,
    frozen: 0, frozenMax: 0, giftCd: 0,
    danger: false, escapeT: 0,
    state: 'idle', started: false
  };

  var renderer, scene, camera, clock;
  var player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0 };
  var E = { x: 0, z: 0, yaw: 0, wp: null, wpPause: 0, cueT: 0, lostT: 0, sway: 0 };
  var trees = [], gifts = [], giftGroup, enemyGroup, enemyIce, enemyEyeGlow, enemyAura;
  var snowPts, snowGeo, snowArr, snowVel = [];
  var ready = false;

  /* ================= 音频 ================= */
  function Sfx() { this.ctx = null; this.ok = false; this.musicOn = false; this.musicGain = null; }
  Sfx.prototype.init = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.master);
    this.noiseBuf = this.makeNoise(2.0);
    this.ambient();
    this.ok = true;
  };
  Sfx.prototype.makeNoise = function (sec) {
    var sr = this.ctx.sampleRate, n = Math.floor(sr * sec), buf = this.ctx.createBuffer(1, n, sr);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  };
  Sfx.prototype.ambient = function () {
    var c = this.ctx;
    // 风：噪声 + 低通
    var src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 330; lp.Q.value = 0.7;
    var g = c.createGain(); g.gain.value = 0.075;
    src.connect(lp); lp.connect(g); g.connect(this.master); src.start();
    // 低频空气感
    var o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 47;
    var og = c.createGain(); og.gain.value = 0.035;
    var lfo = c.createOscillator(); lfo.frequency.value = 0.12;
    var lfg = c.createGain(); lfg.gain.value = 0.02;
    lfo.connect(lfg); lfg.connect(og.gain); lfo.start();
    o.connect(og); og.connect(this.master); o.start();
    this.ambientNodes = [src, o, lfo];
  };
  Sfx.prototype.panNode = function (pan) {
    var c = this.ctx;
    if (c.createStereoPanner) {
      var p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); return p;
    }
    return null;
  };
  Sfx.prototype.bell = function (pan, vol) {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    var g = c.createGain(); g.gain.value = 0;
    var out = this.panNode(pan);
    if (out) { g.connect(out); out.connect(this.master); } else { g.connect(this.master); }
    var freqs = [523.25, 784, 1046.5];
    for (var i = 0; i < freqs.length; i++) {
      var o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freqs[i];
      var og = c.createGain(); og.gain.value = (i === 0 ? 0.5 : 0.22);
      o.connect(og); og.connect(g);
      o.start(t0 + i * 0.012);
      o.stop(t0 + 1.4);
    }
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.16 * (vol === undefined ? 1 : vol), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 1.3);
  };
  Sfx.prototype.step = function (vol) {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    var src = c.createBufferSource(); src.buffer = this.noiseBuf;
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480;
    var g = c.createGain(); g.gain.value = 0;
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + 0.16);
    g.gain.setValueAtTime(0.09 * (vol === undefined ? 1 : vol), t0);
    g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.15);
  };
  Sfx.prototype.pickup = function () {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    var notes = [659.25, 987.77, 1318.5, 1567.98];
    for (var i = 0; i < notes.length; i++) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = notes[i];
      o.connect(g); g.connect(this.master);
      var st = t0 + i * 0.075;
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(0.16, st + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, st + 0.42);
      o.start(st); o.stop(st + 0.45);
    }
  };
  Sfx.prototype.freeze = function () {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    var o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(1400, t0); o.frequency.exponentialRampToValueAtTime(180, t0 + 0.9);
    var g = c.createGain(); g.gain.value = 0;
    o.connect(g); g.connect(this.master);
    g.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.95);
    o.start(t0); o.stop(t0 + 1.0);
    // 冰裂
    var src = c.createBufferSource(); src.buffer = this.noiseBuf;
    var hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
    var ng = c.createGain(); ng.gain.value = 0;
    src.connect(hp); hp.connect(ng); ng.connect(this.master);
    ng.gain.setValueAtTime(0.12, t0); ng.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.55);
    src.start(t0); src.stop(t0 + 0.6);
  };
  Sfx.prototype.warn = function () {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    for (var i = 0; i < 2; i++) {
      var o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(140, t0 + i * 0.22);
      o.frequency.exponentialRampToValueAtTime(70, t0 + i * 0.22 + 0.3);
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      var g = c.createGain(); g.gain.value = 0;
      o.connect(lp); lp.connect(g); g.connect(this.master);
      g.gain.setValueAtTime(0.0001, t0 + i * 0.22);
      g.gain.linearRampToValueAtTime(0.2, t0 + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + i * 0.22 + 0.3);
      o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.34);
    }
  };
  Sfx.prototype.musicStart = function () {
    if (!this.ok || this.musicOn) return;
    this.musicOn = true;
    var c = this.ctx;
    this.musicGain.gain.cancelScheduledValues(c.currentTime);
    this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, c.currentTime);
    this.musicGain.gain.linearRampToValueAtTime(0.9, c.currentTime + 0.6);
    var self = this;
    // 不和谐持续低音（压迫感）
    this.drone = [];
    var freqs = [55, 58.27, 110.5];
    for (var i = 0; i < freqs.length; i++) {
      var o = c.createOscillator(); o.type = i === 2 ? 'triangle' : 'sawtooth'; o.frequency.value = freqs[i];
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      var g = c.createGain(); g.gain.value = i === 2 ? 0.05 : 0.11;
      o.connect(lp); lp.connect(g); g.connect(this.musicGain); o.start();
      this.drone.push({ o: o, g: g });
    }
    // 脉冲 / 心跳
    this.beatN = 0;
    this.beatTimer = setInterval(function () {
      if (!self.musicOn || !self.ok) return;
      self.beatN++;
      var t0 = self.ctx.currentTime;
      var o = self.ctx.createOscillator(), g = self.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(self.beatN % 2 ? 96 : 72, t0);
      o.frequency.exponentialRampToValueAtTime(38, t0 + 0.22);
      o.connect(g); g.connect(self.musicGain);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.5, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.26);
      o.start(t0); o.stop(t0 + 0.3);
      // 高频刺
      if (self.beatN % 4 === 0) {
        var h = self.ctx.createOscillator(), hg = self.ctx.createGain();
        h.type = 'square'; h.frequency.value = 1568;
        h.connect(hg); hg.connect(self.musicGain);
        hg.gain.setValueAtTime(0.0001, t0);
        hg.gain.linearRampToValueAtTime(0.03, t0 + 0.01);
        hg.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.18);
        h.start(t0); h.stop(t0 + 0.2);
      }
    }, 470);
  };
  Sfx.prototype.musicStop = function () {
    if (!this.ok || !this.musicOn) return;
    this.musicOn = false;
    var c = this.ctx;
    this.musicGain.gain.cancelScheduledValues(c.currentTime);
    this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, c.currentTime);
    this.musicGain.gain.linearRampToValueAtTime(0, c.currentTime + 1.1);
    if (this.beatTimer) { clearInterval(this.beatTimer); this.beatTimer = null; }
    var dr = this.drone || [];
    setTimeout(function () {
      for (var i = 0; i < dr.length; i++) { try { dr[i].o.stop(); } catch (e) {} }
    }, 1300);
    this.drone = [];
  };
  Sfx.prototype.win = function () {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (var i = 0; i < notes.length; i++) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = notes[i];
      o.connect(g); g.connect(this.master);
      var st = t0 + i * 0.12;
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(0.18, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, st + 0.9);
      o.start(st); o.stop(st + 1.0);
    }
  };
  Sfx.prototype.lose = function () {
    if (!this.ok) return;
    var c = this.ctx, t0 = c.currentTime;
    var o = c.createOscillator(), g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(260, t0);
    o.frequency.exponentialRampToValueAtTime(42, t0 + 1.3);
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    o.connect(lp); lp.connect(g); g.connect(this.master);
    g.gain.setValueAtTime(0.24, t0);
    g.gain.exponentialRampToValueAtTime(0.0006, t0 + 1.5);
    o.start(t0); o.stop(t0 + 1.6);
    var src = c.createBufferSource(); src.buffer = this.noiseBuf;
    var ng = c.createGain(); ng.gain.value = 0;
    src.connect(ng); ng.connect(this.master);
    ng.gain.setValueAtTime(0.2, t0); ng.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.7);
    src.start(t0); src.stop(t0 + 0.8);
  };
  var sfx = new Sfx();

  /* ---------- 音频文件（mp3 音轨） ---------- */
  var MEDIA = { bgmA: null, alarm: null, horror: null, walk: null, mode: '', ready: false };
  function mediaPlay(a) {
    if (!a) return;
    try { var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function mediaPause(a, resetPos) {
    if (!a) return;
    try { a.pause(); if (resetPos) a.currentTime = 0; } catch (e) {}
  }
  function mediaInit() {
    if (MEDIA.ready) return;
    MEDIA.ready = true;
    try {
      function mk(src, loop, vol) {
        var a = new Audio();
        a.loop = !!loop; a.preload = 'auto'; a.volume = vol;
        a.src = src;
        return a;
      }
      MEDIA.bgmA = mk('sfx_bgm_a.mp3', true, 0.55);
      MEDIA.alarm = mk('sfx_alarm.mp3', false, 0.85);
      MEDIA.horror = mk('sfx_horror.mp3', true, 0.9);
      MEDIA.walk = mk('sfx_walk.mp3', true, 0.55);
      // 警报放完 → 接恐怖前奏并循环
      MEDIA.alarm.addEventListener('ended', function () {
        if (MEDIA.mode !== 'danger') return;
        try { MEDIA.horror.currentTime = 0; } catch (e) {}
        mediaPlay(MEDIA.horror);
      });
    } catch (e) {}
  }
  // normal：追逐.mp3 循环；danger：警报 → 恐怖前奏循环；off：全停
  function setBgm(mode, force) {
    mediaInit();
    if (MEDIA.mode === mode && !force) return;
    MEDIA.mode = mode;
    if (mode === 'danger') {
      mediaPause(MEDIA.bgmA);
      mediaPause(MEDIA.horror, true);
      try { MEDIA.alarm.currentTime = 0; } catch (e) {}
      mediaPlay(MEDIA.alarm);
    } else if (mode === 'normal') {
      mediaPause(MEDIA.alarm, true); mediaPause(MEDIA.horror, true);
      mediaPlay(MEDIA.bgmA);
    } else {
      mediaPause(MEDIA.bgmA);
      mediaPause(MEDIA.alarm, true); mediaPause(MEDIA.horror, true);
    }
  }
  function walkSound(on, spd) {
    mediaInit();
    var a = MEDIA.walk;
    if (!a) return;
    if (on) {
      try { a.playbackRate = clamp((spd || 4) / 4, 0.85, 1.4); } catch (e) {}
      if (a.paused) mediaPlay(a);
    } else if (!a.paused) {
      mediaPause(a);
    }
  }

  /* ================= 贴图 ================= */
  function radialTex(stops, size) {
    var s = size || 128, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    var tx = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  }
  var TEX_GLOW = radialTex([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.6)'],
    [0.55, 'rgba(255,255,255,0.16)'], [1, 'rgba(255,255,255,0)']], 128);
  var TEX_SNOWFLAKE = radialTex([[0, 'rgba(255,255,255,1)'], [0.5, 'rgba(255,255,255,0.55)'],
    [1, 'rgba(255,255,255,0)']], 64);

  /* ================= 世界 ================= */
  function initThree() {
    renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !isTouch && q.pr <= 1.5, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02 * BRIGHT;
    if (q.shadow) {
      renderer.shadowMap.enabled = true;
      // 手机上 PCFSoft 太贵，用 PCF 就够；桌面保留柔和阴影
      renderer.shadowMap.type = isTouch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    }

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b1d34, q.fog);

    camera = new THREE.PerspectiveCamera(SET.fov, window.innerWidth / window.innerHeight, 0.06, 260);
    camera.rotation.order = 'YXZ';

    clock = new THREE.Clock();

    // 天空球
    var skyGeo = new THREE.SphereGeometry(200, 24, 16);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x030713) },
        bot: { value: new THREE.Color(0x14315c) }
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = clamp(vP.y/190.0*1.0,0.0,1.0); vec3 c = mix(bot, top, pow(h,0.75)); gl_FragColor = vec4(c,1.0); }'
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // 星空
    var SN = 420, spos = new Float32Array(SN * 3), ssize = new Float32Array(SN);
    for (var si2 = 0; si2 < SN; si2++) {
      var u2 = Math.random(), v2 = Math.random();
      var th2 = u2 * TAU, ph2 = Math.acos(0.06 + v2 * 0.92);
      var rr3 = 150;
      spos[si2 * 3] = Math.sin(ph2) * Math.cos(th2) * rr3;
      spos[si2 * 3 + 1] = Math.cos(ph2) * rr3 + 6;
      spos[si2 * 3 + 2] = Math.sin(ph2) * Math.sin(th2) * rr3;
      ssize[si2] = rnd(0.5, 1.6);
    }
    var sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    var smat = new THREE.PointsMaterial({ color: 0xdfe9ff, size: 1.5, sizeAttenuation: true,
      transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    var starField = new THREE.Points(sgeo, smat);
    starField.frustumCulled = false;
    scene.add(starField);

    // 月亮
    var moonPos = new THREE.Vector3(-72, 62, -96);
    var moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xbfd8ff,
      transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    moonGlow.scale.set(56, 56, 1);
    moonGlow.position.copy(moonPos);
    scene.add(moonGlow);
    var moonDisc = new THREE.Mesh(new THREE.SphereGeometry(4.2, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xf2f7ff, fog: false }));
    moonDisc.position.copy(moonPos);
    scene.add(moonDisc);

    // 月光
    var hemi = new THREE.HemisphereLight(0x9cc2ff, 0x0a1524, 0.92);
    scene.add(hemi);
    var dir = new THREE.DirectionalLight(0xfff4e6, 1.85);
    dir.position.set(28, 42, 18);
    if (q.shadow) {
      dir.castShadow = true;
      dir.shadow.mapSize.width = dir.shadow.mapSize.height = Math.min(q.shadow, isTouch ? 1024 : 2048);
      dir.shadow.camera.left = -46; dir.shadow.camera.right = 46;
      dir.shadow.camera.top = 46; dir.shadow.camera.bottom = -46;
      dir.shadow.camera.near = 1; dir.shadow.camera.far = 140;
      dir.shadow.bias = -0.0016;
    }
    scene.add(dir);
    sun = dir;    var front = new THREE.DirectionalLight(0x86b3e6, 0.55);
    front.position.set(-20, 14, -26);
    scene.add(front);
    if (q.pr > 1.2) buildEnv();

    buildGround();
    buildWall();
    buildForest();
    buildSnowfall();
    buildEnemy();
    giftGroup = new THREE.Group();
    scene.add(giftGroup);

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () {
      setTimeout(onResize, 120);
      setTimeout(onResize, 320);
      setTimeout(onResize, 760);
    });
    applySize();
    initPost();
  }

  var MAX_BUF = 1920;
  var RES_CAP = { low: 1300, mid: 1700, high: 2400 };
  function resCap() { var c = RES_CAP[SET.res] || RES_CAP.high; return isTouch ? Math.min(c, MAX_BUF) : c; }
  function applySize() {
    if (!renderer) return;
    // 逻辑尺寸：手动横屏时宽高互换
    var w = LW(), h = LH();
    var r = Math.min(q.pr, window.devicePixelRatio || 1);
    var cap = resCap();
    if (w * r > cap) r = cap / w;
    if (h * r > cap) r = Math.min(r, cap / h);
    r = Math.max(1, Math.min(r, 2));   // 绘制缓冲不少于 CSS 尺寸，否则部分安卓 WebView 会把画面贴在左下角
    renderer.setPixelRatio(r);
    renderer.setSize(w, h, false);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
    renderer.setViewport(0, 0, w, h);
    renderer.setScissorTest(false);
    setupPostSize();
  }

  function onResize() {
    if (!renderer) return;
    if (ROT) {
      if (!isPortrait()) ROT = false;   // 手机真转过来了，自动退出手动横屏
      applyStageSize();
      var b = $('btnRot');
      if (b) { b.classList.toggle('on', ROT); b.textContent = ROT ? '⟲' : '⟳'; }
    }
    applySize();
    checkRotate();
  }

  /* ================= 后处理：泛光 + 暗角 + 颗粒 + 轻微饱和 ================= */
  var PP = { s: null, cam: null, mB: null, mBl: null, mC: null, rt: null, b1: null, b2: null, k: 0, t: 0 };
  function initPost() {
    PP.s = new THREE.Scene();
    PP.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position,1.0); }';
    PP.mB = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, th: { value: 0.66 } },
      vertexShader: vs,
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD; uniform float th;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec3 c = texture2D(tD, vUv).rgb;',
        '  float l = max(max(c.r,c.g),c.b);',
        '  gl_FragColor = vec4(c * smoothstep(th, th + 0.3, l), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    PP.mBl = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, dir: { value: new THREE.Vector2(1, 0) }, rad: { value: 1.2 } },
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
        bloom: { value: 0 }, vign: { value: 0.4 }, grain: { value: 0.012 },
        gain: { value: 1.0 }, time: { value: 0 }, sat: { value: 1.06 }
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
        '  float rr = length(d) * 1.5;',
        '  float v = 1.0 - smoothstep(0.42, 1.14, rr);',
        '  col *= mix(1.0, 0.42 + 0.58 * v, vign);',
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
    PP.k = (q.bloom || 0);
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
    PP.mC.uniforms.bloom.value = PP.k * 0.32;
    PP.mC.uniforms.vign.value = 0.42;
    PP.mC.uniforms.gain.value = 1.5;
    PP.mC.uniforms.time.value = (PP.t += 0.017) % 100;
    PP.mesh.material = PP.mC;
    renderer.setRenderTarget(null);
    // setViewport 内部会再乘一次 pixelRatio：这里必须传 CSS 像素，否则高 DPI 手机上
    // 视口被放大 pixelRatio 倍，画面只露出左下角一块、比例全错
    var _svPr = renderer.getPixelRatio() || 1;
    renderer.setViewport(0, 0, renderer.domElement.width / _svPr, renderer.domElement.height / _svPr);
    renderer.render(PP.s, PP.cam);
  }

  /* 环境反射贴图：夜空 + 月亮 + 雪地反光的等距柱状图 */
  function buildEnv() {
    try {
      var w = 512, h = 256, cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d');
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#01040c');
      g.addColorStop(0.42, '#0a1c34');
      g.addColorStop(0.56, '#1b3a5c');
      g.addColorStop(0.62, '#233f52');
      g.addColorStop(1, '#0c1622');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // 月晕
      var mx = w * 0.63, my = h * 0.24;
      var mg = ctx.createRadialGradient(mx, my, 0, mx, my, 90);
      mg.addColorStop(0, 'rgba(255,255,255,.95)');
      mg.addColorStop(0.25, 'rgba(190,215,255,.45)');
      mg.addColorStop(1, 'rgba(120,150,200,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(mx, my, 90, 0, Math.PI * 2); ctx.fill();
      // 雪地亮带
      var sg = ctx.createLinearGradient(0, h * 0.6, 0, h);
      sg.addColorStop(0, 'rgba(150,185,225,.18)');
      sg.addColorStop(1, 'rgba(190,215,240,.34)');
      ctx.fillStyle = sg; ctx.fillRect(0, h * 0.6, w, h * 0.4);
      var tex = new THREE.CanvasTexture(cv);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      var pm = new THREE.PMREMGenerator(renderer);
      pm.compileEquirectangularShader();
      var env = pm.fromEquirectangular(tex).texture;
      scene.environment = env;
      try { scene.environmentIntensity = 0.5; } catch (e) {}
      tex.dispose();
      pm.dispose();
    } catch (e) {}
  }

  function snowGroundTex() {
    var s = 512, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#f2f7ff';
    ctx.fillRect(0, 0, s, s);
    // 细雪颗粒
    for (var i = 0; i < 12000; i++) {
      var v = Math.random();
      ctx.fillStyle = v > 0.5 ? 'rgba(255,255,255,.9)' : 'rgba(178,200,230,.55)';
      ctx.globalAlpha = 0.05 + Math.random() * 0.35;
      var w = 1 + Math.random() * 2.2;
      ctx.fillRect(Math.random() * s, Math.random() * s, w, w);
    }
    ctx.globalAlpha = 1;
    // 风吹出的横向雪纹
    for (var k = 0; k < 60; k++) {
      var x0 = Math.random() * s, y0 = Math.random() * s, len = rnd(40, 200);
      var g2 = ctx.createLinearGradient(x0, y0, x0 + len, y0 + rnd(-6, 6));
      g2.addColorStop(0, 'rgba(255,255,255,0)');
      g2.addColorStop(0.5, 'rgba(255,255,255,' + rnd(0.12, 0.4).toFixed(3) + ')');
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g2; ctx.lineWidth = rnd(1, 4);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + len, y0 + rnd(-6, 6)); ctx.stroke();
      var g3 = ctx.createLinearGradient(x0, y0 + 6, x0 + len, y0 + 6);
      g3.addColorStop(0, 'rgba(150,178,214,0)');
      g3.addColorStop(0.5, 'rgba(150,178,214,' + rnd(0.05, 0.14).toFixed(3) + ')');
      g3.addColorStop(1, 'rgba(150,178,214,0)');
      ctx.strokeStyle = g3; ctx.lineWidth = rnd(1, 3);
      ctx.beginPath(); ctx.moveTo(x0, y0 + 6); ctx.lineTo(x0 + len, y0 + 6 + rnd(-6, 6)); ctx.stroke();
    }
    // 凹处的冷色阴影
    for (var b = 0; b < 70; b++) {
      var bx = Math.random() * s, by = Math.random() * s, br = rnd(10, 70);
      var rg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      rg.addColorStop(0, 'rgba(176,204,236,' + rnd(0.04, 0.12).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(176,204,236,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill();
    }
    // 冰晶闪点
    for (var c2 = 0; c2 < 900; c2++) {
      var cx2 = Math.random() * s, cy2 = Math.random() * s;
      var sz = rnd(0.6, 1.8);
      ctx.fillStyle = 'rgba(255,255,255,' + rnd(0.5, 1).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(cx2, cy2, sz, 0, TAU); ctx.fill();
    }
    var tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(38, 38);
    tx.anisotropy = 4;
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  function buildGround() {
    var seg = q.pr <= 1.5 ? 130 : (q.pr >= 2.2 ? 200 : 170);
    var geo = new THREE.PlaneGeometry(170, 170, seg, seg);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var col = new Float32Array(pos.count * 3);
    var cSnow = new THREE.Color(0xdbeafd), cShade = new THREE.Color(0x86a4c9), tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = gh(x, z);
      var d = Math.sqrt(x * x + z * z);
      if (d > WORLD_R - 3) h += smoothstep(WORLD_R - 3, WALL_R, d) * 1.8;
      pos.setY(i, h);
      var t = clamp(0.5 + h * 0.42 + Math.sin(x * 0.72) * 0.045 + Math.cos(z * 0.63) * 0.045, 0, 1);
      if (d > WORLD_R - 6) t *= 0.86;
      tmp.copy(cShade).lerp(cSnow, t);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.86, metalness: 0.03,
      map: snowGroundTex(), bumpMap: snowGroundTex(), bumpScale: 0.16, envMapIntensity: 0.7
    });
    var m = new THREE.Mesh(geo, mat);
    m.receiveShadow = !!q.shadow;
    scene.add(m);

    /* 雪垄（被风吹起的堆雪） */
    var driftGeo = new THREE.SphereGeometry(1, 14, 9);
    var driftMat = new THREE.MeshStandardMaterial({ color: 0xa9c2dd, roughness: 1,
      emissive: 0x14263a, emissiveIntensity: 0.5 });
    var DN = q.pr <= 1.5 ? 34 : 52;
    var drift = new THREE.InstancedMesh(driftGeo, driftMat, DN);
    if (q.shadow) drift.castShadow = true;
    var dd = new THREE.Object3D();
    for (var k = 0; k < DN; k++) {
      var a1 = rnd(0, TAU), r1 = rnd(6, WORLD_R - 2);
      var dx = Math.cos(a1) * r1, dz = Math.sin(a1) * r1;
      var sy = rnd(0.1, 0.26), sx = rnd(2.0, 4.6), sz = rnd(1.5, 3.2);
      dd.position.set(dx, gh(dx, dz) - sy * 0.66, dz);
      dd.rotation.set(0, rnd(0, TAU), 0);
      dd.scale.set(sx, sy, sz);
      dd.updateMatrix();
      drift.setMatrixAt(k, dd.matrix);
    }
    drift.instanceMatrix.needsUpdate = true;
    drift.frustumCulled = false;
    scene.add(drift);

    /* 雪面闪点 */
    var PN = q.pr <= 1.5 ? 260 : 460;
    var pp = new Float32Array(PN * 3);
    for (var p = 0; p < PN; p++) {
      var a2 = rnd(0, TAU), r2 = Math.sqrt(Math.random()) * (WORLD_R + 2);
      var px = Math.cos(a2) * r2, pz = Math.sin(a2) * r2;
      pp[p * 3] = px; pp[p * 3 + 1] = gh(px, pz) + 0.045; pp[p * 3 + 2] = pz;
    }
    var pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    var pm = new THREE.PointsMaterial({ size: 0.09, map: TEX_SNOWFLAKE, color: 0xffffff,
      transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
    var pts = new THREE.Points(pg, pm);
    pts.frustumCulled = false;
    scene.add(pts);

    /* 林间小道具：石头 / 倒木 / 树桩 / 枯枝（只做视觉，不参与碰撞） */
    var RC = q.rocks || 0;
    if (RC > 0) {
      var rockOne = new THREE.IcosahedronGeometry(1, 1);
      var rockMat = new THREE.MeshStandardMaterial({ color: 0x9aabbf, roughness: 0.9, metalness: 0.05, flatShading: true, emissive: 0x18283c, emissiveIntensity: 0.5 });
      var rockIM = new THREE.InstancedMesh(rockOne, rockMat, RC);
      var capGeo = new THREE.SphereGeometry(1, 10, 7, 0, TAU, 0, Math.PI * 0.5);
      var capMat = new THREE.MeshStandardMaterial({ color: 0xeaf2ff, roughness: 0.86, metalness: 0.03, flatShading: true, emissive: 0x21374f, emissiveIntensity: 0.3 });
      var capIM = new THREE.InstancedMesh(capGeo, capMat, RC);
      var ro = new THREE.Object3D(), ro2 = new THREE.Object3D();
      for (var ri = 0; ri < RC; ri++) {
        var ra = rnd(0, TAU), rr4 = rnd(11, WORLD_R - 4);
        var rx = Math.cos(ra) * rr4, rz = Math.sin(ra) * rr4;
        var rs = rnd(0.28, 1.05);
        ro.position.set(rx, gh(rx, rz) + rs * 0.32, rz);
        ro.rotation.set(rnd(-0.3, 0.3), rnd(0, TAU), rnd(-0.3, 0.3));
        ro.scale.set(rs * rnd(0.9, 1.5), rs * rnd(0.55, 0.9), rs * rnd(0.9, 1.4));
        ro.updateMatrix();
        rockIM.setMatrixAt(ri, ro.matrix);
        // 石头上的雪帽
        ro2.position.set(rx, gh(rx, rz) + rs * 0.6, rz);
        ro2.rotation.set(0, rnd(0, TAU), 0);
        ro2.scale.set(rs * 1.05, rs * 0.4, rs * 1.0);
        ro2.updateMatrix();
        capIM.setMatrixAt(ri, ro2.matrix);
      }
      rockIM.instanceMatrix.needsUpdate = true;
      capIM.instanceMatrix.needsUpdate = true;
      rockIM.frustumCulled = false; capIM.frustumCulled = false;
      scene.add(rockIM); scene.add(capIM);

      // 倒木 + 树桩
      var logGeo = new THREE.CylinderGeometry(0.22, 0.3, 3.2, 12, 1);
      var logMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95, metalness: 0.02, flatShading: true, emissive: 0x120b06, emissiveIntensity: 0.35 });
      var LOGN = Math.max(8, Math.round(RC * 0.45));
      var logIM = new THREE.InstancedMesh(logGeo, logMat, LOGN);
      var lo = new THREE.Object3D();
      for (var li = 0; li < LOGN; li++) {
        var la = rnd(0, TAU), lr = rnd(12, WORLD_R - 6);
        var lx = Math.cos(la) * lr, lz = Math.sin(la) * lr;
        lo.position.set(lx, gh(lx, lz) + 0.22, lz);
        lo.rotation.set(Math.PI / 2 + rnd(-0.15, 0.15), rnd(0, TAU), rnd(-0.1, 0.1));
        lo.updateMatrix();
        logIM.setMatrixAt(li, lo.matrix);
      }
      logIM.instanceMatrix.needsUpdate = true; logIM.frustumCulled = false;
      scene.add(logIM);

      var stumpGeo = new THREE.CylinderGeometry(0.34, 0.42, 0.55, 12, 1);
      var SN2 = Math.max(6, Math.round(RC * 0.4));
      var stumpIM = new THREE.InstancedMesh(stumpGeo, logMat, SN2);
      var so = new THREE.Object3D();
      for (var si3 = 0; si3 < SN2; si3++) {
        var sa = rnd(0, TAU), sr = rnd(12, WORLD_R - 5);
        var sx = Math.cos(sa) * sr, sz2 = Math.sin(sa) * sr;
        so.position.set(sx, gh(sx, sz2) + 0.24, sz2);
        so.rotation.set(rnd(-0.06, 0.06), rnd(0, TAU), rnd(-0.06, 0.06));
        so.updateMatrix();
        stumpIM.setMatrixAt(si3, so.matrix);
      }
      stumpIM.instanceMatrix.needsUpdate = true; stumpIM.frustumCulled = false;
      scene.add(stumpIM);
    }
  }

  function buildWall() {
    // 雪墙（把玩家关在林子里）
    var geo = new THREE.CylinderGeometry(WALL_R, WALL_R + 3, 13, 40, 1, true);
    var mat = new THREE.MeshStandardMaterial({
      color: 0x2c435c, roughness: 1, metalness: 0, side: THREE.BackSide,
      emissive: 0x11243a, emissiveIntensity: 0.75
    });
    var m = new THREE.Mesh(geo, mat);
    m.position.y = 4.5;
    scene.add(m);
    // 墙脚一圈密集松树，遮住墙
    var N = 110;
    var coneGeo = new THREE.ConeGeometry(1, 1.8, 11, 2);
    var matT = new THREE.MeshStandardMaterial({ color: 0x1b4a33, roughness: 0.95, flatShading: true, emissive: 0x05150e, emissiveIntensity: 0.5 });
    var im = new THREE.InstancedMesh(coneGeo, matT, N * 4);
    var d = new THREE.Object3D(), k = 0;
    for (var i = 0; i < N; i++) {
      var a = (i / N) * TAU + rnd(-0.03, 0.03);
      var r = WALL_R - rnd(1.5, 5.0);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      var y = gh(x, z);
      var sc = rnd(1.6, 3.4);
      for (var t = 0; t < 4; t++) {
        d.position.set(x, y + (0.55 + t * 0.95) * sc, z);
        d.rotation.set(0, rnd(0, TAU), 0);
        var rr = sc * (1.55 - t * 0.28);
        d.scale.set(rr, sc * 1.02, rr);
        d.updateMatrix();
        im.setMatrixAt(k++, d.matrix);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    scene.add(im);
  }

  function barkTex() {
    var s = 256, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#6a4a30'; ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 160; i++) {
      var x = Math.random() * s, w = rnd(1, 5), h = rnd(28, 200);
      ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(38,24,14,' + rnd(0.25, 0.7).toFixed(2) + ')' : 'rgba(140,110,78,' + rnd(0.15, 0.4).toFixed(2) + ')';
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, Math.random() * s);
      ctx.lineTo(x + rnd(-4, 4), (Math.random() * s) + h);
      ctx.stroke();
    }
    for (var k = 0; k < 40; k++) {
      ctx.fillStyle = 'rgba(24,14,8,' + rnd(0.15, 0.45).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(Math.random() * s, Math.random() * s, rnd(1, 4), 0, TAU); ctx.fill();
    }
    var tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(2, 1);
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }
  function pineTex() {
    var s = 256, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#f0fff4'; ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 2600; i++) {
      var x = Math.random() * s, y = Math.random() * s;
      var l = rnd(3, 9), a = rnd(-1.1, 1.1) + Math.PI / 2;
      ctx.strokeStyle = Math.random() > 0.45 ? 'rgba(150,210,175,.5)' : 'rgba(90,150,110,.55)';
      ctx.lineWidth = rnd(0.6, 1.6);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    var tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(2, 3);
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }

  function buildForest() {
    var N = q.trees, TIERS = 5;
    var trunkGeo = new THREE.CylinderGeometry(0.11, 0.32, 3.2, 12, 2);
    var coneGeo = new THREE.ConeGeometry(1, 1.55, q.pr >= 2 ? 26 : 18, 6);
    var matTrunk = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true,
      emissive: 0x120a06, emissiveIntensity: 0.35, map: barkTex(), bumpMap: barkTex(), bumpScale: 0.03 });
    var matPine = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, flatShading: false,
      emissive: 0x061a11, emissiveIntensity: 0.8, envMapIntensity: 0.4, map: pineTex() });
    var matSnow = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: false,
      emissive: 0x24405e, emissiveIntensity: 0.22, envMapIntensity: 0.5 });

    var trunkIM = new THREE.InstancedMesh(trunkGeo, matTrunk, N);
    var coneIM = new THREE.InstancedMesh(coneGeo, matPine, N * TIERS);
    var snowIM = new THREE.InstancedMesh(coneGeo, matSnow, N * TIERS);
    var cap2IM = new THREE.InstancedMesh(coneGeo, matSnow, N * TIERS);
    if (q.shadow) { coneIM.castShadow = true; trunkIM.castShadow = true; }

    var d = new THREE.Object3D();
    var ci = 0, si = 0, si2 = 0, ti = 0;
    var cGreen = new THREE.Color(), cSnow = new THREE.Color();
    trees = [];
    var guard = 0;
    while (trees.length < N && guard < N * 80) {
      guard++;
      var a = rnd(0, TAU), r = 8 + Math.random() * (WORLD_R - 13);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (distXZ(x, z, 0, 0) < 10) continue;
      var bad = false;
      for (var k = 0; k < trees.length; k++) {
        if (distXZ(x, z, trees[k].x, trees[k].z) < 3.5) { bad = true; break; }
      }
      if (bad) continue;

      var sc = rnd(0.8, 1.75);
      var y = gh(x, z);
      d.position.set(x, y + 1.45 * sc, z);
      d.rotation.set(0, rnd(0, TAU), 0);
      d.scale.set(sc * 0.95, sc, sc * 0.95);
      d.updateMatrix();
      trunkIM.setMatrixAt(ti++, d.matrix);

      var hue = 0.355 + rnd(-0.022, 0.022);
      var sat = 0.42 + rnd(-0.09, 0.09);
      cGreen.setHSL(hue, sat, 0.135 + rnd(-0.03, 0.055));

      for (var t2 = 0; t2 < TIERS; t2++) {
        d.position.set(x, y + (1.95 + t2 * 0.74) * sc, z);
        d.rotation.set(0, t2 * 0.8 + rnd(-0.2, 0.2), 0);
        var rr = sc * (1.62 - t2 * 0.315);
        d.scale.set(rr, sc * 1.34, rr);
        d.updateMatrix();
        coneIM.setMatrixAt(ci, d.matrix);
        coneIM.setColorAt(ci, cGreen);
        ci++;
        // 枝梢边缘那圈薄雪：贴着层枝底缘外沿，薄薄一圈白边
        cSnow.setHSL(0.58, 0.14, 0.87 + rnd(0, 0.06));
        d.position.set(x, y + (1.95 + t2 * 0.74) * sc - 0.94 * sc, z);
        d.rotation.set(0, t2 * 0.8 + 0.35, 0);
        d.scale.set(rr * rnd(0.96, 1.06), sc * 0.3, rr * rnd(0.96, 1.06));
        d.updateMatrix();
        snowIM.setMatrixAt(si, d.matrix);
        snowIM.setColorAt(si, cSnow);
        si++;
        // 枝上积雪帽：露在下一层外面的白尖
        d.position.set(x, y + (1.95 + t2 * 0.74) * sc + 0.52 * sc, z);
        d.scale.set(rr * 0.5, sc * 0.5, rr * 0.5);
        d.updateMatrix();
        cap2IM.setMatrixAt(si, d.matrix);
        cap2IM.setColorAt(si, cSnow);
        si2++;
      }
      trees.push({ x: x, z: z, r: 0.86 * sc, h: (1.95 + (TIERS - 1) * 0.74) * sc, sc: sc });
    }
    trunkIM.count = ti; coneIM.count = ci; snowIM.count = si; cap2IM.count = si2;
    trunkIM.instanceMatrix.needsUpdate = true;
    coneIM.instanceMatrix.needsUpdate = true;
    snowIM.instanceMatrix.needsUpdate = true;
    cap2IM.instanceMatrix.needsUpdate = true;
    if (coneIM.instanceColor) coneIM.instanceColor.needsUpdate = true;
    if (snowIM.instanceColor) snowIM.instanceColor.needsUpdate = true;
    if (cap2IM.instanceColor) cap2IM.instanceColor.needsUpdate = true;
    trunkIM.frustumCulled = false; coneIM.frustumCulled = false; snowIM.frustumCulled = false; cap2IM.frustumCulled = false;
    scene.add(trunkIM); scene.add(coneIM); scene.add(snowIM); scene.add(cap2IM);
  }

  function buildSnowfall() {
    var N = q.snow;
    snowArr = new Float32Array(N * 3);
    snowVel = [];
    for (var i = 0; i < N; i++) {
      snowArr[i * 3] = rnd(-32, 32);
      snowArr[i * 3 + 1] = rnd(0, 26);
      snowArr[i * 3 + 2] = rnd(-32, 32);
      snowVel.push({ vy: rnd(0.7, 2.0), vx: rnd(-0.35, 0.35), vz: rnd(-0.35, 0.35), ph: rnd(0, TAU) });
    }
    snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowArr, 3));
    var mat = new THREE.PointsMaterial({
      size: 0.16, map: TEX_SNOWFLAKE, transparent: true, opacity: 0.85,
      depthWrite: false, blending: THREE.AdditiveBlending, color: 0xdfefff, sizeAttenuation: true
    });
    snowPts = new THREE.Points(snowGeo, mat);
    snowPts.frustumCulled = false;
    scene.add(snowPts);
  }

  /* ---------- 圣诞树怪物 ---------- */
  function buildEnemy() {
    enemyGroup = new THREE.Group();
    var bark = new THREE.MeshStandardMaterial({ color: 0x7a5c3e, roughness: 0.97, flatShading: true, map: barkTex(), bumpMap: barkTex(), bumpScale: 0.03 });
    var darkM = new THREE.MeshStandardMaterial({ color: 0x120e0a, roughness: 1 });
    var leafA = new THREE.MeshStandardMaterial({ color: 0x0c3220, roughness: 0.9, flatShading: true,
      emissive: 0x020d08, emissiveIntensity: 0.9 });
    var leafB = new THREE.MeshStandardMaterial({ color: 0x134630, roughness: 0.9, flatShading: true,
      emissive: 0x03140c, emissiveIntensity: 0.9 });
    var snowM = new THREE.MeshStandardMaterial({ color: 0xcfe4f8, roughness: 0.95, flatShading: true,
      emissive: 0x1d3350, emissiveIntensity: 0.3 });
    var eyeM = new THREE.MeshStandardMaterial({ color: 0xff6a3a, emissive: 0xff2a10, emissiveIntensity: 3.2, roughness: 0.3 });
    var emberM = new THREE.MeshStandardMaterial({ color: 0xffd79a, emissive: 0xff9a2e, emissiveIntensity: 1.6, roughness: 0.35 });
    var redM = new THREE.MeshStandardMaterial({ color: 0x8e1712, emissive: 0x6e0d0a, emissiveIntensity: 1.2, roughness: 0.5 });

    /* 树干 */
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.98, 3.2, q.pr >= 2 ? 20 : 12, 3), bark);
    trunk.position.y = 1.6;
    if (q.shadow) trunk.castShadow = true;
    enemyGroup.add(trunk);

    /* 根爪（合并成一次绘制，省 5 次 draw call） */
    var rootGeo = new THREE.ConeGeometry(0.32, 1.8, 5);
    var rootIM = new THREE.InstancedMesh(rootGeo, bark, 6);
    var rmt = new THREE.Matrix4(), rqt = new THREE.Quaternion(), rpv = new THREE.Vector3(), rsv = new THREE.Vector3(1, 1, 1), rev = new THREE.Euler();
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * TAU + 0.4;
      rpv.set(Math.cos(a) * 0.95, 0.5, Math.sin(a) * 0.95);
      rev.set(-Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2);
      rqt.setFromEuler(rev);
      rmt.compose(rpv, rqt, rsv);
      rootIM.setMatrixAt(i, rmt);
    }
    rootIM.instanceMatrix.needsUpdate = true;
    enemyGroup.add(rootIM);

    /* 六层树冠 */
    var T = 6, y0 = 2.6, step = 0.92;
    for (var t = 0; t < T; t++) {
      var rr = 2.35 - t * 0.325;
      var cone = new THREE.Mesh(new THREE.ConeGeometry(rr, 1.9, q.pr >= 2 ? 20 : 12, 3), (t % 2 ? leafB : leafA));
      cone.position.set(Math.sin(t * 1.7) * 0.1, y0 + t * step, Math.cos(t * 2.1) * 0.1);
      cone.rotation.y = t * 0.7;
      if (q.shadow) cone.castShadow = true;
      enemyGroup.add(cone);
      if (t < T - 1) {
        var cap = new THREE.Mesh(new THREE.ConeGeometry(rr * 0.62, 1.15, 11, 1), snowM);
        cap.position.set(cone.position.x, cone.position.y + 0.24, cone.position.z);
        cap.rotation.y = t * 0.7;
        enemyGroup.add(cap);
      }
    }
    var tip = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.2, 8), leafA);
    tip.position.y = y0 + T * step - 0.05;
    enemyGroup.add(tip);

    /* 枝间垂下的冰棱（40 根合并成一次绘制） */
    var iceM = new THREE.MeshStandardMaterial({ color: 0xd6ecff, roughness: 0.18, metalness: 0.05,
      transparent: true, opacity: 0.72, emissive: 0x2a4a70, emissiveIntensity: 0.5, flatShading: true });
    var iceGeo = new THREE.ConeGeometry(1, 1, 5);
    var iceIM = new THREE.InstancedMesh(iceGeo, iceM, 40);
    var imt = new THREE.Matrix4(), iqt = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
    var ipv = new THREE.Vector3(), isv = new THREE.Vector3();
    for (var ic = 0; ic < 40; ic++) {
      var it2 = Math.floor(rnd(0, T - 1));
      var ia = rnd(0, TAU);
      var ir = (2.35 - it2 * 0.325) * rnd(0.6, 0.92);
      var len = rnd(0.16, 0.62);
      var irad = rnd(0.03, 0.075);
      ipv.set(Math.cos(ia) * ir, y0 + it2 * step - 0.55 - len * 0.4, Math.sin(ia) * ir);
      isv.set(irad, len, irad);
      imt.compose(ipv, iqt, isv);
      iceIM.setMatrixAt(ic, imt);
    }
    iceIM.instanceMatrix.needsUpdate = true;
    enemyGroup.add(iceIM);

    /* 顶端歪斜的金属星 */
    var starShape = new THREE.Shape();
    for (var s5 = 0; s5 < 10; s5++) {
      var ang = -Math.PI / 2 + s5 * Math.PI / 5;
      var rad = (s5 % 2) ? 0.24 : 0.6;
      var px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
      if (s5 === 0) starShape.moveTo(px, py); else starShape.lineTo(px, py);
    }
    starShape.closePath();
    var starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.11, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
    var starTop = new THREE.Mesh(starGeo, new THREE.MeshStandardMaterial({
      color: 0xffc25a, emissive: 0xff9a20, emissiveIntensity: 1.7, roughness: 0.35, metalness: 0.55
    }));
    starTop.position.set(0.12, y0 + T * step + 0.62, 0);
    starTop.rotation.set(0.12, 0.5, 0.28);
    enemyGroup.add(starTop);
    var starGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX_GLOW, color: 0xffb23a, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    starGlow.scale.set(3.4, 3.4, 1);
    starGlow.position.copy(starTop.position);
    enemyGroup.add(starGlow);

    /* 残破彩灯螺旋 */
    var pts = [];
    for (var sp = 0; sp < 96; sp++) {
      var u = sp / 95;
      var a2 = u * Math.PI * 6.6;
      var rad2 = 2.14 * (1 - u * 0.86);
      pts.push(new THREE.Vector3(Math.cos(a2) * rad2, y0 + 0.35 + u * 4.7, Math.sin(a2) * rad2));
    }
    var spiral = new THREE.CatmullRomCurve3(pts);
    enemyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(spiral, 190, 0.045, 5, false), redM));

    /* 挂在枝上的暗红/金彩球 */
    for (var b = 0; b < 22; b++) {
      var uu = rnd(0.03, 0.9);
      var aa = uu * Math.PI * 6.6 + Math.PI;
      var rr2 = 2.18 * (1 - uu * 0.86) * rnd(0.86, 1.02);
      var ball = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.085, 0.14), 10, 8),
        Math.random() < 0.55 ? redM : emberM);
      ball.position.set(Math.cos(aa) * rr2, y0 + 0.3 + uu * 4.7 - 0.07, Math.sin(aa) * rr2);
      enemyGroup.add(ball);
    }

    /* 脸：眼窝 / 眼睛 / 嘴 / 獠牙 */
    var faceY = 4.35, faceZ = 1.78;
    var socket = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), darkM);
    socket.scale.set(1.4, 0.74, 0.6);
    socket.position.set(0, faceY + 0.3, faceZ - 0.5);
    enemyGroup.add(socket);

    for (var e2 = 0; e2 < 2; e2++) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), eyeM);
      eye.position.set(e2 === 0 ? -0.46 : 0.46, faceY, faceZ + 0.02);
      enemyGroup.add(eye);
    }
    var glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX_GLOW, color: 0xff4a20, transparent: true, opacity: 0.38,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    glow.scale.set(3.1, 2.3, 1);
    glow.position.set(0, faceY + 0.02, faceZ + 0.42);
    enemyGroup.add(glow);
    enemyEyeGlow = glow;

    var mouth = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), darkM);
    mouth.scale.set(1.55, 0.6, 0.45);
    mouth.position.set(0, faceY - 0.86, faceZ - 0.12);
    enemyGroup.add(mouth);
    var toothM = new THREE.MeshStandardMaterial({ color: 0xe8f0fa, roughness: 0.55,
      emissive: 0x2a3f55, emissiveIntensity: 0.45, flatShading: true });
    for (var f2 = 0; f2 < 4; f2++) {
      var fang = new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.36, 5), toothM);
      fang.position.set(-0.46 + f2 * 0.3, faceY - 0.72, faceZ + 0.1);
      fang.rotation.x = Math.PI;
      enemyGroup.add(fang);
    }

    /* 枯枝手臂：从树冠里伸出来 */
    function bone(ax, ay, az, bx, by, bz, r1, r2, mat) {
      var dx = bx - ax, dy = by - ay, dz = bz - az;
      var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      var m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 6), mat);
      m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(dx, dy, dz).normalize());
      if (q.shadow) m.castShadow = true;
      return m;
    }
    for (var arm = 0; arm < 2; arm++) {
      var sx = arm === 0 ? -1 : 1;
      var shx = sx * 0.8, shy = 3.3, shz = 0.2;
      var elx = sx * 2.15, ely = 3.45, elz = 1.0;
      var wrx = sx * 1.95, wry = 2.5, wrz = 2.3;
      enemyGroup.add(bone(shx, shy, shz, elx, ely, elz, 0.21, 0.13, bark));
      enemyGroup.add(bone(elx, ely, elz, wrx, wry, wrz, 0.13, 0.075, bark));
      for (var fg = 0; fg < 4; fg++) {
        var ft = fg / 3;
        enemyGroup.add(bone(wrx, wry, wrz,
          wrx + sx * (0.12 + ft * 0.5),
          wry - 0.5 - ft * 0.28,
          wrz + (0.12 + ft * 0.4), 0.055, 0.018, bark));
      }
      enemyGroup.add(bone(shx, shy, shz, shx + sx * 0.55, shy + 0.72, shz - 0.18, 0.07, 0.022, bark));
    }
    /* 地面阴影贴片 */
    var shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(3.4, 24),
      new THREE.MeshBasicMaterial({ map: TEX_GLOW, color: 0x02060c, transparent: true,
        opacity: 0.5, depthWrite: false }));
    shadowBlob.rotation.x = -Math.PI / 2;
    shadowBlob.position.y = 0.04;
    enemyGroup.add(shadowBlob);

    /* 危险光环 */
    enemyAura = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX_GLOW, color: 0xff2b12, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    enemyAura.scale.set(15, 15, 1);
    enemyAura.position.y = 3.6;
    enemyGroup.add(enemyAura);

    /* 冰壳 */
    enemyIce = new THREE.Mesh(new THREE.IcosahedronGeometry(3.3, 1),
      new THREE.MeshStandardMaterial({
        color: 0x9fe8ff, transparent: true, opacity: 0.0, roughness: 0.15, metalness: 0.1,
        emissive: 0x2f8fc0, emissiveIntensity: 0.6, depthWrite: false, flatShading: true
      }));
    enemyIce.position.y = 3.6;
    enemyIce.scale.set(1, 1.85, 1);
    enemyIce.visible = false;
    enemyGroup.add(enemyIce);

    enemyGroup.position.set(0, gh(0, 0), 0);
    scene.add(enemyGroup);
  }
  /* ---------- 礼盒 ---------- */
  var GIFT_COLORS = [0xb83c33, 0x2c7a4e, 0x2a5f99, 0xa8811f, 0x7440a0];
  function makeGiftMesh(color) {
    var g = new THREE.Group();
    var body = new THREE.MeshStandardMaterial({ color: color, roughness: 0.5, metalness: 0.15,
      emissive: color, emissiveIntensity: 0.12 });
    var ribbon = new THREE.MeshStandardMaterial({ color: 0xe4c47a, roughness: 0.35, metalness: 0.6,
      emissive: 0xc9902e, emissiveIntensity: 0.35 });
    var box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), body);
    box.castShadow = !!q.shadow;
    g.add(box);
    var r1 = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.115), ribbon); g.add(r1);
    var r2 = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.66, 0.66), ribbon); g.add(r2);
    var bow = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 6, 12), ribbon);
    bow.position.y = 0.36; g.add(bow);
    // 盒顶积雪，藏在雪地里更不显眼
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 6),
      new THREE.MeshStandardMaterial({ color: 0xdfeefc, roughness: 0.95,
        emissive: 0x2a4160, emissiveIntensity: 0.25 }));
    cap.scale.set(1.05, 0.42, 1.05);
    cap.position.y = 0.36;
    g.add(cap);
    return g;
  }
  function placeGifts(n) {
    for (var i = 0; i < gifts.length; i++) {
      giftGroup.remove(gifts[i].mesh);
      giftGroup.remove(gifts[i].beam);
      giftGroup.remove(gifts[i].glow);
    }
    gifts = [];
    var placed = 0, guard = 0;
    while (placed < n && guard < 9000) {
      guard++;
      var a = rnd(0, TAU);
      var r = rnd(10, WORLD_R - 5);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (distXZ(x, z, 0, 0) < 10) continue;
      // 允许贴着树根、藏在树冠阴影里
      var bad = false, nearTree = false;
      for (var k = 0; k < trees.length; k++) {
        var dt2 = distXZ(x, z, trees[k].x, trees[k].z);
        if (dt2 < trees[k].r + 0.45) { bad = true; break; }
        if (dt2 < trees[k].r + 2.2) nearTree = true;
      }
      if (bad) continue;
      // 至少一半的礼盒要躲在树边
      if (!nearTree && Math.random() < 0.55) continue;
      for (var m = 0; m < gifts.length; m++) {
        if (distXZ(x, z, gifts[m].x, gifts[m].z) < 6.0) { bad = true; break; }
      }
      if (bad) continue;
      if (player && distXZ(x, z, player.x, player.z) < 8) continue;
      if (distXZ(x, z, E.x, E.z) < 9) continue;

      var g = makeGiftMesh(GIFT_COLORS[(Math.random() * GIFT_COLORS.length) | 0]);
      g.position.set(x, gh(x, z) + 0.42, z);
      g.rotation.y = rnd(0, TAU);
      g.rotation.z = rnd(-0.06, 0.06);
      giftGroup.add(g);

      // 近距离才看得到的冷光一丝
      var beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.22, 3.4, 6, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xdce9ff, transparent: true, opacity: 0.0,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      beam.position.set(x, gh(x, z) + 2.0, z);
      beam.visible = false;
      giftGroup.add(beam);

      var gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xe6f0ff,
        transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      gl.scale.set(1.0, 1.0, 1);
      gl.position.set(x, gh(x, z) + 0.55, z);
      giftGroup.add(gl);

      gifts.push({ mesh: g, beam: beam, glow: gl, x: x, z: z, taken: false, ph: rnd(0, TAU) });
      placed++;
    }

    // 兜底：约束太紧时放宽条件，保证礼盒数量一定够（否则无法通关）
    var guard2 = 0;
    while (placed < n && guard2 < 4000) {
      guard2++;
      var a3 = rnd(0, TAU), r3 = rnd(9, WORLD_R - 4);
      var x3 = Math.cos(a3) * r3, z3 = Math.sin(a3) * r3;
      if (distXZ(x3, z3, 0, 0) < 8) continue;
      var ok3 = true;
      for (var k3 = 0; k3 < trees.length; k3++) {
        if (distXZ(x3, z3, trees[k3].x, trees[k3].z) < trees[k3].r + 0.3) { ok3 = false; break; }
      }
      if (!ok3) continue;
      for (var m3 = 0; m3 < gifts.length; m3++) {
        if (distXZ(x3, z3, gifts[m3].x, gifts[m3].z) < 3.6) { ok3 = false; break; }
      }
      if (!ok3) continue;
      if (player && distXZ(x3, z3, player.x, player.z) < 5) continue;

      var g3 = makeGiftMesh(GIFT_COLORS[(Math.random() * GIFT_COLORS.length) | 0]);
      g3.position.set(x3, gh(x3, z3) + 0.42, z3);
      g3.rotation.y = rnd(0, TAU);
      giftGroup.add(g3);
      var beam3 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.22, 3.4, 6, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xdce9ff, transparent: true, opacity: 0.0,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam3.position.set(x3, gh(x3, z3) + 2.0, z3);
      beam3.visible = false;
      giftGroup.add(beam3);
      var gl3 = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color: 0xe6f0ff,
        transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      gl3.scale.set(1.0, 1.0, 1);
      gl3.position.set(x3, gh(x3, z3) + 0.55, z3);
      giftGroup.add(gl3);
      gifts.push({ mesh: g3, beam: beam3, glow: gl3, x: x3, z: z3, taken: false, ph: rnd(0, TAU) });
      placed++;
    }
  }
  /* ================= 出生 / 重置 ================= */
  // 找一个「朝场地中心的视线不被树挡住」的出生点
  function pickSpawn() {
    var best = null, bestScore = -1e9;
    for (var k = 0; k < 30; k++) {
      var a = rnd(0, TAU), r = rnd(33, 43);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      var ux = -x / r, uz = -z / r;
      var score = 60;
      for (var i = 0; i < trees.length; i++) {
        var t = trees[i];
        var vx = t.x - x, vz = t.z - z;
        var d0 = Math.sqrt(vx * vx + vz * vz);
        if (d0 < t.r + 1.4) { score -= 40; }
        var along = vx * ux + vz * uz;
        if (along < 0 || along > 16) continue;
        var side = Math.abs(vx * uz - vz * ux);
        if (side > t.r + 1.8) continue;
        score = Math.min(score, along - t.r) < score ? (along - t.r) : score;
      }
      if (score > bestScore) { bestScore = score; best = { x: x, z: z }; }
    }
    return best || { x: 0, z: 38 };
  }

  function spawnPlayer() {
    var sp = pickSpawn();
    player.x = sp.x;
    player.z = sp.z;
    player.vx = player.vz = 0;
    player.bob = 0;
    // 别生在树里
    for (var pass = 0; pass < 3; pass++) {
      for (var ti = 0; ti < trees.length; ti++) {
        var tr = trees[ti];
        var ddx = player.x - tr.x, ddz = player.z - tr.z;
        var dd = Math.sqrt(ddx * ddx + ddz * ddz) || 0.001;
        var need = tr.r + 2.6;
        if (dd < need) {
          player.x = tr.x + ddx / dd * need;
          player.z = tr.z + ddz / dd * need;
        }
      }
    }
    // 朝向场地中心
    player.yaw = Math.atan2(-player.x, -player.z) + Math.PI;
    player.pitch = -0.02;
  }

  function resetGame() {
    G.t = 0; G.found = 0; G.over = false; G.win = false; G.manual = 1;
    G.frozen = 0; G.frozenMax = 0; G.danger = false; G.escapeT = 0; G.state = 'idle'; G.giftCd = 0;
    E.x = 0; E.z = 0; E.yaw = Math.PI; E.wp = null; E.wpPause = 1.0; E.cueT = 2.0; E.lostT = 0;
    E.lastSeen = null; E.seenNow = false; E.chaseMem = null;
    enemyGroup.position.set(0, gh(0, 0), 0);
    enemyGroup.rotation.set(0, E.yaw, 0);
    enemyIce.visible = false;
    enemyAura.material.opacity = 0;
    spawnPlayer();
    E.yaw = Math.atan2(player.x - E.x, player.z - E.z);
    enemyGroup.rotation.set(0, E.yaw, 0);
    placeGifts(G.total);
    updateHud(true);
    $('end').classList.add('hide');
    $('danger').classList.remove('on');
    $('ice').classList.remove('on');
    mediaInit();
    try { MEDIA.bgmA.currentTime = 0; } catch (e) {}
    setBgm('normal', true);
    clock.getDelta();
    G.running = true;
  }

  /* ================= 输入 ================= */
  var keys = {};
  var joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0 };
  var look = { id: -1, lx: 0, ly: 0 };
  var pointerLocked = false;

  function bindInput() {
    var cv = $('c');

    window.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      keys[k] = true;
      if (k === 'e') tryManualFreeze();
      if (k === 'escape') { /* 交给浏览器解锁 */ }
    });
    window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });

    // 桌面：指针锁定
    cv.addEventListener('click', function () {
      if (isTouch) return;
      if (!pointerLocked && G.running && cv.requestPointerLock) cv.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', function () {
      pointerLocked = (document.pointerLockElement === cv);
      $('lockHint').classList.toggle('show', !pointerLocked && !isTouch && G.running);
    });
    $('lockHint').addEventListener('click', function () {
      if (cv.requestPointerLock) cv.requestPointerLock();
    });

    var mouseDown = false;
    window.addEventListener('mousemove', function (e) {
      if (!G.running) return;
      if (!isTouch && !pointerLocked && !mouseDown) return;
      var s = 0.0024 * SENS;
      player.yaw -= e.movementX ? e.movementX * s : 0;
      player.pitch -= (e.movementY || 0) * s;
      player.pitch = clamp(player.pitch, -1.2, 1.2);
    });
    cv.addEventListener('mousedown', function () { mouseDown = true; });
    window.addEventListener('mouseup', function () { mouseDown = false; });

    // 触屏 / 指针
    var joyEl = $('joy'), knob = $('joyKnob');
    cv.addEventListener('pointerdown', function (e) {
      if (!G.running) return;
      if (e.pointerType === 'mouse') return;
      // 手动横屏时左右半屏的判断也要跟着转
      var lxp = p2x(e.clientX, e.clientY), lyp = p2y(e.clientX, e.clientY);
      if (lxp < LW() * 0.46 && joy.id === -1) {
        joy.id = e.pointerId; joy.active = true;
        joy.ox = e.clientX; joy.oy = e.clientY;
        joy.dx = joy.dy = 0;
        joyEl.classList.add('on');
        joyEl.style.left = (lxp - 60) + 'px';
        joyEl.style.top = (lyp - 60) + 'px';
        joyEl.style.bottom = 'auto';
        knob.style.transform = 'translate(0,0)';
      } else if (look.id === -1) {
        look.id = e.pointerId; look.lx = e.clientX; look.ly = e.clientY;
      }
    });
    window.addEventListener('pointermove', function (e) {
      if (!G.running) return;
      if (e.pointerId === joy.id) {
        var dx = d2x(e.clientX - joy.ox, e.clientY - joy.oy);
        var dy = d2y(e.clientX - joy.ox, e.clientY - joy.oy);
        var len = Math.sqrt(dx * dx + dy * dy), max = 54;
        var kk = len > max ? max / len : 1;
        joy.dx = dx * kk; joy.dy = dy * kk;
        var nx = joy.dx / max, ny = joy.dy / max;
        joy.x = nx; joy.y = ny;
        knob.style.transform = 'translate(' + joy.dx.toFixed(1) + 'px,' + joy.dy.toFixed(1) + 'px)';
      } else if (e.pointerId === look.id) {
        var mx = d2x(e.clientX - look.lx, e.clientY - look.ly);
        var my = d2y(e.clientX - look.lx, e.clientY - look.ly);
        look.lx = e.clientX; look.ly = e.clientY;
        var s2 = 0.0034 * SENS;
        player.yaw -= mx * s2;
        player.pitch = clamp(player.pitch - my * s2, -1.2, 1.2);
      }
    });
    function endPointer(e) {
      if (e.pointerId === joy.id) {
        joy.id = -1; joy.active = false; joy.x = joy.y = 0; joy.dx = joy.dy = 0;
        joyEl.classList.remove('on');
      }
      if (e.pointerId === look.id) look.id = -1;
    }
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    // 冻结按钮：手机上 click 常常被系统手势/导航条吞掉，改成按下即触发
    var fbEl = $('freezeBtn');
    var fbLock = 0;
    function fireFreeze(e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      var now = performance.now();
      if (now - fbLock < 420) return;
      fbLock = now;
      fbEl.classList.add('tap');
      setTimeout(function () { fbEl.classList.remove('tap'); }, 180);
      tryManualFreeze();
    }
    fbEl.addEventListener('pointerdown', fireFreeze, { passive: false });
    fbEl.addEventListener('touchstart', fireFreeze, { passive: false });
    fbEl.addEventListener('click', fireFreeze);
    var fbPad = $('freezePad');
    if (fbPad) {
      fbPad.addEventListener('pointerdown', fireFreeze, { passive: false });
      fbPad.addEventListener('touchstart', fireFreeze, { passive: false });
    }
  }

  function tryManualFreeze() {
    if (!G.running || G.over) return;
    if (G.manual <= 0) { toast('冻结机会已经用掉了'); return; }
    if (G.frozen > 0) { toast('它现在已经被冻住了'); return; }
    G.manual--;
    freezeEnemy(MANUAL_FREEZE, '手动');
    updateHud(true);
  }

  function freezeEnemy(sec, why) {
    G.frozen = Math.max(G.frozen, sec);
    G.frozenMax = Math.max(G.frozenMax, G.frozen);
    G.state = 'frozen';
    E.wp = null;
    G.danger = false; G.escapeT = 0;
    sfx.freeze();
    setBgm('normal');
    $('danger').classList.remove('on');
    $('ice').classList.add('on');
    enemyIce.visible = true;
    toast((why === '手动' ? '❄ 应急冻结！' : '🎁 找到礼盒 · 它被冻住 ') + Math.round(sec) + ' 秒');
    updateHud(true);
  }

  /* ================= 更新 ================= */
  function updatePlayer(dt) {
    var speed = (G.state === 'chase' ? SPD_PLAYER_CHASE : SPD_PLAYER);
    var f = 0, s = 0;
    if (keys['w'] || keys['arrowup']) f += 1;
    if (keys['s'] || keys['arrowdown']) f -= 1;
    if (keys['d'] || keys['arrowright']) s += 1;
    if (keys['a'] || keys['arrowleft']) s -= 1;
    if (joy.active) { f += -joy.y; s += joy.x; }

    var len = Math.sqrt(f * f + s * s);
    if (len > 1) { f /= len; s /= len; }

    var fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    var rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    var tx = (fx * f + rx * s) * speed;
    var tz = (fz * f + rz * s) * speed;

    var acc = 1 - Math.exp(-dt * 12);
    player.vx = lerp(player.vx, tx, acc);
    player.vz = lerp(player.vz, tz, acc);

    player.x += player.vx * dt;
    player.z += player.vz * dt;

    // 树木碰撞
    for (var i = 0; i < trees.length; i++) {
      var t = trees[i];
      var dx = player.x - t.x, dz = player.z - t.z;
      var d = Math.sqrt(dx * dx + dz * dz);
      var minD = t.r + 0.42;
      if (d < minD && d > 0.0001) {
        player.x = t.x + dx / d * minD;
        player.z = t.z + dz / d * minD;
      }
    }
    // 怪物树干实体，不能站进去
    var edx = player.x - E.x, edz = player.z - E.z;
    var ed = Math.sqrt(edx * edx + edz * edz);
    if (ed < 1.9 && ed > 0.001) {
      player.x = E.x + edx / ed * 1.9;
      player.z = E.z + edz / ed * 1.9;
    }
    // 边界
    var d0 = Math.sqrt(player.x * player.x + player.z * player.z);
    if (d0 > WORLD_R) {
      player.x *= WORLD_R / d0;
      player.z *= WORLD_R / d0;
    }

    // 相机
    var vy = Math.sqrt(player.vx * player.vx + player.vz * player.vz);
    player.bob += dt * vy * 2.4;
    var bobY = Math.sin(player.bob) * 0.045 * clamp(vy / 3, 0, 1);
    var bobR = Math.cos(player.bob * 0.5) * 0.006 * clamp(vy / 3, 0, 1);
    camera.position.set(player.x, gh(player.x, player.z) + 1.66 + bobY, player.z);
    camera.rotation.set(player.pitch, player.yaw, bobR);

    // 脚步声（走路.mp3）
    walkSound(vy > 1.05, vy);
  }

  function pickWaypoint() {
    var usePlayer = Math.random() < 0.55;
    var bx = usePlayer ? player.x : 0, bz = usePlayer ? player.z : 0;
    var rr = Math.random() < 0.55 ? rnd(6, 15) : rnd(14, 30);
    var a = rnd(0, TAU);
    var x = bx + Math.cos(a) * rr, z = bz + Math.sin(a) * rr;
    var d = Math.sqrt(x * x + z * z);
    if (d > WORLD_R - 3) { x *= (WORLD_R - 3) / d; z *= (WORLD_R - 3) / d; }
    return { x: x, z: z };
  }

  function canSeePlayer() {
    var dx = player.x - E.x, dz = player.z - E.z;
    var d = Math.sqrt(dx * dx + dz * dz);
    if (d < 6.5) return true;
    if (d > VIEW_DIS) return false;
    var fx = Math.sin(E.yaw), fz = Math.cos(E.yaw);
    var dot = (dx * fx + dz * fz) / (d || 1);
    if (dot < VIEW_COS) return false;
    // 树干遮挡
    for (var i = 0; i < trees.length; i++) {
      var t = trees[i];
      if (t.h < 2.6) continue;
      var ex = t.x - E.x, ez = t.z - E.z;
      var proj = (ex * dx + ez * dz) / (d * d);
      if (proj <= 0.03 || proj >= 0.97) continue;
      var cx = E.x + dx * proj, cz = E.z + dz * proj;
      if (Math.sqrt((t.x - cx) * (t.x - cx) + (t.z - cz) * (t.z - cz)) < Math.max(0.55, (t.sc || 1) * 0.95)) return false;
    }
    return true;
  }

  function updateEnemy(dt) {
    var t = G.t;

    // 冻结
    if (G.frozen > 0) {
      G.frozen -= dt;
      if (G.frozen <= 0) {
        G.frozen = 0; G.frozenMax = 0;
        enemyIce.visible = false;
        $('ice').classList.remove('on');
        G.state = 'search';
        E.wpPause = 0.6;
        toast('冰化了…它又开始找你了');
      } else {
        G.state = 'frozen';
      }
      enemyIce.material.opacity = 0.34 + Math.sin(t * 3) * 0.06;
      enemyIce.rotation.y += dt * 0.35;
      enemyAura.material.opacity = 0;
      updateEnemyVisual(dt);
      return;
    }

    // 睡着期
    if (t < IDLE_TIME) {
      G.state = 'idle';
      updateEnemyVisual(dt);
      return;
    }
    if (G.state === 'idle') {
      // 刚好醒来
      G.state = 'search';
      sfx.warn();
      toast('🌲 它醒了…开始在林子里找你');
      E.wpPause = 0;
    }

    // 视觉判定
    var seen = canSeePlayer();
    E.seenNow = seen;
    if (seen) {
      // 记住"最后看到你的地方"
      E.lastSeen = { x: player.x, z: player.z };
      if (G.state !== 'chase') {
        G.state = 'chase';
        G.danger = true;
        E.lostT = 0;
        sfx.warn();
        setBgm('danger');
        $('danger').classList.add('on');
        toast('⚠ 它发现你了！快跑');
        updateHud(true);
      } else if (E.lostT > 0) {
        toast('⚠ 它又看到你了');
      }
      E.lostT = 0;
    } else if (G.state === 'chase') {
      E.lostT += dt;
      if (E.lostT > ESCAPE_TIME) {
        G.state = 'search';
        G.danger = false;
        setBgm('normal');
        $('danger').classList.remove('on');
        E.wpPause = 0.5;
        E.wp = null;
        toast('它跟丢了…暂时安全');
        updateHud(true);
      }
    }

    var speed = (G.state === 'chase') ? SPD_CHASE : SPD_SEARCH;
    var tx, tz;

    if (G.state === 'chase') {
      if (seen || !E.lastSeen) {
        tx = player.x; tz = player.z;
        E.wp = null;
      } else {
        // 看不见你：只会冲向最后看到你的位置，到了就原地乱找
        tx = E.lastSeen.x; tz = E.lastSeen.z;
        var mdx = tx - E.x, mdz = tz - E.z;
        if (Math.sqrt(mdx * mdx + mdz * mdz) < 2.4) {
          var ma = Math.atan2(E.x - player.x, E.z - player.z) + Math.sin(G.t * 1.15) * 1.1;
          tx = E.lastSeen.x + Math.sin(ma) * 7;
          tz = E.lastSeen.z + Math.cos(ma) * 7;
        }
      }
    } else {
      // 寻找：走到某个路点，边走边停，别一下扑上来
      if (E.wpPause > 0) {
        E.wpPause -= dt;
        updateEnemyVisual(dt);
        // 提示音
        E.cueT -= dt;
        if (E.cueT <= 0) { E.cueT = rnd(3.2, 5.0); playCue(); }
        return;
      }
      if (!E.wp) E.wp = pickWaypoint();
      tx = E.wp.x; tz = E.wp.z;
      var ddx = tx - E.x, ddz = tz - E.z;
      if (Math.sqrt(ddx * ddx + ddz * ddz) < 1.4) {
        E.wp = null;
        E.wpPause = rnd(0.9, 1.8);
        playCue();
        updateEnemyVisual(dt);
        return;
      }
      E.cueT -= dt;
      if (E.cueT <= 0) { E.cueT = rnd(4.0, 6.0); playCue(); }
    }

    var dx = tx - E.x, dz = tz - E.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 1;
    if (d > 0.6) {
      E.x += dx / d * speed * dt;
      E.z += dz / d * speed * dt;
      var want = Math.atan2(dx, dz);
      var diff = ((want - E.yaw + Math.PI * 3) % TAU) - Math.PI;
      E.yaw += diff * Math.min(1, dt * 3.2);
    }

    // 它本体无视树木：直接穿过（以前被树干卡住，卡在原地不动）
    var d0 = Math.sqrt(E.x * E.x + E.z * E.z);
    if (d0 > WORLD_R - 1) { E.x *= (WORLD_R - 1) / d0; E.z *= (WORLD_R - 1) / d0; }

    // 抓住
    var pd = distXZ(E.x, E.z, player.x, player.z);
    if (pd < CATCH_DIS) { endGame(false); return; }

    updateEnemyVisual(dt);
  }

  function updateEnemyVisual(dt) {
    var t = G.t;
    enemyGroup.position.set(E.x, gh(E.x, E.z) + 0.06 + Math.sin(t * 2.1) * 0.05, E.z);
    enemyGroup.rotation.set(0, E.yaw, Math.sin(t * 1.6) * 0.022);
    var chasing = (G.state === 'chase');
    E.auraT = lerp(E.auraT || 0, chasing ? 1 : 0, 1 - Math.exp(-dt * 4));
    enemyAura.material.opacity = E.auraT * 0.30;
    enemyAura.scale.setScalar(11 + Math.sin(t * 6) * 1.2 * E.auraT);
    if (!G.frozen) {
      if (enemyIce.material.opacity > 0) enemyIce.material.opacity = Math.max(0, enemyIce.material.opacity - dt * 2);
      if (enemyIce.material.opacity <= 0.01) enemyIce.visible = false;
    }
  }

  function playCue() {
    // 用相机与树的方向算左右声道，帮玩家判断方向
    var dx = E.x - player.x, dz = E.z - player.z;
    var d = Math.sqrt(dx * dx + dz * dz);
    var fwdx = -Math.sin(player.yaw), fwdz = -Math.cos(player.yaw);
    var rightx = Math.cos(player.yaw), rightz = -Math.sin(player.yaw);
    var pan = (dx * rightx + dz * rightz) / (d || 1);
    var vol = clamp(1.25 - d / 46, 0.16, 1);
    sfx.bell(pan * 0.85, vol);
  }

  function updateGifts(dt) {
    for (var i = 0; i < gifts.length; i++) {
      var g = gifts[i];
      if (g.taken) continue;
      g.mesh.position.y = gh(g.x, g.z) + 0.42 + Math.sin(G.t * 1.05 + g.ph) * 0.015;
      var gd = distXZ(g.x, g.z, player.x, player.z);
      g.glow.material.opacity = 0.09 + 0.16 * (0.5 + 0.5 * Math.sin(G.t * 1.7 + g.ph)) * clamp(1 - gd / 20, 0, 1);
      if (gd < 11) { g.beam.visible = true; g.beam.material.opacity = 0.06 * (1 - gd / 11); }
      else if (g.beam.visible) { g.beam.visible = false; }
      if (gd < 1.95) {
        g.taken = true;
        giftGroup.remove(g.mesh); giftGroup.remove(g.beam); giftGroup.remove(g.glow);
        G.found++;
        sfx.pickup();
        if (G.giftCd > 0) {
          toast('🎁 礼盒 +1 · 冰冻还在冷却 ' + Math.ceil(G.giftCd) + ' 秒');
        } else {
          G.giftCd = GIFT_CD;
          freezeEnemy(GIFT_FREEZE, '礼盒');
        }
        updateHud(true);
        if (G.found >= G.total) { endGame(true); return; }
      }
    }
  }

  function updateSnow(dt) {
    if (!snowGeo) return;
    var pos = snowGeo.attributes.position;
    var arr = pos.array;
    var cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
    for (var i = 0; i < snowVel.length; i++) {
      var v = snowVel[i];
      arr[i * 3] += (v.vx + Math.sin(G.t * 1.1 + v.ph) * 0.25) * dt;
      arr[i * 3 + 1] -= v.vy * dt;
      arr[i * 3 + 2] += v.vz * dt;
      if (arr[i * 3 + 1] < cy - 6) {
        arr[i * 3] = cx + rnd(-30, 30);
        arr[i * 3 + 1] = cy + rnd(12, 22);
        arr[i * 3 + 2] = cz + rnd(-30, 30);
      }
      // 横向跟随相机
      if (arr[i * 3] < cx - 34) arr[i * 3] += 68;
      if (arr[i * 3] > cx + 34) arr[i * 3] -= 68;
      if (arr[i * 3 + 2] < cz - 34) arr[i * 3 + 2] += 68;
      if (arr[i * 3 + 2] > cz + 34) arr[i * 3 + 2] -= 68;
    }
    pos.needsUpdate = true;
  }

  /* ================= HUD ================= */
  var hudAcc = 0;
  function updateHud(force) {
    var now = performance.now();
    if (!force && now - hudAcc < 100) return;
    hudAcc = now;
    $('found').textContent = G.found;
    $('total').textContent = G.total;
    $('giftFill').style.width = (G.total ? (G.found / G.total * 100) : 0) + '%';
    var gcu = $('giftCd');
    if (gcu) {
      if (G.giftCd > 0 && G.running) gcu.textContent = '冰冻冷却 ' + Math.ceil(G.giftCd) + 's';
      else gcu.textContent = '';
    }

    var chip = $('stateChip'), txt = $('stateTxt'), cd = $('stateCd');
    var cls = 'idle', label = '沉睡', cdt = '';
    if (G.state === 'frozen') {
      cls = 'frozen'; label = '冻结'; cdt = Math.ceil(G.frozen) + 's';
    } else if (G.state === 'chase') {
      if (E.seenNow) { cls = 'chase'; label = '发 现'; }
      else { cls = 'chase'; label = '追 丢'; cdt = Math.max(0, Math.ceil(ESCAPE_TIME - E.lostT)) + 's'; }
    } else if (G.state === 'search') {
      cls = 'search'; label = '寻 找';
    } else {
      cls = 'idle'; label = '沉睡';
      cdt = Math.max(0, Math.ceil(IDLE_TIME - G.t)) + 's';
    }
    chip.className = cls;
    txt.textContent = label;
    cd.textContent = cdt;

    var fb = $('freezeBtn');
    if (G.manual > 0) { fb.classList.remove('used'); fb.classList.add('ready'); }
    else { fb.classList.add('used'); fb.classList.remove('ready'); }
  }

  var toastT = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ================= 回合结束 ================= */
  function endGame(win) {
    if (G.over) return;
    G.over = true; G.win = win; G.running = false;
    setBgm('off');
    walkSound(false);
    $('danger').classList.remove('on');
    $('ice').classList.remove('on');
    if (win) { sfx.win(); } else { sfx.lose(); }
    $('endTitle').textContent = win ? '🌲 你逃出去了' : '🎄 被它抓住了';
    $('endTitle').style.color = win ? '#b6f5cf' : '#ff9a90';
    var tsec = Math.floor(G.t);
    $('endDesc').innerHTML = win
      ? ('礼盒 ' + G.found + ' / ' + G.total + ' 全部找到 · 用时 ' + Math.floor(tsec / 60) + ' 分 ' + (tsec % 60) + ' 秒')
      : ('你已经找到 ' + G.found + ' / ' + G.total + ' 个礼盒 · 存活 ' + tsec + ' 秒');
    setTimeout(function () { $('end').classList.remove('hide'); }, win ? 500 : 700);
    if (document.exitPointerLock) document.exitPointerLock();
  }

  /* ================= 主循环 ================= */
  var PERF = { n: 0, t0: 0, step: 0 };
  function loop() {
    requestAnimationFrame(loop);
    var dt = Math.min(clock.getDelta(), 0.05);
    // 帧率看门狗：跑不动就逐级关掉最贵的东西（阴影 → 雪量 → 雾）
    PERF.n++;
    var nowMs = (performance && performance.now) ? performance.now() : Date.now();
    if (!PERF.t0) PERF.t0 = nowMs;
    else if (nowMs - PERF.t0 > 1500 && PERF.n > 10) {
      var fpsNow = PERF.n * 1000 / (nowMs - PERF.t0);
      if (fpsNow < 27 && PERF.step < 2) {
        PERF.step++;
        if (PERF.step === 1) {
          renderer.shadowMap.enabled = false;          // 阴影最贵，先砍
          if (sun) sun.castShadow = false;
        } else if (scene && scene.fog) {
          scene.fog.density = Math.min(0.05, (scene.fog.density || q.fog) * 1.35);  // 加雾，减远景填充
        }
      }
      PERF.t0 = nowMs; PERF.n = 0;
    }
    if (G.running && !G.uiPause) {
      G.t += dt;
      if (G.giftCd > 0) G.giftCd = Math.max(0, G.giftCd - dt);
      updatePlayer(dt);
      updateEnemy(dt);
      updateGifts(dt);
      updateHud(false);
    } else if (G.uiPause) {
      camera.position.set(player.x, gh(player.x, player.z) + 1.66, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0);
    } else {
      // 待机也保持画面轻微呼吸
      camera.position.set(player.x, gh(player.x, player.z) + 1.66, player.z);
      camera.rotation.set(player.pitch, player.yaw, 0);
    }
    updateSnow(dt);
    renderFrame();
  }

  /* ================= 横屏 / 手动翻转 ================= */
  var ROT = false, ROTDIR = 1;   // ROTDIR 1 = 顺转 90°，-1 = 逆转 90°
  function isPortrait() { return window.innerHeight > window.innerWidth; }
  function LW() { return ROT ? Math.max(2, Math.round(window.innerHeight)) : Math.max(2, Math.round(window.innerWidth)); }
  function LH() { return ROT ? Math.max(2, Math.round(window.innerWidth)) : Math.max(2, Math.round(window.innerHeight)); }
  function p2x(cx, cy) { return ROT ? (ROTDIR > 0 ? cy : (Math.round(window.innerHeight) - cy)) : cx; }
  function p2y(cx, cy) { return ROT ? (ROTDIR > 0 ? (Math.round(window.innerWidth) - cx) : cx) : cy; }
  function d2x(dx, dy) { return ROT ? (ROTDIR > 0 ? dy : -dy) : dx; }
  function d2y(dx, dy) { return ROT ? (ROTDIR > 0 ? -dx : dx) : dy; }

  function applyStageSize() {
    var st = $('stage'); if (!st) return;
    var sw = Math.round(window.innerWidth), sh = Math.round(window.innerHeight);
    if (ROT) {
      st.style.width = sh + 'px';
      st.style.height = sw + 'px';
      st.style.transform = ROTDIR > 0
        ? 'translate(' + sw + 'px,0) rotate(90deg)'
        : 'translate(0,' + sh + 'px) rotate(-90deg)';
      st.classList.add('rot');
    } else {
      st.style.width = '100%';
      st.style.height = '100%';
      st.style.transform = 'none';
      st.classList.remove('rot');
    }
  }

  var rotTipT = 0;
  function setRot(on, dir) {
    if (dir) ROTDIR = dir;
    ROT = !!on;
    applyStageSize();
    if (renderer) applySize();
    var b = $('btnRot');
    if (b) { b.classList.toggle('on', ROT); b.textContent = ROT ? '⟲' : '⟳'; }
    // 清掉残留触控，避免摇杆卡在旧坐标
    if (typeof joy !== 'undefined' && joy) { joy.id = -1; joy.active = false; joy.x = 0; joy.y = 0; joy.dx = 0; joy.dy = 0; }
    if (typeof look !== 'undefined' && look) look.id = -1;
    var jy = $('joy'); if (jy) jy.classList.remove('on');
    var kn = $('joyKnob'); if (kn) kn.style.transform = 'translate(0,0)';
    var tip = $('rotTip');
    if (tip) {
      if (ROT) {
        tip.textContent = '手动横屏中 · 点 ⟲ 转回竖屏';
        tip.classList.add('show');
        clearTimeout(rotTipT);
        rotTipT = setTimeout(function () { tip.classList.remove('show'); }, 4200);
      } else tip.classList.remove('show');
    }
    checkRotate();
  }

  function checkRotate() {
    var ov = $('rotate');
    if (ov) ov.classList.toggle('show', isTouch && isPortrait() && !ROT);
    var b = $('btnRot');
    if (b) b.classList.toggle('show', isTouch);
  }

  function bindRotButtons() {
    var go = $('rotGo');
    if (go) go.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      setRot(true, ROTDIR);
    });
    var dr = $('rotDir');
    if (dr) dr.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      ROTDIR = -ROTDIR;
      applyStageSize();
      if (renderer) applySize();
    });
    var bt = $('btnRot');
    if (bt) bt.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      setRot(!ROT, ROTDIR);
    });
  }
  function requestLandscape() {
    try { if (window.AndroidHost && isTouch) AndroidHost.setOrientation('landscape'); } catch (e) {}
    if (!isTouch) return;
    try {
      var el = document.documentElement;
      var p = el.requestFullscreen ? el.requestFullscreen() : null;
      if (p && p.then) {
        p.then(function () {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(function () {});
          }
        }).catch(function () {});
      } else if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(function () {});
      }
    } catch (e) {}
  }

  function leaveToMenu() {
    try { if (window.AndroidHost) AndroidHost.setOrientation('portrait'); } catch (e) {}
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    location.href = 'index.html';
  }

  /* ================= 启动 ================= */
  /* ================= 设置面板 ================= */
  function bindSettings() {
    var panel = $('settings'), mask = $('setMask');
    var segQ = $('segQ'), fov = $('sFov'), sens = $('sSens'), bri = $('sBri');
    var fovV = $('sFovV'), sensV = $('sSensV'), briV = $('sBriV');
    var segR = $('segRes');
    var LV = { low: '低', mid: '中', high: '高' };
    function sync() {
      var bs = segQ.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('sel', bs[i].getAttribute('data-v') === SET.quality);
      fov.value = SET.fov; fovV.textContent = SET.fov + '°';
      sens.value = Math.round(SET.sens * 100); sensV.textContent = SET.sens.toFixed(2) + '×';
      bri.value = Math.round(SET.bright * 100); briV.textContent = Math.round(SET.bright * 100) + '%';
      if (segR) {
        var rs = segR.querySelectorAll('button');
        for (var k = 0; k < rs.length; k++) rs[k].classList.toggle('sel', rs[k].getAttribute('data-v') === SET.res);
      }
    }
    function open() { sync(); G.uiPause = true; panel.classList.add('show'); mask.classList.add('show'); }
    function close() { G.uiPause = false; panel.classList.remove('show'); mask.classList.remove('show'); }
    var b1 = $('btnSet'), b2 = $('setStart');
    if (b1) b1.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(); });
    if (b2) b2.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(); });
    $('sClose').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    mask.addEventListener('click', function () { close(); });
    if (panel) panel.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    if (mask) mask.addEventListener('pointerdown', function (e) { e.stopPropagation(); });

    if (segR) segR.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (!v) return;
      SET.res = v; saveSet(); applySize(); sync();
      var RN = { low: '流畅', mid: '标准', high: '清晰' };
      toast('分辨率已切到「' + (RN[v] || v) + '」');
    });
    segQ.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (!v) return;
      SET.quality = v; saveSet(); applySet(); sync();
      toast('画质已切到「' + (LV[v] || v) + '」 · 树木与雪量下一局生效');
    });
    fov.addEventListener('input', function () {
      SET.fov = parseInt(fov.value, 10); fovV.textContent = SET.fov + '°'; saveSet();
      if (camera) { camera.fov = SET.fov; camera.updateProjectionMatrix(); }
    });
    sens.addEventListener('input', function () {
      SET.sens = parseInt(sens.value, 10) / 100; sensV.textContent = SET.sens.toFixed(2) + '×';
      saveSet(); SENS = SET.sens;
    });
    bri.addEventListener('input', function () {
      SET.bright = parseInt(bri.value, 10) / 100; briV.textContent = Math.round(SET.bright * 100) + '%';
      saveSet(); BRIGHT = SET.bright;
      if (renderer) renderer.toneMappingExposure = 1.02 * BRIGHT;
    });
  }

  /* ================= 回主页（带二次确认） ================= */
  function bindHome() {
    var box = $('quit'), yes = $('btnQuitYes'), no = $('btnQuitNo'), btn = $('btnHome');
    if (!box || !btn) return;
    function open() {
      G.uiPause = true;
      walkSound(false);
      box.classList.remove('hide');
    }
    function close() { G.uiPause = false; box.classList.add('hide'); }
    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (G.over) { location.href = 'index.html'; return; }
      open();
    });
    yes.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); location.href = 'index.html'; });
    no.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    box.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  }

  function boot() {
    if (isTouch) document.body.classList.add('is-touch');
    initThree();
    bindInput();
    bindSettings();
    bindHome();
    bindRotButtons();
    applyStageSize();
    resetGame();
    G.running = false;

    // 模式选择：迷失森林 / 后室 Level !
    var mode = 'forest';
    var modeBtns = document.querySelectorAll('#pickMode button');
    for (var mi = 0; mi < modeBtns.length; mi++) {
      modeBtns[mi].addEventListener('click', function () {
        for (var mk = 0; mk < modeBtns.length; mk++) modeBtns[mk].classList.remove('sel');
        this.classList.add('sel');
        mode = this.getAttribute('data-m');
        $('startTitle').textContent = mode === 'backroom' ? '追逐战 · 后室 Level !' : '追逐战 · 迷失森林';
        $('modeTip').style.display = mode === 'backroom' ? 'block' : 'none';
        var hide = mode === 'backroom' ? 'none' : '';
        $('pForest').style.display = hide;
        $('pickBox').style.display = hide;
        $('pCtrl').style.display = hide;
        $('btnStart').textContent = mode === 'backroom' ? '进入 Level !' : '开 始';
      });
    }
    // 礼盒数量选择
    var pickBtns = document.querySelectorAll('#pickN button');
    for (var i = 0; i < pickBtns.length; i++) {
      pickBtns[i].addEventListener('click', function () {
        for (var k = 0; k < pickBtns.length; k++) pickBtns[k].classList.remove('sel');
        this.classList.add('sel');
        G.total = parseInt(this.getAttribute('data-n'), 10) || 10;
      });
    }

    $('btnStart').addEventListener('click', function () {
      if (mode === 'backroom') { location.href = 'run.html'; return; }
      sfx.init();
      mediaInit();
      setBgm('normal', true);
      $('start').classList.add('hide');
      resetGame();
      requestLandscape();
      checkRotate();
      updateHud(true);
      if (!isTouch) $('lockHint').classList.add('show');
    });
    $('btnBack').addEventListener('click', leaveToMenu);
    $('btnMenu').addEventListener('click', leaveToMenu);
    $('btnRetry').addEventListener('click', function () {
      $('end').classList.add('hide');
      resetGame();
      checkRotate();
    });

    window.addEventListener('resize', checkRotate);
    checkRotate();
    loop();
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(boot, 0);
  else window.addEventListener('DOMContentLoaded', boot);
})();






































