/* ==========================================================================
   PypeGames – pages.js
   Logic for the subpages (owner: pages builder, see _tools/DESIGN.md):
     404.html         GAME OVER screen: black-hole canvas, CONTINUE? countdown,
                      insert coin, any key / tap highlights the respawn button,
                      arcade menu cursor, Eisenhowler typewriter line
     newsletter.html  quest log that ticks along with the Brevo form
     impressum.html   table of contents that follows the reading position
   Classic script, talks to others only through window.Pype. Every part
   no-ops when its DOM is missing.
   ========================================================================== */
(function () {
  "use strict";

  var P = window.Pype || {};
  var doc = document;
  var TAU = Math.PI * 2;

  function $(sel, ctx) {
    return (ctx || doc).querySelector(sel);
  }
  function $$(sel, ctx) {
    return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel));
  }
  function reduced() {
    if (typeof P.reducedMotion === "boolean") return P.reducedMotion;
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function sfx(name) {
    try {
      if (P.sfx && typeof P.sfx.play === "function") P.sfx.play(name);
    } catch (e) {
      /* sound is optional */
    }
  }
  function onVisible(el, cb) {
    if (typeof P.onVisible === "function") return P.onVisible(el, cb);
    cb(true);
    return function () {};
  }
  function setVar(el, name, value) {
    if (el && el.style && el.style.setProperty) el.style.setProperty(name, value);
  }
  // restart a CSS animation that is bound to a class
  function replay(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
  function isTyping(t) {
    return !!(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
  }

  /* ======================================================================
     404 – black hole canvas
     ====================================================================== */
  function createHole(screen) {
    var canvas = $('[data-js="page-hole"]', screen);
    var ctx = canvas && canvas.getContext ? canvas.getContext("2d") : null;
    if (!ctx) return null;

    var title = $(".page-over__title", screen);
    var TILT = 0.36;
    var W = 0;
    var H = 0;
    var cx = 0;
    var cy = 0;
    var R = 40;
    var maxR = 400;
    var parts = [];
    var raf = 0;
    var last = 0;
    var inView = true;
    var boost = 0;
    var resizeQueued = false;

    function spawn(p, outer) {
      p.a = Math.random() * TAU;
      p.r = outer ? maxR * (0.8 + Math.random() * 0.3) : R * 1.25 + Math.random() * (maxR - R * 1.25);
      p.k = 0.55 + Math.random() * 0.9;
      p.c = Math.random() < 0.14 ? 1 : 0;
      p.w = 0.6 + Math.random() * 1.4;
      p.f = 1;
      p.burst = false;
      p.px = null;
      p.py = null;
      return p;
    }

    // ink gap between the last letter before the space and the first after it
    // ("E" | "O"), in client coordinates; null when the words sit on two lines
    var metrics = null;
    function wordGap(tr) {
      var node = title && title.firstChild;
      if (!tr || !tr.width || !node || node.nodeType !== 3 || !doc.createRange) return null;
      var text = node.data;
      var sp = text.indexOf(" ");
      if (sp < 1 || sp > text.length - 2) return null;
      // the title may still be mid-slam (scaled around its centre): map the
      // boxes back to the landed layout so the hole does not jump later
      var sx = title.offsetWidth ? tr.width / title.offsetWidth : 1;
      var sy = title.offsetHeight ? tr.height / title.offsetHeight : 1;
      if (!(sx > 0.2 && sy > 0.2)) return null;
      var mx = tr.left + tr.width / 2;
      var my = tr.top + tr.height / 2;
      var range = doc.createRange();
      function box(from) {
        range.setStart(node, from);
        range.setEnd(node, from + 1);
        var b = range.getBoundingClientRect();
        var left = mx + (b.left - mx) / sx;
        var top = my + (b.top - my) / sy;
        return { left: left, top: top, width: b.width / sx, height: b.height / sy, bottom: top + b.height / sy };
      }
      var e = box(sp - 1);
      var o = box(sp + 1);
      if (!e.width || !o.width || o.top >= e.bottom - 2) return null;
      if (!metrics) metrics = doc.createElement("canvas").getContext("2d");
      if (!metrics) return null;
      var cs = window.getComputedStyle(title);
      metrics.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      var me = metrics.measureText(text.charAt(sp - 1));
      var mo = metrics.measureText(text.charAt(sp + 1));
      // the range boxes carry the side bearings and the letter-spacing; the ink
      // edges come from the glyph metrics (fallback: the boxes themselves)
      var eRight = e.left + (me.actualBoundingBoxRight > 0 ? Math.min(e.width, me.actualBoundingBoxRight) : e.width);
      var oLeft = o.left - (typeof mo.actualBoundingBoxLeft === "number" ? mo.actualBoundingBoxLeft : 0);
      var half = (oLeft - eRight) / 2;
      if (!(half > 4)) return null;
      // stroke width of the pixel font ~ 1/6 of an advance: the disc reaches
      // up to halfway into the inner stems, and the photon ring (8 px beyond
      // the disc) still ends inside them, so the O's counter stays clear
      var stem = Math.min(e.width, o.width) / 6;
      var bite = Math.max(1, Math.min(stem * 0.45, stem * 0.95 - 8));
      var y = (e.top + e.bottom) / 2;
      if (me.fontBoundingBoxAscent && me.actualBoundingBoxAscent) {
        var base = e.top + (e.height - me.fontBoundingBoxAscent - me.fontBoundingBoxDescent) / 2 + me.fontBoundingBoxAscent;
        y = base - (me.actualBoundingBoxAscent - (me.actualBoundingBoxDescent || 0)) / 2;
      }
      return { x: (eRight + oLeft) / 2, y: y, r: half + bite };
    }

    function measure() {
      var r = screen.getBoundingClientRect();
      W = Math.max(1, r.width);
      H = Math.max(1, r.height);
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var tr = title ? title.getBoundingClientRect() : null;
      cx = tr && tr.width ? tr.left - r.left + tr.width / 2 : W / 2;
      cy = tr && tr.height ? tr.top - r.top + tr.height / 2 : H * 0.38;
      // the hole sits behind the title: sized by the title, capped by the screen
      R = Math.min(W, H) * 0.15;
      if (tr && tr.height) R = Math.min(R, tr.height * 0.56);
      R = Math.max(30, R);
      // one-line title: the hole drops into the word gap and only nibbles the
      // inner edges of the E and the O (the O keeps its counter free).
      // Two lines (phones) keep the hole behind the middle of the block.
      var gap = wordGap(tr);
      if (gap) {
        cx = gap.x - r.left;
        cy = gap.y - r.top;
        R = Math.max(16, Math.min(R, gap.r));
      }
      maxR = Math.max(R * 3, Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy) / TILT) * 0.9);
      var want = Math.round(P.clamp ? P.clamp((W * H) / 7000, 60, 190) : 120);
      parts.length = Math.min(parts.length, want);
      while (parts.length < want) parts.push(spawn({}, false));
      parts.forEach(function (p) {
        if (p.r > maxR * 1.1) spawn(p, true);
        p.px = null;
      });
    }

    function step(dt) {
      if (boost > 0) boost = Math.max(0, boost - dt * 0.9);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        var ratio = R / p.r;
        p.a += dt * p.k * (0.25 + 2.4 * Math.pow(ratio, 1.35));
        p.r -= dt * p.k * (14 + 2600 / p.r) * (p.burst ? 2.2 : 1);
        if (p.r < R * (0.96 + boost * 0.2)) {
          if (p.burst) parts.splice(i, 1);
          else spawn(p, true);
        }
      }
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      var hr = R * (1 + boost * 0.18);

      // accretion glow
      var g = ctx.createRadialGradient(cx, cy, hr * 0.8, cx, cy, hr * 4);
      g.addColorStop(0, "rgba(0, 240, 255, 0.30)");
      g.addColorStop(0.25, "rgba(0, 240, 255, 0.09)");
      g.addColorStop(1, "rgba(0, 240, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, hr * 4, hr * 4 * 0.62, 0, 0, TAU);
      ctx.fill();

      // matter streaks
      ctx.lineCap = "round";
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        var x = cx + Math.cos(p.a) * p.r;
        var y = cy + Math.sin(p.a) * p.r * TILT;
        if (p.px !== null) {
          var near = Math.min(1, (R * 2.6) / p.r);
          var alpha = (0.18 + near * 0.7) * p.f;
          ctx.strokeStyle = p.burst
            ? "rgba(255, 227, 71, " + alpha.toFixed(3) + ")"
            : p.c
              ? "rgba(255, 90, 90, " + (alpha * 0.85).toFixed(3) + ")"
              : "rgba(160, 250, 255, " + alpha.toFixed(3) + ")";
          ctx.lineWidth = p.w * (0.6 + near * 0.9);
          ctx.beginPath();
          ctx.moveTo(p.px, p.py);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        p.px = x;
        p.py = y;
      }

      // event horizon + photon ring
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.arc(cx, cy, hr, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(138, 248, 255, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, hr + 1.5, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(0, 240, 255, 0.25)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, hr + 5, 0, TAU);
      ctx.stroke();
    }

    function frame(t) {
      raf = 0;
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
      last = t;
      step(dt);
      draw();
      if (shouldRun()) raf = window.requestAnimationFrame(frame);
    }

    function shouldRun() {
      return inView && !doc.hidden && !reduced();
    }

    function sync() {
      if (shouldRun()) {
        if (!raf) {
          last = 0;
          raf = window.requestAnimationFrame(frame);
        }
      } else {
        if (raf) window.cancelAnimationFrame(raf);
        raf = 0;
        // reduced motion: one still frame of the swirl, no loop
        if (reduced()) {
          for (var i = 0; i < 6; i++) step(0.03);
          draw();
          for (var j = 0; j < 4; j++) {
            step(0.02);
            draw();
          }
        }
      }
    }

    function queueResize() {
      if (resizeQueued) return;
      resizeQueued = true;
      window.requestAnimationFrame(function () {
        resizeQueued = false;
        measure();
        if (!raf) sync();
      });
    }

    measure();
    if ("ResizeObserver" in window) new ResizeObserver(queueResize).observe(screen);
    else window.addEventListener("resize", queueResize, { passive: true });
    onVisible(screen, function (v) {
      inView = v;
      sync();
    });
    doc.addEventListener("visibilitychange", sync);
    if (P.on) P.on("motion:change", sync);
    // the title slams in with a transform; re-measure once it has landed,
    // and again when the pixel font has arrived (it sets the word gap)
    window.setTimeout(queueResize, 1000);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(queueResize);
    sync();

    return {
      burst: function (clientX, clientY) {
        if (reduced()) return;
        var r = screen.getBoundingClientRect();
        var dx = clientX - r.left - cx;
        var dy = (clientY - r.top - cy) / TILT;
        var rr = Math.max(R * 1.6, Math.hypot(dx, dy));
        var a = Math.atan2(dy, dx);
        for (var i = 0; i < 22; i++) {
          if (parts.length > 320) break;
          var p = spawn({}, false);
          p.a = a + (Math.random() - 0.5) * 0.5;
          p.r = rr * (0.92 + Math.random() * 0.16);
          p.k = 0.8 + Math.random() * 0.8;
          p.w = 1.2 + Math.random() * 1.6;
          p.burst = true;
          parts.push(p);
        }
      },
      pulse: function () {
        if (!reduced()) boost = 1;
      },
    };
  }

  /* ======================================================================
     404 – GAME OVER screen
     ====================================================================== */
  function initGameOver() {
    var screen = $('[data-js="page-over"]');
    if (!screen) return;

    var inner = $('[data-js="page-over-inner"]', screen);
    var numEl = $('[data-js="page-count"]', screen);
    var labelEl = $('[data-js="page-count-label"]', screen);
    var respawn = $('[data-js="page-respawn"]', screen);
    var menu = $('[data-js="page-menu"]', screen);
    var cursor = $('[data-js="page-cursor"]', screen);
    var coin = $('[data-js="page-coin"]', screen);
    var creditsEl = $('[data-js="page-credits"]', screen);
    var coinNote = $('[data-js="page-coin-note"]', screen);
    var hint = $('[data-js="page-hint"]', screen);
    var pathEl = $('[data-js="page-path"]', screen);
    var hole = createHole(screen);
    var items = menu ? $$("a, button", menu) : [];

    /* the URL that sent us here, as a debug log line */
    if (pathEl) {
      var path = window.location.pathname || "/";
      try {
        path = decodeURIComponent(path);
      } catch (e) {
        /* keep the raw path */
      }
      if (path.length > 56) path = path.slice(0, 53) + "...";
      if (!/\/404(\.html)?$/.test(path)) {
        pathEl.textContent = "";
        pathEl.appendChild(doc.createTextNode('load_level("' + path + '") '));
        var err = doc.createElement("b");
        err.textContent = "ERR 404";
        pathEl.appendChild(err);
      }
    }

    /* touch devices: tap instead of key */
    if (hint && window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
      hint.textContent = "Tap anywhere";
    }

    /* ---- countdown 9 -> 0, purely visual, never redirects ---- */
    var n = 9;
    var timer = 0;
    var credits = 0;

    function render() {
      if (numEl) numEl.textContent = String(n);
    }
    function schedule(delay) {
      if (timer || n <= 0 || doc.hidden) return;
      timer = window.setTimeout(tick, delay || 1000);
    }
    function tick() {
      timer = 0;
      if (n > 0) {
        n -= 1;
        render();
        replay(numEl, "is-tick");
      }
      if (n === 0) finish();
      else schedule();
    }
    function finish() {
      screen.classList.add("is-zero");
      if (labelEl) labelEl.textContent = "Respawn?";
      shake();
      if (hole) hole.pulse();
    }
    function restart() {
      window.clearTimeout(timer);
      timer = 0;
      n = 9;
      screen.classList.remove("is-zero");
      if (labelEl) labelEl.textContent = "Continue?";
      render();
      replay(numEl, "is-tick");
      schedule();
    }
    doc.addEventListener("visibilitychange", function () {
      if (doc.hidden) {
        window.clearTimeout(timer);
        timer = 0;
      } else {
        schedule();
      }
    });
    render();
    schedule(1600);

    function shake() {
      if (reduced() || !inner) return;
      replay(inner, "is-shake");
    }
    if (inner) {
      inner.addEventListener("animationend", function (e) {
        if (e.target === inner) inner.classList.remove("is-shake");
      });
    }

    /* ---- insert coin: resets the countdown, the machine keeps the coin ---- */
    if (coin) {
      coin.addEventListener("click", function (e) {
        credits = Math.min(99, credits + 1);
        if (creditsEl) creditsEl.textContent = "Credits " + (credits < 10 ? "0" : "") + credits;
        replay(coin, "is-flip");
        sfx("coin");
        if (!reduced()) {
          var pop = doc.createElement("span");
          pop.className = "page-pop";
          pop.setAttribute("aria-hidden", "true");
          pop.textContent = "+1 CREDIT";
          coin.appendChild(pop);
          window.setTimeout(function () {
            if (pop.parentNode) pop.parentNode.removeChild(pop);
          }, 1000);
        }
        if (credits === 3 && coinNote) {
          coinNote.textContent = "The machine keeps the coins. The level is still missing.";
          coinNote.hidden = false;
        }
        restart();
        if (hole && e.clientX) hole.burst(e.clientX, e.clientY);
      });
      coin.addEventListener("animationend", function (e) {
        if (e.animationName === "page-flip-coin") coin.classList.remove("is-flip");
      });
    }

    /* ---- menu: arcade cursor follows the selected button ---- */
    var selected = respawn;
    function moveCursor(el) {
      if (!cursor || !menu || !el) return;
      selected = el;
      setVar(menu, "--page-cur-x", el.offsetLeft + "px");
      setVar(menu, "--page-cur-y", el.offsetTop + el.offsetHeight / 2 + "px");
    }
    items.forEach(function (el) {
      el.addEventListener("focus", function () {
        moveCursor(el);
      });
      el.addEventListener("pointerenter", function () {
        moveCursor(el);
      });
      el.addEventListener("animationend", function (e) {
        if (e.animationName === "page-hot") el.classList.remove("is-hot");
      });
    });
    if (menu) {
      menu.addEventListener("pointerleave", function () {
        var f = items.indexOf(doc.activeElement) !== -1 ? doc.activeElement : respawn;
        moveCursor(f);
      });
    }
    var relayout = false;
    window.addEventListener(
      "resize",
      function () {
        if (relayout) return;
        relayout = true;
        window.requestAnimationFrame(function () {
          relayout = false;
          moveCursor(selected);
        });
      },
      { passive: true }
    );
    moveCursor(respawn);
    // fonts change the button widths once they arrive
    if (doc.fonts && doc.fonts.ready) {
      doc.fonts.ready.then(function () {
        moveCursor(selected);
      });
    }

    function highlight(withFocus) {
      if (!respawn) return;
      if (withFocus && doc.activeElement !== respawn) {
        try {
          respawn.focus({ preventScroll: true });
        } catch (e) {
          respawn.focus();
        }
      }
      moveCursor(respawn);
      replay(respawn, "is-hot");
      sfx("blip");
    }

    /* ---- any key highlights the respawn button ----
       Keyboard scrolling always wins: arrows, Space, Page/Home/End keep their
       native job unless focus is inside the menu (arrows move the cursor there)
       or the document cannot scroll at all. Letters only flash the button;
       they move focus only when nothing can scroll. Enter on the bare page
       ("press start") selects the button, it has no native job there. */
    var SKIP = { Tab: 1, Shift: 1, Control: 1, Alt: 1, Meta: 1, CapsLock: 1, NumLock: 1, ScrollLock: 1, ContextMenu: 1, OS: 1, Escape: 1 };
    var SCROLL_KEYS = { ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, " ": 1, Spacebar: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1 };
    function docScrolls() {
      var se = doc.scrollingElement || doc.documentElement;
      return se.scrollHeight > window.innerHeight + 1 || se.scrollWidth > window.innerWidth + 1;
    }
    doc.addEventListener("keydown", function (e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || SKIP[e.key]) return;
      var t = e.target;
      if (isTyping(t)) return;
      var active = doc.activeElement;
      var idx = items.indexOf(active);
      var onPage = !active || active === doc.body || active === screen || active === doc.documentElement;

      // inside the menu: arrows walk the items, Enter/Space stay native
      if (idx !== -1) {
        if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
        e.preventDefault();
        var dir = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1;
        var next = items[(idx + dir + items.length) % items.length];
        next.focus();
        replay(next, "is-hot");
        sfx("blip");
        return;
      }
      if (e.repeat) return;
      var still = !docScrolls();
      if (SCROLL_KEYS[e.key]) {
        // never preventDefault here: on a page that cannot scroll there is
        // nothing to block, on any other page the key scrolls as usual
        if (onPage && still) highlight(true);
        return;
      }
      if (e.key === "Enter") {
        if (!onPage) return; // native activation of whatever has focus
        e.preventDefault(); // stops the keypress from activating the freshly focused link
        highlight(true);
        return;
      }
      // letters, digits, F-keys …: flash; focus moves only on a still page
      highlight(onPage && still);
    });

    /* ---- tapping empty space highlights it too (and feeds the black hole) ---- */
    doc.addEventListener(
      "pointerdown",
      function (e) {
        var t = e.target;
        if (t && t.closest && t.closest("a, button, input, label, select, textarea, summary, [tabindex]:not(#main)")) return;
        highlight(false);
        if (hole && screen.contains(t)) hole.burst(e.clientX, e.clientY);
      },
      { passive: true }
    );

    /* ---- Eisenhowler types his line when he comes into view ---- */
    initTypewriter($('[data-js="page-npc"]', screen));
  }

  function initTypewriter(npc) {
    if (!npc) return;
    var src = $('[data-js="page-npc-text"]', npc);
    var out = $('[data-js="page-npc-typed"]', npc);
    if (!src || !out || reduced()) return;
    var text = src.textContent.replace(/\s+/g, " ").trim();
    var i = 0;
    var timer = 0;
    var started = false;
    var caret = doc.createElement("span");
    caret.className = "page-npc__caret";
    npc.classList.add("is-typewriter");

    function finish() {
      window.clearTimeout(timer);
      i = text.length;
      out.textContent = text;
      npc.classList.remove("is-typing");
    }
    function type() {
      if (doc.hidden) return finish();
      i += 1;
      out.textContent = text.slice(0, i);
      out.appendChild(caret);
      if (i >= text.length) {
        npc.classList.remove("is-typing");
        if (caret.parentNode) caret.parentNode.removeChild(caret);
        return;
      }
      var ch = text.charAt(i - 1);
      timer = window.setTimeout(type, /[.!?]/.test(ch) ? 260 : ch === "," ? 140 : 28);
    }
    var stop = onVisible(npc, function (v) {
      if (!v || started) return;
      started = true;
      if (stop) stop();
      npc.classList.add("is-typing");
      timer = window.setTimeout(type, 900);
    });
    npc.addEventListener("click", finish);
  }

  /* ======================================================================
     Newsletter – the quest log follows the Brevo form
     ====================================================================== */
  function initQuest() {
    var quest = $('[data-js="page-quest"]');
    var form = doc.getElementById("sib-form");
    if (!quest || !form) return;

    var email = doc.getElementById("EMAIL");
    var optin = doc.getElementById("OPT_IN");
    var counter = $('[data-js="page-quest-count"]', quest);
    var stamp = $('[data-js="page-quest-stamp"]', quest);
    var objs = {};
    $$("[data-obj]", quest).forEach(function (li) {
      objs[li.getAttribute("data-obj")] = li;
    });
    var total = Object.keys(objs).length || 3;
    var sent = false;
    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    function done(key) {
      return !!(objs[key] && objs[key].classList.contains("is-done"));
    }
    function update() {
      var n = 0;
      Object.keys(objs).forEach(function (k) {
        if (done(k)) n += 1;
      });
      if (counter) counter.textContent = n + "/" + total;
      setVar(quest, "--page-q", (n / total).toFixed(3));
    }
    function setDone(key, on) {
      var li = objs[key];
      if (!li || li.classList.contains("is-done") === on) return;
      li.classList.toggle("is-done", on);
      var state = $(".page-quest__state", li);
      if (state) state.textContent = on ? " (done)" : "";
      if (on) {
        replay(li, "is-pop");
        sfx("pop");
      }
      update();
    }
    $$("[data-obj]", quest).forEach(function (li) {
      li.addEventListener("animationend", function (e) {
        if (e.animationName === "page-obj-pop") li.classList.remove("is-pop");
      });
    });

    function check() {
      if (sent) return;
      if (email) setDone("email", EMAIL_RE.test(email.value.trim()));
      if (optin) setDone("optin", !!optin.checked);
    }
    if (email) {
      email.addEventListener("input", check);
      email.addEventListener("change", check);
    }
    if (optin) optin.addEventListener("change", check);
    check();
    update();

    function focusPanel(panel) {
      try {
        panel.focus({ preventScroll: true });
      } catch (e) {
        panel.focus();
      }
    }

    /* Brevo shows its panels with .sib-form-message-panel--active */
    var ok = doc.getElementById("success-message");
    var bad = doc.getElementById("error-message");
    function watch(panel, onShow) {
      if (!panel || !("MutationObserver" in window)) return;
      var was = panel.classList.contains("sib-form-message-panel--active");
      new MutationObserver(function () {
        var is = panel.classList.contains("sib-form-message-panel--active");
        if (is && !was) onShow(panel);
        was = is;
      }).observe(panel, { attributes: true, attributeFilter: ["class"] });
    }
    watch(ok, function (panel) {
      setDone("email", true);
      setDone("optin", true);
      sent = true;
      quest.classList.add("is-accepted");
      if (objs.confirm) objs.confirm.classList.add("is-current");
      if (stamp) stamp.hidden = false;
      sfx("achievement");
      focusPanel(panel);
    });
    watch(bad, function (panel) {
      sfx("drop");
      focusPanel(panel);
    });

    /* a field that Brevo marks as errored gets a short shake */
    if ("MutationObserver" in window) {
      $$(".form__entry", form).forEach(function (entry) {
        var was = entry.classList.contains("entry_errored");
        new MutationObserver(function () {
          var is = entry.classList.contains("entry_errored");
          if (is && !was && !reduced()) replay(entry, "is-shake");
          was = is;
        }).observe(entry, { attributes: true, attributeFilter: ["class"] });
        entry.addEventListener("animationend", function (e) {
          if (e.animationName === "page-shake") entry.classList.remove("is-shake");
        });
      });
    }
  }

  /* ======================================================================
     Imprint – table of contents follows the reading position
     ====================================================================== */
  function initToc() {
    var toc = $('[data-js="page-toc"]');
    if (!toc) return;
    var map = [];
    $$('a[href^="#"]', toc).forEach(function (a) {
      var id = a.getAttribute("href").slice(1);
      var el = id ? doc.getElementById(id) : null;
      if (el) map.push({ a: a, el: el });
    });
    if (!map.length) return;
    var current = null;
    var queued = false;
    // A jump via the TOC (or a deep link) pins its entry: neither the smooth
    // scroll nor a page end too short to bring the heading up to the reading
    // line may move the mark. The pin holds for at least 700 ms, then until
    // the reader scrolls on their own (wheel, touch, scroll keys).
    var pinned = null;
    var tocLockUntil = 0;

    function mark(m) {
      if (!m || current === m) return;
      if (current) current.a.removeAttribute("aria-current");
      current = m;
      current.a.setAttribute("aria-current", "location");
    }
    function entryFor(hash) {
      var id = (hash || "").replace(/^#/, "");
      try {
        id = decodeURIComponent(id);
      } catch (e) {
        /* keep the raw id */
      }
      for (var i = 0; i < map.length; i++) if (id && map[i].el.id === id) return map[i];
      return null;
    }
    function pin(m) {
      pinned = m;
      tocLockUntil = performance.now() + 700;
      mark(m);
    }
    function release() {
      if (pinned && performance.now() >= tocLockUntil) pinned = null;
    }

    // the last heading that has passed the reading line (30 % from the top) wins;
    // at the very bottom the last entry wins if its heading cannot reach the line
    function measure() {
      queued = false;
      if (pinned && performance.now() >= tocLockUntil) {
        // safety net for scrolls without wheel/touch/keys (scrollbar drag,
        // find in page): once the pinned heading has left the screen, let go
        var top = pinned.el.getBoundingClientRect().top;
        if (top > window.innerHeight || top < -window.innerHeight) pinned = null;
      }
      if (pinned) return mark(pinned);
      var line = window.innerHeight * 0.3;
      var se = doc.scrollingElement || doc.documentElement;
      var last = map[map.length - 1];
      var pick = map[0];
      map.forEach(function (m) {
        if (m.el.getBoundingClientRect().top <= line) pick = m;
      });
      if (
        pick !== last &&
        se.scrollTop + window.innerHeight >= se.scrollHeight - 4 &&
        last.el.getBoundingClientRect().top > line
      )
        pick = last;
      mark(pick);
    }
    function queue() {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(measure);
    }

    doc.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      var m = a ? entryFor(a.getAttribute("href")) : null;
      if (m) pin(m);
    });
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    doc.addEventListener("keydown", function (e) {
      if (/^(Arrow(Up|Down)|PageUp|PageDown|Home|End| |Spacebar)$/.test(e.key) && !isTyping(e.target)) release();
    });
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue, { passive: true });
    var deep = entryFor(window.location.hash);
    if (deep) pin(deep);
    measure();
  }

  function init() {
    [initGameOver, initQuest, initToc].forEach(function (fn) {
      try {
        fn();
      } catch (e) {
        if (window.console && console.warn) console.warn("[pages]", e);
      }
    });
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})();
