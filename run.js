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
  if (typeof SET.ent !== 'number' || isNaN(SET.ent)) SET.ent = 5;
  SET.ent = Math.min(12, Math.max(0, Math.round(SET.ent)));
  if (typeof SET.lightCol !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(SET.lightCol)) SET.lightCol = '#ff5c3a';
  if (typeof SET.lightPow !== 'number' || isNaN(SET.lightPow)) SET.lightPow = 1;
  SET.lightPow = Math.min(2, Math.max(0.3, SET.lightPow));
  // 实体外观开关：0 = 默认笑魇笑脸，1 = 自己那张图片当纸片实体
  if (typeof SET.entPaper !== 'number' || isNaN(SET.entPaper)) SET.entPaper = 0;
  SET.entPaper = SET.entPaper ? 1 : 0;
  var SENS = SET.sens, BRIGHT = SET.bright;
  var QP = {
    low:  { pr: 1.0, fog: 0.046, lamps: 1, bloom: 0.00, det: 0, tex: 0.6 },
    mid:  { pr: 1.3, fog: 0.030, lamps: 1, bloom: 0.55, det: 1, tex: 0.85 },
    high: { pr: 1.7, fog: 0.020, lamps: 1, bloom: 1.15, det: 2, tex: 1.0 },
    ultra:{ pr: 2.1, fog: 0.0165, lamps: 1, bloom: 1.55, det: 3, tex: 1.0 }
  };
  /* 手机端预算：屏幕只有 400 多 CSS 像素宽，ultra 的像素比纯属白烧 —— 效果留着，成本砍掉 */
  var MOBILE = isTouch || /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent || '');
  try { if (/mob=1/.test(location.search)) MOBILE = true; } catch (e) {}
  var POST_OFF = false;    // 后期整链关掉（跑不动时自动切）
  function pickQ() {
    var b = QP[SET.quality] || QP.mid;
    if (!MOBILE) return b;
    return {
      pr: Math.min(b.pr, 1.15),
      fog: b.fog, lamps: b.lamps,
      bloom: 0,                      // 手机上不做泛光链（3 个额外全屏 pass，纯烧 GPU）
      det: Math.min(b.det, 2),
      tex: Math.min(b.tex, 0.9)
    };
  }
  var q = pickQ();
  function saveSet() { try { localStorage.setItem(KEY, JSON.stringify(SET)); } catch (e) {} }

  /* ================= 常量 ================= */
  var LEN_MIN = 200, LEN_MAX = 4000;
  var LEN = 1500;            // 走廊总长（菜单可改：2000 / 1500 / 500 / 自定义）
  var Z0 = -78, Z1 = LEN + 26;
  var HALF_W = 5.0;          // 半宽（走廊宽度 x2：原 2.5 → 5.0，总宽 10 m）
  var WALL_H = 3.1;
  var SPD_K = 1.60;             // 速度/距离比例放大：整体跑得更快，灯和障碍扑面更猛
  var P_SPD = 5.00 * SPD_K;     // 8.00 m/s
  var E_SPD = 4.38 * SPD_K;     // 7.01 m/s（必须明显慢于玩家 8.00，钻过去就追不上）
  var E_LAT = 2.6;              // 实体横向速度上限（原来横向是满速斜冲，等于瞬移跟人）
  var E_R = 0.5;
  var P_R = 0.42;
  var CATCH = 0.85;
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

  /* ---------- 可复现的随机（联机时两边生成同一条走廊） ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  // 在 fn 执行期间把 Math.random 换成同一个种子的伪随机，之后还原
  function withSeed(seed, fn) {
    var old = Math.random;
    Math.random = mulberry32(seed | 0);
    try { return fn(); } finally { Math.random = old; }
  }
  var WORLD_SEED = (Math.random() * 1e9) | 0;   // 本次打开的关卡种子

  /* ================= 状态 ================= */
  var G = { running: false, over: false, win: false, t: 0, phase: 'idle', uiPause: false, white: 0, slowT: 0, dip: 0, dead: false, spec: false };
  var SPEC = { x: 0, z: 0, miss: 0 };
  var PERF = { t0: 0, n: 0, step: 0 };
  var BLUR = { on: SET.blur !== false, amt: SET.blurAmt, mix: 0 };
  var postRT = null, postScene = null, postCam = null, postMat = null;
  var P = { x: 0, z: 0, yaw: 0, pitch: 0, bobT: 0, moving: 0 };
  var renderer, scene, camera, clock;
  var world = null;
  var sun = null, lampLight = null, aheadLight = null, spot = null, fillLight = null;
  var ambientLight = null, hemiLight = null;
  // 灯光色 / 灯光强度（设置面板可调）
  var TINT = new THREE.Color(0xff5c3a), TINT_POW = 1;
  var LIGHT_N = new THREE.Color(0xa88e84);
  var DBG_LIGHT = /dbg=1/.test(location.search);
  var entGroup = null, entities = [];
  /* 自定义实体：把一张图片当成二维纸片实体 */
  var ENT_MAX = 12;
  var ENT_URL = '', ENT_NAME = '', ENT_TEX = null, ENT_ASPECT = 1, ENT_PENDING = false;
  var KEY_ENTIMG = 'xmas3d_run_entimg';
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

  /* ---------- 高精度程序化贴图（512/1024，带法线扰动与粗糙度） ---------- */
  function mkCanvas(s) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = s;
    return cv;
  }
  function texOf(cv, srgb) {
    var t = new THREE.CanvasTexture(cv);
    if (srgb !== false && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }
  // 细颗粒（胶片感砂粒 + 斑点）
  function grain(ctx, s, amt, alpha) {
    for (var i = 0; i < amt; i++) {
      var v = Math.random();
      ctx.fillStyle = v > 0.5 ? 'rgba(255,235,225,.9)' : 'rgba(0,0,0,.9)';
      ctx.globalAlpha = alpha * Math.random();
      var w = 1 + Math.random() * 2;
      ctx.fillRect(Math.random() * s, Math.random() * s, w, w);
    }
    ctx.globalAlpha = 1;
  }
  // 裂纹：随机游走的细线
  function cracks(ctx, s, n, color, width) {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var x = Math.random() * s, y = Math.random() * s;
      var a0 = Math.random() * TAU;
      ctx.beginPath(); ctx.moveTo(x, y);
      var segs = 3 + (Math.random() * 6 | 0);
      for (var k = 0; k < segs; k++) {
        a0 += rnd(-0.5, 0.5);
        x += Math.cos(a0) * rnd(6, 26);
        y += Math.sin(a0) * rnd(6, 26);
        ctx.lineWidth = width * rnd(0.5, 1.4);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  // 潮湿/污渍斑
  function blotch(ctx, s, n, col, r0, r1, a0, a1) {
    for (var i = 0; i < n; i++) {
      var x = Math.random() * s, y = Math.random() * s, r = rnd(r0, r1);
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col.replace('$A', (Math.random() * (a1 - a0) + a0).toFixed(3)));
      g.addColorStop(0.55, col.replace('$A', ((Math.random() * (a1 - a0) + a0) * 0.5).toFixed(3)));
      g.addColorStop(1, col.replace('$A', '0'));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }

  // 地面：老式医院地砖 + 缝隙 + 轻污渍 + 湿反光（比之前干净很多：砖面亮、脏污少）
  function floorTex(sz) {
    var s = sz || 1024, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#241312'; ctx.fillRect(0, 0, s, s);
    var N = 4, T = s / N;
    for (var ty = 0; ty < N; ty++) {
      for (var tx = 0; tx < N; tx++) {
        var x0 = tx * T, y0 = ty * T;
        var l = rnd(0.34, 0.48);
        ctx.fillStyle = 'rgb(' + Math.round(l * 255 * 1.45) + ',' + Math.round(l * 255 * 0.86) + ',' + Math.round(l * 255 * 0.78) + ')';
        ctx.fillRect(x0 + 3, y0 + 3, T - 6, T - 6);
        // 砖面颗粒：只留一层很淡的细砂感
        for (var k = 0; k < 120; k++) {
          ctx.globalAlpha = rnd(0.02, 0.07);
          ctx.fillStyle = Math.random() > 0.5 ? '#ffffff' : '#000000';
          ctx.fillRect(x0 + rnd(4, T - 4), y0 + rnd(4, T - 4), rnd(1, 3), rnd(1, 3));
        }
        ctx.globalAlpha = 1;
        // 砖边轻微磨损（很浅，不要脏成一片）
        var rg = ctx.createRadialGradient(x0 + T / 2, y0 + T / 2, T * 0.22, x0 + T / 2, y0 + T / 2, T * 0.85);
        rg.addColorStop(0, 'rgba(0,0,0,0)');
        rg.addColorStop(1, 'rgba(0,0,0,.14)');
        ctx.fillStyle = rg; ctx.fillRect(x0, y0, T, T);
        // 缝
        ctx.strokeStyle = 'rgba(12,5,4,.55)'; ctx.lineWidth = 2;
        ctx.strokeRect(x0 + 1, y0 + 1, T - 2, T - 2);
      }
    }
    grain(ctx, s, 1600, 0.08);
    blotch(ctx, s, 7, 'rgba(120,22,12,$A)', 26, 70, 0.04, 0.12);    // 少量淡痕
    blotch(ctx, s, 10, 'rgba(0,0,0,$A)', 22, 80, 0.03, 0.10);      // 少量浅脏
    blotch(ctx, s, 5, 'rgba(150,110,80,$A)', 40, 120, 0.03, 0.09); // 干涸痕迹
    cracks(ctx, s, 5, 'rgba(14,6,4,.32)', 1.2);
    return texOf(cv);
  }
  // 书架上的书脊：一排高矮不一的旧书（颜色压低，别抢画面）
  function bookTex(sz) {
    var s = sz || 512, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#1d100d'; ctx.fillRect(0, 0, s, s);
    var sp = 0;
    while (sp < s) {
      var w = rnd(10, 26);
      var h = rnd(0.55, 0.94) * s;
      var hue = [8, 22, 40, 150, 205, 285][(Math.random() * 6) | 0];
      var sat = rnd(0.18, 0.44) * 100;
      var lig = rnd(0.17, 0.36) * 100;
      ctx.fillStyle = 'hsl(' + hue + ',' + Math.round(sat) + '%,' + Math.round(lig) + '%)';
      ctx.fillRect(sp + 1, s - h, w - 2, h);
      ctx.fillStyle = 'rgba(255,226,196,.10)';
      ctx.fillRect(sp + 3, s - h + 7, w - 6, 2);
      ctx.fillRect(sp + 3, s - h + 13, w - 6, 1.5);
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(sp + w - 2, s - h, 2, h);
      sp += w;
    }
    // 上方书缝阴影
    var g2 = ctx.createLinearGradient(0, 0, 0, s * 0.25);
    g2.addColorStop(0, 'rgba(0,0,0,.75)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, s, s * 0.25);
    grain(ctx, s, 800, 0.1);
    return texOf(cv);
  }

  // 地面粗糙度：亮的=粗糙的干区，暗的=湿滑反光
  function floorRoughTex(sz) {
    var s = sz || 512, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#cdcdcd'; ctx.fillRect(0, 0, s, s);
    var N = 4, T = s / N;
    for (var ty = 0; ty < N; ty++) for (var tx = 0; tx < N; tx++) {
      ctx.fillStyle = 'rgba(255,255,255,' + rnd(0.0, 0.25).toFixed(3) + ')';
      ctx.fillRect(tx * T + 2, ty * T + 2, T - 4, T - 4);
    }
    // 湿区（暗）
    blotch(ctx, s, 26, 'rgba(20,20,20,$A)', 30, 140, 0.2, 0.55);
    grain(ctx, s, 1600, 0.1);
    return texOf(cv, false);
  }
  // 墙面：抹灰板 + 竖缝 + 掉皮 + 水线
  function wallTex(sz) {
    var s = sz || 1024, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#3d1614'; ctx.fillRect(0, 0, s, s);
    // 竖向板材分格（每 256 一格）
    var cols = 4, cw = s / cols;
    for (var c = 0; c < cols; c++) {
      var l = rnd(0.72, 1.0);
      ctx.fillStyle = 'rgba(255,205,190,' + (0.05 * l).toFixed(3) + ')';
      ctx.fillRect(c * cw + 2, 0, cw - 4, s);
      ctx.strokeStyle = 'rgba(8,2,2,.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(c * cw + 1, 0); ctx.lineTo(c * cw + 1, s); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,190,175,.12)';
      ctx.beginPath(); ctx.moveTo(c * cw + 3, 0); ctx.lineTo(c * cw + 3, s); ctx.stroke();
    }
    grain(ctx, s, 6400, 0.2);
    // 掉皮（露出浅灰底）
    for (var p = 0; p < 26; p++) {
      var px = Math.random() * s, py = Math.random() * s;
      ctx.beginPath();
      var rr = rnd(8, 42), pts = 8;
      for (var q = 0; q <= pts; q++) {
        var a = q / pts * TAU, rad = rr * rnd(0.6, 1.15);
        var X = px + Math.cos(a) * rad, Y = py + Math.sin(a) * rad * 0.8;
        if (q === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
      }
      ctx.closePath();
      ctx.globalAlpha = rnd(0.3, 0.72);
      ctx.fillStyle = 'rgba(122,74,64,.9)';
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(20,4,4,.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    // 渗水竖痕（从上往下）
    for (var d = 0; d < 30; d++) {
      var dx = Math.random() * s, dw = rnd(2, 12), dh = rnd(60, 320);
      var gg = ctx.createLinearGradient(0, 0, 0, dh);
      gg.addColorStop(0, 'rgba(20,4,4,.5)');
      gg.addColorStop(1, 'rgba(20,4,4,0)');
      ctx.fillStyle = gg;
      ctx.save(); ctx.translate(dx, Math.random() * s * 0.5); ctx.fillRect(0, 0, dw, dh); ctx.restore();
    }
    // 底部脏水线
    var bg = ctx.createLinearGradient(0, s * 0.62, 0, s);
    bg.addColorStop(0, 'rgba(12,3,3,0)');
    bg.addColorStop(1, 'rgba(10,2,2,.75)');
    ctx.fillStyle = bg; ctx.fillRect(0, s * 0.62, s, s * 0.38);
    cracks(ctx, s, 20, 'rgba(12,3,3,.5)', 1.6);
    return texOf(cv);
  }
  // 天花板：矿棉板金属格栅 + 穿孔
  function ceilTex(sz) {
    var s = sz || 512, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#2a0f0c'; ctx.fillRect(0, 0, s, s);
    var N = 2, T = s / N;
    for (var ty = 0; ty < N; ty++) for (var tx = 0; tx < N; tx++) {
      ctx.fillStyle = 'rgba(255,180,160,' + rnd(0.03, 0.09).toFixed(3) + ')';
      ctx.fillRect(tx * T + 8, ty * T + 8, T - 16, T - 16);
      // 穿孔
      for (var i = 0; i < 300; i++) {
        ctx.fillStyle = 'rgba(0,0,0,.5)';
        ctx.beginPath();
        ctx.arc(tx * T + rnd(14, T - 14), ty * T + rnd(14, T - 14), rnd(0.8, 1.7), 0, TAU);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(12,3,3,.8)'; ctx.lineWidth = 7;
    for (var g = 0; g <= N; g++) {
      ctx.beginPath(); ctx.moveTo(g * T, 0); ctx.lineTo(g * T, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, g * T); ctx.lineTo(s, g * T); ctx.stroke();
    }
    grain(ctx, s, 2600, 0.16);
    blotch(ctx, s, 14, 'rgba(0,0,0,$A)', 20, 80, 0.1, 0.3);
    return texOf(cv);
  }
  // 门：金属门板 + 双层压花 + 铆钉 + 锈迹
  function doorTex(sz) {
    var s = sz || 512, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#3a0f0c'; ctx.fillRect(0, 0, s, s);
    // 外框
    ctx.strokeStyle = 'rgba(255,170,150,.22)'; ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, s - 28, s - 28);
    // 两块压花面板
    var panels = [[0.1, 0.08, 0.8, 0.4], [0.1, 0.54, 0.8, 0.38]];
    for (var i = 0; i < panels.length; i++) {
      var p = panels[i];
      var x = p[0] * s, y = p[1] * s, w = p[2] * s, h = p[3] * s;
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 5; ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,160,140,.16)'; ctx.lineWidth = 3; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
      var lg = ctx.createLinearGradient(x, y, x, y + h);
      lg.addColorStop(0, 'rgba(255,140,120,.10)');
      lg.addColorStop(0.5, 'rgba(0,0,0,.06)');
      lg.addColorStop(1, 'rgba(0,0,0,.2)');
      ctx.fillStyle = lg; ctx.fillRect(x, y, w, h);
    }
    // 铆钉
    for (var r2 = 0; r2 < 18; r2++) {
      ctx.fillStyle = 'rgba(200,120,100,.35)';
      ctx.beginPath();
      ctx.arc(rnd(10, s - 10), rnd(10, s - 10), rnd(1.4, 2.6), 0, TAU); ctx.fill();
    }
    // 锈斑
    blotch(ctx, s, 20, 'rgba(122,52,18,$A)', 6, 40, 0.1, 0.4);
    blotch(ctx, s, 16, 'rgba(0,0,0,$A)', 8, 50, 0.08, 0.3);
    grain(ctx, s, 2200, 0.18);
    cracks(ctx, s, 10, 'rgba(10,2,2,.45)', 1.2);
    return texOf(cv);
  }
  // 导视牌 / 警示牌上的字
  function signTex(txt, sub, bg) {
    var w = 512, h = 256, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = bg || '#140504'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,80,50,.85)'; ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#ff6a44';
    ctx.font = 'bold 118px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, w / 2, h * 0.44);
    if (sub) {
      ctx.font = 'bold 40px sans-serif';
      ctx.fillStyle = 'rgba(255,140,110,.8)';
      ctx.fillText(sub, w / 2, h * 0.8);
    }
    var t = texOf(cv);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }
  // EXIT 逃生出口牌子（红光，微复古的荧光灯箱质感）
  function exitTex() {
    var w = 768, h = 256, cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    // 深色灯箱底 + 边缘渐暗
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#180705'); bg.addColorStop(0.5, '#0d0403'); bg.addColorStop(1, '#150605');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // 内发光边框
    ctx.strokeStyle = 'rgba(255,70,40,.55)'; ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(255,140,90,.18)'; ctx.lineWidth = 22;
    ctx.strokeRect(20, 20, w - 40, h - 40);
    // EXIT 大字（红光辉光）
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255,60,30,.95)';
    ctx.shadowBlur = 46;
    ctx.fillStyle = '#ff4a26';
    ctx.font = 'bold 152px "Arial Black", Impact, sans-serif';
    ctx.fillText('EXIT', 300, 132);
    ctx.shadowBlur = 20; ctx.fillStyle = '#ffd9ce';
    ctx.font = 'bold 148px "Arial Black", Impact, sans-serif';
    ctx.fillText('EXIT', 300, 130);
    // 右侧箭头
    ctx.shadowColor = 'rgba(255,60,30,.9)'; ctx.shadowBlur = 34;
    ctx.fillStyle = '#ff4a26';
    ctx.font = 'bold 132px sans-serif';
    ctx.fillText('→', 560, 128);
    ctx.shadowBlur = 12; ctx.fillStyle = '#ffc8b6';
    ctx.fillText('→', 560, 126);
    // 下方小字 出口
    ctx.shadowBlur = 16; ctx.fillStyle = 'rgba(255,120,90,.85)';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('出  口   ·   EMERGENCY EXIT', w / 2, 208);
    var t = texOf(cv);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  // 通风口百叶
  function ventTex() {
    var s = 128, cv = mkCanvas(s), ctx = cv.getContext('2d');
    ctx.fillStyle = '#180706'; ctx.fillRect(0, 0, s, s);
    for (var i = 0; i < 10; i++) {
      var y = 6 + i * 12;
      ctx.fillStyle = 'rgba(200,120,100,.30)';
      ctx.fillRect(6, y, s - 12, 4);
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(6, y + 4, s - 12, 5);
    }
    return texOf(cv);
  }

  /* ================= 世界 ================= */
  var TEX_FLOOR, TEX_WALL, TEX_DOOR, TEX_SHADOW, TEX_POOL, TEX_VGRAD, TEX_SHAFT;
  var TEX_FLOOR_R, TEX_WALL_R, TEX_CEIL, TEX_VENT, TEX_SIGN, TEX_SIGN2, TEX_WALLBUMP, TEX_EXIT;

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

  /* ================= 后处理：径向拖影 + 泛光 + 暗角 + 色差 + 颗粒 ================= */
  var RT = { main: null, b1: null, b2: null };
  var quadScene = null, quadCam = null;
  var matBright = null, matBlur = null, matComp = null;
  var BRIGHT_T = 0.72, BLOOM_K = 0;
  var postReady = false;

  function quadMesh(mat) { return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); }

  function initPost() {
    quadScene = new THREE.Scene();
    quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position,1.0); }';

    // 1) 亮部提取（半分辨率）
    matBright = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, th: { value: BRIGHT_T }, sc: { value: 1.0 } },
      vertexShader: vs,
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD; uniform float th; uniform float sc;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec3 c = texture2D(tD, vUv).rgb;',
        '  float l = max(max(c.r,c.g),c.b);',
        '  float k = smoothstep(th, th + 0.35, l);',
        '  gl_FragColor = vec4(c * k * sc, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    // 2) 可分离高斯模糊（9 tap）
    matBlur = new THREE.ShaderMaterial({
      uniforms: { tD: { value: null }, dir: { value: new THREE.Vector2(1, 0) }, rad: { value: 1.0 } },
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

    // 3) 合成：摄像机质感（速度拖影 + 泛光 + 色差 + 扫描线 + 暗角 + 颗粒），全程不压暗
    matComp = new THREE.ShaderMaterial({
      uniforms: {
        tD: { value: null }, tB: { value: null },
        power: { value: 0 }, bloom: { value: 0 },
        vign: { value: 0.85 }, grain: { value: 0.010 }, chroma: { value: 0.0016 }, gain: { value: 1.0 },
        retro: { value: 1.0 }, lines: { value: 640.0 }, time: { value: 0 },
        tintH: { value: 0 }, tintA: { value: 1 }
      },
      vertexShader: vs,
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D tD; uniform sampler2D tB;',
        'uniform float power, bloom, vign, grain, chroma, time, gain, retro, lines;',
        'uniform float tintH, tintA;',
        // 色相旋转（绕灰轴）：保持明暗和层次，只把整场色调转到用户选的颜色上
        'vec3 hueShiftC(vec3 c, float a){',
        '  const vec3 k = vec3(0.5773502692);',
        '  float ca = cos(a), sa = sin(a);',
        '  return c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca);',
        '}',
        'varying vec2 vUv;',
        'void main(){',
        '  vec2 d = vUv - vec2(0.5);',
        '  float r2 = dot(d, d);',
        '  vec3 c0 = texture2D(tD, vUv).rgb;',
        '  vec3 col = c0;',
        // —— 速度拖影：只在外圈按速度延展，取较亮者混合，绝不整体压暗
        '  if (power > 0.0005) {',
        '    float s = power * length(d) * 1.75;',
        '    vec3 acc = vec3(0.0);',
        '    for (int i = 0; i < 8; i++) {',
        '      float f = float(i) / 7.0;',
        '      acc += texture2D(tD, clamp(vUv - d * f * s, 0.002, 0.998)).rgb;',
        '    }',
        '    acc /= 8.0;',
        '    float edge = smoothstep(0.10, 0.66, length(d));',
        '    col = mix(col, max(c0, acc), 0.62 * edge * clamp(power * 9.0, 0.0, 1.0));',
        '  }',
        '  col *= gain;',
        // —— 色差（边缘轻微红蓝分离）
        '  float ca = chroma * (0.35 + r2 * 2.2);',
        '  col.rg = col.rg * 0.999 + texture2D(tD, vUv + vec2(ca, 0.0)).rg * gain * 0.001;',
        '  col.b = mix(col.b, texture2D(tD, vUv - vec2(ca, 0.0)).b * gain, 0.35);',
        // —— 泛光
        '  vec3 bl = texture2D(tB, vUv).rgb;',
        '  col += bl * bloom;',
        // —— 复古摄像机：细扫描线 + 轻微偏暖 + 极轻胶片灰
        '  float sl = 0.90 + 0.10 * sin(vUv.y * lines * 3.14159);',
        '  col *= mix(1.0, sl, retro * 0.55);',
        '  col = mix(col, vec3(col.r * 1.04, col.g * 0.996, col.b * 0.93), retro * 0.55);',
        '  float lum = dot(col, vec3(0.299, 0.587, 0.114));',
        '  col = mix(col, vec3(lum) * 1.03, retro * 0.10);',
        // —— 顶部灯箱漏光
        '  col += retro * 0.035 * vec3(1.0, 0.42, 0.24) * (1.0 - smoothstep(0.0, 0.30, vUv.y));',
        // —— 暗角（中心亮、四角压暗）
        '  float rr = length(d) * 1.55;',
        '  float vv = 1.0 - smoothstep(0.45, 1.15, rr);',
        '  col *= mix(1.0, 0.55 + 0.45 * vv, vign);',
        // —— 抬高黑位：把暗部托起来，画面别一半亮一半死黑
        '  col = col * 0.93 + 0.05;',
        // —— 颗粒（每帧变化，避免死板）
        '  float g = fract(sin(dot(vUv * 1024.0 + time, vec2(12.9898, 78.233))) * 43758.5453);',
        '  col += (g - 0.5) * grain * (0.30 + 0.85 * max(max(col.r, col.g), col.b));',
        // —— 灯光颜色：整场色相旋转到最后一步，前面加的光斑/泛光/暗角一起跟着变
        '  if (tintA > 0.001) col = hueShiftC(col, tintH * tintA);',
        '  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    quadScene.add(quadMesh(matComp));
    postReady = true;
    setupPostSize();
  }

  function setupPostSize() {
    if (!renderer || !postReady) return;
    var dbs = renderer.getDrawingBufferSize(new THREE.Vector2());
    var w = Math.max(64, Math.round(dbs.x));
    var h = Math.max(64, Math.round(dbs.y));
    var bw = Math.max(32, Math.round(w * 0.5)), bh = Math.max(32, Math.round(h * 0.5));
    if (!RT.main) {
      RT.main = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
      RT.main.texture.colorSpace = THREE.SRGBColorSpace;
      RT.b1 = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
      RT.b2 = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
      RT.b1.texture.colorSpace = THREE.SRGBColorSpace;
      RT.b2.texture.colorSpace = THREE.SRGBColorSpace;
    } else {
      if (RT.main.width !== w || RT.main.height !== h) RT.main.setSize(w, h);
      if (RT.b1.width !== bw || RT.b1.height !== bh) { RT.b1.setSize(bw, bh); RT.b2.setSize(bw, bh); }
    }
  }

  // 显式设置视口，避免渲染目标残留视口导致只画半屏
  // 注意：renderer.setViewport 内部会再乘一次 pixelRatio，所以这里一律换算回 CSS 像素，
  // 否则高 DPI 手机（pixelRatio 2~3）上画面会被放大成两三倍、只露出左下角一块
  function viewportFor(dst) {
    var pr = renderer.getPixelRatio() || 1;
    if (dst) renderer.setViewport(0, 0, dst.width / pr, dst.height / pr);
    else renderer.setViewport(0, 0, renderer.domElement.width / pr, renderer.domElement.height / pr);
  }
  // 一个全屏 pass：把 src 贴到 dst（dst 为 null 表示屏幕）
  function passTo(mat, dst) {
    quadScene.children[0].material = mat;
    renderer.setRenderTarget(dst);
    viewportFor(dst);
    renderer.render(quadScene, quadCam);
  }

  var _t0 = 0;
  function renderFrame() {
    if (!renderer) return;
    var wantBlur = BLUR.on && BLUR.mix > 0.008 && !POST_OFF;
    var wantBloom = BLOOM_K > 0.01 && !POST_OFF;
    if (!postReady || !RT.main) {
      renderer.setRenderTarget(null);
      viewportFor(null);
      renderer.render(scene, camera);
      return;
    }
    // 主画面
    renderer.setRenderTarget(RT.main);
    viewportFor(RT.main);
    renderer.clear();
    renderer.render(scene, camera);

    // 泛光链（半分辨率，两轮可分离模糊）
    if (wantBloom) {
      matBright.uniforms.tD.value = RT.main.texture;
      matBright.uniforms.sc.value = 1.0;
      passTo(matBright, RT.b1);
      matBlur.uniforms.rad.value = 1.15;
      var passes = (q.det >= 3) ? 3 : 2;
      for (var it = 0; it < passes; it++) {
        matBlur.uniforms.tD.value = RT.b1.texture;
        matBlur.uniforms.dir.value.set(1, 0);
        passTo(matBlur, RT.b2);
        matBlur.uniforms.tD.value = RT.b2.texture;
        matBlur.uniforms.dir.value.set(0, 1);
        passTo(matBlur, RT.b1);
      }
    }

    // 合成
    matComp.uniforms.tD.value = RT.main.texture;
    matComp.uniforms.tB.value = wantBloom ? RT.b1.texture : null;
    matComp.uniforms.power.value = wantBlur ? (BLUR.amt * BLUR.mix * 0.165) : 0;
    matComp.uniforms.bloom.value = wantBloom ? BLOOM_K * 0.16 : 0;
    matComp.uniforms.vign.value = BLOOM_K > 0.01 ? 0.20 : 0.14;
    matComp.uniforms.time.value = (_t0 += 0.017) % 100;
    quadScene.children[0].material = matComp;
    renderer.setRenderTarget(null);
    viewportFor(null);
    renderer.render(quadScene, quadCam);
  }

  function initThree() {
    geoInit();
    renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !isTouch && q.pr <= 1.4, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.26 * BRIGHT;
    if (renderer.capabilities && renderer.capabilities.maxAnisotropy) renderer.capabilities.maxAnisotropy = 4;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x3a1512, q.fog);
    fadeFog.color = scene.fog.color.clone();

    camera = new THREE.PerspectiveCamera(SET.fov, window.innerWidth / window.innerHeight, 0.04, 200);
    camera.rotation.order = 'YXZ';

    clock = new THREE.Clock();
    applySize();
    initPost();

    var tsz = MOBILE ? 640 : 1024;
    TEX_FLOOR = floorTex(tsz);
    TEX_FLOOR_R = floorRoughTex(Math.round(tsz * 0.5));
    TEX_WALL = wallTex(tsz);
    TEX_CEIL = ceilTex(Math.round(tsz * 0.5));
    TEX_DOOR = doorTex(Math.round(tsz * 0.5));
    TEX_VENT = ventTex();
    TEX_SIGN = signTex('!', 'LEVEL !', '#140504');
    TEX_SIGN2 = signTex('跑', 'RUN', '#120404');
    TEX_EXIT = exitTex();
    TEX_SHADOW = shadowTex();
    TEX_POOL = poolTex();
    TEX_VGRAD = vgradTex();
    TEX_SHAFT = shaftTex();

    buildEnv();
    withSeed(WORLD_SEED, function () { buildWorld(); buildEntities(); });
    buildHands();

    // 光：红调环境 + 三盏跟随光，营造湿反光和体积感
    ambientLight = new THREE.AmbientLight(0xa88e84, 1.02);
    scene.add(ambientLight);
    hemiLight = new THREE.HemisphereLight(0x9a3524, 1.08);
    scene.add(hemiLight);
    lampLight = new THREE.PointLight(0xff5c3a, 5.2, 52, 1.5);
    lampLight.position.set(0, 2.5, 4);
    scene.add(lampLight);
    aheadLight = new THREE.PointLight(0xff5a38, 2.9, 42, 1.5);
    aheadLight.position.set(0, 2.4, 12);
    scene.add(aheadLight);
    // 侧后方的补光：勾出道具边缘，避免死黑
    fillLight = new THREE.PointLight(0xff6a3a, 3.1, 34, 1.6);
    fillLight.position.set(0, 2.2, -3);
    scene.add(fillLight);
    applyLightSet();
  }

  /* 从 #rrggbb 取 sRGB 色相（0~1），不走 three 的色彩空间转换，保证选红色时正好是 0 偏移 */
  var BASE_HUE = 0.0288;   // 原版红灯 #ff5c3a 的色相
  function hexHue(hex) {
    var s = String(hex || '').replace('#', '');
    if (s.length !== 6) return BASE_HUE;
    var r = parseInt(s.substr(0, 2), 16) / 255, g = parseInt(s.substr(2, 2), 16) / 255, b = parseInt(s.substr(4, 2), 16) / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (d < 1e-5) return BASE_HUE;
    var h;
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
    return h;
  }

  /* 灯光颜色 / 强度：把用户选的色涂到环境光、顶灯、光斑、光柱、雾上 */
  function applyLightSet() {
    try { TINT.set(SET.lightCol); } catch (e) { TINT.set(0xff5c3a); }
    TINT_POW = SET.lightPow || 1;
    var k = 0.6 + 0.4 * TINT_POW;
    if (ambientLight) {
      ambientLight.color.copy(TINT).lerp(LIGHT_N, 0.62);
      ambientLight.intensity = 1.02 * k;
    }
    if (hemiLight) {
      hemiLight.color.copy(TINT).lerp(WHITE_C, 0.14);
      if (hemiLight.groundColor) hemiLight.groundColor.copy(TINT).multiplyScalar(0.34);
      hemiLight.intensity = 1.08 * k;
    }
    if (lampLight) lampLight.color.copy(TINT).lerp(WHITE_C, 0.16);
    if (aheadLight) { aheadLight.color.copy(TINT); aheadLight.intensity = 2.9 * TINT_POW; }
    if (fillLight) { fillLight.color.copy(TINT); fillLight.intensity = 3.1 * TINT_POW; }
    if (LAMPS.glowMat) LAMPS.glowMat.color.copy(TINT);
    // 雾直接跟着走，否则远景一直是开局那层枣红
    if (scene && scene.fog && fadeFog.color) {
      fadeFog.color.copy(TINT).multiplyScalar(0.16);
      scene.fog.color.copy(fadeFog.color);
    }
    // 合成阶段整体色相旋转（这是「画面真的变色」的关键，光只涂灯是不够的）
    var _hueShift = (hexHue(SET.lightCol) - BASE_HUE) * Math.PI * 2;
    if (typeof matComp !== 'undefined' && matComp && matComp.uniforms && matComp.uniforms.tintH) {
      matComp.uniforms.tintH.value = _hueShift;
      matComp.uniforms.tintA.value = 1.0;
    }
    // 屏幕上的 RUN 大字是 HTML，跟着一起转向
    try {
      var _rb = document.getElementById('runBanner');
      if (_rb) _rb.style.filter = Math.abs(_hueShift) < 0.02 ? 'none' : ('hue-rotate(' + (_hueShift * 180 / Math.PI).toFixed(1) + 'deg)');
    } catch (e) {}
    // 已有灯板/光斑/光柱刷成新色
    if (LAMPS.im && LAMPS.pool) {
      for (var li = 0; li < LAMPS.zs.length; li++) {
        LAMPS.im.setColorAt(li, _lampCol.setRGB(1, 0.86, 0.80));
        LAMPS.pool.setColorAt(li, _lampCol.copy(TINT).multiplyScalar(0.5));
        if (LAMPS.shaft) {
          LAMPS.shaft.setColorAt(li * 2, _lampCol.copy(TINT).multiplyScalar(0.42));
          LAMPS.shaft.setColorAt(li * 2 + 1, _lampCol.copy(TINT).multiplyScalar(0.42));
        }
      }
      if (LAMPS.im.instanceColor) LAMPS.im.instanceColor.needsUpdate = true;
      if (LAMPS.pool.instanceColor) LAMPS.pool.instanceColor.needsUpdate = true;
      if (LAMPS.shaft && LAMPS.shaft.instanceColor) LAMPS.shaft.instanceColor.needsUpdate = true;
    }
    if (DBG_LIGHT) {
      try {
        document.documentElement.setAttribute('data-light',
          SET.lightCol + '|' + TINT_POW.toFixed(2) + '|lamp:' + (lampLight ? lampLight.color.getHexString() : '-')
          + '|amb:' + (ambientLight ? ambientLight.color.getHexString() : '-')
          + '|fog:' + (scene && scene.fog ? scene.fog.color.getHexString() : '-')
          + '|glow:' + (LAMPS.glowMat ? LAMPS.glowMat.color.getHexString() : '-')
          + '|tint:' + (matComp && matComp.uniforms && matComp.uniforms.tintH ? (matComp.uniforms.tintH.value.toFixed(3) + ',' + matComp.uniforms.tintA.value) : '-')
          + '|prog:' + (matComp && matComp.program ? 'ok' : 'none'));
      } catch (e) {}
    }
    // 关卡页上的「灯光」小标题 + 控件回填（面板和关卡页共用同一份设置）
    try {
      var _lt = document.getElementById('lightTip');
      if (_lt) {
        var _nm = (SET.lightCol === '#ff5c3a') ? '红调' : String(SET.lightCol).toUpperCase();
        _lt.textContent = _nm + ' · 强度 ' + Math.round(TINT_POW * 100) + '%';
      }
      var _lc = document.getElementById('sLightCol'), _lcv = document.getElementById('sLightColV');
      var _lp = document.getElementById('sLightPow'), _lpv = document.getElementById('sLightPowV');
      if (_lc && document.activeElement !== _lc) _lc.value = SET.lightCol;
      if (_lcv) _lcv.textContent = String(SET.lightCol).toUpperCase();
      if (_lp && document.activeElement !== _lp) _lp.value = Math.round(TINT_POW * 100);
      if (_lpv) _lpv.textContent = Math.round(TINT_POW * 100) + '%';
    } catch (e) {}
    LAMPS.acc = 0;
  }

  // 环境反射（等距柱图 → PMREM），给金属/地面一层湿润高光
  function buildEnv() {
    if (!SET.quality || SET.quality === 'low') return;
    try {
      var w = 512, h = 256;
      var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d');
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2a0504');
      g.addColorStop(0.45, '#5a1209');
      g.addColorStop(0.62, '#7d1d10');
      g.addColorStop(1, '#120202');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // 灯带亮斑（横向排布，模拟走廊顶灯在环境里的反射）
      for (var i = 0; i < 9; i++) {
        var x = (i + 0.5) / 9 * w;
        var rg = ctx.createRadialGradient(x, h * 0.34, 2, x, h * 0.34, 54);
        rg.addColorStop(0, 'rgba(255,150,110,.95)');
        rg.addColorStop(0.4, 'rgba(255,70,40,.35)');
        rg.addColorStop(1, 'rgba(255,50,20,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(x - 60, h * 0.34 - 60, 120, 120);
      }
      var tx = new THREE.CanvasTexture(cv);
      tx.mapping = THREE.EquirectangularReflectionMapping;
      if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
      tx.needsUpdate = true;
      var pmrem = new THREE.PMREMGenerator(renderer);
      if (pmrem.compileEquirectangularShader) pmrem.compileEquirectangularShader();
      var env = pmrem.fromEquirectangular(tx).texture;
      scene.environment = env;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.62;
      tx.dispose();
      pmrem.dispose();
    } catch (e) {}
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

  // 空气里的浮尘（细密光点，走廊纵深感的来源）
  function dustTex() {
    var s = 64, cv = mkCanvas(s), ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,246,236,1)');
    g.addColorStop(0.35, 'rgba(255,214,190,.55)');
    g.addColorStop(1, 'rgba(255,180,150,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    var t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  var dustGroup = null;
  function buildDust() {
    var N = (q.det >= 3 ? 1500 : (q.det >= 2 ? 900 : 420));
    if (MOBILE) N = Math.min(N, 380);
    var pos = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      pos[i * 3] = rnd(-HALF_W + 0.18, HALF_W - 0.18);
      pos[i * 3 + 1] = rnd(0.12, WALL_H - 0.18);
      pos[i * 3 + 2] = rnd(-26, 36);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var m = new THREE.PointsMaterial({
      map: dustTex(), size: 0.055, sizeAttenuation: true, transparent: true,
      opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending,
      color: 0xffd2b4, toneMapped: false
    });
    dustGroup = new THREE.Points(g, m);
    dustGroup.frustumCulled = false;
    dustGroup.renderOrder = 6;
    world.add(dustGroup);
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
    var det = q.det || 0;

    // 地面：瓷砖贴图 + 粗糙度（湿的地方更亮）+ 凹凸
    TEX_FLOOR.repeat.set(5.2, len / 3.4);
    TEX_FLOOR_R.repeat.set(5.2, len / 3.4);
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2, len),
      new THREE.MeshStandardMaterial({
        map: TEX_FLOOR, roughnessMap: TEX_FLOOR_R,
        bumpMap: TEX_FLOOR, bumpScale: 0.035,
        color: 0xd8bcae, roughness: 1, metalness: 0.45,
        envMapIntensity: 0.9,
        emissive: 0x1e0503, emissiveIntensity: 0.55
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, (Z0 + Z1) / 2);
    world.add(floor);

    // 天花板：矿棉板格栅
    var ceilTex = TEX_CEIL.clone();
    ceilTex.needsUpdate = true;
    ceilTex.repeat.set(4.4, len / 3.0);
    var ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF_W * 2, len),
      new THREE.MeshStandardMaterial({
        map: ceilTex, bumpMap: ceilTex, bumpScale: 0.02,
        color: 0xb78880, roughness: 0.92, metalness: 0.12,
        emissive: 0x200503, emissiveIntensity: 0.5
      })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, WALL_H, (Z0 + Z1) / 2);
    world.add(ceil);

    // 左右墙（独立贴图，U 沿走廊长度方向重复）
    var wallTex = TEX_WALL.clone();
    wallTex.needsUpdate = true;
    wallTex.repeat.set(len / 4.6, 0.72);
    var wallMat = new THREE.MeshStandardMaterial({
      map: wallTex, bumpMap: wallTex, bumpScale: 0.045,
      color: 0xe0b3a2, roughness: 0.96, metalness: 0.04,
      emissive: 0x360a06, emissiveIntensity: 0.72
    });
    for (var s = -1; s <= 1; s += 2) {
      var w = new THREE.Mesh(new THREE.PlaneGeometry(len, WALL_H), wallMat);
      w.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      w.position.set(s * HALF_W, WALL_H / 2, (Z0 + Z1) / 2);
      world.add(w);
    }

    // 墙面上下暗角（贴着墙贴一层渐变，做出光从中间散开的感觉）
    var gradMat = new THREE.MeshBasicMaterial({
      map: TEX_VGRAD, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide
    });
    for (var s3 = -1; s3 <= 1; s3 += 2) {
      var gq = new THREE.Mesh(new THREE.PlaneGeometry(len, WALL_H), gradMat);
      gq.rotation.y = s3 > 0 ? -Math.PI / 2 : Math.PI / 2;
      gq.position.set(s3 * (HALF_W - 0.012), WALL_H / 2, (Z0 + Z1) / 2);
      gq.renderOrder = 1;
      world.add(gq);
    }
    // 墙裙 + 踢脚 + 地脚钉
    var skirtMat = new THREE.MeshStandardMaterial({ color: 0x150505, roughness: 0.82, metalness: 0.16 });
    var capMat = new THREE.MeshStandardMaterial({ color: 0x3a100c, roughness: 0.62, metalness: 0.35 });
    for (var s2 = -1; s2 <= 1; s2 += 2) {
      var sk = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, len), skirtMat);
      sk.position.set(s2 * (HALF_W - 0.035), 0.22, (Z0 + Z1) / 2);
      world.add(sk);
      var cap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, len), capMat);
      cap.position.set(s2 * (HALF_W - 0.045), 0.445, (Z0 + Z1) / 2);
      world.add(cap);
    }
    // 地面两侧的排水格栅（细节层）
    if (det >= 1) {
      var grMat = new THREE.MeshStandardMaterial({ color: 0x200a08, roughness: 0.55, metalness: 0.6 });
      for (var s4 = -1; s4 <= 1; s4 += 2) {
        var gr = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, len), grMat);
        gr.position.set(s4 * (HALF_W - 0.12), 0.012, (Z0 + Z1) / 2);
        world.add(gr);
      }
    }
    void det;
  }

  function buildDoors() {
    var step = 11, n = Math.floor((Z1 - Z0) / step) * 2 + 4;
    var det = q.det || 0;
    // 门洞：门套（上楣 + 两侧柱）+ 门板 + 门槛 + 门把手底座
    var jambGeo = new THREE.BoxGeometry(0.13, 2.62, 0.14);
    var lintelGeo = new THREE.BoxGeometry(0.13, 0.16, 1.72);
    var doorGeo = new THREE.BoxGeometry(0.055, 2.28, 1.2);
    var thresGeo = new THREE.BoxGeometry(0.34, 0.03, 1.42);
    var frameMat = new THREE.MeshStandardMaterial({ color: 0x2c0d09, roughness: 0.72, metalness: 0.24, envMapIntensity: 0.7 });
    var doorMat = new THREE.MeshStandardMaterial({
      map: TEX_DOOR, bumpMap: TEX_DOOR, bumpScale: 0.03,
      color: 0xc2796a, roughness: 0.78, metalness: 0.28, envMapIntensity: 0.8,
      emissive: 0x2a0503, emissiveIntensity: 0.24
    });
    var doorMat2 = new THREE.MeshStandardMaterial({
      map: TEX_DOOR, color: 0x7a3a30, roughness: 0.85, metalness: 0.2,
      emissive: 0x1a0302, emissiveIntensity: 0.2
    });
    var jambIM = new THREE.InstancedMesh(jambGeo, frameMat, n * 2);
    var lintIM = new THREE.InstancedMesh(lintelGeo, frameMat, n);
    var dIM = new THREE.InstancedMesh(doorGeo, doorMat, n);
    var d2IM = new THREE.InstancedMesh(doorGeo, doorMat2, n);
    var thIM = new THREE.InstancedMesh(thresGeo, frameMat, n * 2);
    var m = new THREE.Matrix4(), idx = 0, th = 0;
    var alt = 0;
    for (var z = Z0 + 5; z < Z1; z += step) {
      for (var s = -1; s <= 1; s += 2) {
        // 门套两侧柱
        m.makeTranslation(s * (HALF_W - 0.06), 1.34, z - 0.75); jambIM.setMatrixAt(idx * 2, m);
        m.makeTranslation(s * (HALF_W - 0.06), 1.34, z + 0.75); jambIM.setMatrixAt(idx * 2 + 1, m);
        // 上楣
        m.makeTranslation(s * (HALF_W - 0.06), 2.57, z); lintIM.setMatrixAt(idx, m);
        // 门板（左右交错，有的半开一点点）
        var open = det >= 2 && (alt++ % 7 === 0) ? 0.06 : 0;
        m.makeTranslation(s * (HALF_W - 0.075 + open * -s), 1.3, z - open * 2.4);
        (idx % 3 === 0 ? d2IM : dIM).setMatrixAt(idx, m);
        // 门槛
        m.makeTranslation(s * (HALF_W - 0.16), 0.015, z); thIM.setMatrixAt(th++, m);
        idx++;
      }
    }
    jambIM.count = idx * 2; lintIM.count = idx;
    dIM.count = d2IM.count = idx; thIM.count = th;
    jambIM.instanceMatrix.needsUpdate = lintIM.instanceMatrix.needsUpdate = true;
    dIM.instanceMatrix.needsUpdate = d2IM.instanceMatrix.needsUpdate = true;
    thIM.instanceMatrix.needsUpdate = true;
    world.add(jambIM); world.add(lintIM); world.add(dIM); world.add(d2IM); world.add(thIM);
  }

  function buildLamps() {
    var step = 6.5, n = Math.ceil((Z1 - Z0) / step) + 2;
    var det = q.det || 0;
    var one = new THREE.Vector3(1, 1, 1);
    var back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    var zero = new THREE.Quaternion();

    // ---- 天花板：EXIT 逃生出口牌子（红光，吊装在顶上） ----
    var boardGeo = new THREE.PlaneGeometry(1.52, 0.54);
    var boardMat = new THREE.MeshBasicMaterial({ map: TEX_EXIT, transparent: false, side: THREE.DoubleSide, toneMapped: false });
    var im = new THREE.InstancedMesh(boardGeo, boardMat, n);
    im.frustumCulled = false;
    var frameGeo = new THREE.BoxGeometry(1.64, 0.66, 0.10);
    var frameMat = new THREE.MeshStandardMaterial({ color: 0x1c0806, roughness: 0.40, metalness: 0.64, envMapIntensity: 1.5 });
    var frameIM = new THREE.InstancedMesh(frameGeo, frameMat, n);
    frameIM.frustumCulled = false;
    var rodGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.36, 8);
    var rodMat = new THREE.MeshStandardMaterial({ color: 0x2b2421, roughness: 0.30, metalness: 0.80, envMapIntensity: 1.3 });
    var rodIM = new THREE.InstancedMesh(rodGeo, rodMat, n * 2);

    var m = new THREE.Matrix4(), i = 0, ri = 0;
    var bx = new THREE.Vector3(0, WALL_H - 0.56, 0);
    for (var z = Z0; z < Z1 && i < n; z += step) {
      bx.z = z;
      m.compose(bx, back, one);
      im.setMatrixAt(i, m);
      bx.z = z + 0.062;
      m.compose(bx, zero, one);
      frameIM.setMatrixAt(i, m);
      m.makeTranslation(-0.52, WALL_H - 0.19, z);
      rodIM.setMatrixAt(ri++, m);
      m.makeTranslation(0.52, WALL_H - 0.19, z);
      rodIM.setMatrixAt(ri++, m);
      LAMPS.zs.push(z);
      LAMPS.fl.push(0);
      i++;
    }
    im.count = i;
    frameIM.count = i;
    rodIM.count = ri;
    im.instanceMatrix.needsUpdate = true;
    frameIM.instanceMatrix.needsUpdate = true;
    rodIM.instanceMatrix.needsUpdate = true;
    world.add(frameIM);
    world.add(rodIM);
    var colArr = new Float32Array(i * 3);
    for (var c2 = 0; c2 < i * 3; c2++) colArr[c2] = 1;
    im.instanceColor = new THREE.InstancedBufferAttribute(colArr, 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    LAMPS.im = im;
    world.add(im);

    // 牌子周围的红色光晕（朝向玩家，加法混合）
    var glowGeo = new THREE.PlaneGeometry(2.35, 1.40);
    var glowMat = new THREE.MeshBasicMaterial({
      map: TEX_POOL, color: 0xff4a2e, transparent: true, opacity: 0.18,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
    });
    LAMPS.glowMat = glowMat;
    var gIM = new THREE.InstancedMesh(glowGeo, glowMat, i);
    gIM.frustumCulled = false;
    for (var gi = 0; gi < i; gi++) {
      m.compose(new THREE.Vector3(0, WALL_H - 0.56, LAMPS.zs[gi] - 0.03), back, one);
      gIM.setMatrixAt(gi, m);
    }
    gIM.instanceMatrix.needsUpdate = true;
    gIM.renderOrder = 4;
    world.add(gIM);

    // 牌子正下方地面的一摊红光
    var poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    var poolMat = new THREE.MeshBasicMaterial({
      map: TEX_POOL, color: 0xffffff, transparent: true, opacity: 0.24,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    var pim = new THREE.InstancedMesh(poolGeo, poolMat, i);
    pim.frustumCulled = false;
    var pm = new THREE.Matrix4(), ps = new THREE.Vector3(3.4, 1, 4.0), pq = new THREE.Quaternion(), pp = new THREE.Vector3();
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

    // 牌子下的空气光柱
    if (SET.quality !== 'low' && det >= 1) {
      var shGeo = new THREE.PlaneGeometry(1, 1);
      var shMat = new THREE.MeshBasicMaterial({
        map: TEX_SHAFT, color: 0xffffff, transparent: true, opacity: 0.055,
        depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
      });
      var shIM = new THREE.InstancedMesh(shGeo, shMat, i * 2);
      shIM.frustumCulled = false;
      var sm = new THREE.Matrix4(), ss = new THREE.Vector3(0.9, WALL_H, 1), sq = new THREE.Quaternion(), sp = new THREE.Vector3();
      for (var si = 0; si < i; si++) {
        sm.compose(sp.set(0, WALL_H / 2, LAMPS.zs[si]), sq, ss);
        shIM.setMatrixAt(si * 2, sm);
        sq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
        sm.compose(sp.set(0, WALL_H / 2, LAMPS.zs[si]), sq, ss);
        shIM.setMatrixAt(si * 2 + 1, sm);
        sq.set(0, 0, 0, 1);
      }
      shIM.instanceMatrix.needsUpdate = true;
      var scol = new Float32Array(i * 6);
      for (var sc = 0; sc < i * 6; sc++) scol[sc] = 1;
      LAMPS.shaft = shIM;
      shIM.renderOrder = 5;
      world.add(shIM);
    }

    // 墙上的红色竖向灯带（参考图里那种一条条红光）
    var vn = (Math.ceil((Z1 - Z0) / 5.5) + 2) * 2;
    var vgeo = new THREE.BoxGeometry(0.05, 1.9, 0.09);
    var vmat = new THREE.MeshBasicMaterial({ color: 0xd82610 });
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
    // 灯带外壳（深色框）
    if (det >= 2) {
      var vcGeo = new THREE.BoxGeometry(0.07, 2.06, 0.16);
      var vcMat = new THREE.MeshStandardMaterial({ color: 0x250907, roughness: 0.45, metalness: 0.5 });
      var vcIM = new THREE.InstancedMesh(vcGeo, vcMat, vn);
      var vc = 0;
      for (var vz2 = Z0 + 2; vz2 < Z1 && vc < vn - 1; vz2 += 5.5) {
        for (var s5 = -1; s5 <= 1; s5 += 2) {
          m.makeTranslation(s5 * (HALF_W - 0.02), 1.55, vz2);
          vcIM.setMatrixAt(vc++, m);
        }
      }
      vcIM.count = vc;
      vcIM.instanceMatrix.needsUpdate = true;
      world.add(vcIM);
    }
    // 天花板管道 + 管箍（细节点缀）
    if (det >= 2) {
      var pipeGeo = new THREE.CylinderGeometry(0.052, 0.052, Z1 - Z0, 14, 1, true);
      pipeGeo.rotateX(Math.PI / 2);
      var pipeMat = new THREE.MeshStandardMaterial({ color: 0x33201a, roughness: 0.38, metalness: 0.7, envMapIntensity: 1.25 });
      for (var px = -1; px <= 1; px += 2) {
        var pipe = new THREE.Mesh(pipeGeo, pipeMat);
        pipe.position.set(px * 2.66, WALL_H - 0.13, (Z0 + Z1) / 2);
        world.add(pipe);
      }
      if (i > 0) {
        var cg = new THREE.TorusGeometry(0.062, 0.011, 6, 14);
        var cmMat = new THREE.MeshStandardMaterial({ color: 0x241512, roughness: 0.5, metalness: 0.55 });
        var cIM = new THREE.InstancedMesh(cg, cmMat, i * 2);
        cIM.frustumCulled = false;
        var ci = 0;
        for (var cz = 0; cz < i; cz++) {
          for (var cx2 = -1; cx2 <= 1; cx2 += 2) {
            m.makeTranslation(cx2 * 2.66, WALL_H - 0.13, LAMPS.zs[cz]);
            cIM.setMatrixAt(ci++, m);
          }
        }
        cIM.count = ci;
        cIM.instanceMatrix.needsUpdate = true;
        world.add(cIM);
      }
    }

    buildDust();
  }

  /* ---------- 障碍：病床 / 椅子 / 吊瓶架 / 桌子 ---------- */
  var OB = { meshes: {}, legs: [], slots: 0 };
  var SLOTS_PER_ROW = 18;   // 走廊加宽后每排塞更多道具（原来 12）
  var TYPE_W = { bed: 2.0, chair: 0.62, stand: 0.56, table: 1.2, shelf: 1.34 };
  // 脚下软阴影的大小（x, z）
  var SHADOW_SIZE = { bed: [2.6, 1.6], chair: [1.0, 1.0], stand: [1.0, 1.0], table: [1.7, 1.35], shelf: [1.8, 0.8] };

  var PARTS = {
    bed: [
      { m: 'bedFrame', pos: [0, 0.5, 0], size: [2.0, 0.09, 0.92] },
      { m: 'bedFrameEdge', pos: [0, 0.47, 0], size: [2.04, 0.03, 0.96] },
      { m: 'bedMatt', pos: [0, 0.62, 0], size: [1.9, 0.17, 0.86] },
      { m: 'bedQuilt', pos: [0.17, 0.72, 0], size: [1.42, 0.07, 0.82] },
      { m: 'bedFold', pos: [0.9, 0.735, 0], size: [0.14, 0.05, 0.84], rx: 0.25 },
      { m: 'bedPillow', pos: [-0.63, 0.76, 0], size: [0.52, 0.15, 0.62], rx: 0.1 },
      { m: 'bedStrap', pos: [-0.1, 0.788, 0], size: [0.46, 0.02, 0.84] },
      { m: 'bedHead', pos: [-0.97, 0.79, 0], size: [0.07, 0.68, 0.98] },
      { m: 'bedHeadSlat', pos: [-0.93, 1.08, 0], size: [0.055, 0.16, 0.9] },
      { m: 'bedFoot', pos: [0.97, 0.68, 0], size: [0.07, 0.44, 0.98] },
      { m: 'bedRailA', pos: [0, 0.815, -0.45], size: [1.66, 0.032, 0.032] },
      { m: 'bedRailB', pos: [0, 0.815, 0.45], size: [1.66, 0.032, 0.032] },
      { m: 'bedRailC', pos: [-0.45, 0.68, -0.45], size: [0.03, 0.32, 0.03] },
      { m: 'bedRailD', pos: [0.45, 0.68, 0.45], size: [0.03, 0.32, 0.03] },
      { m: 'bedMotor', pos: [0.5, 0.36, 0], size: [0.34, 0.2, 0.5] },
      { m: 'bedCtrl', pos: [0.66, 0.42, 0.28], size: [0.16, 0.12, 0.03], ry: 0.3 },
      { m: 'bedIVRod', pos: [-0.95, 1.42, 0.4], size: [0.03, 0.86, 0.03] },
      { m: 'bedIVHook', pos: [-0.87, 1.82, 0.4], size: [0.14, 0.025, 0.025] },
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
      { m: 'chairBackSlat', pos: [0, 0.88, -0.245], size: [0.46, 0.05, 0.03], rx: -0.08 },
      { m: 'chairBar', pos: [0, 0.5, -0.24], size: [0.44, 0.045, 0.045] },
      { m: 'chairArmA', pos: [-0.26, 0.66, 0], size: [0.045, 0.045, 0.4] },
      { m: 'chairArmB', pos: [0.26, 0.66, 0], size: [0.045, 0.045, 0.4] },
      { m: 'chairArmPadA', pos: [-0.26, 0.7, 0.07], size: [0.06, 0.028, 0.26] },
      { m: 'chairArmPadB', pos: [0.26, 0.7, 0.07], size: [0.06, 0.028, 0.26] },
      { m: 'chairCross', pos: [0, 0.19, 0], size: [0.44, 0.028, 0.028] },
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
      { m: 'standPump', pos: [0.13, 1.06, 0], size: [0.13, 0.24, 0.12] },
      { m: 'standPumpBtn', pos: [0.13, 1.19, 0.07], size: [0.06, 0.04, 0.02] },
      { m: 'standTube', pos: [0.21, 1.3, 0.03], size: [0.025, 0.44, 0.025] },
      { m: 'standBag', pos: [0.19, 1.42, 0], size: [0.18, 0.3, 0.11] },
      { m: 'standBag2', pos: [-0.16, 1.5, 0], size: [0.15, 0.24, 0.1] },
      { m: 'standBag3', pos: [0.24, 1.74, 0], size: [0.12, 0.2, 0.085] }
    ],
    table: [
      { m: 'tableTop', pos: [0, 0.73, 0], size: [1.2, 0.06, 0.8] },
      { m: 'tableTopEdge', pos: [0, 0.692, 0], size: [1.26, 0.032, 0.86] },
      { m: 'tableLip', pos: [0, 0.762, 0], size: [1.24, 0.016, 0.84] },
      { m: 'tableDrawer', pos: [0.26, 0.55, 0], size: [0.5, 0.19, 0.66] },
      { m: 'tableHandle', pos: [0.26, 0.57, 0.35], size: [0.16, 0.028, 0.035] },
      { m: 'tableShelf', pos: [0, 0.26, 0], size: [0.88, 0.04, 0.6] },
      { m: 'tableBox', pos: [-0.16, 0.4, 0], size: [0.42, 0.24, 0.4] },
      { m: 'tablePaper', pos: [0.38, 0.771, -0.1], size: [0.24, 0.008, 0.3], ry: 0.4 },
      { m: 'tableLeg', leg: true, pos: [-0.52, 0.35, -0.32], size: [0.055, 0.7, 0.055] },
      { m: 'tableLeg', leg: true, pos: [-0.52, 0.35, 0.32], size: [0.055, 0.7, 0.055] },
      { m: 'tableLeg', leg: true, pos: [0.52, 0.35, -0.32], size: [0.055, 0.7, 0.055] },
      { m: 'tableLeg', leg: true, pos: [0.52, 0.35, 0.32], size: [0.055, 0.7, 0.055] }
    ],
    // 书架：靠墙立着的旧木书架，三层书脊，顶层还歪着一本
    shelf: [
      { m: 'shelfSide', pos: [-0.655, 0.81, 0], size: [0.05, 1.62, 0.38] },
      { m: 'shelfSide2', pos: [0.655, 0.81, 0], size: [0.05, 1.62, 0.38] },
      { m: 'shelfBack', pos: [0, 0.81, -0.175], size: [1.27, 1.62, 0.03] },
      { m: 'shelfTop', pos: [0, 1.628, 0], size: [1.36, 0.04, 0.42] },
      { m: 'shelfBot', pos: [0, 0.05, 0], size: [1.36, 0.06, 0.42] },
      { m: 'shelfPlank1', pos: [0, 0.565, 0], size: [1.24, 0.03, 0.36] },
      { m: 'shelfPlank2', pos: [0, 1.065, 0], size: [1.24, 0.03, 0.36] },
      { m: 'shelfBooksA', pos: [0, 0.305, 0.03], size: [1.18, 0.45, 0.31] },
      { m: 'shelfBooksB', pos: [0, 0.815, 0.03], size: [1.18, 0.41, 0.31] },
      { m: 'shelfBooksC', pos: [0, 1.315, 0.03], size: [1.18, 0.37, 0.31] },
      { m: 'shelfBookLean', pos: [0.5, 0.30, 0.09], size: [0.17, 0.31, 0.26], rz: 0.3 }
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
    var metal = new THREE.MeshStandardMaterial({ color: 0xd0bcb4, roughness: 0.3, metalness: 0.62, envMapIntensity: 1.15, emissive: 0x1a0604, emissiveIntensity: 0.26 });
    var sheet = new THREE.MeshStandardMaterial({ color: 0xf6efe7, roughness: 0.88, metalness: 0.02, emissive: 0x2a0806, emissiveIntensity: 0.34 });
    var quiltM = new THREE.MeshStandardMaterial({ color: 0xe2d4c6, roughness: 0.97, metalness: 0.02, emissive: 0x230705, emissiveIntensity: 0.3 });
    var plastic = new THREE.MeshStandardMaterial({ color: 0xdcbcb0, roughness: 0.32, metalness: 0.12, envMapIntensity: 0.9, emissive: 0x1c0706, emissiveIntensity: 0.28 });
    var darkM = new THREE.MeshStandardMaterial({ color: 0x3d302c, roughness: 0.6, metalness: 0.35, envMapIntensity: 0.8, emissive: 0x120403, emissiveIntensity: 0.24 });
    var bagM = new THREE.MeshStandardMaterial({ color: 0xf0e8d7, roughness: 0.22, metalness: 0.04, transparent: true, opacity: 0.9, emissive: 0x6a2718, emissiveIntensity: 0.85 });
    var bagM2 = new THREE.MeshStandardMaterial({ color: 0xdcccc0, roughness: 0.35, metalness: 0.03, transparent: true, opacity: 0.84, emissive: 0x4c1a12, emissiveIntensity: 0.72 });
    var unit = new THREE.BoxGeometry(1, 1, 1);
    var poleG = new THREE.CylinderGeometry(0.024, 0.03, 1, 18);
    var baseG = new THREE.CylinderGeometry(0.27, 0.31, 1, 28);
    var wheelG = new THREE.SphereGeometry(0.062, 16, 12);
    // 书架：旧木 + 一排彩色书脊
    var woodM = new THREE.MeshStandardMaterial({ color: 0x7a4630, roughness: 0.88, metalness: 0.04, emissive: 0x1e0806, emissiveIntensity: 0.34 });
    var woodDarkM = new THREE.MeshStandardMaterial({ color: 0x4a2a1e, roughness: 0.92, metalness: 0.03, emissive: 0x140504, emissiveIntensity: 0.3 });
    var booksM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05, emissive: 0x180605, emissiveIntensity: 0.32, map: bookTex(MOBILE ? 256 : 512) });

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
    OB.meshes.bedFrameEdge = mk(unit, darkM, totalSlots);
    OB.meshes.bedMatt = mk(unit, sheet, totalSlots);
    OB.meshes.bedQuilt = mk(unit, quiltM, totalSlots);
    OB.meshes.bedFold = mk(unit, sheet, totalSlots);
    OB.meshes.bedStrap = mk(unit, darkM, totalSlots);
    OB.meshes.bedPillow = mk(unit, sheet, totalSlots);
    OB.meshes.bedHead = mk(unit, metal, totalSlots);
    OB.meshes.bedHeadSlat = mk(unit, plastic, totalSlots);
    OB.meshes.bedFoot = mk(unit, metal, totalSlots);
    OB.meshes.bedRailA = mk(unit, metal, totalSlots);
    OB.meshes.bedRailB = mk(unit, metal, totalSlots);
    OB.meshes.bedRailC = mk(unit, metal, totalSlots);
    OB.meshes.bedRailD = mk(unit, metal, totalSlots);
    OB.meshes.bedMotor = mk(unit, darkM, totalSlots);
    OB.meshes.bedCtrl = mk(unit, plastic, totalSlots);
    OB.meshes.bedIVRod = mk(unit, metal, totalSlots);
    OB.meshes.bedIVHook = mk(unit, metal, totalSlots);
    OB.meshes.bedLeg = mk(unit, metal, legCap, true);
    OB.meshes.bedWheel = mk(wheelG, darkM, legCap, true);
    OB.meshes.chairSeat = mk(unit, plastic, totalSlots);
    OB.meshes.chairCushion = mk(unit, quiltM, totalSlots);
    OB.meshes.chairBack = mk(unit, plastic, totalSlots);
    OB.meshes.chairBackSlat = mk(unit, metal, totalSlots);
    OB.meshes.chairBar = mk(unit, metal, totalSlots);
    OB.meshes.chairArmA = mk(unit, metal, totalSlots);
    OB.meshes.chairArmB = mk(unit, metal, totalSlots);
    OB.meshes.chairArmPadA = mk(unit, darkM, totalSlots);
    OB.meshes.chairArmPadB = mk(unit, darkM, totalSlots);
    OB.meshes.chairCross = mk(unit, metal, totalSlots);
    OB.meshes.chairLeg = mk(unit, metal, legCap, true);
    OB.meshes.standPole = mk(poleG, metal, totalSlots);
    OB.meshes.standBase = mk(baseG, metal, totalSlots);
    OB.meshes.standBase2 = mk(unit, darkM, totalSlots);
    OB.meshes.standHook = mk(unit, metal, totalSlots);
    OB.meshes.standHook2 = mk(unit, metal, totalSlots);
    OB.meshes.standPump = mk(unit, plastic, totalSlots);
    OB.meshes.standPumpBtn = mk(unit, darkM, totalSlots);
    OB.meshes.standTube = mk(unit, darkM, totalSlots);
    OB.meshes.standBag = mk(unit, bagM, totalSlots);
    OB.meshes.standBag2 = mk(unit, bagM2, totalSlots);
    OB.meshes.standBag3 = mk(unit, bagM, totalSlots);
    OB.meshes.tableTop = mk(unit, sheet, totalSlots);
    OB.meshes.tableTopEdge = mk(unit, darkM, totalSlots);
    OB.meshes.tableLip = mk(unit, plastic, totalSlots);
    OB.meshes.tableDrawer = mk(unit, plastic, totalSlots);
    OB.meshes.tableHandle = mk(unit, metal, totalSlots);
    OB.meshes.tableShelf = mk(unit, metal, totalSlots);
    OB.meshes.tableBox = mk(unit, quiltM, totalSlots);
    OB.meshes.tablePaper = mk(unit, sheet, totalSlots);
    OB.meshes.tableLeg = mk(unit, metal, legCap, true);
    OB.meshes.shelfSide = mk(unit, woodM, totalSlots);
    OB.meshes.shelfSide2 = mk(unit, woodM, totalSlots);
    OB.meshes.shelfBack = mk(unit, woodDarkM, totalSlots);
    OB.meshes.shelfTop = mk(unit, woodM, totalSlots);
    OB.meshes.shelfBot = mk(unit, woodDarkM, totalSlots);
    OB.meshes.shelfPlank1 = mk(unit, woodM, totalSlots);
    OB.meshes.shelfPlank2 = mk(unit, woodM, totalSlots);
    OB.meshes.shelfBooksA = mk(unit, booksM, totalSlots);
    OB.meshes.shelfBooksB = mk(unit, booksM, totalSlots);
    OB.meshes.shelfBooksC = mk(unit, booksM, totalSlots);
    OB.meshes.shelfBookLean = mk(unit, booksM, totalSlots);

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

  function writeItem(slot, it, gs) {
    var parts = PARTS[it.type], kx = it.kx;
    var c = Math.cos(it.rot), s = Math.sin(it.rot);
    var g = (gs === undefined) ? 1 : Math.max(0.02, gs);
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
      var px = p.pos[0] * kx * g, pz = p.pos[2] * g;
      setPart(mesh, idx, it.x + px * c + pz * s, p.pos[1] * g, it.z - px * s + pz * c,
        p.size[0] * kx * g, p.size[1] * g, p.size[2] * g, it.rot + (p.ry || 0), p.rx || 0, p.rz || 0);
    }
    var sh = SHADOW_SIZE[it.type] || [1, 1];
    if (OB.meshes.shadow) setPart(OB.meshes.shadow, slot, it.x, 0.014, it.z, sh[0] * kx * g, 1, Math.max(0.02, sh[1] * g), it.rot);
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

  function layoutRow(ri, gs, fresh) {
    var row = rows[ri];
    if (!row.rects) row.rects = blockRects(row);
    if (fresh || !row.items) {
      var rects = row.rects, items = [];
      for (var b = 0; b < rects.length; b++) {
        var rc = rects[b], cursor = rc.x1 + 0.02, limit = rc.x2 - 0.2;
        var wallLeft = rc.x1 <= -HALF_W + 0.03, wallRight = rc.x2 >= HALF_W - 0.03;
        // 先把书架顶到墙边（书脊朝走廊），剩下的宽度再摆病床/桌子这些
        if ((wallLeft || wallRight) && (rc.x2 - rc.x1) > 2.3 && Math.random() < 0.66) {
          var sw = TYPE_W.shelf * rnd(0.94, 1.05);
          var sk = sw / TYPE_W.shelf;
          if (wallLeft) {
            items.push({ type: 'shelf', x: rc.x1 + sw / 2 + 0.02, z: row.z + rnd(-0.08, 0.08), kx: sk, rot: rnd(-0.05, 0.05) });
            cursor = rc.x1 + sw + 0.14;
          } else {
            items.push({ type: 'shelf', x: rc.x2 - sw / 2 - 0.02, z: row.z + rnd(-0.08, 0.08), kx: sk, rot: Math.PI + rnd(-0.05, 0.05) });
            limit = Math.min(limit, rc.x2 - sw - 0.16);
          }
        }
        while (cursor < limit && items.length < SLOTS_PER_ROW) {
          var remain = limit - cursor;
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
      row.items = items;
    }
    var base = ri * SLOTS_PER_ROW;
    for (var s = 0; s < SLOTS_PER_ROW; s++) zeroSlot(base + s);
    for (var k = 0; k < row.items.length; k++) writeItem(base + k, row.items[k], gs === undefined ? 1 : gs);
    markDirty();
  }

  function buildObstacles() {
    rows = [];
    var z = 16;
    while (z < LEN - 34) {
      var t = z / LEN;
      var gapW = lerp(2.6, 2.0, Math.pow(t, 0.7));
      var gapMax = HALF_W - gapW / 2 - 0.35;
      var gap = rnd(-gapMax, gapMax);
      rows.push({ i: rows.length, z: z, gap: gap, gapT: gap, gapW: gapW, shifting: false, done: false, rects: null });
      z += lerp(7.0, 3.7, Math.pow(t, 0.85));
    }
    obInit(rows.length * SLOTS_PER_ROW);
    for (var i = 0; i < rows.length; i++) {
      rows[i].rects = blockRects(rows[i]);
      layoutRow(i, 1, true);
    }
  }

  function rowsNearUpdate(dt) {
    var step = dt || 0.016;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      // 变形动画：整排道具先缩小收掉 → 按新缺口重排 → 再挨个弹回原尺寸
      if (r.animT !== undefined) {
        r.animT += step;
        if (r.animPhase === 0) {
          var k1 = Math.min(1, r.animT / 0.17);
          layoutRow(i, 1 - k1 * k1);
          if (k1 >= 1) {
            r.gap = r.gapT;
            r.rects = blockRects(r);
            r.items = null;                 // 按新缺口重新排一遍
            r.animPhase = 1; r.animT = 0;
            layoutRow(i, 0.02, true);
          }
        } else {
          var k2 = Math.min(1, r.animT / 0.30);
          var e2 = 1 - Math.pow(1 - k2, 3); // easeOutCubic
          layoutRow(i, 0.02 + 0.98 * e2);
          if (k2 >= 1) { r.animT = undefined; r.animPhase = undefined; r.shifting = false; }
        }
        continue;
      }
      if (!r.shifting) continue;
      var d = r.gapT - r.gap;
      if (Math.abs(d) < 0.02) { r.gap = r.gapT; r.shifting = false; }
      else r.gap += d * 0.16;
      r.rects = blockRects(r);
      layoutRow(i, 1, true);
    }
  }

  /* ---------- 走廊细节：横梁 / 管线 / 线槽 / 通风格栅 / 导视牌 / 门把手 ---------- */
  function buildDetails() {
    var len = Z1 - Z0;
    var m = new THREE.Matrix4();
    var det = q.det || 0;
    var midZ = (Z0 + Z1) / 2;

    // 天花横梁
    var bStep = 6.5, bn = Math.ceil(len / bStep) + 2, i = 0;
    var beamMat = new THREE.MeshStandardMaterial({ color: 0x3a1a15, roughness: 0.9, metalness: 0.2, emissive: 0x180604, emissiveIntensity: 0.5 });
    var beamIM = new THREE.InstancedMesh(new THREE.BoxGeometry(HALF_W * 2 - 0.06, 0.15, 0.22), beamMat, bn);
    for (var z = Z0; z < Z1 && i < bn; z += bStep) { m.makeTranslation(0, WALL_H - 0.09, z); beamIM.setMatrixAt(i++, m); }
    beamIM.count = i; beamIM.instanceMatrix.needsUpdate = true; world.add(beamIM);

    // 吊顶龙骨（沿走廊方向的长条）
    if (det >= 1) {
      var teeMat = new THREE.MeshStandardMaterial({ color: 0x4a231c, roughness: 0.7, metalness: 0.3 });
      for (var ts = -1; ts <= 1; ts += 2) {
        var tee = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, len), teeMat);
        tee.position.set(ts * 1.24, WALL_H - 0.03, midZ);
        world.add(tee);
      }
      var tee2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len), teeMat);
      tee2.position.set(0.62, WALL_H - 0.03, midZ);
      world.add(tee2);
    }

    // 天花管线（两根圆管 + 卡箍）
    if (det >= 1) {
      var pipeMat = new THREE.MeshStandardMaterial({ color: 0x5a2b22, roughness: 0.42, metalness: 0.62, envMapIntensity: 1.0 });
      var pipeG1 = new THREE.CylinderGeometry(0.062, 0.062, len, 10, 1, true);
      pipeG1.rotateX(Math.PI / 2);
      var pipeG2 = new THREE.CylinderGeometry(0.045, 0.045, len, 8, 1, true);
      pipeG2.rotateX(Math.PI / 2);
      var p1 = new THREE.Mesh(pipeG1, pipeMat); p1.position.set(-1.62, 2.86, midZ); world.add(p1);
      var p2 = new THREE.Mesh(pipeG2, pipeMat); p2.position.set(-1.62, 2.72, midZ); world.add(p2);
      if (det >= 2) {
        var p3 = new THREE.Mesh(pipeG1, pipeMat); p3.position.set(1.62, 2.84, midZ); world.add(p3);
      }
      var clampG = new THREE.BoxGeometry(0.16, 0.05, 0.05);
      var clampIM = new THREE.InstancedMesh(clampG, pipeMat, Math.ceil(len / 6.5) * 2 + 4);
      var ci2 = 0;
      for (var cz = Z0; cz < Z1; cz += 6.5) {
        m.makeTranslation(-1.62, 2.9, cz); clampIM.setMatrixAt(ci2++, m);
        if (det >= 2) { m.makeTranslation(1.62, 2.88, cz); clampIM.setMatrixAt(ci2++, m); }
      }
      clampIM.count = ci2; clampIM.instanceMatrix.needsUpdate = true; world.add(clampIM);
    }

    // 墙面腰线
    var railMat = new THREE.MeshStandardMaterial({ color: 0x270b07, roughness: 0.75, metalness: 0.25, emissive: 0x140503, emissiveIntensity: 0.4 });
    for (var s = -1; s <= 1; s += 2) {
      var rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, len), railMat);
      rail.position.set(s * (HALF_W - 0.055), 0.96, midZ);
      world.add(rail);
    }

    // 墙面通风格栅
    if (det >= 1) {
      var ventMat = new THREE.MeshStandardMaterial({ map: TEX_VENT, color: 0xa8735f, roughness: 0.6, metalness: 0.45, emissive: 0x1a0503, emissiveIntensity: 0.3 });
      var vGeo = new THREE.BoxGeometry(0.75, 0.5, 0.04);
      var nV = Math.ceil(len / 14) * 2;
      var vIM = new THREE.InstancedMesh(vGeo, ventMat, nV);
      var vi2 = 0, side = 1;
      for (var vz = Z0 + 9; vz < Z1 && vi2 < nV; vz += 14) {
        side = -side;
        var q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), side > 0 ? -Math.PI / 2 : Math.PI / 2);
        m.compose(new THREE.Vector3(side * (HALF_W - 0.03), 2.24, vz), q2, new THREE.Vector3(1, 1, 1));
        vIM.setMatrixAt(vi2++, m);
      }
      vIM.count = vi2; vIM.instanceMatrix.needsUpdate = true; world.add(vIM);
    }

    // 吊顶下的喷淋头
    if (det >= 2) {
      var sprGeo = new THREE.CylinderGeometry(0.03, 0.045, 0.12, 8);
      var sprMat = new THREE.MeshStandardMaterial({ color: 0x8a4a38, roughness: 0.45, metalness: 0.55 });
      var sn = Math.ceil(len / 6.5) * 2 + 2;
      var sIM = new THREE.InstancedMesh(sprGeo, sprMat, sn);
      var si2 = 0;
      for (var sz = Z0; sz < Z1 && si2 < sn - 1; sz += 6.5) {
        m.makeTranslation(-0.9, WALL_H - 0.12, sz); sIM.setMatrixAt(si2++, m);
        m.makeTranslation(0.9, WALL_H - 0.12, sz + 3.2); sIM.setMatrixAt(si2++, m);
      }
      sIM.count = si2; sIM.instanceMatrix.needsUpdate = true; world.add(sIM);
    }

    // 墙上的导视牌（发光的“!”/“跑”）
    if (det >= 1) {
      var signMat1 = new THREE.MeshBasicMaterial({ map: TEX_SIGN, transparent: true, opacity: 0.95, side: THREE.DoubleSide, fog: true });
      var signMat2 = new THREE.MeshBasicMaterial({ map: TEX_SIGN2, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: true });
      var sGeo = new THREE.PlaneGeometry(0.8, 0.4);
      var toggle = 0;
      for (var gz = Z0 + 18; gz < Z1 - 8; gz += 30) {
        for (var ss = -1; ss <= 1; ss += 2) {
          var pl = new THREE.Mesh(sGeo, toggle % 2 ? signMat2 : signMat1);
          pl.position.set(ss * (HALF_W - 0.05), 2.36, gz);
          pl.rotation.y = ss > 0 ? -Math.PI / 2 : Math.PI / 2;
          world.add(pl);
          toggle++;
        }
      }
    }

    // 门把手 + 把手底座
    var dStep = 11, dn = (Math.floor(len / dStep) + 2) * 2, hi = 0;
    var plateMat = new THREE.MeshStandardMaterial({ color: 0x501811, roughness: 0.4, metalness: 0.7, envMapIntensity: 1.0 });
    var hIM = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.05, 0.21, 0.065),
      new THREE.MeshStandardMaterial({ color: 0xe0ae8c, roughness: 0.32, metalness: 0.82, emissive: 0x2a1008, emissiveIntensity: 0.55, envMapIntensity: 1.2 }),
      dn
    );
    var plIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.3, 0.11), plateMat, dn);
    for (var dz = Z0 + 5; dz < Z1 && hi < dn - 1; dz += dStep) {
      for (var s2 = -1; s2 <= 1; s2 += 2) {
        m.makeTranslation(s2 * (HALF_W - 0.135), 1.06, dz + 0.4);
        hIM.setMatrixAt(hi, m);
        m.makeTranslation(s2 * (HALF_W - 0.115), 1.06, dz + 0.4);
        plIM.setMatrixAt(hi, m);
        hi++;
      }
    }
    hIM.count = plIM.count = hi;
    hIM.instanceMatrix.needsUpdate = plIM.instanceMatrix.needsUpdate = true;
    world.add(hIM); world.add(plIM);

    // 地面散落的纸片 / 药盒（只贴墙根，不参与碰撞）
    if (det >= 1) {
      var junkMat = new THREE.MeshStandardMaterial({ color: 0xc9b6a4, roughness: 0.95, metalness: 0.02, emissive: 0x1a0604, emissiveIntensity: 0.3 });
      var jGeo = new THREE.BoxGeometry(0.2, 0.012, 0.28);
      var jn = Math.min(240, Math.floor(len / 2.4) * 2);
      var jIM = new THREE.InstancedMesh(jGeo, junkMat, jn);
      var jc = 0;
      for (var jz = Z0 + 4; jz < Z1 - 4 && jc < jn; jz += rnd(1.8, 3.4)) {
        for (var js = 0; js < 2; js++) {
          if (jc >= jn) break;
          var jq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd(0, TAU));
          var jsx = (js ? 1 : -1) * rnd(1.5, HALF_W - 0.35);
          m.compose(new THREE.Vector3(jsx, 0.008, jz + rnd(-0.4, 0.4)), jq, new THREE.Vector3(rnd(0.7, 1.4), 1, rnd(0.7, 1.3)));
          jIM.setMatrixAt(jc++, m);
        }
      }
      jIM.count = jc; jIM.instanceMatrix.needsUpdate = true; world.add(jIM);
    }
    void m;
  }

  /* ---------- 实体 ---------- */
  var GEO = {};
  function geoInit() {
    GEO.torso = new THREE.CylinderGeometry(0.21, 0.30, 1.12, 26, 2, true);
    GEO.chest = new THREE.SphereGeometry(0.26, 26, 20);
    GEO.shoulder = new THREE.SphereGeometry(0.115, 18, 14);
    GEO.neck = new THREE.CylinderGeometry(0.062, 0.078, 0.14, 16);
    GEO.head = new THREE.SphereGeometry(0.175, 28, 22);
    GEO.jaw = new THREE.BoxGeometry(0.15, 0.075, 0.13);
    GEO.eye = new THREE.SphereGeometry(0.032, 12, 10);
    GEO.upArm = new THREE.CylinderGeometry(0.057, 0.049, 0.62, 14);
    GEO.loArm = new THREE.CylinderGeometry(0.048, 0.038, 0.6, 12);
    GEO.hand = new THREE.BoxGeometry(0.075, 0.13, 0.055);
    GEO.finger = new THREE.CylinderGeometry(0.012, 0.009, 0.17, 6);
    GEO.tail = new THREE.CylinderGeometry(0.23, 0.02, 1.12, 22, 1, true);
    GEO.rib = new THREE.TorusGeometry(0.155, 0.016, 8, 18, Math.PI * 1.1);
    GEO.spine = new THREE.CylinderGeometry(0.03, 0.035, 1.1, 10);
    GEO.tooth = new THREE.ConeGeometry(0.012, 0.05, 5);
    GEO.hair = new THREE.CylinderGeometry(0.006, 0.002, 0.3, 4);
    GEO.eyeGlow = new THREE.SphereGeometry(0.055, 10, 8);
  }

  var TEX_SMILER = null;
  /* ---------------- 笑魇 Smiler：纯黑身体 + 自发光的眼睛与咧嘴 ---------------- */
  function smilerFaceTex() {
    var s = 1024, cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, s, s);
    ctx.scale(2, 2);  // 逻辑坐标仍按 512 设计，物理分辨率翻倍

    function eye(cx, cy, rx, ry, rot) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.globalCompositeOperation = 'lighter';
      // 彩虹色散边（细边 + 大模糊），像镜头色差
      var cols = ['rgba(255,70,55,.55)', 'rgba(255,205,80,.40)', 'rgba(70,180,255,.55)'];
      var off = [[-5, -3], [4, -1], [1, 5]];
      for (var i = 0; i < 3; i++) {
        ctx.strokeStyle = cols[i];
        ctx.lineWidth = 5;
        ctx.shadowColor = cols[i];
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.ellipse(off[i][0], off[i][1], rx * 1.10, ry * 1.10, 0, 0, TAU);
        ctx.stroke();
      }
      // 白核：暖白心、冷白边、外围柔光
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(rx, ry) * 1.5);
      g.addColorStop(0.00, 'rgba(255,252,238,1)');
      g.addColorStop(0.30, 'rgba(255,255,250,1)');
      g.addColorStop(0.46, 'rgba(240,248,255,.86)');
      g.addColorStop(0.62, 'rgba(190,222,255,.42)');
      g.addColorStop(1.00, 'rgba(160,200,255,0)');
      ctx.shadowColor = 'rgba(255,255,255,.8)';
      ctx.shadowBlur = 26;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.12, ry * 1.12, 0, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }

    // 咧嘴：中间低、两端高的微笑弧，牙带中间略厚
    function mouthTop(t) { return 258 - 50 * t * t; }
    function mouthBand(t) { return 74 - 16 * t * t; }
    function mouthPath() {
      var RW = 198, i, t, x, y;
      ctx.beginPath();
      for (i = 0; i <= 44; i++) {
        t = -1 + 2 * (i / 44);
        x = 256 + t * RW; y = mouthTop(t);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (i = 44; i >= 0; i--) {
        t = -1 + 2 * (i / 44);
        x = 256 + t * RW; y = mouthTop(t) + mouthBand(t);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
    }

    function grin() {
      ctx.save();
      // 外发光底
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = 'rgba(255,255,255,.85)';
      ctx.shadowBlur = 44;
      ctx.fillStyle = 'rgba(120,180,255,.10)';
      mouthPath(); ctx.fill();
      // 彩虹描边
      var cols = ['rgba(255,70,50,.50)', 'rgba(255,200,80,.36)', 'rgba(70,180,255,.50)'];
      for (var c = 0; c < 3; c++) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, (c - 1) * 3, (c - 1) * 2);
        ctx.strokeStyle = cols[c];
        ctx.lineWidth = 6;
        ctx.shadowColor = cols[c];
        ctx.shadowBlur = 22;
        mouthPath(); ctx.stroke();
        ctx.restore();
      }
      // 白色牙带
      ctx.shadowColor = 'rgba(255,255,255,.9)';
      ctx.shadowBlur = 34;
      ctx.fillStyle = '#fff';
      mouthPath(); ctx.fill();
      ctx.shadowBlur = 0;
      // 牙缝：细、长短不一、尖端收窄
      ctx.globalCompositeOperation = 'destination-out';
      var n = 15;
      for (var k = 1; k < n; k++) {
        var t = -1 + 2 * (k / n) + (Math.random() * 0.03 - 0.015);
        var x = 256 + t * 198;
        var yTop = mouthTop(t), band = mouthBand(t);
        var depth = band * (0.42 + Math.random() * 0.42);
        var w = 2.0 + Math.random() * 1.0;
        ctx.beginPath();
        ctx.moveTo(x - w, yTop - 6);
        ctx.lineTo(x + w, yTop - 6);
        ctx.lineTo(x + 0.4, yTop + depth);
        ctx.closePath();
        ctx.fillStyle = 'rgba(0,0,0,.88)';
        ctx.fill();
      }
      // 嘴角处的不规则碎缺
      for (var k2 = 0; k2 < 18; k2++) {
        var t2 = -1 + 2 * Math.random();
        if (Math.abs(t2) < 0.35) continue;
        var x2 = 256 + t2 * 198;
        var yt2 = mouthTop(t2), b2 = mouthBand(t2);
        ctx.beginPath();
        ctx.moveTo(x2 - 7, yt2 - 2);
        ctx.lineTo(x2 + 7, yt2 - 2);
        ctx.lineTo(x2, yt2 + b2 * (0.2 + Math.random() * 0.4));
        ctx.closePath();
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }

    eye(146, 164, 55, 51, -0.22);
    eye(368, 156, 52, 48, 0.24);
    grin();

    ctx.setTransform(1, 0, 0, 1, 0, 0);  // 回到物理像素，铺柔光层
    // 整体柔光：缩小再放大回铺一层，得到参考图那种糊状的辉光
    var gl = document.createElement('canvas');
    gl.width = gl.height = 96;
    var gx = gl.getContext('2d');
    gx.drawImage(cv, 0, 0, 96, 96);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.drawImage(gl, 0, 0, s, s);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    var tx = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 4;
    return tx;
  }

  function makeEntity(scale) {
    var g = new THREE.Group();
    var det = q.det || 0;

    // 自定义纸片实体：开关打开才用图片，关掉就回到默认的笑魇笑脸
    if (SET.entPaper && ENT_TEX) {
      var ph = 2.05, pw = Math.max(0.3, Math.min(3.4, ph * (ENT_ASPECT || 1)));
      var paper = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({
        map: ENT_TEX, transparent: true, opacity: 1, alphaTest: 0.02,
        side: THREE.DoubleSide, depthWrite: true, toneMapped: false, fog: false
      }));
      paper.position.set(0, ph / 2, 0);
      g.add(paper);
      g.scale.setScalar(scale);
      return { group: g, refs: { face: paper, halo: null, paper: true } };
    }

    if (!TEX_SMILER) TEX_SMILER = smilerFaceTex();

    // 没有身体：只留一张悬空的自发光笑脸
    var face = new THREE.Mesh(new THREE.PlaneGeometry(0.90, 0.90), new THREE.MeshBasicMaterial({
      map: TEX_SMILER, transparent: true, opacity: 0.86,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    }));
    face.position.set(0, 1.72, 0);
    g.add(face);

    if (det >= 1) {
      var halo = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), new THREE.MeshBasicMaterial({
        map: TEX_SMILER, transparent: true, opacity: 0.24,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      }));
      halo.position.set(0, 1.72, -0.012);
      g.add(halo);
      face.userData.halo = halo;
    }

    g.scale.setScalar(scale);
    return { group: g, refs: { face: face, halo: face.userData.halo || null } };
  }
  /* 临时验收：?face=2 背对相机（应看不到眼睛）、?face=3 面向相机（应能看到眼睛） */
  function probeAvatar(dir) {
    ['start', 'hud', 'hint', 'joy', 'lockHint', 'toast', 'runBanner'].forEach(function (id) {
      var el = $(id); if (el) el.style.display = 'none';
    });
    MP.av = buildPlayerModel();
    scene.add(MP.av.g);
    MP.av.g.visible = true;
    MP.av.g.position.set(0, 0, 2.2);
    MP.av.g.rotation.y = dir;
    P.x = 0; P.z = 0; P.yaw = 0; P.pitch = 0;
  }

  /* 临时验收：?face=1 只把一张笑脸推到正前方，用来看贴图朝向对不对 */
  function probeFace() {
    ['start', 'hud', 'hint', 'joy', 'lockHint', 'toast', 'runBanner'].forEach(function (id) {
      var el = $(id); if (el) el.style.display = 'none';
    });
    var made = makeEntity(1.0);
    made.group.position.set(0, 0, 2.6);
    made.group.rotation.y = Math.PI;   // 相机在 z 较小一侧朝 +Z 看，笑脸要面向相机
    scene.add(made.group);
    P.x = 0; P.z = 0; P.yaw = 0; P.pitch = 0;
    // 自定义贴图是异步解码的，加载完再换一张，方便验收
    if (ENT_URL && !ENT_TEX) {
      setTimeout(function () {
        scene.remove(made.group);
        var m2 = makeEntity(1.0);
        m2.group.position.set(0, 0, 2.6);
        m2.group.rotation.y = Math.PI;
        scene.add(m2.group);
      }, 800);
    }
  }

  // 并排站位：按数量均匀铺开（1 只居中，5 只保持原来的三点二米跨度）
  function entityOffsets(n) {
    if (n <= 0) return [];
    if (n === 1) return [0];
    // 一排笑脸中间永远留一道 3 m 的缝，缝中心正对 0（玩家出生正好在缝里，之后要跟着缝走）
    var HOLE = 3.4, GAP = 1.2, gaps = [], i;
    var holeAt = Math.floor((n - 1) / 2);
    for (i = 0; i < n - 1; i++) gaps.push(GAP);
    gaps[holeAt] = HOLE;
    var total = 0;
    for (i = 0; i < gaps.length; i++) total += gaps[i];
    var pos = [], acc = -total / 2;
    for (i = 0; i < n; i++) { pos.push(acc); if (i < gaps.length) acc += gaps[i]; }
    var holeC = (pos[holeAt] + pos[holeAt + 1]) / 2;
    var lim = HALF_W - 0.75, out = [];
    for (i = 0; i < n; i++) out.push(clamp(pos[i] - holeC, -lim, lim));
    return out;
  }

  /* ---- 自定义实体贴图：读图 → 缩放 → 存 localStorage → 重建实体 ---- */
  function refreshEntTex(rebuild) {
    if (!ENT_URL) {
      if (ENT_TEX) { try { ENT_TEX.dispose(); } catch (e) {} }
      ENT_TEX = null; ENT_ASPECT = 1;
      return;
    }
    var img = new Image();
    img.onload = function () {
      if (ENT_TEX) { try { ENT_TEX.dispose(); } catch (e) {} }
      var tx = new THREE.Texture(img);
      tx.needsUpdate = true;
      if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
      tx.anisotropy = 4;
      ENT_TEX = tx;
      ENT_ASPECT = img.width / Math.max(1, img.height);
      ENT_PENDING = false;
      if (rebuild && entGroup) buildEntities();
      try { syncEntSkin(); } catch (e) {}
    };
    img.onerror = function () { ENT_TEX = null; ENT_PENDING = false; try { syncEntSkin(); } catch (e) {} };
    img.src = ENT_URL;
  }

  function setEntImg(url, name) {
    ENT_URL = url || '';
    ENT_NAME = name || '';
    if (ENT_URL) SET.entPaper = 1;      // 选了图就顺手把开关打开
    else SET.entPaper = 0;
    saveSet();
    try {
      if (ENT_URL) localStorage.setItem(KEY_ENTIMG, ENT_URL);
      else localStorage.removeItem(KEY_ENTIMG);
    } catch (e) {}
    refreshEntTex(true);
    syncEntSkin();
    var nm = $('entImgName');
    if (nm) nm.textContent = ENT_URL ? ('纸片实体：' + (ENT_NAME || '已选的图片')) : '没选图片 · 用默认的笑魇笑脸';
    var pk = document.querySelector('.entImgPick');
    if (pk) pk.classList.toggle('on', !!ENT_URL);
    buildEntities();
  }

  /* 实体外观开关（笑魇 / 自定义纸片）的界面同步 */
  function syncEntSkin() {
    var skin = $('entSkinBtns');
    if (skin) {
      var sb = skin.querySelectorAll('button');
      for (var i = 0; i < sb.length; i++) {
        sb[i].classList.toggle('sel', (sb[i].getAttribute('data-skin') === '1') === !!SET.entPaper);
      }
    }
    var tip = $('entTip');
    if (tip) {
      tip.textContent = SET.ent <= 0 ? '关掉实体 · 纯逃跑模式'
        : (SET.ent + ' 只并排压过来' + (SET.entPaper && ENT_TEX ? '（纸片）' : ''));
    }
  }

  function bindEntityUI() {
    try { ENT_URL = localStorage.getItem(KEY_ENTIMG) || ''; } catch (e) { ENT_URL = ''; }
    if (ENT_URL) { ENT_NAME = '上次用的图片'; refreshEntTex(true); }
    var btns = $('entBtns'), cus = $('entCustom'), file = $('entImg'), clr = $('entImgClear');
    function nmInit() {
      var nm = $('entImgName');
      if (nm) nm.textContent = ENT_URL ? ('纸片实体：' + (ENT_NAME || '已选的图片')) : '没选图片 · 用默认的笑魇笑脸';
      var pk = document.querySelector('.entImgPick');
      if (pk) pk.classList.toggle('on', !!ENT_URL);
      return true;
    }
    nmInit();
    syncEntSkin();
    // 实体外观：开 = 用你的图片当纸片；关 = 默认的笑魇笑脸
    var skin = $('entSkinBtns');
    if (skin) skin.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!el) return;
      var v = el.getAttribute('data-skin');
      if (v === '1') {
        if (!ENT_URL && !ENT_TEX) {
          toast('先选一张图片，再切到纸片实体');
          try { if (file) file.click(); } catch (err) {}
          return;
        }
        SET.entPaper = 1;
      } else {
        SET.entPaper = 0;
      }
      saveSet(); buildEntities(); syncEntSkin();
      toast(SET.entPaper ? '实体换成你那张纸片了' : '实体换回默认的笑魇笑脸');
    });
    if (!btns || !cus) return;
    var PRESET = [0, 1, 3, 5];
    var customMode = PRESET.indexOf(SET.ent) < 0;

    function tipEnt() {
      var el = $('entTip');
      if (!el) return;
      el.textContent = SET.ent <= 0 ? '关掉实体 · 纯逃跑模式'
        : (SET.ent + ' 只并排压过来' + (SET.entPaper && ENT_TEX ? '（纸片）' : ''));
    }
    function syncEnt() {
      var bs = btns.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) {
        var v = bs[i].getAttribute('data-ent');
        bs[i].classList.toggle('sel', v === 'custom' ? customMode : (!customMode && parseInt(v, 10) === SET.ent));
      }
      cus.classList.toggle('show', customMode);
      cus.value = SET.ent;   // 自定义模式下也要把当前数量回填，别出现「提示写 8、框里还是 5」
      tipEnt();
    }
    function applyEnt(n) {
      SET.ent = clamp(Math.round(n || 0), 0, ENT_MAX);
      saveSet(); buildEntities(); syncEnt();
      toast(SET.ent <= 0 ? '已关闭实体（纯逃跑模式）' : '实体数量：' + SET.ent + ' 只');
    }

    btns.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!el) return;
      var v = el.getAttribute('data-ent');
      if (!v) return;
      if (v === 'custom') { customMode = true; syncEnt(); try { cus.focus(); } catch (err) {} return; }
      customMode = false;
      applyEnt(parseInt(v, 10));
    });
    cus.addEventListener('input', function () {
      var n = parseInt(cus.value, 10);
      if (isNaN(n)) return;
      SET.ent = clamp(n, 0, ENT_MAX); saveSet(); buildEntities(); tipEnt();
    });
    cus.addEventListener('change', function () { applyEnt(parseInt(cus.value, 10)); });

    if (clr) clr.addEventListener('click', function () {
      setEntImg('', '');
      toast('已恢复默认的笑魇笑脸');
    });
    if (file) file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () {
          var max = 512, k = Math.min(1, max / Math.max(im.width, im.height));
          var cw = Math.max(2, Math.round(im.width * k)), ch = Math.max(2, Math.round(im.height * k));
          var c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch;
          c2.getContext('2d').drawImage(im, 0, 0, cw, ch);
          var url = '';
          try { url = c2.toDataURL('image/png'); } catch (err) { url = im.src; }
          setEntImg(url, f.name);
          toast('纸片实体已换上：' + (f.name || '图片'));
        };
        im.onerror = function () { toast('这张图片读不出来，换一张试试'); };
        im.src = fr.result;
      };
      fr.readAsDataURL(f);
      try { file.value = ''; } catch (err) {}
    });
    syncEnt();
  }

  function buildEntities() {
    if (entGroup) {
      scene.remove(entGroup);
      entGroup.traverse(function (o) {
        if (o.geometry) { try { o.geometry.dispose(); } catch (e) {} }
        if (o.material) { try { o.material.dispose(); } catch (e) {} }
      });
      entGroup = null;
    }
    entGroup = new THREE.Group();
    scene.add(entGroup);
    entities = [];
    var n = SET.ent;
    if (n <= 0) return;
    var offs = entityOffsets(n);
    var baseZ = Math.min(LEN - 40, (G.running ? P.z : 0) + 200);
    for (var i = 0; i < n; i++) {
      var made = makeEntity(rnd(0.98, 1.06));
      var e = {
        x: offs[i], z: baseZ - Math.abs((n - 1) / 2 - i) * 0.45,
        off: offs[i], yaw: 0, group: made.group, ph: rnd(0, TAU), refs: made.refs
      };
      made.group.position.set(e.x, 0, e.z);
      entGroup.add(made.group);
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
      var v = LAMPS.fl[k] > 0 ? 0.26 : 1;
      LAMPS.im.setColorAt(k, _lampCol.setRGB(v, v * 0.86, v * 0.80));
      if (LAMPS.pool) LAMPS.pool.setColorAt(k, _lampCol.copy(TINT).multiplyScalar(v * 0.5));
      if (LAMPS.shaft) {
        LAMPS.shaft.setColorAt(k * 2, _lampCol.copy(TINT).multiplyScalar(v * 0.42));
        LAMPS.shaft.setColorAt(k * 2 + 1, _lampCol.copy(TINT).multiplyScalar(v * 0.42));
      }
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
      // 触控落点：按页面内坐标判断左右半屏（手动横屏时左右会跟着转）
      var lxp = p2x(e.clientX, e.clientY), lyp = p2y(e.clientX, e.clientY);
      if (lxp < LW() * 0.45) {
        joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY;
        var j = $('joy');
        j.style.left = (lxp - 60) + 'px';
        j.style.bottom = 'auto';
        j.style.top = (lyp - 60) + 'px';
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
        // 屏幕位移先换算成页面内位移，手动横屏才不会被转 90° 带偏
        var dx = d2x(e.clientX - joy.ox, e.clientY - joy.oy);
        var dy = d2y(e.clientX - joy.ox, e.clientY - joy.oy);
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var mx = 54;
        var k = Math.min(1, d / mx);
        mvR = (dx / d) * k;
        mvF = (-dy / d) * k;
        $('joyKnob').style.transform = 'translate(' + (dx / d * k * 26) + 'px,' + (dy / d * k * 26) + 'px)';
      } else if (e.pointerId === look.id) {
        var lx = d2x(e.clientX - look.x, e.clientY - look.y);
        var ly = d2y(e.clientX - look.x, e.clientY - look.y);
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
    el.classList.toggle('show', !isTouch && G.running && !locked && !G.over && !G.dead);
  }

  /* ================= 游戏 ================= */
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function startGame(seed) {
    // 联机中的客人不自己开局：先申请主机开跑，由主机把种子发下来
    if (MP.open && MP.role === 'guest' && typeof seed !== 'number') {
      mpSend({ t: 'wantgo' });
      toast('已通知主机 · 等它点「开跑」');
      return;
    }
    // 联机：客人收到主机的种子后，先按同一种子重建一模一样的走廊
    if (typeof seed === 'number' && seed !== WORLD_SEED) {
      WORLD_SEED = seed | 0;
      withSeed(WORLD_SEED, function () { buildWorld(); buildEntities(); });
    }
    mediaInit();
    G.running = true; G.over = false; G.win = false; G.t = 0; G.phase = 'idle'; G.uiPause = false;
    G.dead = false; G.spec = false; SPEC.miss = 0;
    MP.peerDead = false; MP.peerWin = false; MP.catchLock = false;
    if ($('specBar')) $('specBar').classList.remove('on');
    P.x = 0; P.z = MP.open && MP.role === 'guest' ? -1.8 : 0;
    P.yaw = 0; P.pitch = 0; P.bobT = 0;
    mvF = 0; mvR = 0;

    // 笑魇并排站在身后，弧形排开，统一面向玩家
    var mid = (entities.length - 1) / 2;
    for (var i = 0; i < entities.length; i++) {
      var e = entities[i];
      e.x = e.off;
      e.z = -6.6 - Math.abs(mid - i) * 1.15;
      e.group.position.set(e.x, 0, e.z);
      e.yaw = Math.atan2(P.x - e.x, P.z - e.z);
      e.group.rotation.y = e.yaw;
    }
    withSeed(WORLD_SEED, function () {
      for (var r = 0; r < rows.length; r++) {
        rows[r].done = false; rows[r].shifting = false;
        var gm = HALF_W - rows[r].gapW / 2 - 0.35;
        rows[r].gap = rows[r].gapT = rnd(-gm, gm);
        rows[r].rects = blockRects(rows[r]);
        layoutRow(r, 1, true);
      }
    });
    if (scene.fog) { scene.fog.color.copy(fadeFog.color); scene.fog.density = q.fog; }
    $('white').style.opacity = '0';
    windLevel(0);
    G.slowT = 0; G.dip = 0; handAcc = 0;
    for (var h = 0; h < hands.length; h++) { hands[h].active = false; hands[h].g.visible = false; }
    if (LAMPS.im) {
      for (var l = 0; l < LAMPS.fl.length; l++) LAMPS.fl[l] = 0;
      for (var l2 = 0; l2 < LAMPS.zs.length; l2++) {
        LAMPS.im.setColorAt(l2, _lampCol.setRGB(1, 1, 1));
        if (LAMPS.pool) LAMPS.pool.setColorAt(l2, _lampCol.copy(TINT).multiplyScalar(0.5));
        if (LAMPS.shaft) {
          LAMPS.shaft.setColorAt(l2 * 2, _lampCol.copy(TINT).multiplyScalar(0.42));
          LAMPS.shaft.setColorAt(l2 * 2 + 1, _lampCol.copy(TINT).multiplyScalar(0.42));
        }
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
    // 主机开局：把种子和参数发给客人，让两边是同一条走廊
    if (MP.open && MP.role === 'host') mpSend({ t: 'go', len: LEN, ent: SET.ent, seed: WORLD_SEED });
  }

  function setStateChip(mode) {
    var chip = $('stateChip');
    chip.className = mode;
    var t = $('stateTxt'), c = $('stateCd');
    if (mode === 'idle') { t.textContent = '静止'; }
    else { t.textContent = '追 逐'; }
  }

  function gameOver(win, title, desc) {
    G.over = true; G.win = win; G.running = false; G.dead = false; G.spec = false;
    if ($('specBar')) $('specBar').classList.remove('on');
    if (MP.open && win) mpSend({ t: 'win' });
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
    $('endTitle').textContent = title || (win ? '你 跑 出 去 了' : '你 被 抓 住 了');
    $('endDesc').innerHTML = desc || (win
      ? ('跑完 ' + LEN + ' m · 用时 ' + Math.floor(secs / 60) + ' 分 ' + (secs % 60) + ' 秒<br>白光吞没了走廊，你活着出来了。')
      : ('只跑了 <b style="color:#ff8a6a">' + Math.floor(ran) + ' m</b> / ' + LEN + ' m · 撑了 ' + secs + ' 秒<br>'
        + (SET.ent > 0 ? (SET.ent + ' 只笑魇并排压过来，你没跟上那道缝。') : '你被走廊里的东西拖走了。')));
    $('end').classList.remove('hide');
  }

  /* ---------- 被抓：联机时先变成观战，同伴还活着就继续看 ---------- */
  function mpPartnerAlive() {
    return MP.open && MP.peer.t && (Date.now() - MP.peer.t < 2600) && !MP.peerDead;
  }

  function playerCaught() {
    if (G.dead || G.over) return;
    G.dead = true;
    G.slowT = 0;
    G.dip = 0.55;
    $('danger').classList.remove('on');
    pauseA(AUD.alarm, true);
    if (MP.open) mpSend({ t: 'dead' });
    if (mpPartnerAlive()) {
      if (!G.spec) {
        G.spec = true;
        SPEC.x = MP.peer.x;
        SPEC.z = MP.peer.z - 2.9;
        $('specBar').classList.add('on');
        $('specTxt').textContent = '你被拖走了 · 观战中';
        toast('☠ 你被拖走了 —— 切换观战，跟着 ' + (MP.tagName || '同伴') + ' 跑');
      }
    } else {
      gameOver(false);
    }
  }

  function endSpectate(title, desc) {
    G.spec = false;
    if ($('specBar')) $('specBar').classList.remove('on');
    gameOver(false, title, desc);
  }

  // 观战相机：贴在同伴身后偏侧，略高一点，像纪录片跟拍
  function spectateCam(dt) {
    if (!MP.peer.t) return;
    var yawP = MP.peer.yaw || 0;
    var tx = MP.peer.x - Math.sin(yawP) * 2.9 - Math.cos(yawP) * 0.85;
    var tz = MP.peer.z - Math.cos(yawP) * 2.9 + Math.sin(yawP) * 0.85;
    var k = Math.min(1, dt * 5.5);
    SPEC.x += (tx - SPEC.x) * k;
    SPEC.z += (tz - SPEC.z) * k;
    camera.position.set(SPEC.x, 1.94 + Math.sin(G.t * 1.6) * 0.02, SPEC.z);
    camera.lookAt(MP.peer.x, 1.40, MP.peer.z);
    if (dustGroup) {
      dustGroup.position.z = MP.peer.z + 4;
      dustGroup.position.y = Math.sin(G.t * 0.35) * 0.035;
      dustGroup.material.opacity = 0.30 + Math.sin(G.t * 1.6) * 0.05;
    }
  }

  /* ================= 更新 ================= */
  // 与所有医院道具做圆-矩形推出（每帧/每个子步都解一次，速度再快判定距离也不缩水）
  function resolveProps() {
    var lim = 2.4;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (row.z < P.z - lim || row.z > P.z + lim) continue;
      var rects = row.rects || [];
      for (var k = 0; k < rects.length; k++) {
        var rc = rects[k];
        var hz = row.hz || 0.46;
        var passes = (q.det >= 3) ? 3 : 2;
      for (var it = 0; it < passes; it++) {
          var cz = clamp(P.z, row.z - hz, row.z + hz);
          var cx = clamp(P.x, rc.x1, rc.x2);
          var dx = P.x - cx, dz = P.z - cz;
          var d2 = dx * dx + dz * dz;
          if (d2 >= P_R * P_R - 1e-4) break;
          if (d2 > 1e-6) {
            var d = Math.sqrt(d2);
            P.x = cx + dx / d * P_R;
            P.z = cz + dz / d * P_R;
          } else {
            var mid = (rc.x1 + rc.x2) / 2;
            P.x = P.x < mid ? rc.x1 - P_R : rc.x2 + P_R;
          }
        }
        P.x = clamp(P.x, -HALF_W + P_R + 0.05, HALF_W - P_R - 0.05);
      }
    }
  }

  function updatePlayer(dt) {
    // 自己已经被抓（联机时还在观战）：不接受操作，只走观战相机
    if (G.dead) { P.moving = 0; spectateCam(dt); return; }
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
      var vx = (fx * f + rx * r) * spd;
      var vz = (fz * f + rz * r) * spd;
      // 扫掠子步：单步位移不超过 0.16 m，速度再快也不会穿过障碍
      var steps = Math.min(12, Math.max(1, Math.ceil(Math.sqrt(vx * vx + vz * vz) * dt / 0.16)));
      var sdt = dt / steps;
      for (var st = 0; st < steps; st++) {
        P.x += vx * sdt;
        P.z += vz * sdt;
        P.x = clamp(P.x, -HALF_W + P_R + 0.05, HALF_W - P_R - 0.05);
        P.z = Math.max(P.z, -60);
        if (P.z > LEN - 3) P.z = LEN - 3;
        resolveProps();
      }
      P.bobT += dt * spd * 2.15;
    }
    P.moving = spd;

    // 走廊边界
    P.x = clamp(P.x, -HALF_W + P_R + 0.05, HALF_W - P_R - 0.05);
    P.z = Math.max(P.z, -60);
    if (P.z > LEN - 3) P.z = LEN - 3;
    resolveProps();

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
        rr.animPhase = 0; rr.animT = 0;   // 先缩小收掉，再按新缺口重排、弹回
      }
    }

    // 摄像机（手持摄影机质感：跑动颠簸 + 轻微晃动 + 侧倾）
    var runK = Math.min(1, P.moving / Math.max(0.001, P_SPD));
    var bob = Math.sin(P.bobT) * (0.020 + 0.032 * runK);
    var sway = Math.sin(P.bobT * 0.92) * (0.010 + 0.022 * runK);
    var tt = G.t;
    var hx = Math.sin(tt * 3.1) * 0.006 + Math.sin(tt * 7.7) * 0.003;
    var hy = Math.sin(tt * 4.3 + 1.2) * 0.004 + Math.sin(tt * 9.1) * 0.002;
    var dip = G.dip * G.dip * 0.3;
    camera.position.set(P.x + hx + sway * 0.6, 1.62 + bob + hy - dip, P.z);
    var roll = Math.sin(P.bobT) * 0.018 * (0.3 + runK) + Math.sin(tt * 2.7) * 0.004;
    camera.rotation.set(P.pitch + G.dip * 0.1 + hy * 0.55, Math.PI + P.yaw + hx * 0.45, roll);
    if (dustGroup) {
      dustGroup.position.z = P.z + 4;
      dustGroup.position.y = Math.sin(G.t * 0.35) * 0.035;
      dustGroup.material.opacity = 0.30 + Math.sin(G.t * 1.6) * 0.05;
    }
  }

  function updateEnemies(dt) {
    // 观战时它们改去追同伴
    var tX = G.spec ? MP.peer.x : P.x;
    var tZ = G.spec ? MP.peer.z : P.z;
    // 客人：实体位置完全由主机下发，本地不跑 AI（保证两边看到的是同一批位置）
    if (MP.open && MP.role === 'guest') {
      if (MP.peerE) {
        for (var gi = 0; gi < entities.length && gi < MP.peerE.length; gi++) {
          var ge = entities[gi], gp = MP.peerE[gi];
          ge.x = gp[0]; ge.z = gp[1];
          ge.group.position.set(ge.x, Math.sin(G.t * 2.2 + ge.ph) * 0.03 + 0.02, ge.z);
          ge.yaw = Math.atan2(tX - ge.x, tZ - ge.z);
          ge.group.rotation.y = ge.yaw;
        }
      }
      return;
    }
    var caught = false;
    // 同伴位置是否还在线（主机独占 AI，所以「谁能被咬」由主机算）
    var peerLive = MP.open && MP.role === 'host' && !MP.peerDead && MP.peer.t && (Date.now() - MP.peer.t < 2600);
    for (var i = 0; i < entities.length; i++) {
      var e = entities[i];
      if (G.phase === 'chase') {
        // 每只自己挑最近的那个活人当目标：谁近咬谁，主机倒下后集体改追同伴
        var mx = tX, mz = tZ;
        if (peerLive) {
          var selfD = (e.x - P.x) * (e.x - P.x) + (e.z - P.z) * (e.z - P.z);
          var peerD = (e.x - MP.peer.x) * (e.x - MP.peer.x) + (e.z - MP.peer.z) * (e.z - MP.peer.z);
          if (G.spec || G.dead || peerD < selfD) { mx = MP.peer.x; mz = MP.peer.z; }
        }
        // 并排推进：整排一边慢慢横扫、一边压向目标，缝的位置会走，得跟着钻
        var rowC = clamp(1.1 * Math.sin(G.t * 0.9) + 0.22 * mx,
                         -(HALF_W - 3.7), HALF_W - 3.7);
        var tx = clamp(rowC + e.off, -(HALF_W - 0.62), HALF_W - 0.62);
        // 横向有速度上限（不能一帧跟到底）
        e.x += clamp(tx - e.x, -E_LAT * dt, E_LAT * dt);
        // 纵向始终全速压过来，不受横向偏差影响
        var ldz = mz - e.z;
        e.z += (ldz > 0 ? 1 : -1) * Math.min(Math.abs(ldz), E_SPD * dt);
        e.yaw = Math.atan2(mx - e.x, mz - e.z);
        e.group.rotation.y = e.yaw;
        if (!G.dead && !G.spec) {
          var dd = Math.sqrt((P.x - e.x) * (P.x - e.x) + (P.z - e.z) * (P.z - e.z));
          if (dd < CATCH) caught = true;
        }
      }
      // 轻微浮动
      e.group.position.set(e.x, Math.sin(G.t * 2.2 + e.ph) * 0.03 + 0.02, e.z);
      // 走路动作
      var wk = G.phase === 'chase' ? 1 : 0;
      var sw = Math.sin(G.t * 6.2 + e.ph);
      if (e.refs) {
        var pulse = 1 + Math.sin(G.t * 3.0 + e.ph) * 0.035;
        e.refs.face.scale.set(pulse, pulse, 1);
        e.refs.face.material.opacity = 0.78 + Math.sin(G.t * 7.0 + e.ph) * 0.08;
        if (e.refs.halo) e.refs.halo.scale.set(1 / pulse, 1 / pulse, 1);
      }
    }
    if (caught) playerCaught();

    // 主机判定同伴是否被抓 —— 主机是唯一的裁判，所以主机自己躺下观战时也必须继续判
    if (MP.open && MP.role === 'host' && !MP.peerDead && MP.peer.t && !MP.catchLock && G.phase === 'chase' && !MP.peerWin) {
      var nowT = Date.now();
      if (nowT - MP.peer.t < 2600) {
        for (var pi = 0; pi < entities.length; pi++) {
          var pe = entities[pi];
          var pdx = MP.peer.x - pe.x, pdz = MP.peer.z - pe.z;
          // 半径放宽到 1.35 m，抵掉一个网络来回的位移差
          if (pdx * pdx + pdz * pdz < 1.5 * 1.5) {
            mpSend({ t: 'caught' });
            MP.catchLock = true;
            break;
          }
        }
      }
    }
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

    // 观战条：显示同伴跑到哪了
    if (G.spec) {
      var pz = Math.max(0, Math.round(MP.peer.z || 0));
      $('specTxt').textContent = '观战中 · 同伴 ' + (MP.tagName || '同伴') + ' · 还剩 ' + Math.max(0, Math.round(LEN - pz)) + ' m';
    }

    if (G.phase === 'idle') {
      var cd = Math.max(0, Math.ceil(IDLE - G.t));
      $('stateCd').textContent = cd + 's';
      $('runSub').textContent = cd;
    } else {
      var txx = G.spec ? MP.peer.x : P.x, tzz = G.spec ? MP.peer.z : P.z;
      var best = 999;
      for (var i = 0; i < entities.length; i++) {
        var dx = entities[i].x - txx, dz = entities[i].z - tzz;
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d < best) best = d;
      }
      $('stateCd').textContent = best < 60 ? best.toFixed(1) + 'm' : '';
      $('danger').classList.toggle('on', best < 22);
    }
  }

  /* 调试钩子（只在 ?dbg=1 时挂上，正常玩家看不到） */
  try {
    if (/dbg=1/.test(location.search)) {
      window.__dbg = function () {
        var es = [];
        for (var i = 0; i < entities.length; i++) es.push([+entities[i].x.toFixed(2), +entities[i].z.toFixed(2)]);
        return { px: +P.x.toFixed(2), pz: +P.z.toFixed(2), phase: G.phase, dead: !!G.dead, spec: !!G.spec, ents: es };
      };
      window.__light = function () {
        return {
          col: SET.lightCol, pow: SET.lightPow, paper: !!ENT_TEX,
          lamp: lampLight ? lampLight.color.getHexString() : '-',
          amb: ambientLight ? ambientLight.color.getHexString() : '-',
          fog: (scene && scene.fog) ? scene.fog.color.getHexString() : '-',
          glow: LAMPS.glowMat ? LAMPS.glowMat.color.getHexString() : '-'
        };
      };
    }
  } catch (e) {}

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
        if (PERF.step === 1) {
          POST_OFF = true;                 // 第一步：砍掉整屏后期（最省钱）
          toast(MOBILE ? '手机有点吃力，已切到轻量渲染' : '帧率不足，已切到轻量渲染');
        } else {
          RS = 0.72;                       // 第二步：再降一点采样（桌面有效）
          if (BLUR.on && BLUR.mix > 0.3 && BLUR.amt > 0.2) BLUR.amt = Math.round(BLUR.amt * 7) / 10;
        }
        applySize();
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
      rowsNearUpdate(dt);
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
    if (fillLight) fillLight.position.set(P.x - Math.sin(P.yaw) * 2.6, 1.9, P.z - Math.cos(P.yaw) * 2.6);
    var nearF = Math.min(1, Math.max(0, P.z / LEN));
    var flick = (LAMPS.dipT > 0) ? (0.35 + Math.random() * 0.5) : 1;
    lampLight.intensity = ((6.4 + 1.3 * nearF) * flick - (LAMPS.dipT > 0 ? 1.6 : 0)) * TINT_POW;
    if (aheadLight) aheadLight.intensity = 3.6 * flick;
    BLOOM_K = (q.bloom || 0);
    var bTgt = (BLUR.on && G.running && !G.over && P.moving > 0.4) ? 1 : 0;
    BLUR.mix += (bTgt - BLUR.mix) * Math.min(1, dt * 7);
    updateMP(dt);
    renderFrame();
  }

  /* ================= 设置面板 ================= */
  function applySet() {
    q = pickQ();
    SENS = SET.sens; BRIGHT = SET.bright;
    BLUR.on = SET.blur !== false;
    BLOOM_K = q.bloom || 0;
    if (typeof SET.blurAmt === 'number') BLUR.amt = SET.blurAmt;
    if (renderer) {
      applySize();
      renderer.toneMappingExposure = 1.26 * BRIGHT;
    }
    if (camera) { camera.fov = SET.fov; camera.updateProjectionMatrix(); }
    if (scene && scene.fog && G.white <= 0.01) scene.fog.density = q.fog;
    applyLightSet();
  }

  function bindSettings() {
    var panel = $('settings'), mask = $('setMask');
    var segQ = $('segQ'), fov = $('sFov'), sens = $('sSens'), bri = $('sBri');
    var fovV = $('sFovV'), sensV = $('sSensV'), briV = $('sBriV');
    var segB = $('segBlur'), blurS = $('sBlur'), blurV = $('sBlurV');
    var segR = $('segRes');
    var lcol = $('sLightCol'), lcolV = $('sLightColV'), lpow = $('sLightPow'), lpowV = $('sLightPowV');
    var LV = { low: '低', mid: '中', high: '高', ultra: '极致' };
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
      if (lcol && lcolV) { lcol.value = SET.lightCol; lcolV.textContent = String(SET.lightCol).toUpperCase(); }
      if (lpow && lpowV) { lpow.value = Math.round(SET.lightPow * 100); lpowV.textContent = Math.round(SET.lightPow * 100) + '%'; }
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
      SET.quality = v; saveSet(); applySet();
      buildWorld();          // 细节层随画质重建（管道/格栅/导视牌等）
      sync();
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
      if (renderer) renderer.toneMappingExposure = 1.26 * BRIGHT;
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
    if (lcol) lcol.addEventListener('input', function () {
      SET.lightCol = lcol.value; saveSet(); applyLightSet();
      if (lcolV) lcolV.textContent = String(SET.lightCol).toUpperCase();
    });
    if (lpow) lpow.addEventListener('input', function () {
      SET.lightPow = Math.min(2, Math.max(0.3, parseInt(lpow.value, 10) / 100));
      saveSet(); applyLightSet();
      if (lpowV) lpowV.textContent = Math.round(SET.lightPow * 100) + '%';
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

  /* ================= 横屏 / 手动翻转 ================= */
  // ROT：浏览器不肯横屏（系统锁了自动旋转、WebView 不跟着转）时，把整页转 90° 直接当横屏玩
  var ROT = false, ROTDIR = 1;   // ROTDIR 1 = 顺转 90°，-1 = 逆转 90°
  function isPortrait() { return window.innerHeight > window.innerWidth; }
  function LW() { return ROT ? Math.max(2, Math.round(window.innerHeight)) : Math.max(2, Math.round(window.innerWidth)); }
  function LH() { return ROT ? Math.max(2, Math.round(window.innerWidth)) : Math.max(2, Math.round(window.innerHeight)); }
  // 屏幕坐标 → 页面内（已旋转）坐标，触控全靠这两个换算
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
    // 转起来以后，触控残留要清掉，否则摇杆会卡在旧坐标
    mvF = 0; mvR = 0;
    if (typeof joy !== 'undefined' && joy) joy.id = null;
    if (typeof look !== 'undefined' && look) look.id = null;
    var jy = $('joy'); if (jy) { jy.classList.remove('on'); }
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
  // 手机屏幕只有 400~900 CSS 像素宽，缓冲给太大只是给弱 GPU 加负担
  var RES_CAP_M = { low: 760, mid: 940, high: 1150 };
  function resCap() {
    if (isTouch) return Math.min(RES_CAP_M[SET.res] || RES_CAP_M.high, MAX_BUF);
    return RES_CAP[SET.res] || RES_CAP.high;
  }
  function bufRatio() {
    var w = Math.max(2, Math.round(window.innerWidth)), h = Math.max(2, Math.round(window.innerHeight));
    var r = Math.min(q.pr * RS, window.devicePixelRatio || 1);
    var cap = resCap();
    if (w * r > cap) r = cap / w;
    if (h * r > cap) r = Math.min(r, cap / h);
    // 关键：绘制缓冲绝不小于 CSS 尺寸。小于 1 时某些环境（安卓 WebView / 内置浏览器）
    // 会把 WebGL 画面按缓冲尺寸 1:1 贴在左下角，表现为「画面只占一部分、右边全黑」
    return Math.max(1, Math.min(r, 2));
  }
  function applySize() {
    if (!renderer) return;
    // 用逻辑尺寸（手动横屏时宽高互换），不用窗口原始宽高
    var w = LW();
    var h = LH();
    renderer.setPixelRatio(bufRatio());
    renderer.setSize(w, h, false);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
    renderer.setViewport(0, 0, w, h);
    renderer.setScissorTest(false);
    setupPostSize();
    var gi = gfxInfo;
    if (gi) gi.textContent = '渲染 ' + Math.round(w * renderer.getPixelRatio()) + '×' + Math.round(h * renderer.getPixelRatio()) + ' · 采样 ' + renderer.getPixelRatio().toFixed(2) + ' · 屏幕 ' + w + '×' + h;
  }

  function onResize() {
    if (!renderer) return;
    // 手动横屏时窗口可能因地址栏收放而变，先把舞台尺寸与旋转重新算一遍
    if (ROT) {
      if (!isPortrait()) { ROT = false; }      // 手机真转过来了，自动退出手动横屏
      applyStageSize();
      var b = $('btnRot');
      if (b) { b.classList.toggle('on', ROT); b.textContent = ROT ? '⟲' : '⟳'; }
    }
    applySize();
    checkRotate();
  }

  /* ================= 多人联机（WebRTC · 双人房 · 手动交换房码） ================= */
  var MP = {
    role: '', pc: null, dc: null, open: false,
    peer: { x: 0, z: 0, yaw: 0, mv: 0, t: 0 },
    peerE: null, av: null, sendT: 0, peerPh: 'idle', catchLock: false, peerDead: false, peerWin: false,
    myName: '无名氏', peerName: '', tagName: ''
  };
  var MP_CFG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.miwifi.com:3478' },
      { urls: 'stun:stun.qq.com:3478' }
    ]
  };

  function mpStat(t) {
    var e = $('mpStat');
    if (e) e.textContent = t;
  }
  // 调试口（URL 带 dbg=1 时把联机状态写进隐藏节点，方便自检；正常玩不受影响）
  var MPDBG = null;
  try {
    if (/dbg=1/.test(location.search)) {
      MPDBG = document.createElement('span');
      MPDBG.id = 'mpDbg';
      MPDBG.style.cssText = 'position:fixed;left:-9999px;top:0;font-size:1px';
      document.body.appendChild(MPDBG);
    }
  } catch (e) {}
  function mpDbgWrite(mx, mz) {
    if (!MPDBG) return;
    MPDBG.textContent = JSON.stringify({
      o: MP.open ? 1 : 0, r: MP.role, t: MP.peer.t,
      px: MP.peer.x, pz: MP.peer.z, en: MP.peerE ? MP.peerE.length : 0,
      mx: mx, mz: mz, ph: G.phase, run: G.running ? 1 : 0, now: Date.now(),
      ec: entities.length, sk: MP.sentK || 0
    });
  }
  function mpCode(s) { return btoa(unescape(encodeURIComponent(JSON.stringify(s)))); }
  function mpParseCode(s) {
    try {
      var raw = String(s || '').replace(/\s+/g, '');
      return JSON.parse(decodeURIComponent(escape(atob(raw))));
    } catch (e) { return null; }
  }
  function mpSend(o) {
    if (MP.dc && MP.open) { try { MP.dc.send(JSON.stringify(o)); } catch (e) {} }
  }

  function mpHangup() {
    try { if (MP.dc) MP.dc.close(); } catch (e) {}
    try { if (MP.pc) MP.pc.close(); } catch (e) {}
    mqStop();
    MQ.onMsg = null;
    MP.dc = null; MP.pc = null; MP.open = false;
    MP.peer.t = 0; MP.peerE = null; MP.catchLock = false; MP.peerDead = false; MP.peerWin = false;
    G.spec = false; G.dead = false;
    if ($('specBar')) $('specBar').classList.remove('on');
    if (MP.av) MP.av.g.visible = false;
    syncEntRow();
  }

  function mpNewPC() {
    if (typeof RTCPeerConnection === 'undefined') { mpStat('这个浏览器不支持联机'); return null; }
    var pc = new RTCPeerConnection(MP_CFG);
    MP.pc = pc;
    pc.onconnectionstatechange = function () {
      var st = pc.connectionState;
      if (st === 'connected') mpStat('已连接 · 等主机点「开跑」');
      else if (st === 'failed' || st === 'disconnected' || st === 'closed') { MP.open = false; mpStat('连接断开（可以重新来一次）'); }
    };
    return pc;
  }

  function mpWire(dc) {
    MP.dc = dc;
    dc.onopen = function () {
      MP.open = true;
      mpStat('已连接 · 报名字…');
      syncEntRow();
      mpSend({ t: 'n', name: MP.myName });
      if (MP.role === 'host') {
        mpSend({ t: 'w', len: LEN, ent: SET.ent, seed: WORLD_SEED });
        if (G.running) mpSend({ t: 'go', len: LEN, ent: SET.ent, seed: WORLD_SEED });
      }
    };
    dc.onclose = function () { MP.open = false; mpStat('连接已断开'); if (MP.av) MP.av.g.visible = false; };
    dc.onmessage = function (ev) { mpOnMsg(ev.data); };
  }

  function mpOnMsg(raw) {
    var m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'n') {
      MP.peerName = String(m.name || '').slice(0, 8) || '匿名';
      mpSetTag(MP.peerName);
      mpStat('已连接 · 同伴：' + MP.peerName);
    } else if (m.t === 'w') {
      if (typeof m.len === 'number') setLen(m.len);
      if (typeof m.ent === 'number') { SET.ent = clamp(Math.round(m.ent), 0, ENT_MAX); saveSet(); }
      if (typeof m.seed === 'number') MP.seed = m.seed | 0;
    } else if (m.t === 'go') {
      if (typeof m.len === 'number') setLen(m.len);
      if (typeof m.ent === 'number') { SET.ent = clamp(Math.round(m.ent), 0, ENT_MAX); saveSet(); }
      startGame(typeof m.seed === 'number' ? m.seed : WORLD_SEED);
      mpStat('主机已开跑 · 跟上');
    } else if (m.t === 's') {
      if (m.a) {
        MP.peer.x = m.a[0]; MP.peer.z = m.a[1]; MP.peer.yaw = m.a[2]; MP.peer.mv = m.a[3];
        MP.peer.t = Date.now();
      }
      if (m.e) MP.peerE = m.e;
      if (m.ph) MP.peerPh = m.ph;
      MP.catchLock = false;
      mpDbgWrite(P.x, P.z);
    } else if (m.t === 'caught') {
      if (MP.role === 'guest' && G.running && !G.over) playerCaught();
    } else if (m.t === 'dead') {
      MP.peerDead = true;
      if (MP.av) MP.av.g.visible = false;
      if (G.spec) {
        endSpectate('同 伴 也 被 拖 走 了', '你们两个都没跑出去 · 这条走廊又长又直，笑魇从不减速。');
      } else {
        toast('☠ 同伴 ' + (MP.tagName || '同伴') + ' 被拖走了 —— 只剩你一个，快跑');
      }
    } else if (m.t === 'win') {
      MP.peerWin = true;
      if (G.spec) endSpectate('同 伴 跑 出 去 了', '他活着跑进白光里了 —— 你被留在走廊里。');
      else if (G.running && !G.over) toast('同伴跑出去了，你还在里面');
    } else if (m.t === 'wantgo') {
      if (MP.role === 'host' && !G.running) startGame();
    } else if (m.t === 'home') {
      if (MP.role === 'guest') mpStat('主机回主页了');
    }
  }

  /* --- 主机：生成邀请码 --- */
  function mpCreateRoom() {
    $('mp').setAttribute('data-clk', '1');
    mpHangup();
    MP.role = 'host';
    var pc = mpNewPC();
    if (!pc) return;
    mpWire(pc.createDataChannel('game', { ordered: true }));
    var done = false;
    function publish() {
      if (done) return; done = true;
      $('mp').setAttribute('data-pub', '1');
      var d = pc.localDescription;
      if (!d) { mpStat('生成失败，再点一次'); return; }
      $('mpOffer').value = mpCode({ s: d.sdp, t: d.type });
      mpStat('邀请码已生成 · 复制发给朋友');
      $('mp').setAttribute('data-stat', document.getElementById('mpStat').textContent);
    }
    pc.onicecandidate = function (e) { if (!e.candidate) publish(); };
    pc.createOffer().then(function (o) { return pc.setLocalDescription(o); });
    setTimeout(publish, 2200);
  }

  /* --- 客机：用邀请码生成回执 --- */
  function mpJoinFromHost() {
    var d = mpParseCode($('mpIn1').value);
    if (!d || !d.s || d.t !== 'offer') { mpStat('邀请码不对，再检查一下'); return; }
    mpHangup();
    MP.role = 'guest';
    var pc = mpNewPC();
    if (!pc) return;
    pc.ondatachannel = function (e) { mpWire(e.channel); };
    var done = false;
    function publish() {
      if (done) return; done = true;
      var ld = pc.localDescription;
      if (!ld) { mpStat('生成失败，再点一次'); return; }
      $('mpAnswerOut').value = mpCode({ s: ld.sdp, t: ld.type });
      mpStat('回执码已生成 · 发回给主机');
    }
    pc.onicecandidate = function (e) { if (!e.candidate) publish(); };
    pc.setRemoteDescription({ type: 'offer', sdp: d.s })
      .then(function () { return pc.createAnswer(); })
      .then(function (a) { return pc.setLocalDescription(a); })
      .catch(function () { mpStat('邀请码格式不对'); });
    setTimeout(publish, 2200);
  }

  /* --- 主机：填入回执码完成连接 --- */
  function mpConnectAnswer() {
    var d = mpParseCode($('mpIn2').value);
    if (!d || !d.s || !MP.pc || MP.role !== 'host') { mpStat('先创建房间，再填回执码'); return; }
    MP.pc.setRemoteDescription({ type: 'answer', sdp: d.s }).then(function () {
      mpStat('正在连接…（几秒内会显示已连接）');
    }).catch(function () { mpStat('回执码不对'); });
  }

  /* --- 房间码联机：用公共 MQTT 中转（broker.emqx.io）当信令，玩家只互发一个 4 位房间码 --- */
  var MP2 = { code: '', lastOffer: null, tries: 0, tmr: null };
  var MQ = { ws: null, cid: '', pid: 0, ping: null, onMsg: null, ck: false, q: [] };
  try { window.__mq = MQ; } catch (e) {}

  function mpGenCode() {
    var A = 'ACDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 4; i++) s += A.charAt((Math.random() * A.length) | 0);
    return s;
  }
  function mpRoomTopics(code) {
    var c = String(code || '').toUpperCase();
    return { toHost: 'xmas4b/' + c + '/g2h', toGuest: 'xmas4b/' + c + '/h2g' };
  }

  /* --- 极简 MQTT 3.1.1：CONNECT / SUBSCRIBE / PUBLISH(QoS0) / PING --- */
  function mqEnc(txt) { return new TextEncoder().encode(txt); }
  function mqPacket(byte1, body) {
    var n = body.length, len = [];
    do { var d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 0x80; len.push(d); } while (n > 0);
    var out = new Uint8Array(1 + len.length + body.length);
    out[0] = byte1;
    for (var i = 0; i < len.length; i++) out[1 + i] = len[i];
    out.set(body, 1 + len.length);
    return out;
  }
  function mqConnectPkt(clientId) {
    var cid = mqEnc(clientId);
    var body = new Uint8Array(2 + 4 + 1 + 1 + 2 + 2 + cid.length), p = 0;
    body[p++] = 0; body[p++] = 4;
    body[p++] = 0x4D; body[p++] = 0x51; body[p++] = 0x54; body[p++] = 0x54;
    body[p++] = 4;
    body[p++] = 2;
    body[p++] = 0; body[p++] = 60;
    body[p++] = 0; body[p++] = cid.length;
    body.set(cid, p);
    return mqPacket(0x10, body);
  }
  function mqSubPkt(id, topic) {
    var t = mqEnc(topic);
    var body = new Uint8Array(2 + 2 + t.length + 1);
    body[0] = 0; body[1] = id;
    body[2] = 0; body[3] = t.length;
    body.set(t, 4);
    body[4 + t.length] = 0;
    return mqPacket(0x82, body);
  }
  function mqPubPkt(topic, payload) {
    var t = mqEnc(topic), p = mqEnc(payload);
    var body = new Uint8Array(2 + t.length + p.length);
    body[0] = 0; body[1] = t.length;
    body.set(t, 2);
    body.set(p, 2 + t.length);
    return mqPacket(0x30, body);
  }
  function mqParse(ev) {
    var d = ev.data;
    if (typeof d === 'string' || !d) return;
    var buf = new Uint8Array(d), i = 0, dec = new TextDecoder();
    while (i < buf.length) {
      var b1 = buf[i++], mult = 1, len = 0, x;
      do { x = buf[i++]; len += (x & 127) * mult; mult *= 128; } while (x & 128);
      var end = i + len, type = b1 >> 4;
      if (type === 2) {                                  // CONNACK 到了：清掉换站定时器，再发订阅
        MQ.ck = true;
        if (MP2.tmr) { clearTimeout(MP2.tmr); MP2.tmr = null; }
        mqFlush();
        var cb = MQ.onReady; MQ.onReady = null;
        if (cb) { try { cb(); } catch (e) {} }
      }
      if (type === 3 && len > 0) {                      // PUBLISH(QoS0)
        var tl = (buf[i] << 8) | buf[i + 1];
        var topic = dec.decode(buf.subarray(i + 2, i + 2 + tl));
        var payload = dec.decode(buf.subarray(i + 2 + tl, end));
        if (MQ.onMsg) { try { MQ.onMsg(topic, payload); } catch (e) {} }
      }
      i = end;
    }
  }
  function mqStop() {
    if (MQ.ping) { clearInterval(MQ.ping); MQ.ping = null; }
    if (MP2.tmr) { clearTimeout(MP2.tmr); MP2.tmr = null; }
    var w = MQ.ws;
    MQ.ws = null; MQ.ck = false; MQ.q = [];
    MQ.onReady = null; MQ.onFail = null; MQ.dead = false;
    if (w) { try { w.onmessage = null; w.close(); } catch (e) {} }
  }

  function mqRaw(bytes) {
    if (!MQ.ws || MQ.ws.readyState !== 1) { MQ.q.push(bytes); return; }
    if (MQ.ck) { try { MQ.ws.send(bytes); } catch (e) {} } else MQ.q.push(bytes);
  }
  function mqFlush() {
    if (!MQ.ck || !MQ.ws || MQ.ws.readyState !== 1) return;
    while (MQ.q.length) { try { MQ.ws.send(MQ.q.shift()); } catch (e) { break; } }
  }
  function mqSub(topic) { mqRaw(mqSubPkt(++MQ.pid, topic)); }
  function mqPub(topic, obj) { mqRaw(mqPubPkt(topic, JSON.stringify(obj))); }

  var MQ_ENDS = [
    ['wss://broker.emqx.io:8084/mqtt', 'mqtt'],
    ['ws://broker.emqx.io:8083/mqtt', 'mqtt'],
    ['wss://test.mosquitto.org:8081/mqtt', 'mqtt'],
    ['wss://broker.hivemq.com:8884/mqtt', 'mqtt']
  ];

  function mqStart(onReady, onFail) {
    mqStop();
    MQ.onReady = onReady; MQ.onFail = onFail; MQ.try = 0; MQ.round = 0; MQ.dead = false;
    mqTry();
  }

  function mqTry() {
    if (MQ.dead) return;
    var ep = MQ_ENDS[MQ.try];
    if (!ep) {
      // 整条链都失败：隔 1.2 s 再来一轮（公共中转偶尔限流，重连基本就好了）
      if (MQ.round < 1) { MQ.round++; MQ.try = 0; setTimeout(mqTry, 1200); return; }
      MQ.dead = true;
      if (MQ.onFail) MQ.onFail();
      return;
    }
    var ws, opened = false;
    try { ws = new WebSocket(ep[0], ep[1]); } catch (e) { MQ.try++; mqTry(); return; }
    ws.binaryType = 'arraybuffer';
    MQ.ws = ws;
    ws.onopen = function () {
      opened = true;
      MQ.ck = false; MQ.q = [];
      MQ.cid = 'x4' + Math.random().toString(36).slice(2, 10);
      try { ws.send(mqConnectPkt(MQ.cid)); } catch (e) {}
      if (MQ.ping) clearInterval(MQ.ping);
      MQ.ping = setInterval(function () {
        if (ws.readyState === 1) { try { ws.send(mqPacket(0xC0, new Uint8Array(0))); } catch (e) {} }
      }, 45000);
    };
    ws.onmessage = mqParse;
    ws.onerror = function () {};
    ws.onclose = function () {
      if (MQ.ws !== ws) return;
      MQ.ck = false;
      if (!opened) { MQ.ws = null; MQ.try++; mqTry(); return; }
      if (MP.role && !MP.open && !MQ.dead) mpStat('信令中转断了 · 再点一次「生成房间码」');
    };
    // 2.6 s 内没收到 CONNACK 就换下一个中转
    MP2.tmr = setTimeout(function () {
      if (MQ.dead || MQ.ck) return;
      if (MQ.ws === ws) { MQ.ws = null; try { ws.onmessage = null; ws.close(); } catch (e) {} }
      MQ.try++;
      mqTry();
    }, 2600);
  }

  // 客人不设置实体数量：一律听主机的（实体设置在走廊长度那一屏）
  function syncEntRow() {
    var box = $('entBox'), hint = $('entHint');
    var guest = MP.open && MP.role === 'guest';
    if (box) box.style.display = guest ? 'none' : '';
    if (hint) hint.style.display = guest ? '' : 'none';
  }

  // 与 dc.onopen 完全同一套动作
  function mpConnOpen() {
    if (MP.open) return;
    MP.open = true;
    mpStat('已连接 · 报名字…');
    syncEntRow();
    mpSend({ t: 'n', name: MP.myName });
    if (MP.role === 'host') {
      mpSend({ t: 'w', len: LEN, ent: SET.ent, seed: WORLD_SEED });
      if (G.running) mpSend({ t: 'go', len: LEN, ent: SET.ent, seed: WORLD_SEED });
    }
  }

  // 等 ICE 收集完（最多 2.6 s）再发描述，避免只有半套候选
  function mpAfterIce(pc, cb) {
    var sent = false;
    function go() {
      if (sent) return;
      sent = true;
      var d = pc.localDescription;
      if (d) cb(d);
    }
    pc.onicecandidate = function (e) { if (!e.candidate) go(); };
    setTimeout(go, 2600);
  }

  function mpHostRoom() {
    mpHangup();
    MP.role = 'host';
    var code = mpGenCode();
    MP2.code = code;
    MP2.lastOffer = null;
    $('mpCode').value = '';
    mpStat('正在连接信令中转…');
    var tp = mpRoomTopics(code);
    MQ.onMsg = function (topic, payload) {
      if (topic !== tp.toHost) return;
      var m; try { m = JSON.parse(payload); } catch (e) { return; }
      if (!m || m.t !== 'offer' || MP.open) return;
      mpHostAnswer(m.sdp, tp);
    };
    mqStart(function () {
      mqSub(tp.toHost);
      $('mpCode').value = code;
      mpStat('房间码 ' + code + ' · 等朋友输入');
    }, function () {
      mpStat('信令中转连不上 · 展开下面用手动码');
    });
  }

  function mpHostAnswer(sdp, tp) {
    var pc = mpNewPC();
    if (!pc) return;
    pc.ondatachannel = function (e) { mpWire(e.channel); };
    pc.setRemoteDescription({ type: 'offer', sdp: sdp })
      .then(function () { return pc.createAnswer(); })
      .then(function (a) { return pc.setLocalDescription(a); })
      .then(function () {
        mpAfterIce(pc, function (d) {
          mqPub(tp.toGuest, { t: 'answer', sdp: d.sdp });
          mpStat('正在连接…');
        });
      })
      .catch(function () { mpStat('握手失败 · 再点一次「生成房间码」'); });
  }

  function mpJoinRoom() {
    var code = (($('mpJoinCode').value) || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (code.length !== 4) { mpStat('房间码是 4 位，检查一下'); return; }
    mpHangup();
    MP.role = 'guest';
    mpStat('正在连接信令中转…');
    var tp = mpRoomTopics(code);
    MQ.onMsg = function (topic, payload) {
      if (topic !== tp.toGuest) return;
      var m; try { m = JSON.parse(payload); } catch (e) { return; }
      if (!m || m.t !== 'answer' || !MP.pc || MP.open) return;
      MP.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp })
        .then(function () { mpStat('正在连接 ' + code + '…'); })
        .catch(function () { mpStat('应答解析失败 · 再试一次加入'); });
    };
    mqStart(function () {
      mqSub(tp.toGuest);
      var pc = mpNewPC();
      if (!pc) return;
      mpWire(pc.createDataChannel('game', { ordered: true }));
      pc.createOffer()
        .then(function (o) { return pc.setLocalDescription(o); })
        .then(function () {
          mpAfterIce(pc, function (d) {
            MP2.lastOffer = d.sdp;
            mqPub(tp.toHost, { t: 'offer', sdp: d.sdp });
            mpStat('已呼叫房间 ' + code + ' · 等主机应答…');
          });
        })
        .catch(function () { mpStat('生成握手信息失败 · 再点一次加入'); });
      // 主机可能刚好还没订阅上，隔一会儿重发一次呼叫（最多 4 次）
      MP2.tries = 0;
      var iv = setInterval(function () {
        if (MP.open || MP2.tries++ > 4) { clearInterval(iv); return; }
        if (MP2.lastOffer) mqPub(tp.toHost, { t: 'offer', sdp: MP2.lastOffer });
      }, 2600);
      setTimeout(function () {
        if (!MP.open) mpStat('还没连上：房间码对吗？主机还在房间里吗？');
      }, 14000);
    }, function () {
      mpStat('信令中转连不上 · 展开下面用手动码');
    });
  }

  /* --- 同伴的 3D 身形（同一套模型，你看到的是同伴，同伴看到的是你） --- */
  function nameTagTex(name) {
    var cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    var ctx = cv.getContext('2d');
    var txt = (name || '').slice(0, 8) || '匿名';
    ctx.clearRect(0, 0, 512, 128);
    var w = 500, h = 104;
    ctx.fillStyle = 'rgba(16,3,3,0.88)';
    ctx.beginPath();
    var r = 26;
    ctx.moveTo((512 - w) / 2 + r, 12);
    ctx.lineTo((512 + w) / 2 - r, 12);
    ctx.quadraticCurveTo((512 + w) / 2, 12, (512 + w) / 2, 12 + r);
    ctx.lineTo((512 + w) / 2, 12 + h - r);
    ctx.quadraticCurveTo((512 + w) / 2, 12 + h, (512 + w) / 2 - r, 12 + h);
    ctx.lineTo((512 - w) / 2 + r, 12 + h);
    ctx.quadraticCurveTo((512 - w) / 2, 12 + h, (512 - w) / 2, 12 + h - r);
    ctx.lineTo((512 - w) / 2, 12 + r);
    ctx.quadraticCurveTo((512 - w) / 2, 12, (512 - w) / 2 + r, 12);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,110,70,0.95)';
    ctx.stroke();
    ctx.font = 'bold 58px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe6dc';
    ctx.fillText(txt, 256, 66);
    var tex = new THREE.CanvasTexture(cv);
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function buildPlayerModel() {
    var g = new THREE.Group();
    var gown = new THREE.MeshStandardMaterial({ color: 0xe3e7e4, roughness: 0.86, metalness: 0.03, emissive: 0x35110c, emissiveIntensity: 0.55 });
    var gown2 = new THREE.MeshStandardMaterial({ color: 0xcdd4d2, roughness: 0.9, metalness: 0.03, emissive: 0x2a0c08, emissiveIntensity: 0.5 });
    var skin = new THREE.MeshStandardMaterial({ color: 0xd9b7a6, roughness: 0.72, metalness: 0.05, emissive: 0x5c1d12, emissiveIntensity: 0.7 });
    var hair = new THREE.MeshStandardMaterial({ color: 0x1b0f0d, roughness: 0.62, metalness: 0.1, emissive: 0x2c0a06, emissiveIntensity: 0.4 });
    var pants = new THREE.MeshStandardMaterial({ color: 0x8d9498, roughness: 0.88, metalness: 0.04, emissive: 0x1e0a07, emissiveIntensity: 0.45 });

    // 病号服身体
    var torso = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.30, 0.74, 18), gown);
    torso.position.y = 1.24;
    g.add(torso);
    var skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.33, 0.26, 18), gown2);
    skirt.position.y = 0.84;
    g.add(skirt);
    // 领口
    var collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.024, 6, 16), gown2);
    collar.position.y = 1.585;
    collar.rotation.x = Math.PI / 2;
    g.add(collar);
    // 头 + 发 + 眼
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.168, 22, 18), skin);
    head.position.y = 1.73;
    head.scale.set(0.94, 1, 0.98);
    g.add(head);
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.172, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), hair);
    cap.position.y = 1.755;
    g.add(cap);
    var eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff2e8, toneMapped: false });
    for (var ey = -1; ey <= 1; ey += 2) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.029, 10, 8), eyeMat);
      eye.position.set(ey * 0.062, 1.725, 0.146);
      g.add(eye);
    }
    // 手臂
    var armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.255, 1.52, 0);
    armR.position.set(0.255, 1.52, 0);
    [armL, armR].forEach(function (a, k) {
      var up = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.34, 12), gown);
      up.position.y = -0.17;
      a.add(up);
      var low = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.32, 12), skin);
      low.position.y = -0.5;
      a.add(low);
      var hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), skin);
      hand.position.y = -0.68;
      a.add(hand);
      a.rotation.z = k ? -0.1 : 0.1;
      g.add(a);
    });
    // 腿
    var legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.11, 0.7, 0);
    legR.position.set(0.11, 0.7, 0);
    [legL, legR].forEach(function (l, k) {
      var th = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.078, 0.42, 12), pants);
      th.position.y = -0.21;
      var sh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.36, 12), pants);
      sh.position.y = -0.58;
      l.add(sh);
      l.add(th);
      var foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.24), hair);
      foot.position.set(0, -0.775, 0.05);
      l.add(foot);
      g.add(l);
    });
    // 微弱随身光
    var glow = new THREE.PointLight(0xff6a3c, 1.35, 8.5, 2);
    glow.position.set(0, 1.3, 0);
    g.add(glow);
    // 头顶名牌
    var tag = new THREE.Sprite(new THREE.SpriteMaterial({
      map: nameTagTex('同伴'), transparent: true, depthWrite: false, opacity: 0.95
    }));
    tag.scale.set(1.04, 0.26, 1);
    tag.position.set(0, 2.16, 0);
    g.add(tag);
    g.visible = false;
    return { g: g, legL: legL, legR: legR, armL: armL, armR: armR, tag: tag };
  }

  function mpAvatar() {
    if (MP.av) return MP.av.g;
    MP.av = buildPlayerModel();
    scene.add(MP.av.g);
    if (MP.tagName) mpSetTag(MP.tagName);
    return MP.av.g;
  }

  function mpSetTag(name) {
    MP.tagName = name;
    if (!MP.av) return;
    var old = MP.av.tag.material.map;
    MP.av.tag.material.map = nameTagTex(name);
    MP.av.tag.material.needsUpdate = true;
    if (old && old.dispose) old.dispose();
  }

  function updateMP(dt) {
    if (!MP.open) return;
    // 观战看护：同伴太久没消息（掉线/被抓后不再上报）就把观战收尾
    if (G.spec) {
      if (MP.peer.t && Date.now() - MP.peer.t < 2600 && !MP.peerDead) SPEC.miss = 0;
      else {
        SPEC.miss += dt;
        if (SPEC.miss > 3.2) endSpectate('同 伴 掉 线 了', '连接断了，观战结束 · 可以回主页再连一次');
      }
    } else SPEC.miss = 0;
    // 同伴身形
    if (G.running && !G.over && !MP.peerDead && MP.peer.t && Date.now() - MP.peer.t < 2600) {
      var av = mpAvatar();
      av.visible = true;
      var k = Math.min(1, dt * 14);
      av.position.x += (MP.peer.x - av.position.x) * k;
      av.position.z += (MP.peer.z - av.position.z) * k;
      av.rotation.y = MP.peer.yaw;
      av.position.y = Math.sin(G.t * 2.2) * 0.02 * (MP.peer.mv || 0);
      // 走路摆腿
      var wk = clamp(MP.peer.mv || 0, 0, 1);
      var sw = Math.sin(G.t * 9.0) * 0.42 * wk;
      if (MP.av.legL) { MP.av.legL.rotation.x = sw; MP.av.legR.rotation.x = -sw; }
      if (MP.av.armL) { MP.av.armL.rotation.x = -sw * 0.7; MP.av.armR.rotation.x = sw * 0.7; }
    } else if (MP.av) {
      MP.av.g.visible = false;
    }
  }

  // 状态同步用定时器而不是渲染帧：后台标签、掉帧都不会断流
  function mpTick() {
    if (!MP.open) return;
    var me = [+P.x.toFixed(2), +P.z.toFixed(2), +P.yaw.toFixed(3), +(P.moving || 0).toFixed(2)];
    mpDbgWrite(me[0], me[1]);
    if (MP.role === 'host') {
      var es = [];
      for (var i = 0; i < entities.length; i++) es.push([+entities[i].x.toFixed(2), +entities[i].z.toFixed(2)]);
      MP.sentK = es.length;
      mpSend({ t: 's', a: me, e: es, ph: G.phase });
    } else {
      mpSend({ t: 's', a: me, ph: G.phase });
    }
  }

  function bindMP() {
    if (!$('btnMP')) return;
    var mask = $('mpMask'), panel = $('mp');
    function open() { mask.classList.add('show'); panel.classList.add('show'); }
    function close() { mask.classList.remove('show'); panel.classList.remove('show'); }
    $('btnMP').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(); });
    $('mpClose').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); close(); });
    mask.addEventListener('click', close);
    $('mpCreate').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mpCreateRoom(); });
    $('mpAnswer').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mpJoinFromHost(); });
    $('mpConnect').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mpConnectAnswer(); });
    // 点一下全选，方便复制
    ['mpOffer', 'mpAnswerOut'].forEach(function (id) {
      var el = $(id);
      el.addEventListener('focus', function () { try { el.select(); } catch (e) {} });
      el.addEventListener('click', function () { try { el.select(); } catch (e) {} });
    });
    // 一键复制（跨设备联机时把码发到微信/QQ，不用手打）
    function copyFrom(srcId, btn, label) {
      var src = $(srcId);
      var txt = src ? (src.value || '') : '';
      if (!txt) { btn.textContent = '还没有码'; setTimeout(function () { btn.textContent = label; }, 1400); return; }
      var done = function () {
        btn.textContent = '已复制 ✓';
        setTimeout(function () { btn.textContent = label; }, 1400);
      };
      var fallback = function () {
        try { src.focus(); src.select(); document.execCommand('copy'); done(); }
        catch (e) { btn.textContent = '长按输入框选复制'; setTimeout(function () { btn.textContent = label; }, 1800); }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done, fallback);
      } else fallback();
    }
    if ($('mpCopy1')) $('mpCopy1').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); copyFrom('mpOffer', this, '复制邀请码'); });
    if ($('mpCopy2')) $('mpCopy2').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); copyFrom('mpAnswerOut', this, '复制回执码'); });
    if ($('mpCopyCode')) $('mpCopyCode').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); copyFrom('mpCode', this, '复制房间码'); });

    // 主机 / 加入 两个界面分开
    var tabs = $('mpTabs');
    function showView(v) {
      $('mpHostView').style.display = v === 'host' ? '' : 'none';
      $('mpJoinView').style.display = v === 'join' ? '' : 'none';
      var bs = tabs.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('sel', bs[i].getAttribute('data-v') === v);
    }
    if (tabs) tabs.addEventListener('click', function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute('data-v');
      if (!v) return;
      e.preventDefault(); e.stopPropagation();
      showView(v);
    });
    if ($('mpMake')) $('mpMake').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mpHostRoom(); });
    if ($('mpJoin')) $('mpJoin').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mpJoinRoom(); });
    if ($('mpJoinCode')) $('mpJoinCode').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); mpJoinRoom(); }
    });
    mpStat('未连接 · 主机先点「生成房间码」');
    // 名字：存在本地，连上后两边互相同步，同伴头顶会显示
    var nameEl = $('mpName');
    try {
      var savedName = localStorage.getItem('xmas3d.mpname');
      if (savedName) MP.myName = savedName.slice(0, 8);
    } catch (e) {}
    if (nameEl) {
      nameEl.value = MP.myName === '无名氏' ? '' : MP.myName;
      nameEl.addEventListener('input', function () {
        MP.myName = (nameEl.value.trim().slice(0, 8) || '无名氏');
        try { localStorage.setItem('xmas3d.mpname', MP.myName); } catch (e) {}
        mpSend({ t: 'n', name: MP.myName });
      });
    }
    setInterval(mpTick, 60);
  }

  /* ================= 启动 ================= */
  function boot() {
    initThree();
    bindInput();
    bindSettings();
    bindHome();
    bindLen();
    bindEntityUI();
    bindMP();
    bindRotButtons();
    applyStageSize();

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
    if (window.ResizeObserver) { try { new ResizeObserver(function () { applySize(); }).observe(c); } catch (e) {} }
    window.addEventListener('orientationchange', function () {
      setTimeout(onResize, 120);
      setTimeout(onResize, 320);
      setTimeout(onResize, 760);
    });

    camera.position.set(0, 1.62, -4);
    camera.rotation.set(0, Math.PI, 0);
    if (/face=1/.test(location.search)) probeFace();
    else if (/face=2/.test(location.search)) probeAvatar(0);
    else if (/face=3/.test(location.search)) probeAvatar(Math.PI);
    loop();
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();












