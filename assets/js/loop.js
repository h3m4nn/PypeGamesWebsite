/* ==========================================================================
   PypeGames – loop.js
   World 3 "The Game Loop": active stage + ring nodes, scroll-driven gear
   (JS fallback when CSS scroll-driven animations are missing), iteration
   counter, the black-hole bug toy, viz visibility.
   Also the small extras of world 4 (Next Fest entry, switches live at the
   boundaries) and world 5 (poll, mail slot).
   Classic script, talks to others only through window.Pype.
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  if (!Pype || !document.querySelector) return;

  var doc = document;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var FEST_START = Date.parse("2026-10-19T17:00:00Z");
  var FEST_END = Date.parse("2026-10-26T17:00:00Z");

  function $(sel, ctx) {
    return (ctx || doc).querySelector(sel);
  }
  function $$(sel, ctx) {
    return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel));
  }
  function now() {
    return typeof Pype.now === "function" ? Pype.now().getTime() : Date.now();
  }
  function reduced() {
    return !!Pype.reducedMotion;
  }
  function sfx(name) {
    try {
      if (Pype.sfx && Pype.sfx.play) Pype.sfx.play(name);
    } catch (e) {
      /* sound is optional */
    }
  }
  function restartClass(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth; // reflow so the animation plays again
    el.classList.add(cls);
  }
  function visible(el, cb, opts) {
    if (typeof Pype.onVisible === "function") return Pype.onVisible(el, cb, opts);
    cb(true);
    return function () {};
  }
  function festState() {
    var t = now();
    if (t < FEST_START) return "before";
    if (t < FEST_END) return "live";
    return "after";
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  /* ---------- copy that depends on the Next Fest date -------------------- */
  // Idempotent: the HTML text is the "before" copy and is kept in data-loop-before,
  // so the copy can switch in any direction while the page stays open.
  function initFestCopy(state) {
    $$("[data-loop-live], [data-loop-after]").forEach(function (el) {
      if (el.closest && !el.closest("#the-loop, #devlog, #community")) return;
      if (!el.hasAttribute("data-loop-before")) el.setAttribute("data-loop-before", el.textContent);
      var text = state === "before" ? null : el.getAttribute(state === "live" ? "data-loop-live" : "data-loop-after");
      setText(el, text === null ? el.getAttribute("data-loop-before") : text);
    });
  }

  /* ---------- world 3: the loop ----------------------------------------- */
  function initLoop() {
    var section = $('[data-js="loop"]');
    if (!section) return;

    var stages = $$('[data-js="loop-stage"]', section);
    var nodes = $$('[data-js="loop-node"]', section);
    var hub = $('[data-js="loop-hub"]', section);
    var railGear = $('[data-js="loop-railgear"]', section);
    var flow = $(".loop__flow", section);
    var iterEls = $$('[data-js="loop-iter"]', section);
    var numEl = $('[data-js="loop-num"]', section);
    var nameEl = $('[data-js="loop-name"]', section);
    var active = -1;
    var live = false;

    /* iteration counter (persists, survives a missing localStorage) */
    var iter = parseInt(Pype.store ? Pype.store.get("loop-iter", 1) : 1, 10);
    if (!(iter >= 1) || iter > 9999) iter = 1;
    function renderIter() {
      iterEls.forEach(function (el) {
        el.textContent = String(iter);
      });
    }
    renderIter();

    /* active stage: the last card whose top passed the middle of the screen
       (-1 above the first card; the last one stays lit below the loop) */
    function setActive(i) {
      if (i === active) return;
      active = i;
      stages.forEach(function (st, k) {
        st.classList.toggle("is-active", k === i);
        st.classList.toggle("is-done", i >= 0 && k < i);
      });
      nodes.forEach(function (n, k) {
        n.classList.toggle("is-active", k === i);
        n.classList.toggle("is-done", i >= 0 && k < i);
        if (k === i) n.setAttribute("aria-current", "step");
        else n.removeAttribute("aria-current");
      });
      if (numEl) numEl.textContent = String(i + 1);
      if (nameEl) nameEl.textContent = i >= 0 ? stages[i].getAttribute("data-name") || "" : "waiting";
      if (i < 0) return;
      if (hub && live && !reduced()) restartClass(hub, "is-tick");
      Pype.emit("loop:stage", { index: i, id: stages[i].id });
    }
    function computeActive() {
      var mid = (window.innerHeight || doc.documentElement.clientHeight) / 2;
      var idx = -1;
      for (var k = 0; k < stages.length; k++) {
        if (stages[k].getBoundingClientRect().top <= mid) idx = k;
        else break;
      }
      setActive(idx);
    }

    if (stages.length && "IntersectionObserver" in window) {
      // the observer only says "something crossed the middle line"; the geometry decides
      var stageIo = new IntersectionObserver(computeActive, { rootMargin: "-48% 0px -48% 0px", threshold: 0 });
      stages.forEach(function (st) {
        stageIo.observe(st);
      });
    }
    if (hub) {
      hub.addEventListener("animationend", function (e) {
        if (e.animationName === "loop-tick") hub.classList.remove("is-tick");
      });
    }

    /* little scenes: play only while on screen */
    $$('[data-js="loop-viz"]', section).forEach(function (viz) {
      visible(
        viz,
        function (vis) {
          if (vis) viz.classList.add("is-seen");
          viz.classList.toggle("is-playing", vis);
        },
        { threshold: 0.3 }
      );
    });

    /* scroll-driven gear: CSS where supported, otherwise this fallback */
    var cssDriven = false;
    try {
      cssDriven =
        !!(window.CSS && CSS.supports) &&
        CSS.supports("animation-timeline: view()") &&
        CSS.supports("timeline-scope: none");
    } catch (e) {
      cssDriven = false;
    }
    var jsDriven = !cssDriven || /[?&]loopjs(=|&|$)/.test(window.location.search || "");
    if (jsDriven) section.classList.add("loop--js");

    var ticking = false;
    var listening = false;
    function update() {
      ticking = false;
      if (!flow) return;
      if (reduced()) {
        section.style.setProperty("--loop-p", "0");
        return;
      }
      var r = flow.getBoundingClientRect();
      var mid = (window.innerHeight || doc.documentElement.clientHeight) / 2;
      var p = r.height > 0 ? Pype.clamp((mid - r.top) / r.height, 0, 1) : 0;
      section.style.setProperty("--loop-p", p.toFixed(4));
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }
    function listen(on) {
      if (on === listening) return;
      listening = on;
      var method = on ? "addEventListener" : "removeEventListener";
      window[method]("scroll", onScroll, { passive: true });
      window[method]("resize", onScroll, { passive: true });
    }

    visible(section, function (vis) {
      live = vis;
      section.classList.toggle("is-live", vis);
      if (vis && stages.length) computeActive();
      if (jsDriven) {
        listen(vis);
        if (vis) update();
      }
    });
    if (jsDriven) update();
    Pype.on("motion:change", function () {
      if (jsDriven) update();
    });

    /* GOTO idea: one more iteration */
    function popIteration() {
      if (reduced()) return;
      var host = hub && hub.offsetParent !== null ? hub : railGear;
      if (!host || host.offsetParent === null) return;
      var pop = doc.createElement("span");
      pop.className = "loop-pop";
      pop.setAttribute("aria-hidden", "true");
      pop.textContent = "iteration " + iter;
      host.appendChild(pop);
      var removed = false;
      function done() {
        if (removed) return;
        removed = true;
        if (pop.parentNode) pop.parentNode.removeChild(pop);
      }
      pop.addEventListener("animationend", done);
      window.setTimeout(done, 2200);
    }
    $$('[data-js="loop-goto"]', section).forEach(function (link) {
      link.addEventListener("click", function () {
        iter += 1;
        if (Pype.store) Pype.store.set("loop-iter", iter);
        renderIter();
        sfx("blip");
        popIteration();
      });
    });

    initBug(section);
  }

  /* ---------- the black hole (stage 4) ---------------------------------- */
  function initBug(section) {
    var box = $('[data-js="loop-bug"]', section);
    if (!box) return;
    var ctrl = $('[data-js="loop-bug-ctrl"]', box);
    var btn = $('[data-js="loop-bug-btn"]', box);
    var label = $('[data-js="loop-bug-label"]', box);
    var icon = $('[data-js="loop-bug-icon"]', box);
    var status = $('[data-js="loop-bug-status"]', box);
    var out = $('[data-js="loop-bug-out"]', box);
    var card = box.closest ? box.closest(".loop-card") : null;
    if (!btn || !ctrl) return;

    var STATES = {
      idle: { label: "Divide by zero", icon: "#i-bug", out: "// outline: ?", status: "" },
      broken: {
        label: "Apply the fix",
        icon: "#i-wand",
        out: "// outline: Infinity",
        status: "Outline width: Infinity. The black hole is eating the scene.",
      },
      fixed: {
        label: "Break it again",
        icon: "#i-loop",
        out: "// outline: skipped",
        status: "Fixed. Division by zero is off the menu. Probably.",
      },
    };
    var shakeTimer = 0;

    function set(state) {
      var s = STATES[state];
      box.setAttribute("data-state", state);
      if (label) label.textContent = s.label;
      if (icon) icon.setAttribute("href", s.icon);
      if (out) out.textContent = s.out;
      if (status) status.textContent = s.status;
    }

    ctrl.hidden = false;
    set("idle");

    btn.addEventListener("click", function () {
      if (box.getAttribute("data-state") === "broken") {
        set("fixed");
        sfx("pop");
        return;
      }
      set("broken");
      sfx("boom");
      if (card && !reduced()) {
        window.clearTimeout(shakeTimer);
        // shake when the outline blows up, not before
        shakeTimer = window.setTimeout(function () {
          restartClass(card, "is-shaking");
        }, 700);
      }
    });
    if (card) {
      card.addEventListener("animationend", function (e) {
        if (e.animationName === "loop-shake") card.classList.remove("is-shaking");
      });
    }
  }

  /* ---------- world 4: the Next Fest entry ------------------------------ */
  function initLog() {
    var section = $('[data-js="log"]');
    if (!section) return;
    visible(section, function (vis) {
      section.classList.toggle("is-live", vis);
    });
  }

  var FEST_COPY = {
    before: {
      badge: "Event",
      title: "Steam Next Fest starts",
      text: "Oct 19–26. Animal Clicking's free demo is part of the October 2026 edition.",
    },
    live: {
      badge: "Live now",
      title: "Steam Next Fest is live",
      text: "Until Oct 26. Animal Clicking's free demo is part of the October 2026 edition.",
    },
    after: {
      badge: "Event",
      title: "Steam Next Fest",
      text: "Oct 19–26. Animal Clicking's free demo was part of the October 2026 edition.",
    },
  };
  var MAX_DELAY = 2147483000; // setTimeout limit (~24.8 days)
  var festApplied = null;
  var midnightTimer = 0;

  // " · in 3 days" / " · tomorrow" / " · today": calendar days in the visitor's
  // own time zone. Only called before the start, so "today" means Oct 19 before 17:00Z.
  function festWhen() {
    var d = new Date(now());
    var s = new Date(FEST_START);
    var today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var start = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime();
    var days = Math.round((start - today) / 86400000);
    return days > 1 ? " · in " + days + " days" : days === 1 ? " · tomorrow" : " · today";
  }

  // Idempotent: sets every fest-dependent bit of worlds 3-5 for the given state.
  function applyFest(state) {
    initFestCopy(state);
    var section = $('[data-js="log"]');
    var entry = section ? $('[data-js="log-fest"]', section) : null;
    if (entry) {
      var copy = FEST_COPY[state];
      var ref = $('[data-js="log-fest-ref"]', entry);
      var head = $('[data-js="log-head"]', section);
      entry.classList.toggle("is-upcoming", state === "before");
      entry.classList.toggle("is-live", state === "live");
      setText($('[data-js="log-fest-badge"]', entry), copy.badge);
      setText($(".log-card__title", entry), copy.title);
      setText($(".log-card__text", entry), copy.text);
      setText($('[data-js="log-fest-when"]', entry), state === "before" ? festWhen() : "");
      if (ref) {
        setText(ref, state === "before" ? "next" : "HEAD -> main");
        ref.classList.toggle("log-ref--next", state === "before");
      }
      // HEAD sits on the newest shipped entry: the devlog before the fest, the fest after it starts
      if (head) head.hidden = state !== "before";
    }

    // the day count changes at the visitor's midnight
    window.clearTimeout(midnightTimer);
    if (state === "before") {
      var d = new Date(now());
      var next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      midnightTimer = window.setTimeout(function () {
        applyFest(festState());
      }, Math.min(next - d.getTime() + 1000, MAX_DELAY));
    }

    if (festApplied !== null && festApplied !== state) Pype.emit("fest:change", { state: state });
    festApplied = state;
  }

  // one timer per boundary; re-arms itself when the delay exceeds the setTimeout limit
  function scheduleFest(boundary) {
    var delay = boundary - now() + 1000;
    if (delay <= 0) return;
    window.setTimeout(function () {
      applyFest(festState());
      if (now() < boundary) scheduleFest(boundary);
    }, Math.min(delay, MAX_DELAY));
  }

  /* ---------- world 5: lobby + the best-animal poll --------------------- */
  function heartPop(host) {
    if (reduced()) return;
    [-20, 0, 20].forEach(function (dx, i) {
      var pop = doc.createElement("span");
      pop.className = "cm-pop";
      pop.setAttribute("aria-hidden", "true");
      pop.style.setProperty("--cm-dx", dx + "px");
      pop.style.setProperty("--cm-d", i * 90 + "ms");
      var svg = doc.createElementNS(SVG_NS, "svg");
      svg.setAttribute("class", "icon");
      svg.setAttribute("focusable", "false");
      var use = doc.createElementNS(SVG_NS, "use");
      use.setAttribute("href", "#i-heart");
      svg.appendChild(use);
      pop.appendChild(svg);
      host.appendChild(pop);
      var removed = false;
      function done() {
        if (removed) return;
        removed = true;
        if (pop.parentNode) pop.parentNode.removeChild(pop);
      }
      pop.addEventListener("animationend", done);
      window.setTimeout(done, 1600);
    });
  }

  function initCommunity() {
    var section = $('[data-js="cm"]');
    if (!section) return;
    visible(section, function (vis) {
      section.classList.toggle("is-live", vis);
    });

    /* the newsletter mail slot: the envelope drops in once, when the slot is on screen */
    var slot = $(".cm-news__slot", section);
    if (slot) {
      var stopSlot = null;
      stopSlot = visible(
        slot,
        function (vis) {
          if (!vis || slot.classList.contains("is-in")) return;
          slot.classList.add("is-in");
          if (stopSlot) stopSlot();
        },
        { threshold: 0.6 }
      );
      if (slot.classList.contains("is-in") && stopSlot) stopSlot();
    }

    var poll = $('[data-js="cm-poll"]', section);
    if (!poll) return;
    var result = $('[data-js="cm-poll-result"]', poll);
    var opts = $$(".cm-poll__opt", poll);
    var koala = $('[data-pick="koala"]', poll);
    poll.hidden = false;

    opts.forEach(function (o) {
      o.addEventListener("animationend", function (e) {
        if (e.animationName === "cm-nope") o.classList.remove("is-no");
      });
    });

    poll.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest(".cm-poll__opt") : null;
      if (!b || !poll.contains(b)) return;
      var pick = b.getAttribute("data-pick");
      if (result) result.classList.remove("is-placeholder");
      if (koala) restartClass(koala, "is-winner");
      if (pick === "koala") {
        if (result) result.textContent = "Correct. The koala has been informed.";
        sfx("coin");
      } else {
        restartClass(b, "is-no");
        if (result) result.textContent = (b.getAttribute("aria-label") || "That one") + "? Vote recounted. It's the koala.";
        sfx("blip");
      }
      if (koala) heartPop(koala);
    });
  }

  /* ---------- boot ------------------------------------------------------- */
  function init() {
    applyFest(festState());
    scheduleFest(FEST_START);
    scheduleFest(FEST_END);
    initLoop();
    initLog();
    initCommunity();
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})();
