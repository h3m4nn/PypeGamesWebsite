/* ==========================================================================
   PypeGames – hero.js (World 0: the studio / title screen)
   - art placement: the ridge always clears the logo (--hero-oy / --hero-dy)
   - scroll parallax + soft-focus, pointer parallax on desktop
   - star canvas: twinkling stars, shooting stars you can catch (Stargazer)
   - gear-G: spring spin on click/tap/Enter (hover only lights it up), combos, Spin Doctor at 10
   - boot console (once per session), live pointer coordinates, FPS
   - Steam Next Fest ticker + hero pill text by festival state, ticker pause toggle
   - PRESS START: flash + coin, then the link's own jump to World 1 (also Enter/Space at the top)
   Classic script, talks to other modules only through window.Pype.
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  var hero = document.querySelector('[data-js="hero"]');
  if (!Pype || !hero) return;

  function q(sel) {
    return hero.querySelector(sel);
  }
  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }
  function rand(a, b) {
    return a + Math.random() * (b - a);
  }
  function pad(n, len) {
    var s = String(Math.max(0, Math.round(n)));
    while (s.length < len) s = "0" + s;
    return s;
  }
  function mq(query) {
    return window.matchMedia ? window.matchMedia(query) : { matches: false };
  }
  function reduced() {
    return !!Pype.reducedMotion;
  }
  function nowMs() {
    return window.performance && performance.now ? performance.now() : Date.now();
  }

  var inner = q(".hero__inner");
  var logo = q('[data-js="hero-logo"]');
  var title = q(".hero__title");
  var spinEl = q('[data-js="hero-spin"]');
  var gearBtn = q('[data-js="hero-gear"]');
  var canvas = q('[data-js="hero-stars"]');
  var copy = q(".hero__copy");
  var fx = q('[data-js="hero-fx"]');
  var fpsEl = q('[data-js="hero-fps"]');
  var coordsEl = q('[data-js="hero-coords"]');
  var bootEl = q('[data-js="hero-boot"]');
  var ticker = q('[data-js="hero-ticker"]');
  var track = q('[data-js="hero-ticker-track"]');
  var badge = q('[data-js="hero-ticker-badge"]');
  var tickerPause = q('[data-js="hero-ticker-pause"]');
  var festText = q('[data-js="hero-fest-text"]');
  var startLink = q('[data-js="hero-start"]');
  var finePointer = mq("(hover: hover) and (pointer: fine)");

  var state = {
    visible: true,
    running: false,
    raf: 0,
    heroTop: 0,
    heroW: 0,
    heroH: 0,
    debug: false,
  };

  /* ======================================================================
     1. Art placement: keep the mountain ridge below the logo
     Ridge profile of the mountain art: highest opaque row per 1/80 of the
     width, in 1/1000 of the image height (measured from mountains-2560).
     ====================================================================== */
  var RIDGE = [
    588, 579, 569, 553, 538, 522, 519, 529, 552, 573, 591, 608, 608, 609, 610, 597, 586, 587, 589, 576,
    559, 541, 535, 526, 510, 488, 463, 453, 437, 428, 431, 450, 474, 500, 524, 527, 520, 527, 550, 572,
    591, 592, 580, 581, 586, 572, 556, 543, 544, 560, 574, 591, 607, 618, 606, 601, 607, 594, 579, 562,
    544, 535, 538, 551, 570, 592, 606, 613, 607, 594, 578, 576, 569, 575, 586, 598, 608, 615, 612, 621,
  ];
  var OVER = 48; // must match --hero-over
  var POS_X = 0.38; // must match object-position x

  function placeArt() {
    if (!logo || !inner) return;
    var W = state.heroW;
    var H = state.heroH;
    if (!W || !H) return;
    var BW = W + 2 * OVER;
    var BH = H + 2 * OVER;
    var s = Math.max(BW / 1280, BH / 720);
    var imgW = 1280 * s;
    var imgH = 720 * s;
    var crop = Math.max(0, imgH - BH); // vertical overflow of the cover-scaled art
    var imgLeft = -OVER + POS_X * (BW - imgW);

    // logo rest box in hero coordinates (offset* ignore transforms)
    var lx = inner.offsetLeft + logo.offsetLeft;
    var ly = inner.offsetTop + logo.offsetTop;
    var lw = logo.offsetWidth;
    var lh = logo.offsetHeight;
    if (!lw || !lh) return;

    var n = RIDGE.length;
    var i0 = clamp(Math.floor(((lx - imgLeft) / imgW) * n) - 1, 0, n - 1);
    var i1 = clamp(Math.ceil(((lx + lw - imgLeft) / imgW) * n) + 1, 0, n - 1);
    var peak = 1000;
    for (var i = i0; i <= i1; i++) peak = Math.min(peak, RIDGE[i]);
    peak /= 1000;

    var need = ly + lh + 18 + H * 0.025; // ridge must start below this line
    // ridge y = -OVER + oy + peak * imgH (+ dy); oy in [-crop, 0] (bottom … top anchored)
    var oy = clamp(need + OVER - peak * imgH, -crop, 0);
    var ridgeY = -OVER + oy + peak * imgH;
    var dy = clamp(need - ridgeY, 0, 40);
    hero.style.setProperty("--hero-oy", oy.toFixed(1) + "px");
    hero.style.setProperty("--hero-dy", dy.toFixed(1) + "px");
  }

  function measure() {
    state.heroW = hero.clientWidth;
    state.heroH = hero.clientHeight;
    hero.style.setProperty("--hero-h", state.heroH + "px"); // for the touch-screen scroll timeline (hero.css)
    var r = hero.getBoundingClientRect();
    state.heroTop = r.top + (window.pageYOffset || document.documentElement.scrollTop || 0);
  }

  var layoutQueued = false;
  function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    window.requestAnimationFrame(function () {
      layoutQueued = false;
      measure();
      placeArt();
      sizeCanvas();
      fitTicker();
      applyScroll(true);
    });
  }

  /* ======================================================================
     2. Scroll parallax (+ soft focus via CSS) and pointer parallax
     ====================================================================== */
  var lastS = -1;
  var scrollQueued = false;

  function applyScroll(force) {
    scrollQueued = false;
    if (reduced()) {
      if (lastS !== 0) {
        hero.style.setProperty("--hero-s", "0");
        hero.style.setProperty("--hero-p", "0");
        hero.classList.remove("is-leaving");
        lastS = 0;
      }
      return;
    }
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var sMax = state.heroH || 1;
    var s = clamp(y - state.heroTop, 0, sMax);
    if (!force && Math.abs(s - lastS) < 0.5) return;
    lastS = s;
    hero.style.setProperty("--hero-s", s.toFixed(1));
    hero.style.setProperty("--hero-p", (s / sMax).toFixed(3));
    hero.classList.toggle("is-leaving", s > 8);
  }

  function onScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    window.requestAnimationFrame(function () {
      applyScroll(false);
    });
  }

  var par = { tx: 0, ty: 0, cx: 0, cy: 0, wx: 9, wy: 9 };
  var pointer = { x: -1, y: -1, pageY: -1, dirty: false };

  function parallaxOn() {
    return finePointer.matches && !reduced();
  }

  function onPointerMove(e) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.pageY = e.pageY;
    pointer.dirty = true;
    if (!state.visible) return;
    if (parallaxOn()) {
      var w = window.innerWidth || 1;
      var h = window.innerHeight || 1;
      par.tx = clamp((e.clientX / w - 0.5) * 2, -1, 1);
      par.ty = clamp((e.clientY / h - 0.5) * 2, -1, 1);
    }
    if (!state.running) drawCoords();
    if (ctx) starNear(e.clientX, e.clientY);
  }

  function onPointerOut(e) {
    if (!e.relatedTarget) {
      par.tx = 0;
      par.ty = 0;
    }
  }

  function stepParallax(dt) {
    if (!parallaxOn()) return;
    var k = 1 - Math.exp(-dt * 4.5);
    par.cx += (par.tx - par.cx) * k;
    par.cy += (par.ty - par.cy) * k;
    if (Math.abs(par.cx - par.wx) > 0.002 || Math.abs(par.cy - par.wy) > 0.002) {
      par.wx = par.cx;
      par.wy = par.cy;
      hero.style.setProperty("--hero-mx", par.cx.toFixed(3));
      hero.style.setProperty("--hero-my", par.cy.toFixed(3));
    }
  }

  function resetParallax() {
    par.tx = par.ty = par.cx = par.cy = 0;
    par.wx = par.wy = 0;
    hero.style.setProperty("--hero-mx", "0");
    hero.style.setProperty("--hero-my", "0");
  }

  var coordsShown = "";
  function drawCoords() {
    if (!coordsEl || !pointer.dirty) return;
    pointer.dirty = false;
    var y = pointer.pageY - state.heroTop;
    if (y < 0 || y > state.heroH) return;
    var txt = "X " + pad(pointer.x, 4) + " · Y " + pad(y, 4);
    if (txt !== coordsShown) {
      coordsShown = txt;
      coordsEl.textContent = txt;
    }
  }

  /* ======================================================================
     3. Star canvas: twinkles, shooting stars, sparkle bursts
     ====================================================================== */
  var ctx = null;
  var cv = { w: 0, h: 0, dpr: 1 };
  var stars = [];
  var shooters = [];
  var sparks = [];
  var rings = [];
  var nextShot = 0;
  var lastDraw = 0;
  var STAR_COLORS = ["#ffffff", "#c9fbff", "#8af8ff", "#ffe9a8"];

  function canvasWanted() {
    return !!canvas && !reduced();
  }

  function sizeCanvas() {
    if (!canvasWanted()) return;
    if (!ctx) {
      try {
        ctx = canvas.getContext("2d");
      } catch (e) {
        ctx = null;
      }
      if (!ctx) return;
    }
    var w = canvas.clientWidth;
    var h = canvas.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === cv.w && h === cv.h && dpr === cv.dpr) return;
    cv.w = w;
    cv.h = h;
    cv.dpr = dpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
    lastDraw = 0;
  }

  function buildStars() {
    stars = [];
    var count = clamp(Math.round((cv.w * cv.h) / 6500), 40, 180);
    for (var i = 0; i < count; i++) {
      var big = Math.random() < 0.12;
      stars.push({
        x: Math.random() * cv.w,
        // denser near the top: the horizon is bright, stars fade into it
        y: Math.pow(Math.random(), 1.35) * cv.h * 0.96,
        r: big ? rand(1.1, 1.8) : rand(0.45, 1.05),
        a: rand(0.35, 0.95),
        sp: rand(0.6, 2.2),
        ph: Math.random() * Math.PI * 2,
        c: Math.random() < 0.08 ? 3 : Math.random() < 0.35 ? 1 + (Math.random() < 0.5 ? 1 : 0) : 0,
        big: big,
      });
    }
  }

  function spawnShooter() {
    if (!ctx || !cv.w) return;
    var dir = Math.random() < 0.5 ? 1 : -1;
    var ang = (rand(14, 40) * Math.PI) / 180;
    var speed = rand(440, 640);
    var x = dir === 1 ? rand(0.04, 0.55) * cv.w : rand(0.45, 0.96) * cv.w;
    // start below the fixed nav (clicks there never reach the hero)
    var yMin = Math.min(Math.max(cv.h * 0.05, 84), cv.h * 0.3);
    shooters.push({
      x: x,
      y: rand(yMin, Math.max(yMin + 40, cv.h * 0.4)),
      vx: Math.cos(ang) * speed * dir,
      vy: Math.sin(ang) * speed,
      len: rand(140, 240),
      age: 0,
      life: rand(1.15, 1.6),
    });
  }

  function scheduleShot(t, first) {
    nextShot = t + (first ? rand(2600, 4200) : rand(5000, 10000));
  }

  function tailOf(s) {
    var sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1;
    var l = s.len * Math.min(1, s.age / 0.28);
    return { x: s.x - (s.vx / sp) * l, y: s.y - (s.vy / sp) * l };
  }

  function shooterAlpha(s) {
    var a = Math.min(1, s.age / 0.15);
    var out = s.life - s.age;
    if (out < 0.4) a *= Math.max(0, out / 0.4);
    return a;
  }

  function burst(x, y) {
    for (var i = 0; i < 28; i++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = rand(50, 280);
      sparks.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        age: 0,
        life: rand(0.55, 1.15),
        size: rand(1.4, 3.6),
        c: i % 3 === 0 ? 3 : i % 3 === 1 ? 2 : 0,
      });
    }
    rings.push({ x: x, y: y, age: 0, life: 0.6 });
  }

  function drawFrame(t) {
    var dt = lastDraw ? Math.min(0.06, (t - lastDraw) / 1000) : 0.016;
    var busy = shooters.length || sparks.length || rings.length;
    if (lastDraw && !busy && t - lastDraw < 33) return; // twinkle-only frames at ~30 fps
    lastDraw = t;

    if (t >= nextShot) {
      spawnShooter();
      scheduleShot(t, false);
    }

    var c = ctx;
    var sec = t / 1000;
    c.clearRect(0, 0, cv.w, cv.h);

    // twinkling stars, one pass per color
    for (var col = 0; col < STAR_COLORS.length; col++) {
      c.fillStyle = STAR_COLORS[col];
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i];
        if (st.c !== col) continue;
        var tw = 0.5 + 0.5 * Math.sin(sec * st.sp + st.ph);
        c.globalAlpha = st.a * (0.25 + 0.75 * tw);
        if (st.big) {
          c.beginPath();
          c.arc(st.x, st.y, st.r, 0, Math.PI * 2);
          c.fill();
          if (tw > 0.8) {
            var L = st.r * 4.2 * (tw - 0.55);
            c.globalAlpha *= 0.7;
            c.fillRect(st.x - L, st.y - 0.4, L * 2, 0.8);
            c.fillRect(st.x - 0.4, st.y - L, 0.8, L * 2);
          }
        } else {
          c.fillRect(st.x - st.r, st.y - st.r, st.r * 2, st.r * 2);
        }
      }
    }

    // shooting stars
    for (var k = shooters.length - 1; k >= 0; k--) {
      var s = shooters[k];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.age > s.life || s.x < -300 || s.x > cv.w + 300 || s.y > cv.h + 200) {
        shooters.splice(k, 1);
        continue;
      }
      var a = shooterAlpha(s);
      var tl = tailOf(s);
      var g = c.createLinearGradient(tl.x, tl.y, s.x, s.y);
      g.addColorStop(0, "rgba(138,248,255,0)");
      g.addColorStop(0.7, "rgba(200,252,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,1)");
      c.globalAlpha = a;
      c.strokeStyle = g;
      c.lineWidth = 2;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(tl.x, tl.y);
      c.lineTo(s.x, s.y);
      c.stroke();
      var hg = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, 9);
      hg.addColorStop(0, "rgba(255,255,255,0.95)");
      hg.addColorStop(0.4, "rgba(138,248,255,0.45)");
      hg.addColorStop(1, "rgba(0,240,255,0)");
      c.fillStyle = hg;
      c.beginPath();
      c.arc(s.x, s.y, 9, 0, Math.PI * 2);
      c.fill();
      if (state.debug) {
        c.globalAlpha = 0.9;
        c.strokeStyle = "#ffe347";
        c.lineWidth = 1;
        c.setLineDash([4, 4]);
        c.beginPath();
        c.arc(s.x, s.y, HIT_HEAD, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
      }
    }

    // shockwave rings
    for (var r = rings.length - 1; r >= 0; r--) {
      var rg = rings[r];
      rg.age += dt;
      if (rg.age > rg.life) {
        rings.splice(r, 1);
        continue;
      }
      var p = rg.age / rg.life;
      c.globalAlpha = (1 - p) * 0.8;
      c.strokeStyle = "#8af8ff";
      c.lineWidth = 2 * (1 - p) + 0.5;
      c.beginPath();
      c.arc(rg.x, rg.y, 6 + 54 * (1 - Math.pow(1 - p, 3)), 0, Math.PI * 2);
      c.stroke();
    }

    // sparkle burst (4-point sparkles with drag)
    for (var j = sparks.length - 1; j >= 0; j--) {
      var sp = sparks[j];
      sp.age += dt;
      if (sp.age > sp.life) {
        sparks.splice(j, 1);
        continue;
      }
      var drag = Math.exp(-dt * 3.2);
      sp.vx *= drag;
      sp.vy = sp.vy * drag + 40 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      var q2 = 1 - sp.age / sp.life;
      var z = sp.size * (0.4 + q2);
      c.globalAlpha = q2;
      c.fillStyle = STAR_COLORS[sp.c];
      c.fillRect(sp.x - z, sp.y - z * 0.16, z * 2, z * 0.32);
      c.fillRect(sp.x - z * 0.16, sp.y - z, z * 0.32, z * 2);
    }
    c.globalAlpha = 1;
  }

  // generous hit area: 46 px around the trail, 60 px around the head (CSS px)
  var HIT_TRAIL = 46;
  var HIT_HEAD = 60;

  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax;
    var dy = by - ay;
    var l2 = dx * dx + dy * dy || 1;
    var t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
    var x = ax + t * dx - px;
    var y = ay + t * dy - py;
    return Math.sqrt(x * x + y * y);
  }

  function hitShooter(clientX, clientY) {
    if (!ctx || !shooters.length) return -1;
    var r = canvas.getBoundingClientRect();
    var px = clientX - r.left;
    var py = clientY - r.top;
    for (var i = shooters.length - 1; i >= 0; i--) {
      var s = shooters[i];
      if (shooterAlpha(s) < 0.08) continue;
      var tl = tailOf(s);
      var dh = Math.sqrt((px - s.x) * (px - s.x) + (py - s.y) * (py - s.y));
      if (dh < HIT_HEAD || distSeg(px, py, tl.x, tl.y, s.x, s.y) < HIT_TRAIL) return i;
    }
    return -1;
  }

  var nearOn = false;
  function starNear(clientX, clientY) {
    var near = hitShooter(clientX, clientY) !== -1;
    if (near !== nearOn) {
      nearOn = near;
      hero.classList.toggle("is-star-near", near);
    }
  }

  function onPointerDown(e) {
    if (!ctx || !shooters.length) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest("a, button, input, textarea, select")) return;
    var i = hitShooter(e.clientX, e.clientY);
    if (i === -1) return;
    var s = shooters[i];
    shooters.splice(i, 1);
    burst(s.x, s.y);
    var hr = hero.getBoundingClientRect();
    popup(e.clientX - hr.left, e.clientY - hr.top - 18, "+1 WISH", "cyan");
    nearOn = false;
    hero.classList.remove("is-star-near");
    Pype.sfx.play("blip");
    if (!sent.star) {
      sent.star = true;
      Pype.ach.unlock("stargazer");
    }
    Pype.emit("hero:star", { caught: true });
  }

  /* ======================================================================
     4. Main loop (only while the hero is on screen and the tab is visible)
     ====================================================================== */
  var lastT = 0;
  var fpsFrames = 0;
  var fpsT = 0;

  function loopWanted() {
    return state.visible && !document.hidden && !reduced() && (canvasWanted() || parallaxOn());
  }

  function frame(t) {
    state.raf = 0;
    if (!state.running) return;
    state.raf = window.requestAnimationFrame(frame);
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016;
    lastT = t;

    fpsFrames++;
    if (!fpsT) fpsT = t;
    if (t - fpsT >= 500) {
      if (fpsEl) fpsEl.textContent = "FPS " + pad((fpsFrames * 1000) / (t - fpsT), 2);
      fpsFrames = 0;
      fpsT = t;
    }

    stepParallax(dt);
    drawCoords();
    if (ctx && cv.w) drawFrame(t);
  }

  function updateRunning() {
    var want = loopWanted();
    hero.classList.toggle("is-off", !state.visible || document.hidden);
    if (want && !state.running) {
      state.running = true;
      lastT = 0;
      fpsT = 0;
      fpsFrames = 0;
      lastDraw = 0;
      var t = nowMs();
      if (!nextShot || nextShot < t) scheduleShot(t, !nextShot);
      if (fpsEl) fpsEl.hidden = false;
      state.raf = window.requestAnimationFrame(frame);
    } else if (!want && state.running) {
      state.running = false;
      if (state.raf) window.cancelAnimationFrame(state.raf);
      state.raf = 0;
      if (fpsEl) fpsEl.hidden = true;
      // a fresh sky when we come back: no half-finished shooting star
      shooters.length = 0;
      sparks.length = 0;
      rings.length = 0;
      nextShot = nowMs() + rand(3000, 6000);
    }
  }

  /* ======================================================================
     5. Gear-G: spring spin, combos, Spin Doctor
     ====================================================================== */
  var spin = { angle: 0, vel: 0, target: 0, raf: 0, last: 0, combo: 0, lastClick: 0 };
  var spins = parseInt(Pype.store.get("hero-spins", 0), 10) || 0;
  var sent = { spin: false, star: false }; // unlock each achievement once per page view

  function spinFrame(t) {
    spin.raf = 0;
    var dt = spin.last ? Math.min(0.034, (t - spin.last) / 1000) : 0.016;
    spin.last = t;
    var rm = reduced();
    var combo = spin.combo;
    var k = rm ? 260 : 95 * (1 + 0.55 * combo); // stiffness
    var zeta = rm ? 1 : 0.6; // damping ratio (< 1 overshoots: springy)
    var c = 2 * zeta * Math.sqrt(k);
    var maxV = rm ? 1100 : Math.min(3200, 1500 + combo * 320);
    // two sub-steps for a stable spring at low frame rates
    for (var i = 0; i < 2; i++) {
      var h = dt / 2;
      var acc = k * (spin.target - spin.angle) - c * spin.vel;
      spin.vel = clamp(spin.vel + acc * h, -maxV, maxV);
      spin.angle += spin.vel * h;
    }
    if (Math.abs(spin.target - spin.angle) < 0.25 && Math.abs(spin.vel) < 6) {
      // settled on a multiple of 360: back to exactly 0deg so the G stays readable
      spin.angle = 0;
      spin.target = 0;
      spin.vel = 0;
      spin.last = 0;
      spin.combo = 0;
      if (spinEl) spinEl.style.setProperty("--hero-spin", "0");
      return;
    }
    if (spinEl) spinEl.style.setProperty("--hero-spin", spin.angle.toFixed(2));
    spin.raf = window.requestAnimationFrame(spinFrame);
  }

  function doSpin() {
    var t = nowMs();
    spin.combo = t - spin.lastClick < 650 ? Math.min(spin.combo + 1, 8) : 0;
    spin.lastClick = t;
    spin.target += 360;
    if (!reduced()) spin.vel += 240 + spin.combo * 120; // a kick so it reacts at once
    if (!spin.raf) {
      spin.last = 0;
      spin.raf = window.requestAnimationFrame(spinFrame);
    }

    spins++;
    Pype.store.set("hero-spins", spins);
    Pype.emit("hero:spin", { spins: spins, combo: spin.combo });
    Pype.sfx.play("click");

    if (spin.combo >= 1 && !reduced() && gearBtn) {
      var b = gearBtn.getBoundingClientRect();
      var hr = hero.getBoundingClientRect();
      var label = "x" + (spin.combo + 1) + (spin.combo >= 5 ? " OVERCLOCK" : "");
      popup(b.left + b.width / 2 - hr.left, b.top - hr.top, label, spin.combo >= 5 ? "" : "cyan");
    }

    if (spins >= 10 && !sent.spin) {
      sent.spin = true;
      if (spins === 10) shake();
      Pype.ach.unlock("spin-doctor");
    }
  }

  function shake() {
    if (reduced() || !title || !title.animate) return;
    try {
      title.animate(
        [
          { transform: "translate(0, 0)" },
          { transform: "translate(-7px, 2px) rotate(-0.6deg)" },
          { transform: "translate(6px, -2px) rotate(0.5deg)" },
          { transform: "translate(-4px, 1px) rotate(-0.2deg)" },
          { transform: "translate(2px, 0)" },
          { transform: "translate(0, 0)" },
        ],
        { duration: 460, easing: "ease-out" }
      );
    } catch (e) {
      /* old browsers: no shake, no problem */
    }
  }

  function popup(x, y, text, variant) {
    if (!fx || reduced()) return;
    // keep it below the fixed nav
    var minY = (window.pageYOffset || 0) - state.heroTop + 104;
    y = Math.max(y, minY);
    var el = document.createElement("span");
    el.className = "hero__pop" + (variant ? " hero__pop--" + variant : "");
    el.textContent = text;
    el.style.setProperty("--x", Math.round(x) + "px");
    el.style.setProperty("--y", Math.round(y) + "px");
    fx.appendChild(el);
    var done = function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener("animationend", done);
    window.setTimeout(done, 1400);
  }

  if (gearBtn) {
    gearBtn.hidden = false;
    gearBtn.addEventListener("click", function () {
      doSpin();
    });
  }

  /* ======================================================================
     6. Boot console (once per session, ~30 min) + coordinates
     ====================================================================== */
  var BOOT_LINES = [
    "PYPE ENGINE · cold boot",
    "Loading worlds… 2 found, 1 rocket attached",
    "Click strength… +2 (bare hands)",
    "Scanning for black holes… 0 (probably)",
    "Waking Eisenhowler… he was already awake",
    "Ready. PRESS START",
  ];

  function boot() {
    if (!bootEl || reduced()) return;
    var style = window.getComputedStyle ? window.getComputedStyle(bootEl) : null;
    if (style && style.display === "none") return;
    var last = Pype.store.get("hero-boot", 0);
    if (typeof last === "number" && Date.now() - last < 30 * 60 * 1000) return;
    Pype.store.set("hero-boot", Date.now());

    var li = 0;
    var ci = 0;
    var cur = null;
    function step() {
      if (li >= BOOT_LINES.length) {
        window.setTimeout(function () {
          bootEl.classList.add("is-done");
        }, 2200);
        return;
      }
      if (!cur) {
        cur = document.createElement("p");
        cur.className = "hero__boot-line is-typing" + (li === BOOT_LINES.length - 1 ? " is-ready" : "");
        bootEl.appendChild(cur);
      }
      ci++;
      cur.textContent = BOOT_LINES[li].slice(0, ci);
      if (ci >= BOOT_LINES[li].length) {
        if (li < BOOT_LINES.length - 1) cur.classList.remove("is-typing");
        cur = null;
        li++;
        ci = 0;
        window.setTimeout(step, rand(160, 320));
      } else {
        window.setTimeout(step, rand(14, 34));
      }
    }
    window.setTimeout(step, 500);
  }

  if (coordsEl) coordsEl.hidden = false;

  /* ======================================================================
     7. Steam Next Fest ticker
     ====================================================================== */
  var FEST_START = Date.UTC(2026, 9, 19, 17, 0, 0);
  var FEST_END = Date.UTC(2026, 9, 26, 17, 0, 0);
  // fest = text of the hero pill (" · " separates the parts that never break inside).
  // Hermann's rule: the wishlist is never replaced by the demo, every state keeps it in the ticker.
  var TICKER = {
    before: {
      items: ["Steam Next Fest", "Oct 19–26", "Free demo out now", "Wishlist Animal Clicking"],
      label: "Steam Next Fest, Oct 19–26: free demo out now. Wishlist Animal Clicking on Steam",
      badge: "Steam",
      fest: "Steam Next Fest · Oct 19–26 · demo out now",
    },
    live: {
      items: ["Live now at Steam Next Fest", "Play the free demo", "Wishlist Animal Clicking"],
      label: "Live now at Steam Next Fest: play the free demo and wishlist Animal Clicking on Steam",
      badge: "Live",
      fest: "Live at Steam Next Fest · play the free demo",
    },
    after: {
      items: ["Free demo on Steam", "Wishlist Animal Clicking"],
      label: "Free demo on Steam: wishlist Animal Clicking",
      badge: "Steam",
      fest: "Free demo on Steam",
    },
  };
  var festNow = null;
  var festTimer = 0;
  var tickerReps = 0;

  function clockMs() {
    try {
      return Pype.now ? Pype.now().getTime() : Date.now();
    } catch (e) {
      return Date.now();
    }
  }

  function festState(t) {
    return t < FEST_START ? "before" : t < FEST_END ? "live" : "after";
  }

  function msgNode(items) {
    var msg = document.createElement("span");
    msg.className = "hero__ticker-msg";
    items.forEach(function (txt) {
      var it = document.createElement("span");
      it.className = "hero__ticker-item";
      it.textContent = txt;
      msg.appendChild(it);
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "icon hero__ticker-sep");
      var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", "#i-star");
      svg.appendChild(use);
      msg.appendChild(svg);
    });
    return msg;
  }

  function buildTicker(reps) {
    if (!track || !festNow) return;
    var cfg = TICKER[festNow];
    track.textContent = "";
    for (var g = 0; g < 2; g++) {
      var grp = document.createElement("span");
      grp.className = "hero__ticker-group";
      for (var r = 0; r < reps; r++) grp.appendChild(msgNode(cfg.items));
      track.appendChild(grp);
    }
    tickerReps = reps;
  }

  function fitTicker() {
    if (!track || !ticker) return;
    var win = track.parentNode;
    var first = track.querySelector(".hero__ticker-msg");
    if (!win || !first) return;
    var msgW = first.getBoundingClientRect().width;
    if (!msgW) return;
    var need = Math.max(2, Math.ceil((win.clientWidth + 60) / msgW));
    if (need !== tickerReps) buildTicker(need);
    // constant speed (~55 px/s) whatever the message length
    var groupW = msgW * tickerReps;
    hero.style.setProperty("--hero-ticker-dur", Math.max(12, groupW / 55).toFixed(1) + "s");
  }

  // the pill text as nowrap parts: "A ·" "B ·" "C" (textContent stays "A · B · C")
  function setFestText(text) {
    if (!festText || !text) return;
    var parts = text.split(" · ");
    festText.textContent = "";
    for (var i = 0; i < parts.length; i++) {
      if (i) festText.appendChild(document.createTextNode(" "));
      var part = document.createElement("span");
      part.textContent = parts[i] + (i < parts.length - 1 ? " ·" : "");
      festText.appendChild(part);
    }
  }

  function setFest() {
    var t = clockMs();
    var st = festState(t);
    if (st !== festNow) {
      festNow = st;
      hero.setAttribute("data-fest", st);
      if (ticker) ticker.setAttribute("aria-label", TICKER[st].label);
      if (badge) badge.textContent = TICKER[st].badge;
      setFestText(TICKER[st].fest);
      buildTicker(Math.max(tickerReps, 3));
      fitTicker();
      Pype.emit("hero:fest", { state: st });
    }
    // re-check at the next boundary (setTimeout caps at ~24.8 days)
    if (festTimer) window.clearTimeout(festTimer);
    var next = st === "before" ? FEST_START : st === "live" ? FEST_END : 0;
    if (next) festTimer = window.setTimeout(setFest, clamp(next - t + 1000, 1000, 2147483000));
  }

  // pause toggle (WCAG 2.2.2). The label stays "Pause the ticker" while aria-pressed carries the
  // state (a toggle button must not change its name); the icon shows the action.
  function setTickerPaused(on) {
    hero.classList.toggle("is-ticker-paused", on);
    if (!tickerPause) return;
    tickerPause.setAttribute("aria-pressed", on ? "true" : "false");
    var use = tickerPause.querySelector("use");
    if (use) use.setAttribute("href", on ? "#i-play" : "#i-pause");
  }

  /* ======================================================================
     7b. PRESS START: flash + coin, then on to World 1
     The link keeps working without JS. With JS a click (or Enter/Space on
     the bare page at the top) flashes the title screen, then replays the
     link's own in-page navigation: same hash, same focus starting point for
     keyboard users, CSS smooth scroll (instant under reduced motion).
     ====================================================================== */
  var startRun = { replay: false, go: 0, end: 0 };

  function start(e) {
    var target = document.getElementById("animal-clicking");
    if (!target || !startLink) return;
    if (e) e.preventDefault();
    Pype.sfx.play("coin");
    window.clearTimeout(startRun.go);
    window.clearTimeout(startRun.end);
    hero.classList.remove("is-started");
    void hero.offsetWidth; // a second press restarts the one-shot flash
    hero.classList.add("is-started");
    Pype.emit("hero:start", {});
    var go = function () {
      startRun.replay = true;
      try {
        startLink.click();
      } finally {
        startRun.replay = false;
      }
    };
    // 0 ms under reduced motion: still a task of its own, so a replay never nests in a click() call
    startRun.go = window.setTimeout(go, reduced() ? 0 : 250);
    startRun.end = window.setTimeout(function () {
      hero.classList.remove("is-started");
    }, 600);
  }

  function onStartClick(e) {
    if (startRun.replay) return; // the replayed click: let the browser follow the link
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // new tab/window stays native
    start(e);
  }

  function startKeyAllowed(e) {
    if (e.defaultPrevented || e.repeat || e.isComposing) return false;
    if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return false;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    var ae = document.activeElement;
    if (ae && ae !== document.body && ae !== document.documentElement && ae.id !== "main") return false;
    if ((window.pageYOffset || document.documentElement.scrollTop || 0) >= 40) return false;
    if (!state.visible || document.hidden) return false;
    if (document.documentElement.classList.contains("menu-open")) return false;
    if (document.querySelector("dialog[open]")) return false;
    if (Pype.console && Pype.console.isOpen) return false;
    var con = document.querySelector('[data-js="console"]');
    if (con && !con.hidden && con.classList.contains("is-open")) return false;
    return true;
  }

  function onStartKey(e) {
    if (startKeyAllowed(e)) start(e);
  }

  /* ======================================================================
     8. Wiring
     ====================================================================== */
  function onMotionChange() {
    if (reduced()) {
      resetParallax();
      if (ctx) ctx.clearRect(0, 0, cv.w, cv.h);
      shooters.length = sparks.length = rings.length = 0;
    } else {
      sizeCanvas();
    }
    lastS = -1;
    applyScroll(true);
    updateRunning();
  }

  function init() {
    measure();
    placeArt();
    sizeCanvas();
    setFest();
    applyScroll(true);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", queueLayout, { passive: true });
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerout", onPointerOut, { passive: true });
    hero.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("visibilitychange", updateRunning);
    if (startLink) {
      startLink.addEventListener("click", onStartClick);
      document.addEventListener("keydown", onStartKey);
    }
    if (tickerPause) {
      tickerPause.addEventListener("click", function () {
        setTickerPaused(!hero.classList.contains("is-ticker-paused"));
      });
    }

    if ("ResizeObserver" in window) {
      var ro = new ResizeObserver(queueLayout);
      ro.observe(hero);
      if (copy) ro.observe(copy);
    }
    window.addEventListener("load", queueLayout);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(queueLayout, function () {});
    }

    Pype.onVisible(hero, function (visible) {
      state.visible = visible;
      updateRunning();
    });
    Pype.on("motion:change", onMotionChange);
    Pype.on("debug:toggle", function (d) {
      state.debug = !!(d && d.on);
    });
    if (finePointer.addEventListener) {
      finePointer.addEventListener("change", function () {
        if (!parallaxOn()) resetParallax();
        updateRunning();
      });
    }

    updateRunning();
    boot();

    // small API for the dev console (console.js may call these)
    Pype.hero = {
      shootingStar: function () {
        if (!state.running || !ctx) return false;
        spawnShooter();
        return true;
      },
      // client coordinates of the active shooting-star heads (debugging / tests)
      stars: function () {
        if (!ctx || !canvas) return [];
        var r = canvas.getBoundingClientRect();
        return shooters.map(function (s) {
          return { x: Math.round(r.left + s.x), y: Math.round(r.top + s.y) };
        });
      },
      spin: function () {
        doSpin();
      },
      spins: function () {
        return spins;
      },
      fest: function () {
        return festNow;
      },
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
