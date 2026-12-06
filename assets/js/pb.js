/* ==========================================================================
   PypeGames – pb.js
   World 2 (Neon Void): logo glitch, CRT power-on and the playable mini
   arcade game "Polybomber: Pocket Edition" (canvas 2D).

   Game in one breath: the white ship slides along the top and drops
   teardrop bombs onto red polygons that tumble along the curved planet
   surface. Polygons that make it across drain the shield, so do the yellow
   orbs fired by pentagons and hexagons. Bombs cost energy (max 10, +1 per
   0.7 s). Kills score sides x 5 x combo; level up every 400 points.
   A round lasts 60 s or until the shield is gone.

   Tech: fixed 120 Hz timestep, rAF only while running + visible + tab
   shown, pooled entities (no per-frame allocations), DPR capped at 2,
   cached sprites/background. Before the first round an attract demo runs
   (30 fps, same visibility gating, off under reduced motion). The round
   pauses when the tab hides, the window blurs or the dev console opens.
   Classic script, talks only through window.Pype.
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  if (!Pype) return;
  var section = document.getElementById("polybomber");
  if (!section) return;
  section.classList.add("pb-ready");

  var reduced = function () {
    return !!Pype.reducedMotion;
  };

  /* ======================================================================
     Section extras: pause CSS loops off screen, logo glitch
     ====================================================================== */
  Pype.onVisible(section, function (vis) {
    section.classList.toggle("is-off", !vis);
  });

  var logo = section.querySelector('[data-js="pb-logo"]');
  var glitchTimer = 0;
  function glitch() {
    if (!logo || reduced()) return;
    logo.classList.remove("is-glitch");
    void logo.offsetWidth; // restart the CSS animation
    logo.classList.add("is-glitch");
    clearTimeout(glitchTimer);
    glitchTimer = setTimeout(function () {
      logo.classList.remove("is-glitch");
    }, 480);
  }
  // first view: a 460 ms "power surge" (CSS, .is-powered), then the glitch takes over
  var powerTimer = 0;
  function powerSurge() {
    if (!logo || reduced()) return;
    logo.classList.add("is-powered");
    clearTimeout(powerTimer);
    powerTimer = setTimeout(function () {
      logo.classList.remove("is-powered");
    }, 600);
  }
  if (logo) {
    // The RGB split = the untouched brand logo (the lazy <img>, white/red) + a faint cyan ghost
    // (::before/::after). The ghost reuses the <img>'s own file via --pb-logo-src, set only once
    // the <img> has loaded: no second download, and a lone cyan copy (letters reading cyan) can
    // never show. A later srcset switch (resize) fires "load" again and updates it.
    var logoImg = logo.querySelector(".pb-logo__img");
    // first time the logo is >= 50 % in view AND loaded (the lazy <img> may still be on its
    // way): power surge, then the glitch
    var introDone = false;
    var logoInView = false;
    var maybeIntro = function () {
      if (introDone || !logoInView || logo.classList.contains("is-loading")) return;
      introDone = true;
      powerSurge();
      setTimeout(glitch, 300);
    };
    var logoReady = function () {
      logo.classList.remove("is-loading");
      if (logoImg && logoImg.naturalWidth && logoImg.currentSrc) {
        logo.style.setProperty("--pb-logo-src", 'url("' + logoImg.currentSrc + '")');
      }
      maybeIntro();
    };
    if (logoImg) {
      logoImg.addEventListener("load", logoReady);
      logoImg.addEventListener("error", function () {
        introDone = true; // nothing to light up
        logo.classList.remove("is-loading");
      });
      if (logoImg.complete && logoImg.naturalWidth) logoReady();
      else logo.classList.add("is-loading");
    }
    Pype.onVisible(
      logo,
      function (vis, entry) {
        logoInView = !!vis && !(entry && entry.intersectionRatio < 0.5);
        maybeIntro();
      },
      { threshold: [0, 0.5] }
    );
    // touch has no hover: a tap glitches it
    logo.addEventListener(
      "pointerdown",
      function (e) {
        if (e.pointerType !== "mouse") glitch();
      },
      { passive: true }
    );
  }

  /* ======================================================================
     The cabinet
     ====================================================================== */
  var cab = section.querySelector('[data-js="pb-game"]');
  if (!cab) return;
  function q(name) {
    return cab.querySelector('[data-js="' + name + '"]');
  }
  var stage = q("pb-stage");
  var canvas = q("pb-canvas");
  if (!stage || !canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;

  var ui = {
    start: q("pb-screen-start"),
    pause: q("pb-screen-pause"),
    over: q("pb-screen-over"),
    startBtn: q("pb-start"),
    resumeBtn: q("pb-resume"),
    retryBtn: q("pb-retry"),
    overTitle: q("pb-over-title"),
    overLine: q("pb-over-line"),
    final: q("pb-final"),
    best: q("pb-best"),
    newHigh: q("pb-newhigh"),
    hi: q("pb-hi"),
    live: q("pb-live"),
    level: q("pb-level"),
    score: q("pb-score"),
    energy: q("pb-energy"),
    energyNum: q("pb-energy-num"),
    energyBar: q("pb-energy-bar"),
    shield: q("pb-shield"),
    shieldNum: q("pb-shield-num"),
    shieldBar: q("pb-shield-bar"),
    stick: cab.querySelector(".pb-cab__stick"),
    hud: cab.querySelector(".pb-hud"),
  };

  /* ---------- constants ------------------------------------------------- */
  var LH = 480; // logical height; logical width follows the screen aspect
  var STEP = 1 / 120;
  var ROUND = 60;
  var MAX_E = 10;
  var MAX_S = 10;
  var REGEN = 0.7;
  var BLAST = 46;
  var SHIP_Y = 62;
  var SHIP_R = 14;
  var LEVEL_PTS = 400;
  var HIGH_SCORE = 1500;
  var GRAVITY = 1500;
  var TAU = Math.PI * 2;
  var TYPES = {
    3: { r: 15, cross: 7.2, hp: 1, fire: 0 },
    4: { r: 16, cross: 10.5, hp: 1, fire: 0 },
    5: { r: 18, cross: 12.5, hp: 2, fire: 3.3 },
    6: { r: 21, cross: 14.5, hp: 3, fire: 2.7 },
  };
  var PAL = ["#ffffff", "#ff2b2b", "#ffd23f", "#ff8a3d", "#8a5cff", "#5c8dff", "#ff7a7a"];
  var C_WHITE = 0, C_RED = 1, C_YELLOW = 2, C_ORANGE = 3, C_PURPLE = 4, C_BLUE = 5, C_PINK = 6;
  var COMBO_TXT = ["", "", "COMBO x2", "COMBO x3", "COMBO x4", "COMBO x5", "COMBO x6"];
  var TIME_TXT = [];
  for (var ti = 0; ti <= ROUND; ti++) TIME_TXT.push("TIME " + ti);

  /* ---------- geometry (set in measure) --------------------------------- */
  var W = 768;
  var cssW = 0;
  var cssH = 0;
  var dpr = 1;
  var pr = 1; // logical px -> device px
  var PCX = 384;
  var PR = 1400;
  var PTOP = 420;
  var PCY = PTOP + PR;
  var MARGIN = 14; // background overscan for screen shake
  var F = {}; // font strings

  function surfaceY(x) {
    var dx = x - PCX;
    return PCY - Math.sqrt(Math.max(0, PR * PR - dx * dx));
  }

  /* ---------- pools ------------------------------------------------------ */
  function pool(n, make) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(make());
    return a;
  }
  function take(list) {
    for (var i = 0; i < list.length; i++) if (!list[i].on) return list[i];
    return null;
  }
  var polys = pool(22, function () {
    return { on: false, n: 4, r: 16, side: 1, x0: 0, dir: 1, theta: 0, omega: 0, x: 0, y: 0, rot: 0, hp: 1, max: 1, fireT: 0, charge: 0, flash: 0, pop: 0, age: 0 };
  });
  var bombs = pool(16, function () {
    return { on: false, x: 0, y: 0, vx: 0, vy: 0, trail: 0, tgt: null }; // vx/tgt: attract demo only
  });
  var orbs = pool(26, function () {
    return { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0 };
  });
  var rings = pool(22, function () {
    return { on: false, x: 0, y: 0, r: 0, t: 0, dur: 0.3, c: 0, w: 3 };
  });
  var shards = pool(140, function () {
    return { on: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, t: 0, dur: 1, s: 4, c: 1 };
  });
  var pops = pool(26, function () {
    return { on: false, x: 0, y: 0, t: 0, dur: 0.9, text: "", c: 0, big: false };
  });
  // particles as structure of arrays, ring buffer
  var PN = 440;
  var pX = new Float32Array(PN);
  var pY = new Float32Array(PN);
  var pVX = new Float32Array(PN);
  var pVY = new Float32Array(PN);
  var pT = new Float32Array(PN);
  var pD = new Float32Array(PN);
  var pS = new Float32Array(PN);
  var pG = new Float32Array(PN);
  var pC = new Uint8Array(PN);
  var pOn = new Uint8Array(PN);
  var pHead = 0;

  function particle(x, y, vx, vy, dur, size, color, grav) {
    var i = pHead;
    pHead = (pHead + 1) % PN;
    pX[i] = x;
    pY[i] = y;
    pVX[i] = vx;
    pVY[i] = vy;
    pT[i] = 0;
    pD[i] = dur;
    pS[i] = size;
    pC[i] = color;
    pG[i] = grav;
    pOn[i] = 1;
  }

  function burst(x, y, count, speed, color, color2, dur, size, upBias) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU;
      var v = speed * (0.35 + Math.random() * 0.75);
      particle(
        x,
        y,
        Math.cos(a) * v,
        Math.sin(a) * v - (upBias || 0),
        dur * (0.6 + Math.random() * 0.6),
        size * (0.6 + Math.random() * 0.8),
        i % 3 === 0 ? color2 : color,
        260
      );
    }
  }

  function ring(x, y, r, dur, c, w) {
    var o = take(rings);
    if (!o) return;
    o.on = true;
    o.x = x;
    o.y = y;
    o.r = r;
    o.t = 0;
    o.dur = dur;
    o.c = c;
    o.w = w || 3;
  }

  function shardBurst(x, y, n, size, color, speed) {
    for (var i = 0; i < n; i++) {
      var s = take(shards);
      if (!s) return;
      var a = (i / n) * TAU + Math.random() * 0.6;
      var v = speed * (0.5 + Math.random() * 0.7);
      s.on = true;
      s.x = x;
      s.y = y;
      s.vx = Math.cos(a) * v;
      s.vy = Math.sin(a) * v - speed * 0.55;
      s.rot = Math.random() * TAU;
      s.vr = (Math.random() * 2 - 1) * 14;
      s.t = 0;
      s.dur = 0.7 + Math.random() * 0.5;
      s.s = size * (0.6 + Math.random() * 0.7);
      s.c = color;
    }
  }

  function popup(text, x, y, c, big) {
    var o = take(pops);
    if (!o) return;
    o.on = true;
    o.text = text;
    o.x = Pype.clamp(x, 34, W - 34);
    o.y = y;
    o.t = 0;
    o.dur = big ? 1.2 : 0.85;
    o.c = c;
    o.big = !!big;
  }

  /* ---------- game state ------------------------------------------------- */
  var G = {
    state: "idle", // idle | running | paused | ending | over
    t: 0,
    time: ROUND,
    cd: 0,
    fresh: true,
    score: 0,
    level: 1,
    energy: MAX_E,
    shield: MAX_S,
    streak: 0,
    spawnT: 0,
    burst: 0,
    burstT: 0,
    swarm: false,
    kills: 0,
    shots: 0,
    endT: 0,
    reason: "",
    popT: 0,
    flash: 0,
    edgeL: 0,
    edgeR: 0,
    shake: 0,
    hitstop: 0,
    banner: "",
    bannerT: 0,
    bannerDur: 0,
    bannerFit: 1,
    comboPop: 0,
    noEnergyT: -9,
  };
  var ship = { x: 384, vx: 0, tilt: 0, squash: 0, flash: 0, alive: true, target: -1, thrustT: 0 };
  var input = { left: false, right: false, drop: false, dropT: 0 };
  var firstKillDone = false;
  var highScorerDone = false;
  var debug = document.documentElement.classList.contains("is-debug");
  var fps = 60;

  function multFor(streak) {
    return Math.min(6, 1 + Math.floor(streak / 2));
  }

  function bestScore() {
    var b = Number(Pype.store.get("pb:best", 0));
    return isFinite(b) && b > 0 ? Math.floor(b) : 0;
  }

  function pad6(n) {
    var s = String(n);
    while (s.length < 6) s = "0" + s;
    return s;
  }

  function setText(el, v) {
    if (el) el.textContent = v;
  }

  var liveTimer = 0;
  function announce(msg) {
    if (!ui.live) return;
    clearTimeout(liveTimer);
    ui.live.textContent = "";
    liveTimer = setTimeout(function () {
      ui.live.textContent = msg;
    }, 80);
  }

  function show(el) {
    if (el) el.hidden = false;
  }
  function hide(el) {
    if (el) el.hidden = true;
  }

  function banner(text, dur) {
    G.banner = text;
    G.bannerT = 0;
    G.bannerDur = dur;
    G.bannerFit = 1;
    if (F.banner) {
      ctx.font = F.banner;
      var w = ctx.measureText(text).width;
      if (w > W * 0.86) G.bannerFit = (W * 0.86) / w;
    }
  }

  function clearPools() {
    var i;
    for (i = 0; i < polys.length; i++) polys[i].on = false;
    for (i = 0; i < bombs.length; i++) bombs[i].on = false;
    for (i = 0; i < orbs.length; i++) orbs[i].on = false;
    for (i = 0; i < rings.length; i++) rings[i].on = false;
    for (i = 0; i < shards.length; i++) shards[i].on = false;
    for (i = 0; i < pops.length; i++) pops[i].on = false;
    for (i = 0; i < PN; i++) pOn[i] = 0;
  }

  function reset() {
    clearPools();
    G.t = 0;
    G.time = ROUND;
    G.cd = 0;
    G.fresh = true;
    G.score = 0;
    G.level = 1;
    G.energy = MAX_E;
    G.shield = MAX_S;
    G.streak = 0;
    G.spawnT = 0;
    G.burst = 0;
    G.burstT = 0;
    G.swarm = false;
    G.kills = 0;
    G.shots = 0;
    G.endT = 0;
    G.reason = "";
    G.popT = 0;
    G.flash = 0;
    G.edgeL = 0;
    G.edgeR = 0;
    G.shake = 0;
    G.hitstop = 0;
    G.banner = "";
    G.bannerT = 0;
    G.bannerDur = 0;
    G.comboPop = 0;
    G.noEnergyT = -9;
    ship.x = W / 2;
    ship.vx = 0;
    ship.tilt = 0;
    ship.squash = 0;
    ship.flash = 0;
    ship.alive = true;
    ship.target = -1;
    input.left = input.right = input.drop = false;
  }

  /* ---------- polygons --------------------------------------------------- */
  function pickType() {
    var L = G.level;
    var r = Math.random();
    if (L <= 1) return 4;
    if (L === 2) return r < 0.62 ? 4 : 3;
    if (L === 3) return r < 0.45 ? 4 : r < 0.75 ? 3 : 5;
    return r < 0.32 ? 4 : r < 0.56 ? 3 : r < 0.8 ? 5 : 6;
  }

  function spawnInterval() {
    return Math.max(0.42, 1.5 * Math.pow(0.86, G.level - 1));
  }

  function placePoly(p) {
    var step = TAU / p.n;
    var k = Math.floor(p.theta / step);
    var a = p.theta - k * step - Math.PI / p.n;
    var along = k * p.side + p.side / 2 + p.r * Math.sin(a);
    var h = p.r * Math.cos(a);
    var sx = p.x0 + p.dir * along;
    var dx = sx - PCX;
    var root = Math.sqrt(Math.max(0, PR * PR - dx * dx));
    var py = PCY - root;
    p.x = sx + (dx / PR) * h;
    p.y = py - (root / PR) * h;
    p.rot = p.dir * p.theta + Math.asin(Pype.clamp(dx / PR, -1, 1));
  }

  function spawnPoly(forceDir) {
    var p = take(polys);
    if (!p) return;
    var n = pickType();
    var T = TYPES[n];
    p.on = true;
    p.n = n;
    p.r = T.r;
    p.side = 2 * T.r * Math.sin(Math.PI / n);
    p.hp = p.max = T.hp;
    p.dir = forceDir || (Math.random() < 0.5 ? 1 : -1);
    p.x0 = p.dir > 0 ? -T.r * 1.1 : W + T.r * 1.1;
    p.theta = 0;
    var speed = ((W + T.r * 2.2) / T.cross) * (1 + 0.06 * (G.level - 1)) * (0.9 + Math.random() * 0.2);
    p.omega = (speed / p.side) * (TAU / n);
    p.fireT = T.fire ? T.fire * (0.45 + Math.random() * 0.5) : 0;
    p.charge = 0;
    p.flash = 0;
    p.pop = 0;
    p.age = 0;
    placePoly(p);
  }

  function fireOrb(p) {
    var o = take(orbs);
    if (!o) return;
    var sx = p.x;
    var sy = p.y - p.r * 0.6;
    var dx = ship.x - sx;
    var dy = SHIP_Y - sy;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var spread = (Math.random() * 2 - 1) * 0.07;
    var c = Math.cos(spread);
    var s = Math.sin(spread);
    var ux = dx / len;
    var uy = dy / len;
    var v = 190 * (1 + 0.04 * (G.level - 1));
    o.on = true;
    o.x = sx;
    o.y = sy;
    o.vx = (ux * c - uy * s) * v;
    o.vy = (ux * s + uy * c) * v;
    o.t = 0;
    burst(sx, sy, 6, 90, C_YELLOW, C_WHITE, 0.3, 3, 40);
  }

  function breach(p) {
    p.on = false;
    var dmg = p.n >= 6 ? 2 : 1;
    var left = p.dir < 0;
    if (left) G.edgeL = 1;
    else G.edgeR = 1;
    var ex = left ? 10 : W - 10;
    burst(ex, p.y, 14, 160, C_RED, C_WHITE, 0.45, 3.5, 60);
    popup(dmg > 1 ? "-2 SHIELD" : "-1 SHIELD", left ? 60 : W - 60, p.y - 34, C_RED, false);
    damageShield(dmg);
  }

  function damageShield(dmg) {
    if (G.state !== "running") return;
    G.shield = Math.max(0, G.shield - dmg);
    G.flash = 1;
    G.shake = Math.min(1, G.shake + 0.5);
    G.hitstop = Math.max(G.hitstop, 0.08);
    flashClass(ui.shieldBar, "is-hit", 320);
    Pype.sfx.play("pop");
    if (G.shield <= 0) endGame("shield");
  }

  /* ---------- bombs + explosions ---------------------------------------- */
  function queueDrop() {
    input.drop = true;
    input.dropT = 0;
  }

  var pressTimer = 0;
  function dropBomb() {
    if (G.state !== "running" || G.cd > 0 || !ship.alive) return;
    if (G.energy < 1) {
      flashClass(ui.energyBar, "is-empty", 300);
      if (G.t - G.noEnergyT > 0.8) {
        G.noEnergyT = G.t;
        popup("NO ENERGY", ship.x, SHIP_Y + 34, C_PINK, false);
      }
      return;
    }
    var b = take(bombs);
    if (!b) return;
    G.energy -= 1;
    G.shots++;
    b.on = true;
    b.x = ship.x;
    b.y = SHIP_Y + 12;
    b.vx = 0;
    b.vy = 150;
    b.trail = 0;
    b.tgt = null;
    ship.squash = 1;
    Pype.sfx.play("drop");
    cab.classList.add("is-press");
    clearTimeout(pressTimer);
    pressTimer = setTimeout(function () {
      cab.classList.remove("is-press");
    }, 110);
  }

  // the visual part of a kill (also used by the attract demo: no score, no sfx, no achievements)
  function popFx(p) {
    p.on = false;
    burst(p.x, p.y, 20 + p.n * 2, 230, C_RED, C_ORANGE, 0.55, 4, 60);
    burst(p.x, p.y, 8, 120, C_WHITE, C_YELLOW, 0.35, 3, 30);
    shardBurst(p.x, p.y, p.n + 3, p.r * 0.75, C_RED, 230);
    ring(p.x, p.y, p.r * 2.6, 0.28, C_RED, 4);
  }

  function blastFx(x, y) {
    ring(x, y, BLAST, 0.3, C_WHITE, 3);
    burst(x, y, 14, 210, C_WHITE, C_ORANGE, 0.4, 3, 80);
  }

  function killPoly(p, mult) {
    var pts = p.n * 5 * mult;
    popFx(p);
    popup("+" + pts, p.x, p.y - p.r - 8, mult > 1 ? C_YELLOW : C_WHITE, mult >= 4);
    G.kills++;
    if (!firstKillDone) {
      firstKillDone = true;
      Pype.ach.unlock("kaboom");
    }
    addScore(pts);
  }

  function addScore(pts) {
    G.score += pts;
    var lv = 1 + Math.floor(G.score / LEVEL_PTS);
    if (lv > G.level && G.state === "running") {
      G.level = lv;
      banner("LEVEL " + lv, 1.1);
      ring(ship.x, SHIP_Y, 60, 0.5, C_YELLOW, 2);
      Pype.sfx.play("blip");
    }
    if (G.score >= HIGH_SCORE && !highScorerDone) {
      highScorerDone = true;
      Pype.ach.unlock("high-scorer");
      popup("HIGH SCORER!", W / 2, LH * 0.5, C_YELLOW, true);
    }
  }

  function explode(b, x, y) {
    b.on = false;
    var mult = multFor(G.streak);
    var hits = 0;
    var kills = 0;
    var i;
    blastFx(x, y);
    for (i = 0; i < polys.length; i++) {
      var p = polys[i];
      if (!p.on) continue;
      var dx = p.x - x;
      var dy = p.y - y;
      var rr = BLAST + p.r * 0.6;
      if (dx * dx + dy * dy > rr * rr) continue;
      hits++;
      p.hp--;
      p.flash = 0.12;
      p.pop = 1;
      if (p.hp <= 0) {
        killPoly(p, mult);
        kills++;
      } else {
        burst(p.x, p.y, 8, 140, C_RED, C_WHITE, 0.3, 3, 40);
      }
    }
    for (i = 0; i < orbs.length; i++) {
      var o = orbs[i];
      if (!o.on) continue;
      var odx = o.x - x;
      var ody = o.y - y;
      if (odx * odx + ody * ody > BLAST * BLAST * 0.7) continue;
      o.on = false;
      hits++;
      burst(o.x, o.y, 10, 140, C_YELLOW, C_WHITE, 0.35, 3, 0);
      popup("+10", o.x, o.y - 14, C_YELLOW, false);
      addScore(10);
    }
    if (hits > 0) {
      G.streak++;
      var m = multFor(G.streak);
      if (m > mult) G.comboPop = 1;
    } else {
      if (G.streak >= 2) popup("MISS", x, y - 26, C_PURPLE, false);
      G.streak = 0;
    }
    if (kills > 0) {
      G.shake = Math.min(1, G.shake + 0.22 + 0.08 * kills);
      G.hitstop = Math.max(G.hitstop, 0.04 + 0.015 * Math.min(kills, 3));
      Pype.sfx.play("boom");
      if (kills >= 2) popup(kills === 2 ? "DOUBLE!" : kills === 3 ? "TRIPLE!" : "MULTI!", x, y - 56, C_YELLOW, true);
    } else {
      G.shake = Math.min(1, G.shake + 0.08);
    }
  }

  /* ---------- round flow ------------------------------------------------- */
  function endGame(reason) {
    if (G.state !== "running") return;
    G.state = "ending";
    G.reason = reason;
    G.endT = reason === "shield" ? 1.5 : 1.6;
    G.popT = 0.25;
    input.drop = false;
    input.left = input.right = false;
    stage.classList.remove("is-playing");
    if (reason === "shield") {
      ship.alive = false;
      burst(ship.x, SHIP_Y, 46, 300, C_WHITE, C_RED, 0.8, 4.5, 0);
      burst(ship.x, SHIP_Y, 20, 160, C_YELLOW, C_ORANGE, 0.6, 3.5, 0);
      shardBurst(ship.x, SHIP_Y, 12, 9, C_WHITE, 260);
      ring(ship.x, SHIP_Y, 70, 0.4, C_WHITE, 4);
      ring(ship.x, SHIP_Y, 120, 0.7, C_RED, 2);
      G.shake = 1;
      G.hitstop = 0.16;
      banner("SHIP DOWN", 1.4);
      Pype.sfx.play("boom");
    } else {
      banner("TIME!", 1.4);
      Pype.sfx.play("blip");
    }
  }

  function finish() {
    G.state = "over";
    stage.classList.remove("is-playing");
    var prev = bestScore();
    var isNew = G.score > prev;
    if (isNew) Pype.store.set("pb:best", G.score);
    var best = Math.max(prev, G.score);
    if (ui.over) {
      var key = G.reason === "time" ? "time" : "shield";
      setText(ui.overTitle, ui.over.getAttribute("data-title-" + key) || "Game over");
      setText(ui.overLine, ui.over.getAttribute("data-line-" + key) || "");
    }
    setText(ui.final, String(G.score));
    setText(ui.best, String(best));
    if (ui.newHigh) ui.newHigh.hidden = !isNew;
    setText(ui.hi, pad6(best));
    show(ui.over);
    var keepFocus = stage.contains(document.activeElement);
    if (keepFocus && ui.retryBtn) ui.retryBtn.focus({ preventScroll: true });
    Pype.emit("game:end", { game: "pb", score: G.score });
    announce(
      (G.reason === "time" ? "Time's up. " : "Game over. ") +
        "Score " + G.score + ". Best " + best + "." + (isNew ? " New high score!" : "")
    );
  }

  function start(opts) {
    if (G.state === "running" || G.state === "ending") return;
    stopIdle();
    measure();
    reset(); // also clears every attract-demo entity: a clean round
    G.state = "running";
    G.cd = 1.3;
    banner("READY", 1.3);
    hide(ui.start);
    hide(ui.pause);
    hide(ui.over);
    stage.classList.add("is-playing");
    try {
      stage.focus({ preventScroll: true });
    } catch (e) {
      /* ignore */
    }
    Pype.sfx.play("coin");
    Pype.emit("game:start", { game: "pb" });
    announce("Game started. Sixty seconds on the clock. Arrow keys move, Space drops a bomb, P pauses.");
    kick();
    if (!(opts && opts.noFit)) fitCabinet();
  }

  // Bring the screen + HUD fully into view below the nav when they are not (short landscape
  // phones). A playfield that is already in view is left alone, so portrait/desktop do not move.
  function fitCabinet() {
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var navEl = document.querySelector(".nav");
    var top = navEl ? Math.max(0, navEl.getBoundingClientRect().bottom) : 0;
    var c = cab.getBoundingClientRect();
    if (c.top >= top - 1 && c.bottom <= vh + 1) return;
    var s = stage.getBoundingClientRect();
    var h = ui.hud ? ui.hud.getBoundingClientRect() : s;
    if (s.top >= top - 1 && h.bottom <= vh + 1) return;
    var behavior = reduced() ? "auto" : "smooth";
    try {
      // aligning the cabinet's end keeps the HUD on screen; only if that would push the screen's
      // top under the nav (cabinet taller than the space left), align the screen's top instead
      if (vh - (c.bottom - s.top) >= top - 1) cab.scrollIntoView({ block: "end", behavior: behavior });
      else window.scrollBy({ top: s.top - top - 8, behavior: behavior });
    } catch (e) {
      cab.scrollIntoView(false);
    }
  }

  function pause(auto) {
    if (G.state !== "running") return;
    G.state = "paused";
    input.left = input.right = input.drop = false;
    ptr.id = -1;
    stage.classList.remove("is-playing");
    show(ui.pause);
    if (!auto && ui.resumeBtn && stage.contains(document.activeElement)) ui.resumeBtn.focus({ preventScroll: true });
    Pype.emit("game:pause", { game: "pb" });
    announce("Paused.");
    render();
    syncHud();
  }

  function resume() {
    if (G.state !== "paused") return;
    G.state = "running";
    Pype.emit("game:resume", { game: "pb" });
    hide(ui.pause);
    stage.classList.add("is-playing");
    try {
      stage.focus({ preventScroll: true });
    } catch (e) {
      /* ignore */
    }
    if (G.cd <= 0) {
      G.cd = 0.7;
      banner("READY", 0.7);
    }
    kick();
  }

  /* ---------- update ----------------------------------------------------- */
  function updateShip(dt) {
    var vKey = W * 0.95;
    var vPtr = W * 2.4;
    if (input.left !== input.right && G.state === "running") {
      var dir = input.right ? 1 : -1;
      ship.vx += dir * vKey * 9 * dt;
      if (ship.vx * dir < 0) ship.vx += dir * vKey * 9 * dt; // snappy reversal
      ship.vx = Pype.clamp(ship.vx, -vKey, vKey);
    } else if (ship.target >= 0 && G.state === "running") {
      ship.vx = Pype.clamp((ship.target - ship.x) * 12, -vPtr, vPtr);
    } else {
      ship.vx -= ship.vx * Math.min(1, dt * 10);
    }
    ship.x += ship.vx * dt;
    var lo = SHIP_R + 8;
    var hi = W - SHIP_R - 8;
    if (ship.x < lo) {
      ship.x = lo;
      if (ship.vx < 0) ship.vx = 0;
    } else if (ship.x > hi) {
      ship.x = hi;
      if (ship.vx > 0) ship.vx = 0;
    }
    var tiltTarget = Pype.clamp(ship.vx / vKey, -1, 1) * 0.32;
    ship.tilt += (tiltTarget - ship.tilt) * Math.min(1, dt * 14);
    ship.squash = Math.max(0, ship.squash - dt * 6);
    ship.flash = Math.max(0, ship.flash - dt * 3);
    // side thrusters
    if (ship.alive && Math.abs(ship.vx) > W * 0.25) {
      ship.thrustT -= dt;
      if (ship.thrustT <= 0) {
        ship.thrustT = 0.025;
        var side = ship.vx > 0 ? -1 : 1;
        particle(ship.x + side * 20, SHIP_Y + 2, side * (60 + Math.random() * 60), (Math.random() - 0.5) * 30, 0.25, 2.5, C_BLUE, 0);
      }
    }
  }

  function updatePolys(dt) {
    var frozen = G.state === "ending";
    for (var i = 0; i < polys.length; i++) {
      var p = polys[i];
      if (!p.on) continue;
      p.age += dt;
      p.flash = Math.max(0, p.flash - dt);
      p.pop = Math.max(0, p.pop - dt * 6);
      if (frozen) continue;
      p.theta += p.omega * dt;
      placePoly(p);
      if ((p.dir > 0 && p.x > W + p.r * 1.2) || (p.dir < 0 && p.x < -p.r * 1.2)) {
        if (G.state === "running") breach(p);
        else p.on = false;
        continue;
      }
      var T = TYPES[p.n];
      if (T.fire && G.state === "running" && G.cd <= 0) {
        p.fireT -= dt;
        p.charge = p.fireT < 0.5 ? Pype.clamp(1 - p.fireT / 0.5, 0, 1) : 0;
        if (p.fireT <= 0) {
          if (p.x > 24 && p.x < W - 24) fireOrb(p);
          p.fireT = (T.fire * (0.85 + Math.random() * 0.3)) / (1 + 0.04 * (G.level - 1));
          p.charge = 0;
        }
      }
    }
  }

  function updateBombs(dt) {
    for (var i = 0; i < bombs.length; i++) {
      var b = bombs[i];
      if (!b.on) continue;
      b.vy += GRAVITY * dt;
      b.y += b.vy * dt;
      b.trail -= dt;
      if (b.trail <= 0) {
        b.trail = 0.018;
        particle(b.x + (Math.random() - 0.5) * 3, b.y - 7, 0, -30, 0.22, 2.2, C_WHITE, 0);
      }
      var hit = false;
      for (var j = 0; j < polys.length && !hit; j++) {
        var p = polys[j];
        if (!p.on) continue;
        var dx = p.x - b.x;
        var dy = p.y - b.y;
        var rr = p.r + 5;
        if (dx * dx + dy * dy < rr * rr) hit = true;
      }
      for (var k = 0; k < orbs.length && !hit; k++) {
        var o = orbs[k];
        if (!o.on) continue;
        var ox = o.x - b.x;
        var oy = o.y - b.y;
        if (ox * ox + oy * oy < 144) hit = true;
      }
      if (hit) {
        explode(b, b.x, b.y);
        continue;
      }
      var sy = surfaceY(b.x) - 3;
      if (b.y >= sy) explode(b, b.x, sy);
    }
  }

  function updateOrbs(dt) {
    for (var i = 0; i < orbs.length; i++) {
      var o = orbs[i];
      if (!o.on) continue;
      o.t += dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      if (o.y < -12 || o.x < -12 || o.x > W + 12) {
        o.on = false;
        continue;
      }
      if (ship.alive && G.state === "running") {
        var dx = o.x - ship.x;
        var dy = o.y - SHIP_Y;
        var rr = SHIP_R + 5;
        if (dx * dx + dy * dy < rr * rr) {
          o.on = false;
          ship.flash = 1;
          burst(o.x, o.y, 16, 200, C_YELLOW, C_WHITE, 0.45, 3.5, 0);
          popup("-1 SHIELD", ship.x, SHIP_Y + 40, C_RED, false);
          damageShield(1);
        }
      }
    }
  }

  function updateFx(dt) {
    var i;
    for (i = 0; i < rings.length; i++) {
      var r = rings[i];
      if (!r.on) continue;
      r.t += dt;
      if (r.t >= r.dur) r.on = false;
    }
    for (i = 0; i < shards.length; i++) {
      var s = shards[i];
      if (!s.on) continue;
      s.t += dt;
      if (s.t >= s.dur) {
        s.on = false;
        continue;
      }
      s.vy += 620 * dt;
      s.vx -= s.vx * Math.min(1, dt * 1.2);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vr * dt;
      var sy = surfaceY(s.x) - 2;
      if (s.y > sy) {
        s.y = sy;
        s.vy *= -0.35;
        s.vx *= 0.6;
        s.vr *= 0.5;
      }
    }
    var drag = Math.min(1, dt * 3.2);
    for (i = 0; i < PN; i++) {
      if (!pOn[i]) continue;
      pT[i] += dt;
      if (pT[i] >= pD[i]) {
        pOn[i] = 0;
        continue;
      }
      pVX[i] -= pVX[i] * drag;
      pVY[i] -= pVY[i] * drag;
      pVY[i] += pG[i] * dt;
      pX[i] += pVX[i] * dt;
      pY[i] += pVY[i] * dt;
    }
    for (i = 0; i < pops.length; i++) {
      var o = pops[i];
      if (!o.on) continue;
      o.t += dt;
      o.y -= (o.big ? 22 : 34) * dt;
      if (o.t >= o.dur) o.on = false;
    }
  }

  function update(dt) {
    G.t += dt;
    G.shake = Math.max(0, G.shake - dt * 2.4);
    G.flash = Math.max(0, G.flash - dt * 2.6);
    G.edgeL = Math.max(0, G.edgeL - dt * 2.2);
    G.edgeR = Math.max(0, G.edgeR - dt * 2.2);
    G.comboPop = Math.max(0, G.comboPop - dt * 4);
    if (G.banner) {
      G.bannerT += dt;
      if (G.bannerT >= G.bannerDur) G.banner = "";
    }
    updateShip(dt);

    if (G.state === "running") {
      if (G.cd > 0) {
        G.cd -= dt;
        if (G.cd <= 0) {
          G.cd = 0;
          banner("GO!", 0.6);
          Pype.sfx.play("blip");
          if (G.fresh) {
            G.fresh = false;
            G.spawnT = 0.1;
          }
        }
      } else {
        G.time -= dt;
        if (G.energy < MAX_E) G.energy = Math.min(MAX_E, G.energy + dt / REGEN);
        G.spawnT -= dt;
        if (G.spawnT <= 0) {
          spawnPoly(0);
          G.spawnT = spawnInterval() * (0.75 + Math.random() * 0.5);
        }
        if (!G.swarm && G.time <= 30) {
          G.swarm = true;
          G.burst = 4;
          G.burstT = 0.6;
          banner("SWARM INCOMING", 1.5);
          Pype.sfx.play("blip");
        }
        if (G.burst > 0) {
          G.burstT -= dt;
          if (G.burstT <= 0) {
            spawnPoly(G.burst % 2 ? 1 : -1);
            G.burst--;
            G.burstT = 0.32;
          }
        }
        if (input.drop) {
          input.dropT += dt;
          if (ship.target < 0 || Math.abs(ship.target - ship.x) < 8 || input.dropT > 0.35) {
            input.drop = false;
            dropBomb();
          }
        }
        if (G.time <= 0) {
          G.time = 0;
          endGame("time");
        }
      }
    } else if (G.state === "ending") {
      if (G.reason === "time") {
        // the frozen swarm pops one by one (no points)
        G.popT -= dt;
        if (G.popT <= 0) {
          G.popT = 0.08;
          for (var i = 0; i < polys.length; i++) {
            var p = polys[i];
            if (!p.on) continue;
            p.on = false;
            burst(p.x, p.y, 16, 200, C_RED, C_WHITE, 0.5, 3.5, 50);
            shardBurst(p.x, p.y, p.n + 1, p.r * 0.7, C_RED, 200);
            G.shake = Math.min(1, G.shake + 0.12);
            break;
          }
        }
      }
      G.endT -= dt;
      if (G.endT <= 0) finish();
    }

    // the world holds still during READY (start and after a pause)
    if (!(G.state === "running" && G.cd > 0)) {
      updatePolys(dt);
      updateBombs(dt);
      updateOrbs(dt);
    }
    updateFx(dt);
  }

  /* ---------- sprites + background cache -------------------------------- */
  var SPR = {};
  var bgC = null;
  var grad = {};

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  function sprite(size, draw) {
    var c = makeCanvas(size * pr, size * pr);
    var g = c.getContext("2d");
    g.scale(c.width / size, c.height / size);
    g.translate(size / 2, size / 2);
    draw(g);
    return { c: c, size: size };
  }

  function polyPath(g, n, r) {
    var a0 = Math.PI / 2 + Math.PI / n;
    g.beginPath();
    for (var i = 0; i < n; i++) {
      var a = a0 + (i * TAU) / n;
      var x = Math.cos(a) * r;
      var y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
  }

  function shipPath(g) {
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(7, -4);
    g.lineTo(19, -3);
    g.lineTo(23, 3);
    g.lineTo(9, 5);
    g.lineTo(5, 11);
    g.lineTo(0, 7);
    g.lineTo(-5, 11);
    g.lineTo(-9, 5);
    g.lineTo(-23, 3);
    g.lineTo(-19, -3);
    g.lineTo(-7, -4);
    g.closePath();
  }

  function buildSprites() {
    var glow = function (g, color, blur) {
      g.shadowColor = color;
      g.shadowBlur = blur * pr;
    };
    [3, 4, 5, 6].forEach(function (n) {
      var r = TYPES[n].r;
      var size = r * 2 + 30;
      SPR["p" + n] = sprite(size, function (g) {
        glow(g, "rgba(255,43,43,0.95)", 12);
        polyPath(g, n, r);
        g.fillStyle = "#ff2b2b";
        g.fill();
        g.shadowBlur = 0;
        // subtle top light for depth
        polyPath(g, n, r * 0.72);
        g.fillStyle = "rgba(255,255,255,0.08)";
        g.fill();
      });
      SPR["w" + n] = sprite(size, function (g) {
        glow(g, "rgba(255,255,255,0.9)", 12);
        polyPath(g, n, r * 1.04);
        g.fillStyle = "#ffffff";
        g.fill();
      });
    });
    SPR.ship = sprite(64, function (g) {
      glow(g, "rgba(255,255,255,0.75)", 12);
      shipPath(g);
      g.fillStyle = "#f6f6f6";
      g.fill();
      g.shadowBlur = 0;
      g.beginPath();
      g.arc(0, -2.5, 2.6, 0, TAU);
      g.fillStyle = "#1c1b29";
      g.fill();
    });
    SPR.shipHit = sprite(64, function (g) {
      glow(g, "rgba(255,43,43,0.95)", 14);
      shipPath(g);
      g.fillStyle = "#ff4a4a";
      g.fill();
    });
    SPR.bomb = sprite(30, function (g) {
      glow(g, "rgba(255,255,255,0.85)", 9);
      g.beginPath();
      g.moveTo(0, -10);
      g.bezierCurveTo(3, -4.5, 5, -0.5, 5, 3);
      g.arc(0, 3, 5, 0, Math.PI, false);
      g.bezierCurveTo(-5, -0.5, -3, -4.5, 0, -10);
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
    });
    SPR.orb = sprite(30, function (g) {
      glow(g, "rgba(255,210,63,0.95)", 10);
      g.beginPath();
      g.arc(0, 0, 5.5, 0, TAU);
      g.fillStyle = "#ffd23f";
      g.fill();
      g.shadowBlur = 0;
      g.beginPath();
      g.arc(-1.5, -1.5, 2, 0, TAU);
      g.fillStyle = "rgba(255,255,255,0.7)";
      g.fill();
    });
  }

  function seeded(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildBackground() {
    var lw = W + MARGIN * 2;
    var lh = LH + MARGIN * 2;
    bgC = makeCanvas(lw * pr, lh * pr);
    var g = bgC.getContext("2d");
    g.scale(pr, pr);
    g.translate(MARGIN, MARGIN);
    var sky = g.createLinearGradient(0, -MARGIN, 0, LH);
    sky.addColorStop(0, "#211f31");
    sky.addColorStop(1, "#16151f");
    g.fillStyle = sky;
    g.fillRect(-MARGIN, -MARGIN, lw, lh);
    var neb = g.createRadialGradient(W * 0.78, LH * 0.22, 0, W * 0.78, LH * 0.22, W * 0.45);
    neb.addColorStop(0, "rgba(138,92,255,0.10)");
    neb.addColorStop(1, "rgba(138,92,255,0)");
    g.fillStyle = neb;
    g.fillRect(-MARGIN, -MARGIN, lw, lh);
    // star specks (seeded, so a resize keeps the same sky)
    var rnd = seeded(20251002);
    var count = Math.round((W * LH) / 5200);
    for (var i = 0; i < count; i++) {
      var sx = rnd() * lw - MARGIN;
      var sy = rnd() * (PTOP + 20) - MARGIN;
      var big = rnd() < 0.18;
      g.globalAlpha = 0.35 + rnd() * 0.55;
      g.fillStyle = rnd() < 0.7 ? "#8a5cff" : "#d9ccff";
      g.fillRect(sx, sy, big ? 2.2 : 1.4, big ? 2.2 : 1.4);
    }
    g.globalAlpha = 1;
    // distant planets with blue rims, like the real game
    var deco = function (x, y, r) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fillStyle = "#16151d";
      g.fill();
      g.shadowColor = "rgba(47,67,255,0.9)";
      g.shadowBlur = 8 * pr;
      g.lineWidth = 2;
      g.strokeStyle = "rgba(60,80,255,0.9)";
      g.stroke();
      g.shadowBlur = 0;
    };
    deco(W - 46, 18, Math.min(64, W * 0.09));
    deco(58, 86, 15);
    // the planet
    g.save();
    g.beginPath();
    g.arc(PCX, PCY, PR, 0, TAU);
    g.fillStyle = "#0e0d14";
    g.shadowColor = "rgba(255,43,43,0.55)";
    g.shadowBlur = 22 * pr;
    g.fill();
    g.restore();
    g.beginPath();
    g.arc(PCX, PCY, PR - 0.5, 0, TAU);
    g.lineWidth = 1.5;
    g.strokeStyle = "rgba(255,80,80,0.55)";
    g.stroke();

    grad.flash = ctx.createRadialGradient(W / 2, LH / 2, LH * 0.3, W / 2, LH / 2, Math.max(W, LH) * 0.75);
    grad.flash.addColorStop(0, "rgba(255,43,43,0)");
    grad.flash.addColorStop(1, "rgba(255,43,43,0.55)");
    grad.edgeL = ctx.createLinearGradient(0, 0, 90, 0);
    grad.edgeL.addColorStop(0, "rgba(255,43,43,0.7)");
    grad.edgeL.addColorStop(1, "rgba(255,43,43,0)");
    grad.edgeR = ctx.createLinearGradient(W, 0, W - 90, 0);
    grad.edgeR.addColorStop(0, "rgba(255,43,43,0.7)");
    grad.edgeR.addColorStop(1, "rgba(255,43,43,0)");
  }

  function buildFonts() {
    // keep text readable on small screens: grow the logical size when the screen is small
    var k = Math.max(1, 12.5 / (15 * Math.max(0.2, cssH / LH)));
    F.pop = "italic 900 " + Math.round(15 * k) + 'px "Noto Sans", system-ui, sans-serif';
    F.popBig = "italic 900 " + Math.round(21 * k) + 'px "Noto Sans", system-ui, sans-serif';
    F.hud = "700 " + Math.round(13 * k) + 'px Monocraft, "JetBrains Mono", monospace';
    F.banner = "700 " + Math.round(40 * Math.min(k, 1.25)) + 'px Monocraft, "JetBrains Mono", monospace';
    F.debug = '400 11px "JetBrains Mono", monospace';
  }

  /* ---------- measure ---------------------------------------------------- */
  function measure() {
    // the canvas's own CSS box (it fills the stage; a CSS height cap, e.g. short landscape
    // phones, then sizes the backing store and the logical width W, so input stays mapped)
    var w = canvas.clientWidth || stage.clientWidth;
    var h = canvas.clientHeight || stage.clientHeight;
    var d = Math.min(window.devicePixelRatio || 1, 2);
    if (!w || !h) return false;
    if (w === cssW && h === cssH && d === dpr && bgC) return false;
    var oldW = W;
    cssW = w;
    cssH = h;
    dpr = d;
    W = Math.max(320, Math.round((LH * w) / h));
    pr = (h / LH) * dpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    PCX = W / 2;
    PR = W * 1.9;
    PTOP = LH - 60;
    PCY = PTOP + PR;
    if (oldW !== W) {
      var f = W / oldW;
      ship.x *= f;
      if (ship.target >= 0) ship.target *= f;
      for (var i = 0; i < polys.length; i++) {
        if (!polys[i].on) continue;
        polys[i].x0 *= f;
        placePoly(polys[i]);
      }
      for (i = 0; i < bombs.length; i++) bombs[i].x *= f;
      for (i = 0; i < orbs.length; i++) orbs[i].x *= f;
    }
    buildSprites();
    buildBackground();
    buildFonts();
    return true;
  }

  /* ---------- render ----------------------------------------------------- */
  var ox = 0;
  var oy = 0;

  function drawSprite(s, x, y, rot, sx, sy) {
    var c = Math.cos(rot);
    var n = Math.sin(rot);
    ctx.setTransform(c * sx * pr, n * sx * pr, -n * sy * pr, c * sy * pr, (x + ox) * pr, (y + oy) * pr);
    ctx.drawImage(s.c, -s.size / 2, -s.size / 2, s.size, s.size);
  }

  function worldTransform() {
    ctx.setTransform(pr, 0, 0, pr, ox * pr, oy * pr);
  }

  function easeOutBack(t) {
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function text(str, x, y, color, font, align) {
    ctx.font = font;
    ctx.textAlign = align || "center";
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillText(str, x + 1.5, y + 1.5);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function render() {
    if (!bgC) return;
    var i;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ox = 0;
    oy = 0;
    if (G.shake > 0 && !reduced()) {
      var m = G.shake * G.shake * 10;
      ox = (Math.random() * 2 - 1) * m;
      oy = (Math.random() * 2 - 1) * m;
    }
    ctx.drawImage(bgC, (ox - MARGIN) * pr, (oy - MARGIN) * pr);

    // shards (behind the living)
    worldTransform();
    for (i = 0; i < shards.length; i++) {
      var sh = shards[i];
      if (!sh.on) continue;
      var a = 1 - sh.t / sh.dur;
      var cs = Math.cos(sh.rot);
      var sn = Math.sin(sh.rot);
      ctx.setTransform(cs * pr, sn * pr, -sn * pr, cs * pr, (sh.x + ox) * pr, (sh.y + oy) * pr);
      ctx.globalAlpha = a;
      ctx.fillStyle = PAL[sh.c];
      ctx.beginPath();
      ctx.moveTo(0, -sh.s);
      ctx.lineTo(sh.s * 0.8, sh.s * 0.7);
      ctx.lineTo(-sh.s * 0.8, sh.s * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // polygons
    for (i = 0; i < polys.length; i++) {
      var p = polys[i];
      if (!p.on) continue;
      var grow = p.age < 0.28 ? easeOutBack(p.age / 0.28) : 1;
      var sc = grow * (1 + p.pop * 0.28);
      drawSprite(p.flash > 0 ? SPR["w" + p.n] : SPR["p" + p.n], p.x, p.y, p.rot, sc, sc);
      if (p.max > 1 && p.hp < p.max && p.flash <= 0) {
        // damage cracks: darker core
        worldTransform();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#3a0508";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.32 * (p.max - p.hp), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (p.charge > 0) {
        worldTransform();
        ctx.globalAlpha = 0.35 + p.charge * 0.65;
        ctx.fillStyle = "#ffd23f";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5 + p.charge * 4, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = p.charge * 0.6;
        ctx.strokeStyle = "#ffd23f";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 6 - p.charge * 4, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // orbs
    for (i = 0; i < orbs.length; i++) {
      var o = orbs[i];
      if (!o.on) continue;
      var pulse = 1 + Math.sin(o.t * 22) * 0.12;
      drawSprite(SPR.orb, o.x, o.y, 0, pulse, pulse);
    }

    // bombs (stretch with speed)
    for (i = 0; i < bombs.length; i++) {
      var b = bombs[i];
      if (!b.on) continue;
      var st = Math.min(0.35, b.vy / 2400);
      drawSprite(SPR.bomb, b.x, b.y, 0, 1 - st * 0.5, 1 + st);
    }

    // ship
    if (ship.alive) {
      var bob = G.state === "running" || G.state === "paused" ? Math.sin(G.t * 3.2) * 1.4 : 0;
      var sq = ship.squash;
      drawSprite(SPR.ship, ship.x, SHIP_Y + bob - sq * 3, ship.tilt, 1 + sq * 0.18, 1 - sq * 0.22);
      if (ship.flash > 0) {
        ctx.globalAlpha = Math.min(1, ship.flash * 1.4);
        drawSprite(SPR.shipHit, ship.x, SHIP_Y + bob, ship.tilt, 1.05, 1.05);
        ctx.globalAlpha = 1;
      }
    }

    // rings + particles, additive
    worldTransform();
    ctx.globalCompositeOperation = "lighter";
    for (i = 0; i < rings.length; i++) {
      var rg = rings[i];
      if (!rg.on) continue;
      var t = rg.t / rg.dur;
      var e = 1 - Math.pow(1 - t, 3);
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = PAL[rg.c];
      ctx.lineWidth = rg.w * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, Math.max(0.5, rg.r * e), 0, TAU);
      ctx.stroke();
      if (t < 0.25 && rg.c === C_WHITE) {
        ctx.globalAlpha = (0.25 - t) * 2.4;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r * 0.45 * (1 - t), 0, TAU);
        ctx.fill();
      }
    }
    for (var col = 0; col < PAL.length; col++) {
      ctx.fillStyle = PAL[col];
      for (i = 0; i < PN; i++) {
        if (!pOn[i] || pC[i] !== col) continue;
        var life = 1 - pT[i] / pD[i];
        var s = pS[i] * (0.4 + life * 0.6);
        ctx.globalAlpha = life;
        ctx.fillRect(pX[i] - s / 2, pY[i] - s / 2, s, s);
      }
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;

    // score popups
    ctx.textBaseline = "middle";
    for (i = 0; i < pops.length; i++) {
      var pp = pops[i];
      if (!pp.on) continue;
      var pt = pp.t / pp.dur;
      var popS = pt < 0.15 ? 0.6 + (pt / 0.15) * 0.6 : pt < 0.25 ? 1.2 - ((pt - 0.15) / 0.1) * 0.2 : 1;
      ctx.setTransform(pr * popS, 0, 0, pr * popS, (pp.x + ox) * pr, (pp.y + oy) * pr);
      ctx.globalAlpha = pt > 0.7 ? 1 - (pt - 0.7) / 0.3 : 1;
      text(pp.text, 0, 0, PAL[pp.c], pp.big ? F.popBig : F.pop);
    }
    ctx.globalAlpha = 1;

    // screen texts (no shake)
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    if (G.state !== "idle") {
      var secs = Math.max(0, Math.min(ROUND, Math.ceil(G.time)));
      var low = secs <= 10 && G.state === "running" && G.cd <= 0;
      text(TIME_TXT[secs], W - 14, 22, low && Math.floor(G.t * 4) % 2 ? "#ff2b2b" : "#f6f6f6", F.hud, "right");
      var m2 = multFor(G.streak);
      if (m2 >= 2) {
        var cp = 1 + G.comboPop * 0.35;
        ctx.setTransform(pr * cp, 0, 0, pr * cp, 14 * pr, 22 * pr);
        text(COMBO_TXT[m2], 0, 0, "#ffd23f", F.hud, "left");
        ctx.setTransform(pr, 0, 0, pr, 0, 0);
      }
    }
    if (G.banner) {
      var bt = G.bannerT / G.bannerDur;
      var bs = (bt < 0.18 ? 1.5 - (bt / 0.18) * 0.5 : 1) * G.bannerFit;
      ctx.globalAlpha = bt > 0.75 ? 1 - (bt - 0.75) / 0.25 : 1;
      ctx.setTransform(pr * bs, 0, 0, pr * bs, (W / 2) * pr, LH * 0.4 * pr);
      ctx.font = F.banner;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(0,240,255,0.55)";
      ctx.fillText(G.banner, -3, 0);
      ctx.fillStyle = "rgba(255,43,43,0.8)";
      ctx.fillText(G.banner, 3, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(G.banner, 0, 0);
      ctx.globalAlpha = 1;
      ctx.setTransform(pr, 0, 0, pr, 0, 0);
    }

    // damage flashes
    if (G.flash > 0) {
      ctx.globalAlpha = G.flash * (reduced() ? 0.35 : 0.8);
      ctx.fillStyle = grad.flash;
      ctx.fillRect(0, 0, W, LH);
    }
    if (G.edgeL > 0) {
      ctx.globalAlpha = G.edgeL;
      ctx.fillStyle = grad.edgeL;
      ctx.fillRect(0, 0, 90, LH);
    }
    if (G.edgeR > 0) {
      ctx.globalAlpha = G.edgeR;
      ctx.fillStyle = grad.edgeR;
      ctx.fillRect(W - 90, 0, 90, LH);
    }
    ctx.globalAlpha = 1;

    if (debug) renderDebug();
  }

  function renderDebug() {
    var i;
    var n = 0;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0,240,255,0.9)";
    ctx.beginPath();
    ctx.arc(ship.x, SHIP_Y, SHIP_R, 0, TAU);
    ctx.stroke();
    for (i = 0; i < polys.length; i++) {
      if (!polys[i].on) continue;
      n++;
      ctx.beginPath();
      ctx.arc(polys[i].x, polys[i].y, polys[i].r, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,210,63,0.9)";
    for (i = 0; i < bombs.length; i++) {
      if (!bombs[i].on) continue;
      n++;
      ctx.beginPath();
      ctx.arc(bombs[i].x, bombs[i].y, BLAST, 0, TAU);
      ctx.stroke();
    }
    for (i = 0; i < orbs.length; i++) if (orbs[i].on) n++;
    var live = 0;
    for (i = 0; i < PN; i++) live += pOn[i];
    ctx.strokeStyle = "rgba(0,240,255,0.35)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, PTOP);
    ctx.lineTo(W, PTOP);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = F.debug;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(0,240,255,0.95)";
    ctx.fillText("PolybomberWeb.Update()  " + Math.round(fps) + " fps  entities " + n + "  particles " + live + "/" + PN, 10, LH - 70);
  }

  /* ---------- HUD (DOM, only touched when a value changes) -------------- */
  var hudLast = { level: -1, score: -1, e: -1, s: -1, tilt: 0 };
  function syncHud() {
    var e = Math.floor(G.energy + 1e-6);
    var s = Math.max(0, Math.ceil(G.shield));
    if (G.level !== hudLast.level) {
      hudLast.level = G.level;
      setText(ui.level, String(G.level));
    }
    if (G.score !== hudLast.score) {
      hudLast.score = G.score;
      setText(ui.score, String(G.score));
    }
    if (e !== hudLast.e) {
      hudLast.e = e;
      setText(ui.energyNum, e + "/" + MAX_E);
      if (ui.energy) ui.energy.style.setProperty("--v", String(e / MAX_E));
    }
    if (s !== hudLast.s) {
      hudLast.s = s;
      setText(ui.shieldNum, s + "/" + MAX_S);
      if (ui.shield) ui.shield.style.setProperty("--v", String(s / MAX_S));
      if (ui.shieldBar) ui.shieldBar.classList.toggle("is-low", s <= 3);
    }
    var tilt = 0;
    if (G.state === "running" && Math.abs(ship.vx) > W * 0.12) tilt = ship.vx > 0 ? 1 : -1;
    if (tilt !== hudLast.tilt && ui.stick) {
      hudLast.tilt = tilt;
      ui.stick.style.setProperty("--tilt", tilt * 18 + "deg");
    }
  }

  var classTimers = [];
  function flashClass(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    var id = setTimeout(function () {
      el.classList.remove(cls);
    }, ms);
    classTimers.push(id);
    if (classTimers.length > 20) classTimers.shift();
  }

  /* ---------- the loop --------------------------------------------------- */
  var raf = 0;
  var last = 0;
  var acc = 0;
  var visible = false;

  function canRun() {
    return (G.state === "running" || G.state === "ending") && visible && !document.hidden;
  }

  function kick() {
    if (!raf && canRun()) {
      last = 0;
      raf = window.requestAnimationFrame(frame);
    }
  }

  function frame(now) {
    raf = 0;
    if (!canRun()) return;
    if (!last) last = now - 16.7;
    var dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (dt > 0) fps += (1 / dt - fps) * 0.08;
    if (G.hitstop > 0) {
      G.hitstop -= dt;
    } else {
      acc += dt;
      var steps = 0;
      while (acc >= STEP && steps < 14) {
        update(STEP);
        acc -= STEP;
        steps++;
      }
      if (steps >= 14) acc = 0;
    }
    render();
    syncHud();
    if (canRun()) raf = window.requestAnimationFrame(frame);
  }

  /* ---------- attract mode (behind PRESS START) ---------------------------
     Reduced motion: one static frame. Otherwise a light demo loop (30 fps cap) that runs only
     while idle + on screen + tab shown: the ship sweeps, the polygons creep along the rim at 30 %
     speed and respawn when they leave, and every 1.8 s a demo bomb pops the nearest one through
     the normal explosion/particle code. No score, no HUD, no sfx, no achievements. */
  var DEMO_SPEED = 0.3;
  var DEMO_DROP = 1.8;
  var DEMO_COUNT = 4;
  var DEMO_KINDS = [4, 3, 5, 4, 3, 6];
  var demo = { t: 0, dropT: 0, spawnT: 0, kind: 0 };
  var idleRaf = 0;
  var idleTimer = 0;
  var idleLast = 0;

  function initDemoPoly(p, n, dir, x0, theta, age) {
    var T = TYPES[n];
    p.on = true;
    p.n = n;
    p.r = T.r;
    p.side = 2 * T.r * Math.sin(Math.PI / n);
    p.hp = p.max = T.hp;
    p.dir = dir;
    p.x0 = x0;
    p.theta = theta;
    p.omega = (((W + T.r * 2.2) / T.cross) / p.side) * (TAU / n);
    p.fireT = 0;
    p.age = age;
    p.flash = 0;
    p.pop = 0;
    p.charge = 0;
    placePoly(p);
  }

  function attract() {
    reset();
    G.state = "idle";
    var start0 = [
      [0.17, 4, 1, 0.5],
      [0.36, 3, 1, 2.2],
      [0.63, 5, -1, 1.3],
      [0.85, 4, -1, 0.9],
    ];
    for (var i = 0; i < start0.length; i++) {
      var p = take(polys);
      if (!p) break;
      initDemoPoly(p, start0[i][1], start0[i][2], W * start0[i][0], start0[i][3], 1);
    }
    ship.x = W * 0.42;
    var b = take(bombs);
    if (b) {
      b.on = true;
      b.x = ship.x;
      b.y = SHIP_Y + 120;
      b.vx = 0;
      b.vy = 700;
      b.tgt = null;
    }
    // the sweep starts where the static frame has the ship (0.42 W)
    demo.t = Math.asin((0.42 - 0.5) / 0.32) / 0.6;
    demo.dropT = 1;
    demo.spawnT = 0;
    render();
    syncHud();
    kickIdle();
  }

  function demoTarget() {
    var best = null;
    var bd = 1e9;
    for (var i = 0; i < polys.length; i++) {
      var p = polys[i];
      if (!p.on || p.x < 8 || p.x > W - 8) continue;
      var d = Math.abs(p.x - ship.x);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    // a bomb can drift ~0.45 W while it falls: only drop when the target is in reach
    return best && bd < W * 0.45 ? best : null;
  }

  function demoBlast(b, x, y) {
    b.on = false;
    blastFx(x, y);
    for (var i = 0; i < polys.length; i++) {
      var p = polys[i];
      if (!p.on) continue;
      var dx = p.x - x;
      var dy = p.y - y;
      var rr = BLAST + p.r * 0.6;
      if (dx * dx + dy * dy <= rr * rr) popFx(p);
    }
  }

  function demoUpdate(dt) {
    var i;
    demo.t += dt;
    // ship: slow sweep, leans into the motion
    var nx = W * (0.5 + 0.32 * Math.sin(demo.t * 0.6));
    var vx = (nx - ship.x) / dt;
    ship.x = nx;
    ship.vx = vx;
    ship.tilt += (Pype.clamp(vx / (W * 0.4), -1, 1) * 0.32 - ship.tilt) * Math.min(1, dt * 14);
    ship.squash = Math.max(0, ship.squash - dt * 6);
    // polygons creep along the rim and come back in when they leave
    var alive = 0;
    for (i = 0; i < polys.length; i++) {
      var p = polys[i];
      if (!p.on) continue;
      p.age += dt;
      p.pop = Math.max(0, p.pop - dt * 6);
      p.theta += p.omega * DEMO_SPEED * dt;
      placePoly(p);
      if ((p.dir > 0 && p.x > W + p.r * 1.2) || (p.dir < 0 && p.x < -p.r * 1.2)) {
        initDemoPoly(p, p.n, p.dir, p.dir > 0 ? -p.r * 1.1 : W + p.r * 1.1, 0, 0);
      }
      alive++;
    }
    // popped ones are replaced from the edges, one at a time
    if (alive < DEMO_COUNT) {
      demo.spawnT -= dt;
      if (demo.spawnT <= 0) {
        var np = take(polys);
        if (np) {
          var n = DEMO_KINDS[demo.kind++ % DEMO_KINDS.length];
          var dir = demo.kind % 2 ? 1 : -1;
          // enter a little way in, so the 30 % creep does not leave the middle empty
          initDemoPoly(np, n, dir, dir > 0 ? W * 0.06 : W * 0.94, 0, 0);
        }
        demo.spawnT = 0.7;
      }
    }
    // a bomb every 1.8 s, guided onto the nearest polygon
    demo.dropT -= dt;
    if (demo.dropT <= 0) {
      var tgt = demoTarget();
      var b = tgt ? take(bombs) : null;
      if (b) {
        b.on = true;
        b.x = ship.x;
        b.y = SHIP_Y + 12;
        b.vx = 0;
        b.vy = 150;
        b.trail = 0;
        b.tgt = tgt;
        ship.squash = 1;
        demo.dropT = DEMO_DROP;
      } else {
        demo.dropT = 0.1; // nothing in reach yet: try again shortly
      }
    }
    for (i = 0; i < bombs.length; i++) {
      var bb = bombs[i];
      if (!bb.on) continue;
      var t = bb.tgt;
      if (t && t.on) {
        // steer so the bomb meets the target when it reaches the target's height
        var dy = t.y - bb.y;
        var tLeft = dy > 0 ? (-bb.vy + Math.sqrt(bb.vy * bb.vy + 2 * GRAVITY * dy)) / GRAVITY : 0.02;
        bb.vx = Pype.clamp((t.x - bb.x) / Math.max(0.05, tLeft), -W * 0.9, W * 0.9);
      }
      bb.vy += GRAVITY * dt;
      bb.x += bb.vx * dt;
      bb.y += bb.vy * dt;
      bb.trail -= dt;
      if (bb.trail <= 0) {
        bb.trail = 0.018;
        particle(bb.x + (Math.random() - 0.5) * 3, bb.y - 7, 0, -30, 0.22, 2.2, C_WHITE, 0);
      }
      var hit = false;
      for (var j = 0; j < polys.length && !hit; j++) {
        var q = polys[j];
        if (!q.on) continue;
        var ddx = q.x - bb.x;
        var ddy = q.y - bb.y;
        var rr = q.r + 5;
        if (ddx * ddx + ddy * ddy < rr * rr) hit = true;
      }
      if (hit) demoBlast(bb, bb.x, bb.y);
      else {
        var sy = surfaceY(bb.x) - 3;
        if (bb.y >= sy) demoBlast(bb, bb.x, sy);
      }
    }
    updateFx(dt);
  }

  function canIdle() {
    return G.state === "idle" && visible && !document.hidden && !reduced();
  }

  function kickIdle() {
    if (!idleRaf && !idleTimer && canIdle()) {
      idleLast = 0;
      idleRaf = window.requestAnimationFrame(idleFrame);
    }
  }

  function stopIdle() {
    if (idleRaf) window.cancelAnimationFrame(idleRaf);
    if (idleTimer) clearTimeout(idleTimer);
    idleRaf = 0;
    idleTimer = 0;
  }

  function idleNext() {
    idleTimer = 0;
    if (canIdle()) idleRaf = window.requestAnimationFrame(idleFrame);
  }

  // 30 fps cap. The next frame is requested ~30 ms later instead of skipping frames inside a
  // display-rate rAF chain: every requested frame is a main-thread frame (style + paint for the
  // whole page), so the demo costs 30 of them per second, not 60-144.
  function idleFrame(now) {
    idleRaf = 0;
    if (!canIdle()) return;
    var ms = idleLast ? now - idleLast : 33;
    idleLast = now;
    var dt = Math.min(0.1, ms / 1000);
    demoUpdate(dt / 2); // two half steps keep the bomb physics smooth
    demoUpdate(dt / 2);
    render();
    idleTimer = setTimeout(idleNext, 30);
  }

  function redrawIdle() {
    if (G.state === "idle") {
      // a running demo redraws itself next frame (a reset here would make it jump)
      if (canIdle()) kickIdle();
      else attract();
    } else if (G.state !== "running" && G.state !== "ending") render();
  }

  /* ---------- input ------------------------------------------------------ */
  var ptr = { id: -1, downX: 0, downT: 0, drag: false };

  function toLogical(clientX) {
    var r = canvas.getBoundingClientRect();
    if (!r.width) return W / 2;
    return Pype.clamp(((clientX - r.left) / r.width) * W, 0, W);
  }

  canvas.addEventListener("pointerdown", function (e) {
    if (G.state !== "running") return;
    try {
      stage.focus({ preventScroll: true });
    } catch (err) {
      /* ignore */
    }
    var x = toLogical(e.clientX);
    input.left = input.right = false;
    if (e.pointerType === "mouse") {
      if (e.button !== 0) return;
      ship.target = x;
      queueDrop();
      return;
    }
    if (ptr.id !== -1 && ptr.id !== e.pointerId) {
      dropBomb(); // second finger: drop right away
      return;
    }
    ptr.id = e.pointerId;
    ptr.downX = e.clientX;
    ptr.downT = Date.now();
    ptr.drag = false;
    ship.target = x;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err2) {
      /* ignore */
    }
  });

  canvas.addEventListener(
    "pointermove",
    function (e) {
      if (G.state !== "running") return;
      if (e.pointerType === "mouse") {
        if (!input.left && !input.right) ship.target = toLogical(e.clientX);
        return;
      }
      if (e.pointerId !== ptr.id) return;
      if (Math.abs(e.clientX - ptr.downX) > 10) ptr.drag = true;
      ship.target = toLogical(e.clientX);
    },
    { passive: true }
  );

  function endPointer(e) {
    if (e.pointerId !== ptr.id) return;
    var tap = !ptr.drag && Date.now() - ptr.downT < 450;
    ptr.id = -1;
    if (tap && e.type === "pointerup" && G.state === "running") queueDrop();
  }
  canvas.addEventListener("pointerup", endPointer, { passive: true });
  canvas.addEventListener("pointercancel", endPointer, { passive: true });

  stage.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var k = e.key;
    // buttons inside the cabinet keep Space/Enter; P/Esc work anywhere inside it
    var isPauseKey = k === "p" || k === "P" || k === "Escape";
    if (e.target !== stage && !(isPauseKey && stage.contains(e.target))) return;
    if (G.state === "running") {
      if (k === "ArrowLeft" || k === "a" || k === "A") {
        input.left = true;
        ship.target = -1;
        e.preventDefault();
      } else if (k === "ArrowRight" || k === "d" || k === "D") {
        input.right = true;
        ship.target = -1;
        e.preventDefault();
      } else if (k === " " || k === "Spacebar" || k === "Enter") {
        e.preventDefault();
        if (!e.repeat) dropBomb();
      } else if (k === "p" || k === "P" || k === "Escape") {
        e.preventDefault();
        pause(false);
      }
    } else if (G.state === "paused") {
      if (k === "p" || k === "P" || (e.target === stage && (k === " " || k === "Enter"))) {
        e.preventDefault();
        resume();
      }
    } else if (G.state === "idle" || G.state === "over") {
      if (k === " " || k === "Enter") {
        e.preventDefault();
        start();
      }
    }
  });

  stage.addEventListener("keyup", function (e) {
    var k = e.key;
    if (k === "ArrowLeft" || k === "a" || k === "A") input.left = false;
    else if (k === "ArrowRight" || k === "d" || k === "D") input.right = false;
  });

  stage.addEventListener("blur", function () {
    input.left = input.right = false;
  });

  if (ui.startBtn) ui.startBtn.addEventListener("click", start);
  if (ui.retryBtn) ui.retryBtn.addEventListener("click", start);
  if (ui.resumeBtn) ui.resumeBtn.addEventListener("click", resume);

  /* ---------- visibility, resize, bus ----------------------------------- */
  Pype.onVisible(
    stage,
    function (vis, entry) {
      var was = visible;
      visible = !!vis && (!entry || entry.intersectionRatio >= 0.2);
      // auto-pause only when a visible game scrolls away (not while it scrolls in)
      if (was && !visible && G.state === "running") pause(true);
      kick();
      kickIdle();
    },
    { threshold: [0, 0.2, 0.5] }
  );

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (G.state === "running") pause(true);
    } else {
      kick();
      kickIdle();
    }
  });

  // the dev console covers the cabinet and takes the keyboard; a blurred window takes the input
  // away too: pause the round (the normal pause screen, Resume continues)
  Pype.on("console:toggle", function (d) {
    if (d && d.open && G.state === "running") pause(true);
  });
  window.addEventListener("blur", function () {
    if (G.state === "running") pause(true);
  });

  // reduced motion switched on live: back to the static attract frame (and vice versa)
  Pype.on("motion:change", function () {
    if (G.state !== "idle") return;
    if (reduced()) {
      stopIdle();
      attract();
    } else kickIdle();
  });

  var resizeQueued = false;
  function onResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(function () {
      resizeQueued = false;
      if (measure()) redrawIdle();
    });
  }
  if ("ResizeObserver" in window) {
    var ro = new ResizeObserver(onResize);
    ro.observe(stage);
    ro.observe(canvas);
  }
  window.addEventListener("resize", onResize, { passive: true });

  Pype.on("debug:toggle", function (d) {
    debug = !!(d && d.on);
    if (!canRun()) render();
  });

  Pype.on("pb:start", function () {
    if (G.state === "running" || G.state === "ending") return;
    try {
      stage.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
    } catch (e) {
      stage.scrollIntoView();
    }
    if (G.state === "paused") resume();
    else start({ noFit: true });
  });

  // read-only peek for the dev console and tests
  Pype.pb = {
    start: start,
    snapshot: function () {
      return {
        state: G.state,
        score: G.score,
        level: G.level,
        energy: Math.floor(G.energy),
        shield: G.shield,
        time: Math.ceil(G.time),
        kills: G.kills,
        shots: G.shots,
        streak: G.streak,
        W: W,
      };
    },
  };

  /* ---------- CRT power-on + boot --------------------------------------- */
  if (reduced()) {
    cab.classList.add("is-on");
  } else {
    var offOn = null;
    var turnedOn = false;
    offOn = Pype.onVisible(
      cab,
      function (vis, entry) {
        if (turnedOn || !vis || (entry && entry.intersectionRatio < 0.25)) return;
        turnedOn = true;
        cab.classList.add("is-on");
        if (offOn) offOn();
      },
      { threshold: [0, 0.25] }
    );
    if (turnedOn && offOn) offOn();
  }

  setText(ui.hi, pad6(bestScore()));
  measure();
  attract();
  show(ui.start);

  if (document.fonts && document.fonts.load) {
    Promise.all([
      document.fonts.load('700 16px "Monocraft"'),
      document.fonts.load('italic 900 16px "Noto Sans"'),
    ])
      .then(function () {
        if (!canRun()) redrawIdle();
      })
      .catch(function () {
        /* fonts are optional */
      });
  }
})();
