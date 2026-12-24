/* 后室追逐 · Level ! —— 直线走廊逃命 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TAU = Math.PI * 2;
  var isTouch = (('ontouchstart' in window) || navigator.maxTouchPoints > 0);

  /* ================= 设置（与其它模式共用） ================= */
  var KEY = 'xmas3d.set';
  function loadSet() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  var SET = loadSet();
  if (!SET.quality) SET.quality = isTouch ? 'low' : 'mid';
  if (typeof SET.fov !== 'number') SET.fov = 78;
  if (typeof SET.sens !== 'number') SET.sens = 1;
  if (typeof SET.bright !== 'number') SET.bright = 1;
  if (SET.res !== 'low' && SET.res !== 'mid' && SET.res !== 'high') SET.res = 'high';
  if (typeof SET.blurAmt !== 'number') SET.blurAmt = 0.45;
  SET.blurAmt = Math.min(1, Math.max(0, SET.blurAmt));
  SET.fov = Math.min(95, Math.max(55, SET.fov));
  var SENS = SET.sens, BRIGHT = SET.bright;
  var QP = {
    low:  { pr: 1.0, fog: 0.046, lamps: 1 },
    mid:  { pr: 1.3, fog: 0.030, lamps: 1 },
    high: { pr: 1.6, fog: 0.024, lamps: 1 }
  };
  var q = QP[SET.quality] || QP.mid;
  function saveSet() { try { localStorage.setItem(KEY, JSON.stringify(SET)); } catch (e) {} }

  /* ================= 常量 ================= */
  var LEN_MIN = 200, LEN_MAX = 4000;
  var LEN = 1500;            // 走廊总长（菜单可改：2000 / 1500 / 500 / 自定义）
  var Z0 = -78, Z1 = LEN + 26;
  var HALF_W = 2.5;          // 半宽
  var WALL_H = 3.1;
  var SPD_K = 1.60;             // 速度/距离比例放大：整体跑得更快，灯和障碍扑面更猛
  var P_SPD = 5.00 * SPD_K;     // 8.00 m/s
  var E_SPD = 4.90 * SPD_K;     // 7.84 m/s
  var E_R = 0.5;
  var P_R = 0.42;
  var CATCH = 0.95;
  var IDLE = 12;
  var WHITE_START = LEN - 24; // 进入白化区
  var WIN_Z = LEN - 10;
  var HAND_START = LEN - 500; // 门里伸手的起始位置（离终点 500 m）
  var TRIG = 8.6;            // 机关（门里的手 / 障碍变形）只在这个距离以内才动

  function setLen(n) {
    LEN = clamp(Math.round(n), LEN_MIN, LEN_MAX);
    Z1 = LEN + 26;
    WHITE_START = LEN - 24;
    WIN_Z = LEN - 10;
    // 短走廊时按比例留出最后一段，避免整条走廊都在伸手
    HAND_START = LEN - Math.min(500, Math.max(150, LEN * 0.35));
  }
  if (typeof SET.len === 'number' && SET.len > 0) setLen(SET.len);

  /* ================= 工具 ================= */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* ================= 状态 ================= */
  var G = { running: false, over: false, win: false, t: 0, phase: 'idle', uiPause: false, white: 0, slowT: 0, dip: 0 };
  var PERF = { t0: 0, n: 0, step: 0 };
  var BLUR = { on: SET.blur !== false, amt: SET.blurAmt, mix: 0 };
  var postRT = null, postScene = null, postCam = null, postMat = null;
  var P = { x: 0, z: 0, yaw: 0, pitch: 0, bobT: 0, moving: 0 };
  var renderer, scene, camera, clock;
  var world = null;
  var sun = null, lampLight = null, aheadLight = null, spot = null;
  var entGroup = null, entities = [];
  var rows = [];
  var endGlow = null, windNode = null;
  var fadeFog = { color: null };
  var WHITE_C = new THREE.Color(0xffffff);

  /* ================= 贴图 ================= */
  function noiseTex(base, dark, bright, line) {
    var s = 256, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 4200; i++) {
      var a = Math.random();
      ctx.fillStyle = a > 0.5 ? bright : dark;
      ctx.globalAlpha = 0.05 + Math.random() * 0.16;
      var w = 1 + Math.random() * 3;
      ctx.fillRect(Math.random() * s, Math.random() * s, w, w);
    }
    // 污渍
    for (var k = 0; k < 26; k++) {
      var g = ctx.createRadialGradient(Math.random() * s, Math.random() * s, 0,
        Math.random() * s, Math.random() * s, 20 + Math.random() * 60);
      g.addColorStop(0, 'rgba(0,0,0,.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
    // 接缝线
    if (line) {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      for (var t = 0; t < s; t += 64) {
        ctx.beginPath(); ctx.moveTo(0, t + 0.5); ctx.lineTo(s, t + 0.5); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    var tx = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    return tx;
  }

  /* ================= 世界 ================= */
  var TEX_FLOOR, TEX_WALL, TEX_DOOR, TEX_SHADOW, TEX_POOL, TEX_VGRAD, TEX_SHAFT;

  // 接触阴影（道具脚下的软阴影）
  function shadowTex() {
    var s = 128, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  // 灯下的地面光斑
  function poolTex() {
    var s = 128, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.32, 'rgba(255,215,190,0.62)');
    g.addColorStop(0.66, 'rgba(255,120,80,0.24)');
    g.addColorStop(1, 'rgba(255,80,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    var t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  // 墙面的上下暗角（贴图铺在墙上做渐变）
  function vgradTex() {
    var w = 8, h = 128, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(0.2, 'rgba(0,0,0,0.22)');
    g.addColorStop(0.46, 'rgba(0,0,0,0)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0.7)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    var t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* ================= 动态模糊（径向拖影，只画一层最便宜的） ================= */
  function initPost() {
    postScene = new THREE.Scene();
    postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postMat = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, power: { value: 0 } },
      vertexShader: [
        'varying vec2 vUv;',
        'void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD;',
        'uniform float power;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec2 d = vUv - vec2(0.5);',
        '  float s = power * length(d) * 1.9;',
        '  vec3 acc = vec3(0.0);',
        '  for (int i = 0; i < 6; i++) {',
        '    float f = float(i) / 5.0;',
        '    acc += texture2D(tD, clamp(vUv - d * f * s, 0.002, 0.998)).rgb;',
        '  }',
        '  gl_FragColor = vec4(acc / 6.0, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));
    setupPostSize();
  }

  function setupPostSize() {
    if (!renderer) return;
    var pr = renderer.getPixelRatio();
    var rw = Math.max(64, Math.round(window.innerWidth * pr * 0.9));
    var rh = Math.max(64, Math.round(window.innerHeight * pr * 0.9));
    if (!postRT) {
      postRT = new THREE.WebGLRenderTarget(rw, rh, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false
      });
      postRT.texture.colorSpace = THREE.SRGBColorSpace;
    } else if (postRT.width !== rw || postRT.height !== rh) {
      postRT.setSize(rw, rh);
    }
  }

  function renderFrame() {
    if (!renderer) return;
    var use = BLUR.on && postRT && postMat && BLUR.mix > 0.008;
    if (!use) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(postRT);
    renderer.render(scene, camera);
    postMat.uniforms.tD.value = postRT.texture;
    postMat.uniforms.power.value = BLUR.amt * BLUR.mix * 0.115;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  function initThree() {
    geoInit();
    renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !isTouch && q.pr <= 1.4, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.34 * BRIGHT;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x330a06, q.fog);
    fadeFog.color = scene.fog.color.clone();

    camera = new THREE.PerspectiveCamera(SET.fov, window.innerWidth / window.innerHeight, 0.05, 180);
    camera.rotation.order = 'YXZ';

    clock = new THREE.Clock();
    applySize();
    initPost();

    TEX_FLOOR = noiseTex('#2a1a18', '#140a08', '#4a2a24', 'rgba(0,0,0,.5)');
    TEX_WALL = noiseTex('#3a1614', '#1a0806', '#6a2a22', 'rgba(20,0,0,.55)');
    TEX_DOOR = noiseTex('#1b0b0a', '#0a0303', '#3a1512', null);
    TEX_SHADOW = shadowTex();
    TEX_POOL = poolTex();
    TEX_VGRAD = vgradTex();
    TEX_SHAFT = shaftTex();

    buildWorld();
    buildEntities();
    buildHands();

    // 光
    scene.add(new THREE.AmbientLight(0x7a2a20, 0.5));
    var hemi = new THREE.HemisphereLight(0x7a221a, 0x100000, 0.5);
    scene.add(hemi);
    lampLight = new THREE.PointLight(0xff4526, 5.6, 46, 1.45);
    lampLight.position.set(0, 2.5, 4);
    scene.add(lampLight);
    aheadLight = new THREE.PointLight(0xff3a24, 3.2, 38, 1.45);
    aheadLight.position.set(0, 2.4, 12);
    scene.add(aheadLight);
  }

  // 灯下的光柱（半透明叠在空气里的那束红光）
  function shaftTex() {
    var w = 64, h = 128, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    var img = ctx.createImageData(w, h);
    for (var y = 0; y < h; y++) {
      var v = y / (h - 1);
      var a = Math.pow(1 - v, 1.7) * 0.9;
      for (var x = 0; x < w; x++) {
        var u = Math.abs((x / (w - 1)) - 0.5) * 2;
        var ea = Math.pow(Math.max(0, 1 - u * u), 1.1);
        var i = (y * w + x) * 4;
        img.data[i] = 255; img.data[i + 1] = 232; img.data[i + 2] = 214;
        img.data[i + 3] = Math.round(a * ea * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  /* ---------- 世界：换走廊长度时整块重建 ---------- */
  function disposeWorld() {
    if (!world) return;
    world.traverse(function (o) {
      if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} }
      if (o.material) {
        var ms = Array.isArray(o.material) ? o.material : [o.material];
        for (var i = 0; i < ms.length; i++) { try { ms[i].dispose(); } catch (e) {} }
      }
    });
    scene.remove(world);
    world = null;
  }

  function buildWorld() {
    disposeWorld();
    world = new THREE.Group();
    scene.add(world);

    OB = { meshes: {}, legs: [], slots: 0 };
    rows = [];
    LAMPS.zs = []; LAMPS.fl = []; LAMPS.im = null; LAMPS.pool = null; LAMPS.shaft = null;

    var len = Z1 - Z0;
    TEX_FLOOR.repeat.set(2.4, len / 4);
    TEX_WALL.repeat.set(1, len / 5);

    buildCorridor();
    buildDoors();
    buildLamps();
    buildObstacles();
    buildDetails();
    buildEnd();

    for (var h = 0; h < hands.length; h++) { hands[h].active = false; hands[h].g.visible = false; }
    $('distTxt').textContent = LEN;
    $('distBar').style.width = '0%';
  }

  function buildCorridor() {
    var len = Z1 - Z0;
    // 地面（压光一点，让红灯在地上有反光）
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2, len),
      new THREE.MeshStandardMaterial({ map: TEX_FLOOR, color: 0xc4a094, roughness: 0.52, metalness: 0.18, emissive: 0x220604, emissiveIntensity: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, (Z0 + Z1) / 2);
    world.add(floor);

    // 天花板
    var ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2, len),
      new THREE.MeshStandardMaterial({ map: TEX_WALL, color: 0x8a4038, roughness: 1, side: THREE.DoubleSide, emissive: 0x2a0604, emissiveIntensity: 0.6 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, WALL_H, (Z0 + Z1) / 2);
    world.add(ceil);

    // 左右墙（独立贴图，U 沿走廊长度方向重复）
    var wallTex = TEX_WALL.clone();
    wallTex.needsUpdate = true;
    wallTex.repeat.set(len / 5, 0.62);
    var wallMat = new THREE.MeshStandardMaterial({ map: wallTex, color: 0xd9a08f, roughness: 0.95, emissive: 0x3d0b07, emissiveIntensity: 0.85 });
    for (var s = -1; s <= 1; s += 2) {
      var w = new THREE.Mesh(new THREE.PlaneGeometry(len, WALL_H), wallMat);
      w.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      w.position.set(s * HALF_W, WALL_H / 2, (Z0 + Z1) / 2);
      world.add(w);
    }

    // 墙面上下暗角（贴着墙贴一层渐变，做出光从中间散开的感觉）
    var gradMat = new THREE.MeshBasicMaterial({
      map: TEX_VGRAD, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide
    });
    for (var s3 = -1; s3 <= 1; s3 += 2) {
      var gq = new THREE.Mesh(new THREE.PlaneGeometry(len, WALL_H), gradMat);
      gq.rotation.y = s3 > 0 ? -Math.PI / 2 : Math.PI / 2;
      gq.position.set(s3 * (HALF_W - 0.012), WALL_H / 2, (Z0 + Z1) / 2);
      gq.renderOrder = 1;
      world.add(gq);
    }
    // 踢脚线 / 墙裙（增强纵深）
    var skirtMat = new THREE.MeshStandardMaterial({ color: 0x1b0705, roughness: 0.9 });
    for (var s2 = -1; s2 <= 1; s2 += 2) {
      var sk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, len), skirtMat);
      sk.position.set(s2 * (HALF_W - 0.03), 0.18, (Z0 + Z1) / 2);
      world.add(sk);
    }
  }

  function buildDoors() {
    var step = 11, n = Math.floor((Z1 - Z0) / step) * 2;
    var frameGeo = new THREE.BoxGeometry(0.1, 2.52, 1.5);
    var doorGeo = new THREE.BoxGeometry(0.06, 2.26, 1.16);
    var frameMat = new THREE.MeshStandardMaterial({ color: 0x2b0c09, roughness: 0.85 });
    var doorMat = new THREE.MeshStandardMaterial({
      map: TEX_DOOR, color: 0x501713, roughness: 0.9,
      emissive: 0x3a0806, emissiveIntensity: 0.35
    });
    var fIM = new THREE.InstancedMesh(frameGeo, frameMat, n);
    var dIM = new THREE.InstancedMesh(doorGeo, doorMat, n);
    var m = new THREE.Matrix4(), idx = 0;
    for (var z = Z0 + 5; z < Z1; z += step) {
      for (var s = -1; s <= 1; s += 2) {
        if (idx >= n) break;
        m.makeTranslation(s * (HALF_W - 0.02), 1.32, z);
        fIM.setMatrixAt(idx, m);
        m.makeTranslation(s * (HALF_W - 0.07), 1.28, z);
        dIM.setMatrixAt(idx, m);
        idx++;
      }
    }
    fIM.count = dIM.count = idx;
    fIM.instanceMatrix.needsUpdate = dIM.instanceMatrix.needsUpdate = true;
    world.add(fIM); world.add(dIM);
  }

  function buildLamps() {
    var step = 6.5, n = Math.ceil((Z1 - Z0) / step) + 2;
    var geo = new THREE.BoxGeometry(0.62, 0.07, 0.26);
    var mat = new THREE.MeshBasicMaterial({ color: 0xff4a2a });
    var im = new THREE.InstancedMesh(geo, mat, n);
    var m = new THREE.Matrix4(), i = 0;
    for (var z = Z0; z < Z1 && i < n; z += step) {
      m.makeTranslation(0, WALL_H - 0.06, z);
      im.setMatrixAt(i, m);
      LAMPS.zs.push(z);
      LAMPS.fl.push(0);
      i++;
    }
    im.count = i;
    im.instanceMatrix.needsUpdate = true;
    // 逐灯实例颜色，用于闪烁
    var colArr = new Float32Array(i * 3);
    for (var c = 0; c < i; c++) { colArr[c * 3] = 1; colArr[c * 3 + 1] = 1; colArr[c * 3 + 2] = 1; }
    im.instanceColor = new THREE.InstancedBufferAttribute(colArr, 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    LAMPS.im = im;
    world.add(im);

    // 每根灯条在地面上的光斑（叠加发光，出灯下“一摊红光”的光影）
    var poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    var poolMat = new THREE.MeshBasicMaterial({
      map: TEX_POOL, color: 0xff4a22, transparent: true, opacity: 0.34,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    var pim = new THREE.InstancedMesh(poolGeo, poolMat, i);
    pim.frustumCulled = false;
    var pm = new THREE.Matrix4(), ps = new THREE.Vector3(3.0, 1, 3.5), pq = new THREE.Quaternion(), pp = new THREE.Vector3();
    for (var pi = 0; pi < i; pi++) {
      pm.compose(pp.set(0, 0.012, LAMPS.zs[pi]), pq, ps);
      pim.setMatrixAt(pi, pm);
    }
    pim.instanceMatrix.needsUpdate = true;
    var pcol = new Float32Array(i * 3);
    for (var pc = 0; pc < i * 3; pc++) pcol[pc] = 1;
    pim.instanceColor = new THREE.InstancedBufferAttribute(pcol, 3);
    pim.instanceColor.setUsage(THREE.DynamicDrawUsage);
    LAMPS.pool = pim;
    pim.renderOrder = 3;
    world.add(pim);

    // 灯下的空气光柱（一层半透明的红雾，从上往下变淡）——低画质不画，省填充率
    if (SET.quality !== 'low') {
    var shGeo = new THREE.PlaneGeometry(1, 1);
    var shMat = new THREE.MeshBasicMaterial({
      map: TEX_SHAFT, color: 0xff5a30, transparent: true, opacity: 0.1,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
    });
    var shIM = new THREE.InstancedMesh(shGeo, shMat, i);
    shIM.frustumCulled = false;
    var sm = new THREE.Matrix4(), ss = new THREE.Vector3(1.25, WALL_H, 1), sq = new THREE.Quaternion(), sp = new THREE.Vector3();
    for (var si = 0; si < i; si++) {
      sm.compose(sp.set(0, WALL_H / 2, LAMPS.zs[si]), sq, ss);
      shIM.setMatrixAt(si, sm);
    }
    shIM.instanceMatrix.needsUpdate = true;
    var scol = new Float32Array(i * 3);
    for (var sc = 0; sc < i * 3; sc++) scol[sc] = 1;
    shIM.instanceColor = new THREE.InstancedBufferAttribute(scol, 3);
    shIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
    LAMPS.shaft = shIM;
    shIM.renderOrder = 4;
    world.add(shIM);
    }

    // 墙上的红色竖向灯带（参考图里那种一条条红光）
    var vn = (Math.ceil((Z1 - Z0) / 5.5) + 2) * 2;
    var vgeo = new THREE.BoxGeometry(0.05, 1.9, 0.09);
    var vmat = new THREE.MeshBasicMaterial({ color: 0xff2a12 });
    var vim = new THREE.InstancedMesh(vgeo, vmat, vn);
    var vi = 0;
    for (var vz = Z0 + 2; vz < Z1 && vi < vn - 1; vz += 5.5) {
      for (var s = -1; s <= 1; s += 2) {
        m.makeTranslation(s * (HALF_W - 0.035), 1.55, vz);
        vim.setMatrixAt(vi++, m);
      }
    }
    vim.count = vi;
    vim.instanceMatrix.needsUpdate = true;
    world.add(vim);
  }

  /* ---------- 障碍：病床 / 椅子 / 吊瓶架 / 桌子 ---------- */
  var OB = { meshes: {}, legs: [], slots: 0 };
  var SLOTS_PER_ROW = 12;
  var TYPE_W = { bed: 2.0, chair: 0.62, stand: 0.56, table: 1.2 };
  // 脚下软阴影的大小（x, z）
  var SHADOW_SIZE = { bed: [2.6, 1.6], chair: [1.0, 1.0], stand: [1.0, 1.0], table: [1.7, 1.35] };

  var PARTS = {
    bed: [
      { m: 'bedFrame', pos: [0, 0.5, 0], size: [2.0, 0.09, 0.92] },
      { m: 'bedMatt', pos: [0, 0.62, 0], size: [1.9, 0.17, 0.86] },
      { m: 'bedQuilt', pos: [0.17, 0.72, 0], size: [1.42, 0.07, 0.82] },
      { m: 'bedPillow', pos: [-0.63, 0.76, 0], size: [0.52, 0.15, 0.62], rx: 0.1 },
      { m: 'bedHead', pos: [-0.97, 0.79, 0], size: [0.07, 0.68, 0.98] },
      { m: 'bedFoot', pos: [0.97, 0.68, 0], size: [0.07, 0.44, 0.98] },
      { m: 'bedMotor', pos: [0.5, 0.36, 0], size: [0.34, 0.2, 0.5] },
      { m: 'bedLeg', leg: true, pos: [-0.86, 0.25, -0.34], size: [0.06, 0.5, 0.06] },
      { m: 'bedLeg', leg: true, pos: [-0.86, 0.25, 0.34], size: [0.06, 0.5, 0.06] },
      { m: 'bedLeg', leg: true, pos: [0.86, 0.25, -0.34], size: [0.06, 0.5, 0.06] },
      { m: 'bedLeg', leg: true, pos: [0.86, 0.25, 0.34], size: [0.06, 0.5, 0.06] },
      { m: 'bedWheel', leg: true, pos: [-0.86, 0.055, -0.4], size: [1, 1, 1] },
      { m: 'bedWheel', leg: true, pos: [-0.86, 0.055, 0.4], size: [1, 1, 1] },
      { m: 'bedWheel', leg: true, pos: [0.86, 0.055, -0.4], size: [1, 1, 1] },
      { m: 'bedWheel', leg: true, pos: [0.86, 0.055, 0.4], size: [1, 1, 1] }
    ],
    chair: [
      { m: 'chairSeat', pos: [0, 0.45, 0], size: [0.5, 0.06, 0.5] },
      { m: 'chairCushion', pos: [0, 0.51, 0], size: [0.45, 0.07, 0.45] },
      { m: 'chairBack', pos: [0, 0.74, -0.23], size: [0.5, 0.5, 0.055], rx: -0.08 },
      { m: 'chairBar', pos: [0, 0.5, -0.24], size: [0.44, 0.045, 0.045] },
      { m: 'chairLeg', leg: true, pos: [-0.21, 0.225, -0.21], size: [0.045, 0.45, 0.045] },
      { m: 'chairLeg', leg: true, pos: [-0.21, 0.225, 0.21], size: [0.045, 0.45, 0.045] },
      { m: 'chairLeg', leg: true, pos: [0.21, 0.225, -0.21], size: [0.045, 0.45, 0.045] },
      { m: 'chairLeg', leg: true, pos: [0.21, 0.225, 0.21], size: [0.045, 0.45, 0.045] }
    ],
    stand: [
      { m: 'standBase', pos: [0, 0.045, 0], size: [1.0, 0.09, 1.0] },
      { m: 'standBase2', pos: [0, 0.12, 0], size: [0.34, 0.12, 0.34] },
      { m: 'standPole', pos: [0, 1.02, 0], size: [1.0, 1.8, 1.0] },
      { m: 'standHook', pos: [0, 1.9, 0], size: [0.34, 0.045, 0.045] },
      { m: 'standHook2', pos: [0.16, 1.9, 0], size: [0.045, 0.14, 0.045] },
      { m: 'standBag', pos: [0.19, 1.42, 0], size: [0.18, 0.3, 0.11] },
      { m: 'standBag2', pos: [-0.16, 1.5, 0], size: [0.15, 0.24, 0.1] }
    ],
    table: [
      { m: 'tableTop', pos: [0, 0.73, 0], size: [1.2, 0.06, 0.8] },
      { m: 'tableTopEdge', pos: [0, 0.692, 0], size: [1.26, 0.032, 0.86] },
      { m: 'tableDrawer', pos: [0.26, 0.55, 0], size: [0.5, 0.19, 0.66] },
      { m: 'tableShelf', pos: [0, 0.26, 0], size: [0.88, 0.04, 0.6] },
      { m: 'tableLeg', leg: true, pos: [-0.52, 0.35, -0.32], size: [0.055, 0.7, 0.055] },
      { m: 'tableLeg', leg: true, pos: [-0.52, 0.35, 0.32], size: [0.055, 0.7, 0.055] },
      { m: 'tableLeg', leg: true, pos: [0.52, 0.35, -0.32], size: [0.055, 0.7, 0.055] },
      { m: 'tableLeg', leg: true, pos: [0.52, 0.35, 0.32], size: [0.055, 0.7, 0.055] }
    ]
  };

  function blockRects(r) {
    var g1 = r.gap - r.gapW / 2, g2 = r.gap + r.gapW / 2;
    var out = [];
    if (g1 > -HALF_W + 0.32) out.push({ x1: -HALF_W, x2: g1, w: g1 + HALF_W });
    if (g2 < HALF_W - 0.32) out.push({ x1: g2, x2: HALF_W, w: HALF_W - g2 });
    return out;
  }

  function obInit(totalSlots) {
    OB.slots = totalSlots;
    var metal = new THREE.MeshStandardMaterial({ color: 0xc3b3ad, roughness: 0.42, metalness: 0.26, emissive: 0x1c0705, emissiveIntensity: 0.3 });
    var sheet = new THREE.MeshStandardMaterial({ color: 0xf4eee6, roughness: 0.9, metalness: 0.02, emissive: 0x2a0806, emissiveIntensity: 0.36 });
    var quiltM = new THREE.MeshStandardMaterial({ color: 0xded1c4, roughness: 0.96, metalness: 0.02, emissive: 0x240705, emissiveIntensity: 0.32 });
    var plastic = new THREE.MeshStandardMaterial({ color: 0xd8c5bb, roughness: 0.5, metalness: 0.1, emissive: 0x1e0706, emissiveIntensity: 0.3 });
    var darkM = new THREE.MeshStandardMaterial({ color: 0x413532, roughness: 0.78, metalness: 0.18, emissive: 0x140504, emissiveIntensity: 0.28 });
    var bagM = new THREE.MeshStandardMaterial({ color: 0xefe7d6, roughness: 0.38, transparent: true, opacity: 0.88, emissive: 0x5c2216, emissiveIntensity: 0.8 });
    var bagM2 = new THREE.MeshStandardMaterial({ color: 0xd9cbb8, roughness: 0.5, transparent: true, opacity: 0.82, emissive: 0x4a1a12, emissiveIntensity: 0.7 });
    var unit = new THREE.BoxGeometry(1, 1, 1);
    var poleG = new THREE.CylinderGeometry(0.024, 0.03, 1, 10);
    var baseG = new THREE.CylinderGeometry(0.27, 0.31, 1, 14);
    var wheelG = new THREE.SphereGeometry(0.062, 10, 7);

    function mk(geo, mat, cap, isLeg) {
      var im = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      world.add(im);
      if (isLeg) OB.legs.push(im);
      return im;
    }
    var legCap = totalSlots * 4;
    OB.meshes.bedFrame = mk(unit, metal, totalSlots);
    OB.meshes.bedMatt = mk(unit, sheet, totalSlots);
    OB.meshes.bedQuilt = mk(unit, quiltM, totalSlots);
    OB.meshes.bedPillow = mk(unit, sheet, totalSlots);
    OB.meshes.bedHead = mk(unit, metal, totalSlots);
    OB.meshes.bedFoot = mk(unit, metal, totalSlots);
    OB.meshes.bedMotor = mk(unit, darkM, totalSlots);
    OB.meshes.bedLeg = mk(unit, metal, legCap, true);
    OB.meshes.bedWheel = mk(wheelG, darkM, legCap, true);
    OB.meshes.chairSeat = mk(unit, plastic, totalSlots);
    OB.meshes.chairCushion = mk(unit, quiltM, totalSlots);
    OB.meshes.chairBack = mk(unit, plastic, totalSlots);
    OB.meshes.chairBar = mk(unit, metal, totalSlots);
    OB.meshes.chairLeg = mk(unit, metal, legCap, true);
    OB.meshes.standPole = mk(poleG, metal, totalSlots);
    OB.meshes.standBase = mk(baseG, metal, totalSlots);
    OB.meshes.standBase2 = mk(unit, darkM, totalSlots);
    OB.meshes.standHook = mk(unit, metal, totalSlots);
    OB.meshes.standHook2 = mk(unit, metal, totalSlots);
    OB.meshes.standBag = mk(unit, bagM, totalSlots);
    OB.meshes.standBag2 = mk(unit, bagM2, totalSlots);
    OB.meshes.tableTop = mk(unit, sheet, totalSlots);
    OB.meshes.tableTopEdge = mk(unit, darkM, totalSlots);
    OB.meshes.tableDrawer = mk(unit, plastic, totalSlots);
    OB.meshes.tableShelf = mk(unit, metal, totalSlots);
    OB.meshes.tableLeg = mk(unit, metal, legCap, true);

    // 接触阴影（平铺在道具脚下的软阴影）
    var shGeo = new THREE.PlaneGeometry(1, 1);
    shGeo.rotateX(-Math.PI / 2);
    var shMat = new THREE.MeshBasicMaterial({
      map: TEX_SHADOW, color: 0x1b0806, transparent: true, opacity: 0.7,
      depthWrite: false, side: THREE.DoubleSide
    });
    var shIM = new THREE.InstancedMesh(shGeo, shMat, Math.max(1, totalSlots));
    shIM.frustumCulled = false;
    shIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shIM.renderOrder = 2;
    world.add(shIM);
    OB.meshes.shadow = shIM;

    // 初始把所有实例藏起来（数组是零填充的，只需把 Y 平移写成 -9999）
    for (var kk in OB.meshes) {
      var mm = OB.meshes[kk];
      var arr = mm.instanceMatrix.array, cap = mm.count;
      for (var q2 = 0; q2 < cap; q2++) arr[q2 * 16 + 13] = -9999;
    }
    markDirty();
  }

  var _m4 = new THREE.Matrix4(), _sc = new THREE.Vector3(), _qt = new THREE.Quaternion(), _q1 = new THREE.Quaternion();
  var _axY = new THREE.Vector3(0, 1, 0), _axX = new THREE.Vector3(1, 0, 0), _axZ = new THREE.Vector3(0, 0, 1), _vp = new THREE.Vector3();
  function setPart(mesh, idx, x, y, z, sx, sy, sz, rotY, rx, rz) {
    _qt.set(0, 0, 0, 1);
    if (rz) { _q1.setFromAxisAngle(_axZ, rz); _qt.multiply(_q1); }
    if (rx) { _q1.setFromAxisAngle(_axX, rx); _qt.multiply(_q1); }
    if (rotY) { _q1.setFromAxisAngle(_axY, rotY); _qt.premultiply(_q1); }
    _m4.compose(_vp.set(x, y, z), _qt, _sc.set(sx, sy, sz));
    mesh.setMatrixAt(idx, _m4);
  }

  function markDirty() {
    for (var k in OB.meshes) OB.meshes[k].instanceMatrix.needsUpdate = true;
  }

  // 隐藏一个实例：直接写矩阵数组（比 compose 快一个数量级）
  function hideIdx(mesh, idx) {
    var a = mesh.instanceMatrix.array, o = idx * 16;
    for (var i = 0; i < 16; i++) a[o + i] = 0;
    a[o + 13] = -9999;
  }

  function zeroSlot(slot) {
    for (var k in OB.meshes) {
      var mesh = OB.meshes[k];
      if (OB.legs.indexOf(mesh) >= 0) {
        for (var j = 0; j < 4; j++) hideIdx(mesh, slot * 4 + j);
      } else {
        hideIdx(mesh, slot);
      }
    }
  }

  function writeItem(slot, it) {
    var parts = PARTS[it.type], kx = it.kx;
    var c = Math.cos(it.rot), s = Math.sin(it.rot);
    var sub = {};
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var mesh = OB.meshes[p.m];
      if (!mesh) continue;
      var idx;
      if (p.leg) {
        var n = sub[p.m] || 0;
        sub[p.m] = n + 1;
        idx = slot * 4 + (n < 4 ? n : 3);
      } else idx = slot;
      var px = p.pos[0] * kx, pz = p.pos[2];
      setPart(mesh, idx, it.x + px * c + pz * s, p.pos[1], it.z - px * s + pz * c,
        p.size[0] * kx, p.size[1], p.size[2], it.rot, p.rx || 0, p.rz || 0);
    }
    var sh = SHADOW_SIZE[it.type] || [1, 1];
    if (OB.meshes.shadow) setPart(OB.meshes.shadow, slot, it.x, 0.014, it.z, sh[0] * kx, 1, sh[1], it.rot);
  }

  function pickType(remain) {
    var r = Math.random();
    if (remain >= 1.85) return r < 0.4 ? 'bed' : (r < 0.72 ? 'table' : (r < 0.9 ? 'stand' : 'chair'));
    if (remain >= 1.1) return r < 0.42 ? 'table' : (r < 0.76 ? 'stand' : 'chair');
    if (remain >= 0.62) return r < 0.52 ? 'stand' : 'chair';
    return 'stand';
  }

  function pickRot(type) {
    // 床和桌子又长又大，只允许小角度歪；椅子和吊瓶架可以乱转
    if (type === 'bed' || type === 'table') return rnd(-0.3, 0.3);
    var k = Math.random();
    if (k < 0.35) return rnd(-0.5, 0.5);
    return (Math.random() < 0.5 ? 1 : -1) * rnd(0.7, 2.2);
  }

  function layoutRow(ri) {
    var row = rows[ri];
    if (!row.rects) row.rects = blockRects(row);
    var rects = row.rects, items = [];
    for (var b = 0; b < rects.length; b++) {
      var rc = rects[b], cursor = rc.x1 + 0.02;
      while (cursor < rc.x2 - 0.2 && items.length < SLOTS_PER_ROW) {
        var remain = rc.x2 - cursor;
        var type = pickType(remain);
        var tw = TYPE_W[type];
        var w = Math.min(tw * rnd(0.95, 1.1), remain);
        var kx = w / tw;
        if (kx < 0.6) break;
        items.push({
          type: type,
          x: cursor + w / 2,
          z: row.z + rnd(-0.26, 0.26),
          kx: kx,
          rot: pickRot(type)
        });
        cursor += w * rnd(0.83, 0.95) + rnd(0.01, 0.06);
      }
    }
    var base = ri * SLOTS_PER_ROW;
    for (var s = 0; s < SLOTS_PER_ROW; s++) zeroSlot(base + s);
    for (var k = 0; k < items.length; k++) writeItem(base + k, items[k]);
    markDirty();
  }

  function buildObstacles() {
    rows = [];
    var z = 16;
    while (z < LEN - 34) {
      var t = z / LEN;
      var gapW = lerp(2.1, 1.5, Math.pow(t, 0.7));
      var gapMax = HALF_W - gapW / 2 - 0.35;
      var gap = rnd(-gapMax, gapMax);
      rows.push({ i: rows.length, z: z, gap: gap, gapT: gap, gapW: gapW, shifting: false, done: false, rects: null });
      z += lerp(7.0, 3.7, Math.pow(t, 0.85));
    }
    obInit(rows.length * SLOTS_PER_ROW);
    for (var i = 0; i < rows.length; i++) {
      rows[i].rects = blockRects(rows[i]);
      layoutRow(i);
    }
  }

  function rowsNearUpdate() {
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r.shifting) continue;
      var d = r.gapT - r.gap;
      if (Math.abs(d) < 0.02) { r.gap = r.gapT; r.shifting = false; }
      else r.gap += d * 0.16;
      r.rects = blockRects(r);
      layoutRow(i);
    }
  }

  /* ---------- 走廊细节：横梁 / 腰线 / 门把手 ---------- */
  function buildDetails() {
    var len = Z1 - Z0;
    var m = new THREE.Matrix4();

    // 天花横梁
    var bStep = 6.5, bn = Math.ceil(len / bStep) + 2, i = 0;
    var beamIM = new THREE.InstancedMesh(
      new THREE.BoxGeometry(HALF_W * 2 - 0.06, 0.15, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x40201a, roughness: 0.95, emissive: 0x1c0604, emissiveIntensity: 0.55 }),
      bn
    );
    for (var z = Z0; z < Z1 && i < bn; z += bStep) { m.makeTranslation(0, WALL_H - 0.09, z); beamIM.setMatrixAt(i++, m); }
    beamIM.count = i; beamIM.instanceMatrix.needsUpdate = true; world.add(beamIM);

    // 墙面腰线
    var railMat = new THREE.MeshStandardMaterial({ color: 0x2a0c08, roughness: 0.85, emissive: 0x160503, emissiveIntensity: 0.45 });
    for (var s = -1; s <= 1; s += 2) {
      var rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, len), railMat);
      rail.position.set(s * (HALF_W - 0.05), 0.96, (Z0 + Z1) / 2);
      world.add(rail);
    }

    // 门把手
    var dStep = 11, dn = (Math.floor(len / dStep) + 2) * 2, hi = 0;
    var hIM = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.05, 0.21, 0.065),
      new THREE.MeshStandardMaterial({ color: 0xdca98a, roughness: 0.42, metalness: 0.68, emissive: 0x2a1008, emissiveIntensity: 0.55 }),
      dn
    );
    for (var dz = Z0 + 5; dz < Z1 && hi < dn - 1; dz += dStep) {
      for (var s2 = -1; s2 <= 1; s2 += 2) {
        m.makeTranslation(s2 * (HALF_W - 0.12), 1.06, dz + 0.4);
        hIM.setMatrixAt(hi++, m);
      }
    }
    hIM.count = hi; hIM.instanceMatrix.needsUpdate = true; world.add(hIM);
    void m;
  }

  /* ---------- 实体 ---------- */
  var GEO = {};
  function geoInit() {
    GEO.torso = new THREE.CylinderGeometry(0.21, 0.30, 1.12, 18, 1, true);
    GEO.chest = new THREE.SphereGeometry(0.26, 18, 14);
    GEO.shoulder = new THREE.SphereGeometry(0.115, 12, 10);
    GEO.neck = new THREE.CylinderGeometry(0.062, 0.078, 0.14, 12);
    GEO.head = new THREE.SphereGeometry(0.175, 18, 14);
    GEO.jaw = new THREE.BoxGeometry(0.15, 0.075, 0.13);
    GEO.eye = new THREE.SphereGeometry(0.032, 8, 8);
    GEO.upArm = new THREE.CylinderGeometry(0.057, 0.049, 0.62, 10);
    GEO.loArm = new THREE.CylinderGeometry(0.048, 0.038, 0.6, 10);
    GEO.hand = new THREE.BoxGeometry(0.075, 0.13, 0.055);
    GEO.finger = new THREE.CylinderGeometry(0.012, 0.009, 0.17, 5);
    GEO.tail = new THREE.CylinderGeometry(0.23, 0.02, 1.12, 14, 1, true);
  }

  function makeEntity(scale) {
    var g = new THREE.Group();
    var skin = new THREE.MeshStandardMaterial({
      color: 0x171010, roughness: 0.72, metalness: 0.12,
      emissive: 0x3a0a0c, emissiveIntensity: 0.7
    });
    var cloth = new THREE.MeshStandardMaterial({
      color: 0x0d0707, roughness: 0.95, metalness: 0.02,
      emissive: 0x260608, emissiveIntensity: 0.5, side: THREE.DoubleSide
    });

    // 躯干（上宽下窄，开口筒）
    var torso = new THREE.Mesh(GEO.torso, cloth);
    torso.position.y = 1.32; g.add(torso);
    var chest = new THREE.Mesh(GEO.chest, skin);
    chest.position.y = 1.76; chest.scale.set(1.05, 0.88, 0.85); g.add(chest);
    // 脖颈 + 头
    var neck = new THREE.Mesh(GEO.neck, skin);
    neck.position.y = 1.94; g.add(neck);
    var head = new THREE.Mesh(GEO.head, skin);
    head.position.set(0, 2.1, 0.02);
    head.scale.set(0.94, 1.08, 0.9);
    g.add(head);
    var jaw = new THREE.Mesh(GEO.jaw, skin);
    jaw.position.set(0, 1.99, 0.05); g.add(jaw);
    // 眼（自发光 + 眼窝阴影）
    var eyeMat = new THREE.MeshBasicMaterial({ color: 0xff1e08 });
    for (var s = -1; s <= 1; s += 2) {
      var socket = new THREE.Mesh(GEO.eye, new THREE.MeshBasicMaterial({ color: 0x080202 }));
      socket.position.set(s * 0.072, 2.13, 0.155);
      socket.scale.setScalar(1.5); g.add(socket);
      var eye = new THREE.Mesh(GEO.eye, eyeMat);
      eye.position.set(s * 0.072, 2.13, 0.163);
      g.add(eye);
    }
    // 肩 + 长手臂（两段 + 爪）
    for (var a = -1; a <= 1; a += 2) {
      var sh = new THREE.Mesh(GEO.shoulder, skin);
      sh.position.set(a * 0.255, 1.83, 0); g.add(sh);

      var up = new THREE.Mesh(GEO.upArm, skin);
      up.position.set(a * 0.315, 1.52, 0.015);
      up.rotation.z = a * 0.13; g.add(up);

      var lo = new THREE.Mesh(GEO.loArm, skin);
      lo.position.set(a * 0.36, 0.93, 0.05);
      lo.rotation.z = a * 0.06; lo.rotation.x = -0.06; g.add(lo);

      var hand = new THREE.Mesh(GEO.hand, skin);
      hand.position.set(a * 0.37, 0.63, 0.07);
      hand.rotation.x = -0.16; g.add(hand);

      for (var f = 0; f < 3; f++) {
        var fin = new THREE.Mesh(GEO.finger, skin);
        fin.position.set(a * (0.352 + f * 0.012), 0.5, 0.075 + (f - 1) * 0.026);
        fin.rotation.x = 0.16; g.add(fin);
      }
    }
    // 下半身：收细、半透明，像飘着
    var tail = new THREE.Mesh(GEO.tail, new THREE.MeshStandardMaterial({
      color: 0x0c0606, roughness: 1, metalness: 0, transparent: true, opacity: 0.72,
      emissive: 0x1e0405, emissiveIntensity: 0.5, side: THREE.DoubleSide
    }));
    tail.position.y = 0.55; g.add(tail);

    g.scale.setScalar(scale);
    return g;
  }

  function buildEntities() {
    entGroup = new THREE.Group();
    scene.add(entGroup);
    entities = [];
    var spots = [-6, -15, -26, -38, -52];
    for (var i = 0; i < 5; i++) {
      var g = makeEntity(rnd(0.95, 1.08));
      var e = {
        x: rnd(-1.5, 1.5), z: spots[i],
        yaw: 0, group: g, ph: rnd(0, TAU)
      };
      g.position.set(e.x, 0, e.z);
      entGroup.add(g);
      entities.push(e);
    }
  }

  function buildEnd() {
    var m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    var plane = new THREE.Mesh(new THREE.PlaneGeometry(6.2, WALL_H), m);
    plane.position.set(0, WALL_H / 2, LEN);
    plane.rotation.y = Math.PI;
    world.add(plane);
    var gl = new THREE.Sprite(new THREE.SpriteMaterial({
      color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false
    }));
    gl.scale.set(26, 20, 1);
    gl.position.set(0, 1.6, LEN - 2);
    world.add(gl);
    endGlow = gl;
  }

  /* ---------- 门里伸出的手 ---------- */
  var hands = [];
  var handAcc = 0;

  function buildHands() {
    var skin = new THREE.MeshStandardMaterial({ color: 0xdcc0b2, roughness: 0.78, metalness: 0.02, emissive: 0x74281a, emissiveIntensity: 1.05 });
    var nailM = new THREE.MeshStandardMaterial({ color: 0xf2ded2, roughness: 0.45, emissive: 0x5c1c14, emissiveIntensity: 0.8 });
    for (var k = 0; k < 3; k++) {
      var g = new THREE.Group();
      g.visible = false;
      // 前臂（沿本地 +X 方向伸出）
      var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.105, 0.62, 10), skin);
      arm.rotation.z = -Math.PI / 2;
      arm.position.set(0.31, 0, 0);
      g.add(arm);
      // 手掌
      var palm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.21), skin);
      palm.position.set(0.66, 0, 0);
      g.add(palm);
      // 手指
      for (var f = 0; f < 4; f++) {
        var fin = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.046, 0.05), skin);
        fin.position.set(0.82, 0.006, -0.072 + f * 0.050);
        g.add(fin);
        var nail = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.045), nailM);
        nail.position.set(0.9, 0.006, -0.072 + f * 0.050);
        g.add(nail);
      }
      // 拇指
      var th = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.05), skin);
      th.position.set(0.69, 0.024, 0.115);
      th.rotation.y = 0.5;
      g.add(th);
      scene.add(g);
      hands.push({ g: g, t: 0, z: 0, side: 1, active: false, p: 0 });
    }
  }

  function updateHands(dt) {
    var i, h, p2;
    for (i = 0; i < hands.length; i++) {
      h = hands[i];
      if (!h.active) continue;
      h.t += dt;
      // 玩家已经跑过去了就收回
      if (P.z > h.z + 1.1 && h.t < 2.6) h.t = 2.6;
      if (h.t < 0.3) { h.p = h.t / 0.3; }
      else if (h.t < 2.6) { h.p = 1; }
      else if (h.t < 2.84) { h.p = 1 - (h.t - 2.6) / 0.24; }
      else { h.active = false; h.g.visible = false; continue; }
      p2 = 1 - Math.pow(1 - h.p, 3);
      h.g.visible = true;
      h.g.position.set(h.side * (HALF_W - 0.03) - h.side * (0.6 * p2), 1.22, h.z);
      h.g.rotation.y = h.side > 0 ? Math.PI : 0;
      h.g.scale.set(0.35 + 0.65 * p2, 0.9 + 0.1 * p2, 0.9 + 0.1 * p2);
      // 命中判定
      if (p2 > 0.82 && G.slowT <= 0 && Math.abs(P.z - h.z) < 0.7 && P.x * h.side > 1.35) {
        G.slowT = 5;
        G.dip = 1;
        h.t = 2.6;
        toast('手从门里伸出来抓住了你！速度降到 4.90 m/s（5 秒）');
        var dEl = $('danger');
        if (dEl) { dEl.style.opacity = '0.85'; setTimeout(function () { dEl.style.opacity = '0'; }, 420); }
      }
    }
    // 生成：距终点 500 m 内、靠近门框才可能伸出一只手（约每 0.34 s 判定一次）
    if (!G.running || G.over || G.phase === 'idle') return;
    if (P.z < HAND_START) return;
    handAcc += dt;
    if (handAcc < 0.34) return;
    handAcc = 0;
    var free = null;
    for (i = 0; i < hands.length; i++) { if (!hands[i].active) { free = hands[i]; break; } }
    if (!free) return;
    if (Math.random() > 0.4) return;
    var ahead = P.z + rnd(2.2, TRIG - 0.6);
    var doorZ = Z0 + 5 + Math.round((ahead - (Z0 + 5)) / 11) * 11;
    if (doorZ < P.z + 0.7 || doorZ > P.z + TRIG) return;
    free.active = true; free.t = 0; free.p = 0;
    free.z = doorZ;
    free.side = Math.random() < 0.5 ? -1 : 1;
  }

  /* ---------- 天花板灯条闪烁（越靠近终点越频繁） ---------- */
  var LAMPS = { zs: [], im: null, pool: null, shaft: null, fl: [], acc: 0, dipT: 0 };
  function updateFlicker(dt) {
    if (!LAMPS.im) return;
    var t = Math.min(1, Math.max(0, P.z / LEN));
    var near = 1 - Math.min(1, Math.abs(1 - t) * 1.0); // 0 起点 → 1 终点
    LAMPS.acc += dt;
    if (LAMPS.acc > 0.18) {
      LAMPS.acc = 0;
      var rate = 0.05 + 0.5 * Math.pow(near, 1.5);
      if (Math.random() < rate * 0.4) LAMPS.dipT = rnd(0.08, 0.28);
      for (var i = 0; i < LAMPS.zs.length; i++) {
        if (Math.abs(LAMPS.zs[i] - P.z) > 42) continue;
        if (Math.random() < rate) LAMPS.fl[i] = rnd(0.08, 0.22);
      }
    }
    if (LAMPS.dipT > 0) LAMPS.dipT = Math.max(0, LAMPS.dipT - dt);
    var dirty = false;
    for (var k = 0; k < LAMPS.zs.length; k++) {
      if (!LAMPS.fl[k]) continue;
      LAMPS.fl[k] = Math.max(0, LAMPS.fl[k] - dt);
      var v = LAMPS.fl[k] > 0 ? 0.1 : 1;
      LAMPS.im.setColorAt(k, _lampCol.setRGB(v, v * 0.29, v * 0.16));
      if (LAMPS.pool) LAMPS.pool.setColorAt(k, _lampCol.setRGB(v * 0.92, v * 0.34, v * 0.22));
      if (LAMPS.shaft) LAMPS.shaft.setColorAt(k, _lampCol.setRGB(v * 0.9, v * 0.36, v * 0.26));
      dirty = true;
    }
    if (dirty && LAMPS.im.instanceColor) LAMPS.im.instanceColor.needsUpdate = true;
    if (dirty && LAMPS.pool && LAMPS.pool.instanceColor) LAMPS.pool.instanceColor.needsUpdate = true;
    if (dirty && LAMPS.shaft && LAMPS.shaft.instanceColor) LAMPS.shaft.instanceColor.needsUpdate = true;
  }
  var _lampCol = new THREE.Color();

  /* ================= 音频 ================= */
  var AUD = { bgm: null, alarm: null, wind: null, windGain: null, ctx: null, alarmT: 0, ready: false };
  function mediaInit() {
    if (AUD.ready) return;
    AUD.ready = true;
    try {
      AUD.bgm = new Audio('sfx_level.mp3');
      AUD.bgm.loop = true;
      AUD.bgm.preload = 'auto';
      AUD.bgm.volume = 0.34;
      AUD.alarm = new Audio('sfx_alarm.mp3');
      AUD.alarm.preload = 'auto';
      AUD.alarm.volume = 0.74;
      AUD.alarm.addEventListener('ended', function () {
        if (G.running) { try { AUD.alarm.currentTime = 0; } catch (e) {} playA(AUD.alarm); }
      });
    } catch (e) {}
  }
  function playA(a) { if (!a) return; try { var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  function pauseA(a, reset) { if (!a) return; try { a.pause(); if (reset) a.currentTime = 0; } catch (e) {} }

  function windInit() {
    if (AUD.windGain) return;
    try {
      var ctx = AUD.ctx || new (window.AudioContext || window.webkitAudioContext)();
      AUD.ctx = ctx;
      if (ctx.state === 'suspended') ctx.resume();
      var len = ctx.sampleRate * 2;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.7;
      var src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
      var bp = ctx.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 120;
      var g = ctx.createGain(); g.gain.value = 0;
      src.connect(lp); lp.connect(bp); bp.connect(g); g.connect(ctx.destination);
      src.start();
      AUD.wind = src; AUD.windGain = g;
    } catch (e) {}
  }
  function windLevel(v) {
    if (!AUD.windGain) { if (v > 0.02) windInit(); }
    if (AUD.windGain) { try { AUD.windGain.gain.value = v; } catch (e) {} }
  }

  /* ================= 输入 ================= */
  var keys = {}, mvF = 0, mvR = 0;
  var look = { id: null, x: 0, y: 0 };
  var joy = { id: null, ox: 0, oy: 0 };
  var locked = false;

  function bindInput() {
    var cv = $('c');
    window.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(k) >= 0) e.preventDefault();
      keys[k] = true;
    });
    window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', function () { keys = {}; });

    cv.addEventListener('click', function () {
      if (isTouch || !G.running) return;
      if (!locked && cv.requestPointerLock) {
        try { var p = cv.requestPointerLock(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
    });
    document.addEventListener('pointerlockchange', function () {
      locked = (document.pointerLockElement === cv);
      updateLockHint();
    });

    cv.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && !locked) return;
      if (e.pointerType === 'mouse' && locked) { if (look.id === null) look.id = e.pointerId; return; }
      if (e.clientX < window.innerWidth * 0.45) {
        joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY;
        var j = $('joy');
        j.style.left = (e.clientX - 60) + 'px';
        j.style.bottom = 'auto';
        j.style.top = (e.clientY - 60) + 'px';
        j.classList.add('on');
      } else {
        look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
      }
      e.preventDefault();
    }, { passive: false });

    cv.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'mouse' && locked) {
        P.yaw -= e.movementX * 0.0021 * SENS;
        P.pitch = clamp(P.pitch - e.movementY * 0.0021 * SENS, -1.2, 1.2);
        return;
      }
      if (e.pointerId === joy.id) {
        var dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var mx = 54;
        var k = Math.min(1, d / mx);
        mvR = (dx / d) * k;
        mvF = (-dy / d) * k;
        $('joyKnob').style.transform = 'translate(' + (dx / d * k * 26) + 'px,' + (dy / d * k * 26) + 'px)';
      } else if (e.pointerId === look.id) {
        var lx = e.clientX - look.x, ly = e.clientY - look.y;
        look.x = e.clientX; look.y = e.clientY;
        P.yaw -= lx * 0.0034 * SENS;
        P.pitch = clamp(P.pitch - ly * 0.0034 * SENS, -1.2, 1.2);
      }
    });

    function endPointer(e) {
      if (e.pointerId === joy.id) {
        joy.id = null; mvF = 0; mvR = 0;
        $('joy').classList.remove('on');
        $('joyKnob').style.transform = 'translate(0,0)';
      }
      if (e.pointerId === look.id) look.id = null;
    }
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    $('lockHint').addEventListener('click', function () {
      var cv2 = $('c');
      try { cv2.requestPointerLock && cv2.requestPointerLock(); } catch (e) {}
    });
  }

  function updateLockHint() {
    var el = $('lockHint');
    if (!el) return;
    el.classList.toggle('show', !isTouch && G.running && !locked && !G.over);
  }

  /* ================= 游戏 ================= */
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function startGame() {
    mediaInit();
    G.running = true; G.over = false; G.win = false; G.t = 0; G.phase = 'idle'; G.uiPause = false;
    P.x = 0; P.z = 0; P.yaw = 0; P.pitch = 0; P.bobT = 0;
    mvF = 0; mvR = 0;

    var spots = [-6, -15, -26, -38, -52];
    for (var i = 0; i < entities.length; i++) {
      entities[i].x = rnd(-1.5, 1.5);
      entities[i].z = spots[i];
      entities[i].group.position.set(entities[i].x, 0, entities[i].z);
      entities[i].group.rotation.y = 0;  // 面向玩家
      entities[i].yaw = 0;
    }
    for (var r = 0; r < rows.length; r++) {
      rows[r].done = false; rows[r].shifting = false;
      var gm = HALF_W - rows[r].gapW / 2 - 0.35;
      rows[r].gap = rows[r].gapT = rnd(-gm, gm);
      rows[r].rects = blockRects(rows[r]);
      layoutRow(r);
    }
    if (scene.fog) { scene.fog.color.copy(fadeFog.color); scene.fog.density = q.fog; }
    $('white').style.opacity = '0';
    windLevel(0);
    G.slowT = 0; G.dip = 0; handAcc = 0;
    for (var h = 0; h < hands.length; h++) { hands[h].active = false; hands[h].g.visible = false; }
    if (LAMPS.im) {
      for (var l = 0; l < LAMPS.fl.length; l++) LAMPS.fl[l] = 0;
      for (var l2 = 0; l2 < LAMPS.zs.length; l2++) {
        LAMPS.im.setColorAt(l2, _lampCol.setRGB(1, 1, 1));
        if (LAMPS.pool) LAMPS.pool.setColorAt(l2, _lampCol.setRGB(0.92, 0.34, 0.22));
        if (LAMPS.shaft) LAMPS.shaft.setColorAt(l2, _lampCol.setRGB(0.9, 0.36, 0.26));
      }
      if (LAMPS.im.instanceColor) LAMPS.im.instanceColor.needsUpdate = true;
      if (LAMPS.pool && LAMPS.pool.instanceColor) LAMPS.pool.instanceColor.needsUpdate = true;
      if (LAMPS.shaft && LAMPS.shaft.instanceColor) LAMPS.shaft.instanceColor.needsUpdate = true;
    }

    $('start').classList.add('hide');
    $('end').classList.add('hide');
    $('quit').classList.add('hide');
    $('runBanner').classList.add('on');
    $('danger').classList.remove('on');
    setStateChip('idle');

    try { AUD.alarm.currentTime = 0; } catch (e) {}
    playA(AUD.alarm);
    if (AUD.bgm) { try { AUD.bgm.currentTime = 0; AUD.bgm.volume = 0.34; } catch (e) {} playA(AUD.bgm); }
    updateLockHint();
    G.started = true;
  }

  function setStateChip(mode) {
    var chip = $('stateChip');
    chip.className = mode;
    var t = $('stateTxt'), c = $('stateCd');
    if (mode === 'idle') { t.textContent = '静止'; }
    else { t.textContent = '追 逐'; }
  }

  function gameOver(win) {
    G.over = true; G.win = win; G.running = false;
    pauseA(AUD.alarm, true);
    if (AUD.bgm) pauseA(AUD.bgm);
    windLevel(0);
    $('runBanner').classList.remove('on');
    $('danger').classList.remove('on');
    G.slowT = 0; G.dip = 0;
    for (var hh = 0; hh < hands.length; hh++) { hands[hh].active = false; hands[hh].g.visible = false; }
    updateLockHint();
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }

    var ran = Math.max(0, P.z);
    var secs = Math.floor(G.t);
    $('endTitle').textContent = win ? '你 跑 出 去 了' : '你 被 抓 住 了';
    $('endDesc').innerHTML = win
      ? ('跑完 ' + LEN + ' m · 用时 ' + Math.floor(secs / 60) + ' 分 ' + (secs % 60) + ' 秒<br>白光吞没了走廊，你活着出来了。')
      : ('只跑了 <b style="color:#ff8a6a">' + Math.floor(ran) + ' m</b> / ' + LEN + ' m · 撑了 ' + secs + ' 秒<br>5 个实体穿墙而来，没有地方可以躲。');
    $('end').classList.remove('hide');
  }

  /* ================= 更新 ================= */
  function updatePlayer(dt) {
    var f = 0, r = 0;
    if (keys['w'] || keys['arrowup']) f += 1;
    if (keys['s'] || keys['arrowdown']) f -= 1;
    if (keys['d'] || keys['arrowright']) r += 1;
    if (keys['a'] || keys['arrowleft']) r -= 1;
    if (mvF !== 0 || mvR !== 0) { f = mvF; r = mvR; }
    var len = Math.sqrt(f * f + r * r);
    var spd = 0;
    if (len > 0.06) {
      f /= len; r /= len;
      var mag = Math.min(1, len);
      spd = (G.slowT > 0 ? E_SPD : P_SPD) * mag;
      var fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      var rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw);
      P.x += (fx * f + rx * r) * spd * dt;
      P.z += (fz * f + rz * r) * spd * dt;
      P.bobT += dt * spd * 1.9;
    }
    P.moving = spd;

    // 走廊边界
    P.x = clamp(P.x, -HALF_W + P_R + 0.05, HALF_W - P_R - 0.05);
    P.z = Math.max(P.z, -60);
    if (P.z > LEN - 3) P.z = LEN - 3;

    // 障碍碰撞
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (row.z < P.z - 1.6 || row.z > P.z + 1.6) continue;
      var rects = row.rects || [];
      for (var k = 0; k < rects.length; k++) {
        var rc = rects[k];
        var cz = clamp(P.z, row.z - 0.46, row.z + 0.46);
        var cx = clamp(P.x, rc.x1, rc.x2);
        var dx = P.x - cx, dz = P.z - cz;
        var d2 = dx * dx + dz * dz;
        if (d2 < P_R * P_R) {
          if (d2 > 1e-6) {
            var d = Math.sqrt(d2);
            P.x = cx + dx / d * P_R;
            P.z = cz + dz / d * P_R;
          } else {
            var mid = (rc.x1 + rc.x2) / 2;
            P.x = P.x < mid ? rc.x1 - P_R : rc.x2 + P_R;
          }
          P.x = clamp(P.x, -HALF_W + P_R + 0.05, HALF_W - P_R - 0.05);
        }
      }
    }

    // 障碍随机挪位
    for (var j = 0; j < rows.length; j++) {
      var rr = rows[j];
      if (rr.done) continue;
      var ahead = rr.z - P.z;
      // 只有贴到 8.6 m 以内才变形
      if (ahead > 0.45 && ahead < TRIG && Math.random() < dt * 0.8) {
        rr.done = true;
        var opts = [-1.25, 1.25, 0, -0.6, 0.6];
        var pick = rr.gap;
        for (var tries = 0; tries < 8; tries++) {
          pick = opts[(Math.random() * opts.length) | 0];
          if (Math.abs(pick - rr.gap) > 0.5) break;
        }
        rr.gapT = pick;
        rr.shifting = true;
      }
    }

    // 相机
    var bob = Math.sin(P.bobT) * 0.035 * (P.moving > 0.5 ? 1 : 0.15);
    var dip = G.dip * G.dip * 0.3;
    camera.position.set(P.x, 1.62 + bob - dip, P.z);
    camera.rotation.set(P.pitch + G.dip * 0.1, Math.PI + P.yaw, 0);
  }

  function updateEnemies(dt) {
    var caught = false;
    for (var i = 0; i < entities.length; i++) {
      var e = entities[i];
      if (G.phase === 'chase') {
        var dx = P.x - e.x, dz = P.z - e.z;
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d > 0.001) {
          e.x += (dx / d) * E_SPD * dt;
          e.z += (dz / d) * E_SPD * dt;
        }
        e.yaw = Math.atan2(dx, dz);
        e.group.rotation.y = e.yaw;
        if (d < CATCH) caught = true;
      }
      // 轻微浮动，站立时也在动
      e.group.position.set(e.x, Math.sin(G.t * 2.2 + e.ph) * 0.03 + 0.02, e.z);
    }
    if (caught) gameOver(false);
  }

  function updateWhite(dt) {
    var mix = clamp((P.z - WHITE_START) / (WIN_Z - WHITE_START), 0, 1);
    G.white = mix;
    if (scene.fog) {
      scene.fog.color.copy(fadeFog.color).lerp(WHITE_C, mix);
      scene.fog.density = lerp(q.fog, 0.012, mix);
    }
    $('white').style.opacity = (mix * 0.72).toFixed(3);
    windLevel(mix * 0.75);
    if (endGlow) endGlow.material.opacity = 0.85 + mix * 0.15;
  }

  function updateHud() {
    var left = Math.max(0, Math.round(LEN - P.z));
    $('distTxt').textContent = left;
    $('distBar').style.width = ((P.z / LEN) * 100).toFixed(1) + '%';

    if (G.phase === 'idle') {
      var cd = Math.max(0, Math.ceil(IDLE - G.t));
      $('stateCd').textContent = cd + 's';
      $('runSub').textContent = cd;
    } else {
      var best = 999;
      for (var i = 0; i < entities.length; i++) {
        var dx = entities[i].x - P.x, dz = entities[i].z - P.z;
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d < best) best = d;
      }
      $('stateCd').textContent = best < 60 ? best.toFixed(1) + 'm' : '';
      $('danger').classList.toggle('on', best < 22);
    }
  }

  function loop() {
    requestAnimationFrame(loop);
    var dt = Math.min(clock.getDelta(), 0.05);
    // 帧率看门狗：连手机都跑不动时自动降一点分辨率，避免一卡就整屏画坏
    PERF.n++;
    if (!PERF.t0) PERF.t0 = Date.now();
    else if (Date.now() - PERF.t0 > 1600 && PERF.n > 12) {
      var fpsNow = PERF.n * 1000 / (Date.now() - PERF.t0);
      if (fpsNow < 27 && PERF.step < 2) {
        PERF.step++;
        RS = PERF.step === 1 ? 0.78 : 0.6;
        applySize();
        if (BLUR.on && BLUR.mix > 0.3 && BLUR.amt > 0.2) BLUR.amt = Math.round(BLUR.amt * 7) / 10;
        if (PERF.step === 1) toast('设备有点吃力，已自动降一点分辨率');
      }
      PERF.t0 = Date.now(); PERF.n = 0;
    }
    if (G.running && !G.uiPause) {
      G.t += dt;
      if (G.phase === 'idle' && G.t >= IDLE) {
        G.phase = 'chase';
        setStateChip('chase');
        $('runBanner').classList.remove('on');
        if (AUD.bgm) { AUD.bgm.volume = 0.82; }
        toast('🌫 它们来了 —— 跑！');
      }
      updatePlayer(dt);
      if (G.phase === 'chase') updateEnemies(dt);
      else {
        for (var i = 0; i < entities.length; i++) {
          entities[i].group.position.set(entities[i].x, Math.sin(G.t * 2.2 + entities[i].ph) * 0.03 + 0.02, entities[i].z);
        }
      }
      rowsNearUpdate();
      updateHands(dt);
      updateFlicker(dt);
      if (G.slowT > 0) G.slowT = Math.max(0, G.slowT - dt);
      if (G.dip > 0) G.dip = Math.max(0, G.dip - dt * 2.4);
      updateWhite(dt);
      updateHud();
      if (G.running && P.z >= WIN_Z) gameOver(true);
    } else if (!G.over) {
      camera.position.set(P.x, 1.62, P.z);
      camera.rotation.set(P.pitch, Math.PI + P.yaw, 0);
    }
    lampLight.position.set(P.x, 2.7, P.z - 2.0);
    aheadLight.position.set(P.x + Math.sin(P.yaw) * 8, 2.3, P.z + Math.cos(P.yaw) * 8);
    var nearF = Math.min(1, Math.max(0, P.z / LEN));
    lampLight.intensity = 5.6 + 1.0 * nearF - (LAMPS.dipT > 0 ? 2.0 : 0);
    var bTgt = (BLUR.on && G.running && !G.over && P.moving > 0.4) ? 1 : 0;
    BLUR.mix += (bTgt - BLUR.mix) * Math.min(1, dt * 7);
    renderFrame();
  }

  /* ================= 设置面板 ================= */
  function applySet() {
    q = QP[SET.quality] || QP.mid;
    SENS = SET.sens; BRIGHT = SET.bright;
    BLUR.on = SET.blur !== false;
    if (typeof SET.blurAmt === 'number') BLUR.amt = SET.blurAmt;
    if (renderer) {
      applySize();
      renderer.toneMappingExposure = 1.34 * BRIGHT;
    }
    if (camera) { camera.fov = SET.fov; camera.updateProjectionMatrix(); }
    if (scene && scene.fog && G.white <= 0.01) scene.fog.density = q.fog;
  }

  function bindSettings() {
    var panel = $('settings'), mask = $('setMask');
    var segQ = $('segQ'), fov = $('sFov'), sens = $('sSens'), bri = $('sBri');
    var fovV = $('sFovV'), sensV = $('sSensV'), briV = $('sBriV');
    var segB = $('segBlur'), blurS = $('sBlur'), blurV = $('sBlurV');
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
      if (segB && blurS && blurV) {
        var bb = segB.querySelectorAll('button');
        for (var j = 0; j < bb.length; j++) bb[j].classList.toggle('sel', bb[j].getAttribute('data-v') === (BLUR.on ? '1' : '0'));
        blurS.value = Math.round(BLUR.amt * 100); blurV.textContent = Math.round(BLUR.amt * 100) + '%';
        blurS.disabled = !BLUR.on;
        blurS.style.opacity = BLUR.on ? '1' : '.45';
      }
    }
    function open() {
      sync(); G.uiPause = true;
      if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
      pauseA(AUD.alarm);
      panel.classList.add('show'); mask.classList.add('show');
    }
    function close() {
      G.uiPause = false; panel.classList.remove('show'); mask.classList.remove('show');
      if (G.running) playA(AUD.alarm);
    }
    $('btnSet').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(); });
    $('sClose').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    mask.addEventListener('click', close);
    panel.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    mask.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    segQ.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (!v) return;
      SET.quality = v; saveSet(); applySet(); sync();
      toast('画质已切到「' + (LV[v] || v) + '」');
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
      if (renderer) renderer.toneMappingExposure = 1.34 * BRIGHT;
    });
    if (segB) segB.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (!v) return;
      BLUR.on = v === '1'; SET.blur = BLUR.on; saveSet(); sync();
      toast(BLUR.on ? '动态模糊已开' : '动态模糊已关');
    });
    if (segR) segR.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (!v) return;
      SET.res = v; RS = 1; PERF.step = 0; saveSet(); applySize(); sync();
      var NAME = { low: '流畅', mid: '标准', high: '清晰' };
      toast('分辨率已切到「' + (NAME[v] || v) + '」');
    });
    if (blurS) blurS.addEventListener('input', function () {
      BLUR.amt = parseInt(blurS.value, 10) / 100; SET.blurAmt = BLUR.amt;
      blurV.textContent = Math.round(BLUR.amt * 100) + '%'; saveSet();
    });
  }

  /* ================= 走廊长度选择 ================= */
  function bindLen() {
    var lenBtns = $('lenBtns'), lenCus = $('lenCustom');
    if (!lenBtns || !lenCus) return;
    var PRESET = ['2000', '1500', '500'];
    var customMode = PRESET.indexOf(String(LEN)) < 0;

    function syncLen() {
      var bs = lenBtns.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) {
        var v = bs[i].getAttribute('data-len');
        bs[i].classList.toggle('sel', v === 'custom' ? customMode : (!customMode && parseInt(v, 10) === LEN));
      }
      lenCus.classList.toggle('show', customMode);
      if (!customMode) lenCus.value = LEN;
      $('lenTxt').textContent = LEN;
      $('lenTag').textContent = LEN + ' m';
      $('distTxt').textContent = LEN;
      $('distBar').style.width = '0%';
    }

    function applyLen(n) {
      n = clamp(Math.round(n || 0), LEN_MIN, LEN_MAX);
      setLen(n);
      SET.len = LEN;
      saveSet();
      buildWorld();
      syncLen();
    }

    lenBtns.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!el) return;
      var v = el.getAttribute('data-len');
      if (!v) return;
      if (v === 'custom') {
        customMode = true;
        syncLen();
        try { lenCus.focus(); } catch (err) {}
        return;
      }
      customMode = false;
      applyLen(parseInt(v, 10));
    });
    lenCus.addEventListener('change', function () {
      customMode = true;
      applyLen(parseInt(lenCus.value, 10));
    });
    lenCus.addEventListener('blur', function () {
      customMode = true;
      applyLen(parseInt(lenCus.value, 10));
    });

    syncLen();
  }

  function bindHome() {
    var box = $('quit'), yes = $('btnQuitYes'), no = $('btnQuitNo');
    function open() {
      G.uiPause = true; if (AUD.bgm) pauseA(AUD.bgm); pauseA(AUD.alarm);
      if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
      box.classList.remove('hide');
    }
    function close() {
      G.uiPause = false; if (G.running) { playA(AUD.bgm); playA(AUD.alarm); }
      box.classList.add('hide');
    }
    $('btnHome').addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (G.over) { location.href = 'index.html'; return; }
      open();
    });
    yes.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); location.href = 'index.html'; });
    no.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    box.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  }

  /* ================= 横屏 ================= */
  function isPortrait() { return window.innerHeight > window.innerWidth; }
  function checkRotate() {
    $('rotate').classList.toggle('show', isTouch && isPortrait());
  }

  // 手机端进游戏时尽量把画面锁成横屏（APK 走原生桥；浏览器走全屏 + 方向锁）
  function lockLandscape() {
    try {
      if (window.AndroidHost) { AndroidHost.setOrientation('landscape'); return; }
    } catch (e) {}
    try {
      var el = document.documentElement;
      var fs = el.requestFullscreen || el.webkitRequestFullscreen;
      var p = fs ? fs.call(el) : null;
      var pp = (p && p.then) ? p : Promise.resolve();
      pp.then(function () {
        try {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(function () {});
          }
        } catch (e) {}
        setTimeout(onResize, 260);
      }).catch(function () {});
    } catch (e) {}
  }

  /* ================= 画布尺寸（弱机型防画坏） ================= */
  var MAX_BUF = 1920;   // 手机端绘制缓冲最长边上限，超 2048 的机型会只画左半边
  var RS = 1;           // 自适应降采样系数
  var RES_CAP = { low: 1100, mid: 1500, high: 2400 };   // 分辨率档位（绘制缓冲最长边，单位像素）
  function resCap() { var c = RES_CAP[SET.res] || RES_CAP.high; return isTouch ? Math.min(c, MAX_BUF) : c; }
  function bufRatio() {
    var w = window.innerWidth, h = window.innerHeight;
    var r = Math.min(q.pr * RS, window.devicePixelRatio || 1);
    var cap = resCap();
    if (w * r > cap) r = cap / w;
    if (h * r > cap) r = Math.min(r, cap / h);
    return Math.max(0.55, r);
  }
  function applySize() {
    if (!renderer) return;
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(bufRatio());
    renderer.setSize(w, h, false);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
    var cv = $('c');
    if (cv) { cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
    renderer.setViewport(0, 0, w, h);
    renderer.setScissorTest(false);
    setupPostSize();
    var gi = gfxInfo;
    if (gi) gi.textContent = '渲染 ' + Math.round(w * renderer.getPixelRatio()) + '×' + Math.round(h * renderer.getPixelRatio()) + ' · 采样 ' + renderer.getPixelRatio().toFixed(2) + ' · 屏幕 ' + w + '×' + h;
  }

  function onResize() {
    if (!renderer) return;
    applySize();
    checkRotate();
  }

  /* ================= 启动 ================= */
  function boot() {
    initThree();
    bindInput();
    bindSettings();
    bindHome();
    bindLen();

    // 关卡选择
    var lv = $('lv1');
    lv.addEventListener('click', function () {
      lockLandscape();
      lv.classList.add('sel');
      setTimeout(function () { if (!$('start').classList.contains('hide')) startGame(); }, 160);
    });
    $('btnStart').addEventListener('click', function () { lockLandscape(); startGame(); });
    $('btnBack').addEventListener('click', function () { location.href = 'chase.html'; });
    $('btnRetry').addEventListener('click', function () { startGame(); });
    $('btnMenu').addEventListener('click', function () { location.href = 'chase.html'; });

    $('stateChip').className = 'idle';
    checkRotate();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () {
      setTimeout(onResize, 120);
      setTimeout(onResize, 320);
      setTimeout(onResize, 760);
    });

    camera.position.set(0, 1.62, -4);
    camera.rotation.set(0, Math.PI, 0);
    loop();
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();










