/* ==========================================================================
   PypeGames – core.js
   The shared runtime every other script builds on (see _tools/DESIGN.md §5):
   Pype namespace, storage, event bus, reveal-on-scroll, navigation,
   XP bar, section tracking, Steam link tracking.
   Classic script (no modules) so the site also works from file://.
   ========================================================================== */
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.remove("no-js");
  root.classList.add("js");

  var Pype = (window.Pype = window.Pype || {});

  /* ---------- helpers ---------------------------------------------------- */
  Pype.clamp = function (v, a, b) {
    return Math.min(b, Math.max(a, v));
  };
  Pype.lerp = function (a, b, t) {
    return a + (b - a) * t;
  };
  Pype.$ = function (sel, ctx) {
    return (ctx || document).querySelector(sel);
  };
  Pype.$$ = function (sel, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
  };

  /* ---------- reduced motion (live) -------------------------------------- */
  var motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  Pype.reducedMotion = !!(motionQuery && motionQuery.matches);
  if (motionQuery) {
    var onMotion = function (e) {
      Pype.reducedMotion = e.matches;
      Pype.emit("motion:change", { reduced: e.matches });
    };
    if (motionQuery.addEventListener) motionQuery.addEventListener("change", onMotion);
    else if (motionQuery.addListener) motionQuery.addListener(onMotion);
  }

  /* ---------- clock (supports ?now=ISO for testing) ---------------------- */
  var clockOffset = 0;
  try {
    var forced = new URLSearchParams(window.location.search).get("now");
    if (forced) {
      var t = Date.parse(forced);
      if (!isNaN(t)) clockOffset = t - Date.now();
    }
  } catch (e) {
    /* ignore */
  }
  Pype.now = function () {
    return new Date(Date.now() + clockOffset);
  };

  /* ---------- storage (never throws) -------------------------------------
     Nothing is written to localStorage before the visitor's first real gesture
     (pointerdown / keydown / touchstart; scroll, wheel and focus don't count).
     Until then values live in memory only and are flushed on that gesture.
     Reads: a value that is only in memory (pending) wins over an older stored
     copy; everything else is read from storage, so other tabs' writes show up. */
  var memory = {};
  var canPersist = false;
  var pending = {};
  function writeStored(key) {
    window.localStorage.setItem("pype:" + key, JSON.stringify(memory[key]));
  }
  Pype.store = {
    get: function (key, fallback) {
      if (key in pending) return memory[key];
      try {
        var raw = window.localStorage.getItem("pype:" + key);
        if (raw !== null) return JSON.parse(raw);
      } catch (e) {
        /* blocked storage or a broken value: fall through to memory */
      }
      return key in memory ? memory[key] : fallback;
    },
    set: function (key, value) {
      memory[key] = value;
      if (!canPersist) {
        pending[key] = true;
        return;
      }
      try {
        writeStored(key);
        delete pending[key];
      } catch (e) {
        /* private mode or blocked storage: keep it in memory (and let memory win) */
        pending[key] = true;
      }
    },
    remove: function (key) {
      delete memory[key];
      delete pending[key];
      try {
        window.localStorage.removeItem("pype:" + key);
      } catch (e) {
        /* ignore */
      }
    },
    persisting: function () {
      return canPersist;
    },
  };
  var GESTURES = ["pointerdown", "keydown", "touchstart"];
  var gestureOpts = { capture: true, passive: true };
  function enablePersist(e) {
    if (canPersist || (e && e.isTrusted === false)) return;
    canPersist = true;
    Object.keys(pending).forEach(function (k) {
      try {
        writeStored(k);
        delete pending[k];
      } catch (err) {
        /* storage blocked: the value stays in memory */
      }
    });
    GESTURES.forEach(function (type) {
      window.removeEventListener(type, enablePersist, gestureOpts);
    });
  }
  GESTURES.forEach(function (type) {
    window.addEventListener(type, enablePersist, gestureOpts);
  });

  /* ---------- event bus -------------------------------------------------- */
  var bus = document.createElement("span");
  Pype.on = function (name, fn) {
    var wrapped = function (e) {
      fn(e.detail || {});
    };
    bus.addEventListener(name, wrapped);
    return function off() {
      bus.removeEventListener(name, wrapped);
    };
  };
  Pype.emit = function (name, detail) {
    var ev;
    try {
      ev = new CustomEvent(name, { detail: detail || {} });
    } catch (e) {
      ev = document.createEvent("CustomEvent");
      ev.initCustomEvent(name, false, false, detail || {});
    }
    bus.dispatchEvent(ev);
  };

  /* ---------- visibility helper ------------------------------------------ */
  Pype.onVisible = function (el, cb, opts) {
    if (!el) return function () {};
    if (!("IntersectionObserver" in window)) {
      cb(true);
      return function () {};
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          cb(entry.isIntersecting, entry);
        });
      },
      { threshold: (opts && opts.threshold) || 0, rootMargin: (opts && opts.rootMargin) || "0px" }
    );
    io.observe(el);
    return function () {
      io.disconnect();
    };
  };

  /* ---------- buffered stubs (replaced by later modules) ----------------- */
  if (!Pype.ach) {
    /* sub pages (impressum, newsletter, 404) have no achievements.js: store the unlock
       in its format ({id: ISO date}) so it is there on the next visit to index.html */
    var noAchScript = function () {
      return !document.querySelector('script[src*="achievements.js"]');
    };
    Pype.ach = {
      _q: [],
      _stub: true,
      unlock: function (id) {
        this._q.push(id);
        if (!id || !noAchScript()) return;
        var s = Pype.store.get("ach", {});
        if (!s || typeof s !== "object" || Array.isArray(s)) s = {};
        if (s[id]) return;
        s[id] = Pype.now().toISOString();
        Pype.store.set("ach", s);
      },
      has: function () {
        return false;
      },
    };
  }
  if (!Pype.toast) {
    var toastQ = [];
    Pype.toast = function (opts) {
      toastQ.push(opts);
    };
    Pype.toast._q = toastQ;
    Pype.toast._stub = true;
  }
  if (!Pype.sfx) {
    Pype.sfx = { play: function () {}, enabled: false, _stub: true };
  }

  /* ---------- reveal on scroll ------------------------------------------- */
  function initReveal() {
    Pype.$$("[data-reveal-stagger]").forEach(function (group) {
      var step = parseInt(group.getAttribute("data-reveal-stagger"), 10) || 80;
      Pype.$$(".reveal", group).forEach(function (el, i) {
        el.style.setProperty("--reveal-delay", i * step + "ms");
      });
    });

    var items = Pype.$$(".reveal");
    if (!items.length) return;
    if (!("IntersectionObserver" in window)) {
      items.forEach(function (el) {
        el.classList.add("is-in");
      });
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    items.forEach(function (el) {
      io.observe(el);
    });
    // Safety net: never leave content invisible (e.g. print, odd layouts)
    window.addEventListener("beforeprint", function () {
      items.forEach(function (el) {
        el.classList.add("is-in");
      });
    });
  }

  /* ---------- XP bar + nav scrolled state -------------------------------- */
  function initScrollUi() {
    var fill = Pype.$(".sys-xp__fill");
    var nav = Pype.$(".nav");
    var ticking = false;

    function update() {
      ticking = false;
      var se = document.scrollingElement || root;
      var max = se.scrollHeight - window.innerHeight;
      var p = max > 0 ? Pype.clamp(se.scrollTop / max, 0, 1) : 0;
      if (fill) fill.style.setProperty("--xp", p.toFixed(4));
      if (nav) nav.classList.toggle("is-scrolled", se.scrollTop > 24);
    }
    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    update();
  }

  /* ---------- navigation: active link + mobile level select -------------- */
  function initNav() {
    var nav = Pype.$(".nav");
    if (!nav) return;
    var burger = Pype.$(".nav__burger", nav);
    var menu = Pype.$(".nav__menu", nav);
    var lastFocus = null;

    function focusables() {
      return Pype.$$('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])', menu).filter(function (el) {
        return el.offsetParent !== null;
      });
    }

    function setInert(on) {
      Pype.$$("main, footer, .sys-skip-inert").forEach(function (el) {
        if (on) el.setAttribute("inert", "");
        else el.removeAttribute("inert");
      });
    }

    function open() {
      lastFocus = document.activeElement;
      nav.classList.add("is-open");
      root.classList.add("menu-open");
      burger.setAttribute("aria-expanded", "true");
      burger.setAttribute("aria-label", burger.getAttribute("data-label-close") || "Close menu");
      menu.removeAttribute("aria-hidden");
      setInert(true);
      var f = focusables();
      if (f.length) f[0].focus({ preventScroll: true });
    }
    function close(restore) {
      var inside = menu.contains(document.activeElement);
      nav.classList.remove("is-open");
      root.classList.remove("menu-open");
      burger.setAttribute("aria-expanded", "false");
      burger.setAttribute("aria-label", burger.getAttribute("data-label-open") || "Open menu");
      setInert(false);
      // focus leaves the menu before it gets aria-hidden (a tap does not focus the burger in Safari,
      // so lastFocus can be <body>: fall back to the burger instead of leaving focus in the hidden menu)
      if (restore !== false) {
        var back = lastFocus && lastFocus !== document.body && lastFocus.focus ? lastFocus : burger;
        back.focus({ preventScroll: true });
      } else if (inside && document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
      menu.setAttribute("aria-hidden", "true");
    }

    if (burger && menu) {
      menu.setAttribute("aria-hidden", "true");
      burger.addEventListener("click", function () {
        if (nav.classList.contains("is-open")) close();
        else open();
      });
      menu.addEventListener("click", function (e) {
        var link = e.target.closest ? e.target.closest("a") : null;
        if (link) close(false);
      });
      document.addEventListener("keydown", function (e) {
        if (!nav.classList.contains("is-open")) return;
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        } else if (e.key === "Tab") {
          var f = focusables();
          f.unshift(burger);
          if (!f.length) return;
          var first = f[0];
          var last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      });
      window.addEventListener("resize", function () {
        if (window.innerWidth >= 1100 && nav.classList.contains("is-open")) close(false);
      });
      Pype.$$(".nav__menu-list > li", menu).forEach(function (li, i) {
        li.style.setProperty("--i", i);
      });
      // "Open dev console" in the level select: the console takes over, the menu steps aside
      Pype.on("console:toggle", function (d) {
        if (d.open && nav.classList.contains("is-open")) close(false);
      });
    }

    // highlight the link of the section in view
    var links = Pype.$$(".nav__link[href^='#'], .nav__menu-link[href^='#']");
    Pype.on("section:active", function (d) {
      links.forEach(function (a) {
        var on = a.getAttribute("href") === "#" + d.id;
        a.classList.toggle("is-active", on);
        if (on) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    });
  }

  /* ---------- section tracking (worlds) ---------------------------------- */
  var WORLDS = ["start", "talkies", "animal-clicking", "polybomber", "community"];
  function initSections() {
    var sections = WORLDS.map(function (id) {
      return document.getElementById(id);
    }).filter(Boolean);
    if (!sections.length) return;

    var visited = Pype.store.get("visited", []);
    if (!Array.isArray(visited)) visited = [];
    var current = null;
    var seenThisVisit = {};

    function markVisited(id, reset) {
      if (visited.indexOf(id) === -1) {
        visited.push(id);
        Pype.store.set("visited", visited);
      }
      Pype.emit("section:enter", reset ? { id: id, reset: true } : { id: id });
      var all = WORLDS.every(function (w) {
        return visited.indexOf(w) !== -1;
      });
      if (all) Pype.ach.unlock("completionist");
    }

    // the world crossing the middle of the screen (same band as the observer below);
    // sections are in document order, so the last one starting above the line wins
    function sectionInView() {
      var y = window.innerHeight * 0.475;
      var hit = null;
      sections.forEach(function (s) {
        if (s.getBoundingClientRect().top <= y) hit = s;
      });
      return hit ? hit.id : null;
    }

    // achievements.js resets progress: start the world tour from scratch, in this page view too
    Pype.on("ach:reset", function () {
      visited = [];
      seenThisVisit = {};
      current = null;
      var here = sectionInView();
      if (here) {
        seenThisVisit[here] = true;
        current = here;
        markVisited(here, true);
      }
    });

    initWorldStrip();

    if (!("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var id = entry.target.id;
          if (entry.isIntersecting) {
            if (!seenThisVisit[id]) {
              seenThisVisit[id] = true;
              markVisited(id);
            }
            if (current !== id) {
              current = id;
              Pype.emit("section:active", { id: id });
            }
          }
        });
      },
      // a section counts as "active" when it crosses the middle of the screen
      { rootMargin: "-45% 0px -50% 0px", threshold: 0 }
    );
    sections.forEach(function (s) {
      io.observe(s);
    });
  }

  /* ---------- world strip: "WORLD n · … · LOADED ✓" once per world ------
     A one-shot HUD strip under the nav when a world scrolls in (base.css .world-strip).
     Never for the title screen, during a mini-game round, over the open level select,
     on top of a toast, with reduced motion, or for the world a page load lands in
     (deep link, restored scroll). */
  function initWorldStrip() {
    var shown = {};
    var gameRunning = false;
    var strip = null;
    var stripTimer = 0;
    var loadedAt = document.readyState === "complete" ? performance.now() : 0;
    if (!loadedAt) {
      window.addEventListener("load", function () {
        loadedAt = performance.now();
      });
    }
    // a #fragment outside the title screen: the first world entered is where the jump landed
    var hashSkip = false;
    try {
      var hash = window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : "";
      var target = hash ? document.getElementById(hash) : null;
      var start = document.getElementById("start");
      hashSkip = !!target && !(start && start.contains(target));
    } catch (e) {
      /* malformed hash: ignore */
    }

    Pype.on("game:start", function () {
      gameRunning = true;
    });
    Pype.on("game:resume", function () {
      gameRunning = true;
    });
    Pype.on("game:pause", function () {
      gameRunning = false;
    });
    Pype.on("game:end", function () {
      gameRunning = false;
    });

    function show(section) {
      var label = Pype.$(".world__label", section);
      var text = label ? label.textContent.replace(/\s+/g, " ").trim() : "";
      if (!text) return;
      if (!strip) {
        strip = document.createElement("div");
        strip.className = "world-strip";
        strip.setAttribute("aria-hidden", "true");
        document.body.appendChild(strip);
      }
      strip.textContent = text + " · LOADED ✓";
      var c = "";
      try {
        c = window.getComputedStyle(section).getPropertyValue("--world-accent").trim();
      } catch (e) {
        /* ignore */
      }
      strip.style.setProperty("--strip-c", c || "var(--cyan)");
      window.clearTimeout(stripTimer);
      if (!strip.classList.contains("is-in")) {
        void strip.offsetWidth; // start the slide from the parked position
        strip.classList.add("is-in");
      }
      stripTimer = window.setTimeout(function () {
        strip.classList.remove("is-in");
      }, 1400);
    }

    Pype.on("section:enter", function (d) {
      var id = d.id;
      if (!id || id === "start" || d.reset || shown[id]) return;
      if (hashSkip) {
        hashSkip = false;
        return;
      }
      // still loading / just loaded: this world is where the page opened, not a transition
      if (!loadedAt || performance.now() - loadedAt < 600) return;
      if (Pype.reducedMotion || gameRunning || root.classList.contains("menu-open")) return;
      if (document.querySelector(".sys-toast.is-in")) return;
      var section = document.getElementById(id);
      if (!section) return;
      shown[id] = true;
      show(section);
    });
  }

  /* ---------- Steam links, year, misc ------------------------------------ */
  function initLinks() {
    document.addEventListener("click", function (e) {
      var a = e.target.closest ? e.target.closest("a[data-steam]") : null;
      if (!a) return;
      Pype.sfx.play("click");
      Pype.ach.unlock("workforce");
    });
    Pype.$$('[data-js="year"]').forEach(function (el) {
      el.textContent = String(Pype.now().getFullYear());
    });
  }

  function init() {
    initReveal();
    initScrollUi();
    initNav();
    initSections();
    initLinks();
    Pype.emit("core:ready", {});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  /* smooth in-page scrolling only once the page has loaded: the browser's own jump to a
     #fragment on load (deep links, reloads) stays instant, so a background tab or a late
     layout change can't leave it stuck halfway (base.css: html.is-smooth) */
  function enableSmooth() {
    window.setTimeout(function () {
      root.classList.add("is-smooth");
    }, 250);
  }
  if (document.readyState === "complete") enableSmooth();
  else window.addEventListener("load", enableSmooth);
})();
