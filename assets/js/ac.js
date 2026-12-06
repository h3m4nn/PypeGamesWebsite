/* ==========================================================================
   PypeGames – ac.js (World 1: Sunset Island / Animal Clicking)
   Sunrise + parallax, Next Fest board, gameplay videos, field clicker,
   Eisenhowler dialog. Classic script, talks to the rest only via window.Pype.
   Every part no-ops when its markup is missing.
   ========================================================================== */
(function () {
  "use strict";

  var P = window.Pype;
  if (!P) return;
  var root = document.querySelector('[data-js="ac"]');
  if (!root) return;

  /* ---------- helpers ---------------------------------------------------- */
  function one(sel, ctx) {
    return (ctx || root).querySelector(sel);
  }
  function all(sel, ctx) {
    return Array.prototype.slice.call((ctx || root).querySelectorAll(sel));
  }
  function reduced() {
    return !!P.reducedMotion;
  }
  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }
  function toInt(v) {
    var n = parseInt(v, 10);
    return isFinite(n) && n > 0 ? n : 0;
  }
  function canAnimate(el) {
    return !!(el && typeof el.animate === "function");
  }
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }
  function fmt(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function onHidden(fn) {
    document.addEventListener("visibilitychange", fn);
  }

  /* ---------- section visibility: pause CSS loops offscreen -------------- */
  var sectionVisible = false;
  var scrollHooks = [];

  function initSection() {
    P.onVisible(
      root,
      function (vis) {
        sectionVisible = vis;
        root.classList.toggle("is-offscreen", !vis);
        if (vis) requestScroll();
      },
      { rootMargin: "120px 0px" }
    );
  }

  var ticking = false;
  function runScroll() {
    ticking = false;
    for (var i = 0; i < scrollHooks.length; i++) scrollHooks[i]();
  }
  function requestScroll() {
    if (ticking || !sectionVisible) return;
    ticking = true;
    window.requestAnimationFrame(runScroll);
  }

  /* ---------- sunrise + key art parallax --------------------------------- */
  function initSunrise() {
    var sky = one('[data-js="ac-sunrise"]');
    var band = one('[data-js="ac-band"]');
    if (!sky || !band) return;
    var wide = window.matchMedia ? window.matchMedia("(min-width: 640px)") : null;
    var lastRise = -1;
    var lastPar = 9999;

    function update() {
      if (reduced()) {
        if (lastRise !== 1) {
          sky.style.setProperty("--ac-rise", "1");
          sky.style.setProperty("--ac-par", "0px");
          lastRise = 1;
          lastPar = 0;
        }
        return;
      }
      var r = band.getBoundingClientRect();
      var vh = window.innerHeight || 1;
      // 0 while the band is still below the fold, 1 once its middle reaches ~45 % of the screen
      var start = vh;
      var end = vh * 0.45 - r.height / 2;
      var t = clamp((start - r.top) / Math.max(1, start - end), 0, 1);
      var rise = Math.round(t * (2 - t) * 1000) / 1000;
      var par = 0;
      if (wide && wide.matches) {
        var off = r.top + r.height / 2 - vh / 2;
        // the title block drifts a little against the art (depth), never more than 28 px
        par = Math.round(clamp(off * 0.08, -28, 28));
      }
      if (rise !== lastRise) {
        sky.style.setProperty("--ac-rise", String(rise));
        lastRise = rise;
      }
      if (par !== lastPar) {
        sky.style.setProperty("--ac-par", par + "px");
        lastPar = par;
      }
    }

    scrollHooks.push(update);
    window.addEventListener("scroll", requestScroll, { passive: true });
    window.addEventListener("resize", requestScroll, { passive: true });
    P.on("motion:change", function () {
      lastRise = -1;
      update();
    });
    update();

    // title drop-in the first time the band shows up
    var awake = false;
    var offBand = null;
    offBand = P.onVisible(
      band,
      function (vis) {
        if (!vis || awake) return;
        awake = true;
        band.classList.add("is-awake");
        if (offBand) offBand();
      },
      { threshold: 0.2 }
    );
    if (awake && offBand) offBand();
  }

  /* ---------- Steam Next Fest board -------------------------------------- */
  var FEST_START = Date.parse("2026-10-19T17:00:00Z");
  var FEST_END = Date.parse("2026-10-26T17:00:00Z");
  var FEST_COPY = {
    before: {
      badge: "STEAM NEXT FEST · OCT 19–26",
      when: "STARTS IN",
      text: "Free demo out now",
      sr: "Steam Next Fest runs from 19 to 26 October 2026. The free Animal Clicking demo is already playable on Steam."
    },
    live: {
      badge: "LIVE · STEAM NEXT FEST",
      when: "ENDS IN",
      text: "Live now · play the free demo",
      sr: "Steam Next Fest is live until 26 October 2026, and the free Animal Clicking demo is part of it."
    },
    after: {
      badge: "FREE DEMO ON STEAM",
      when: "",
      text: "Free demo on Steam",
      sr: "The free Animal Clicking demo is on Steam."
    }
  };

  function initFest() {
    var fest = one('[data-js="ac-fest"]');
    if (!fest) return;
    var badge = one('[data-js="ac-fest-badge"]', fest);
    var when = one('[data-js="ac-fest-when"]', fest);
    var digits = one('[data-js="ac-fest-digits"]', fest);
    var text = one('[data-js="ac-fest-text"]', fest);
    var sr = one('[data-js="ac-fest-sr"]', fest);
    var dates = one('[data-js="ac-fest-dates"]', fest);
    var nums = {
      d: one('[data-js="ac-fest-d"]', fest),
      h: one('[data-js="ac-fest-h"]', fest),
      m: one('[data-js="ac-fest-m"]', fest),
      s: one('[data-js="ac-fest-s"]', fest)
    };
    var state = "";
    var visible = false;
    var timer = 0;
    var primed = false;

    function setNum(el, val) {
      if (!el || el.textContent === val) return;
      el.textContent = val;
      if (primed && !reduced() && canAnimate(el)) {
        el.animate(
          [
            { transform: "translateY(-35%) scaleY(0.6)", opacity: 0.2 },
            { transform: "translateY(4%) scaleY(1.06)", opacity: 1, offset: 0.6 },
            { transform: "none", opacity: 1 }
          ],
          { duration: 300, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
        );
      }
    }

    // "A · B" becomes one nowrap part per side; the "·" is drawn by CSS between parts and is
    // clipped away when the sign wraps, so no line starts with it
    function setBadge(str) {
      if (!badge) return;
      while (badge.firstChild) badge.removeChild(badge.firstChild);
      str.split(" · ").forEach(function (part) {
        var s = document.createElement("span");
        s.className = "ac-fest__badge-part";
        s.textContent = part;
        badge.appendChild(s);
      });
    }

    function render() {
      var now = P.now().getTime();
      var st = now < FEST_START ? "before" : now < FEST_END ? "live" : "after";
      if (st !== state) {
        state = st;
        var c = FEST_COPY[st];
        fest.setAttribute("data-state", st);
        setBadge(c.badge);
        if (text) text.textContent = c.text;
        if (sr) sr.textContent = c.sr;
        if (when) {
          when.textContent = c.when;
          when.hidden = st === "after";
        }
        if (digits) digits.hidden = st === "after";
        if (dates) dates.hidden = st === "after";
      }
      if (st === "after") return;
      var left = Math.max(0, Math.floor(((st === "before" ? FEST_START : FEST_END) - now) / 1000));
      setNum(nums.d, pad2(Math.floor(left / 86400)));
      setNum(nums.h, pad2(Math.floor((left % 86400) / 3600)));
      setNum(nums.m, pad2(Math.floor((left % 3600) / 60)));
      setNum(nums.s, pad2(left % 60));
      primed = true;
    }

    function schedule() {
      window.clearTimeout(timer);
      if (!visible || document.hidden || state === "after") return;
      var ms = P.now().getTime() % 1000;
      timer = window.setTimeout(function () {
        render();
        schedule();
      }, 1000 - ms + 15);
    }

    render();
    P.onVisible(fest, function (vis) {
      visible = vis;
      if (vis) render();
      schedule();
    });
    onHidden(function () {
      if (!document.hidden) render();
      schedule();
    });
  }

  /* ---------- gameplay videos -------------------------------------------- */
  function initVideos() {
    all('[data-js="ac-tv"]').forEach(function (fig) {
      var video = one('[data-js="ac-video"]', fig);
      var btn = one('[data-js="ac-video-toggle"]', fig);
      if (!video || typeof video.play !== "function") return;
      var use = btn ? btn.querySelector("use") : null;
      var visible = false;
      var userPaused = false;
      var userPlay = false;

      function saveData() {
        var c = navigator.connection;
        return !!(c && c.saveData);
      }
      function autoOk() {
        return !reduced() && !saveData();
      }
      function setBtn(playing) {
        if (!btn) return;
        btn.setAttribute("aria-label", playing ? "Pause video" : "Play video");
        if (use) use.setAttribute("href", playing ? "#i-pause" : "#i-play");
      }
      function sync() {
        var want = visible && !document.hidden && !userPaused && (userPlay || autoOk());
        if (want && video.paused) {
          var p = video.play();
          if (p && typeof p.catch === "function") {
            p.catch(function () {
              setBtn(false);
            });
          }
        } else if (!want && !video.paused) {
          video.pause();
        }
      }

      video.addEventListener("playing", function () {
        fig.classList.add("is-playing");
        setBtn(true);
      });
      video.addEventListener("pause", function () {
        setBtn(false);
      });

      if (btn) {
        btn.hidden = false;
        setBtn(false);
        btn.addEventListener("click", function () {
          if (video.paused) {
            userPaused = false;
            userPlay = true;
          } else {
            userPaused = true;
            userPlay = false;
          }
          sync();
        });
      }

      P.onVisible(
        video,
        function (vis) {
          visible = vis;
          sync();
        },
        { threshold: 0.35 }
      );
      onHidden(sync);
      P.on("motion:change", sync);
    });
  }

  /* ---------- field clicker ---------------------------------------------- */
  var GOAL = 60; // wheat field growth (verified)
  var BASE_POWER = 2; // bare-hand click (verified)
  var MAX_SHEDS = 6; // website rule
  var GOLD_PER_HARVEST = 10; // website rule
  var STAGE_LABELS = [
    "Empty",
    "Planted",
    "Sprouting",
    "Growing",
    "Ripening",
    "Ready to harvest"
  ];
  var CLICK_LINES = {
    10: "+2 per click. Bare hands. Respect.",
    25: "Bare hands are inefficient. The Tool Shed will sharpen your grip.",
    50: "Real farmers wait a season. You waited twenty seconds.",
    100: "Click #100. Your wrist has entered the chat.",
    250: "Click #250. Carpal Tunnel Speedrun: complete.",
    500: "Click #500. In the demo, the animals click for you. Just saying.",
    1000: "Click #1,000. Eisenhowler is proud. Eisenhowler is never proud."
  };
  // small early milestones: dropped while harvest news is queued or on screen
  var MINOR_CLICKS = { 10: true, 25: true, 50: true };
  var MSG_MS = 2300; // how long a bubble line stays up
  var URGENT_HOLD_MS = 1500; // an urgent line is never replaced by another one sooner than this
  // what the gold counter last showed: it only ever counts up (a reset may lower it explicitly)
  var shownGold = 0;

  function initField() {
    var btn = one('[data-js="ac-field"]');
    var box = one('[data-js="ac-field-box"]');
    if (!btn || !box) return;
    var art = one('[data-js="ac-field-art"]', box);
    var stageWrap = one('[data-js="ac-stage"]') || box.parentNode;
    var fx = one('[data-js="ac-fx"]', box);
    var bar = one('[data-js="ac-bar"]', box);
    var barText = one('[data-js="ac-bar-text"]', box);
    var banner = one('[data-js="ac-banner"]', box);
    var nudge = one('[data-js="ac-nudge"]', box);
    var hud = one('[data-js="ac-hud"]');
    var msg = one('[data-js="ac-msg"]');
    var out = {
      stageNum: one('[data-js="ac-stage-num"]'),
      stageLabel: one('[data-js="ac-stage-label"]'),
      power: one('[data-js="ac-power"]'),
      sheds: one('[data-js="ac-sheds"]'),
      coins: one('[data-js="ac-coins"]'),
      harvests: one('[data-js="ac-harvests"]'),
      total: one('[data-js="ac-total"]')
    };
    var coinTarget = one('[data-js="ac-coin-target"]');
    var imgs = all(".ac-field__img", box);
    var byStage = [];
    imgs.forEach(function (img) {
      byStage[toInt(img.getAttribute("data-stage"))] = img;
    });

    var total = toInt(P.store.get("ac:clicks", 0));
    var harvests = toInt(P.store.get("ac:harvests", 0));
    var gold = toInt(P.store.get("ac:coins", 0));
    var growth = 0;
    var stage = -1;
    var busy = false;
    var livePops = 0;
    var unlockedCarpal = false;
    var unlockedGrass = false;
    var greetedGold = false;
    var coinLayer = null;

    function sheds() {
      return Math.min(MAX_SHEDS, harvests);
    }
    function power() {
      return BASE_POWER + sheds();
    }
    function stageFor(g) {
      return g >= GOAL ? 5 : Math.min(4, Math.floor((g / GOAL) * 5));
    }

    /* message bubble: a tiny queue so milestone lines don't swallow each other.
       Urgent lines (harvest news) skip the queue and show at once; while one is queued or
       on screen, the small click milestones (10/25/50) are dropped instead of piling up. */
    var queue = [];
    var showing = false;
    var shownUrgent = false;
    var shownAt = 0;
    var msgTimer = 0;
    function nextMsg() {
      window.clearTimeout(msgTimer);
      msgTimer = 0;
      var item = queue.shift();
      if (!item) {
        showing = false;
        shownUrgent = false;
        return;
      }
      showing = true;
      shownUrgent = item.urgent;
      shownAt = Date.now();
      if (msg) {
        msg.textContent = item.t;
        var bubble = msg.parentNode;
        if (!reduced() && canAnimate(bubble)) {
          bubble.animate(
            [{ transform: "scale(0.94)" }, { transform: "scale(1.03)", offset: 0.5 }, { transform: "none" }],
            { duration: 320, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
          );
        }
      }
      msgTimer = window.setTimeout(nextMsg, MSG_MS);
    }
    function urgentPending() {
      if (shownUrgent) return true;
      for (var i = 0; i < queue.length; i++) if (queue[i].urgent) return true;
      return false;
    }
    function say(t, urgent, minor) {
      var item = { t: t, urgent: !!urgent };
      if (urgent) {
        // after the urgent lines already waiting, before everything else; minor lines go
        var head = queue
          .filter(function (q) {
            return q.urgent;
          })
          .slice(-1); // bounded, even for robot-speed clicking
        var rest = queue.filter(function (q) {
          return !q.urgent && !q.minor;
        });
        queue = head.concat([item], rest);
        if (!showing || !shownUrgent) {
          nextMsg();
        } else {
          // another urgent line is up: give it a moment to be read, then switch
          window.clearTimeout(msgTimer);
          msgTimer = window.setTimeout(nextMsg, Math.max(0, URGENT_HOLD_MS - (Date.now() - shownAt)));
        }
        return;
      }
      if (minor && urgentPending()) return;
      // keep every urgent line and only the newest ordinary one
      var last = -1;
      for (var i = 0; i < queue.length; i++) if (!queue[i].urgent) last = i;
      queue = queue.filter(function (q, j) {
        return q.urgent || j === last;
      });
      item.minor = !!minor;
      queue.push(item);
      if (!showing) nextMsg();
    }

    function bump(el) {
      if (!el || reduced() || !canAnimate(el)) return;
      el.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.25)", offset: 0.4 }, { transform: "scale(1)" }],
        { duration: 340, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
      );
    }

    // every write to the gold counter goes through here: it never counts backwards,
    // only an explicit reset (force) may lower it
    function showGold(v, force) {
      if (!force) v = Math.max(shownGold, v);
      shownGold = v;
      if (out.coins) out.coins.textContent = fmt(v);
    }

    function renderStats() {
      if (out.power) out.power.textContent = "+" + power();
      if (out.sheds) out.sheds.textContent = String(sheds()) + (sheds() >= MAX_SHEDS ? " MAX" : "");
      if (out.harvests) out.harvests.textContent = fmt(harvests);
      if (out.total) out.total.textContent = fmt(total);
    }

    function renderHud() {
      renderStats();
      showGold(gold);
    }

    function renderGrowth() {
      if (!bar) return;
      bar.style.setProperty("--ac-growth", (growth / GOAL).toFixed(3));
      bar.setAttribute("aria-valuenow", String(growth));
      bar.setAttribute("aria-valuetext", growth + " of " + GOAL + " growth points");
      if (barText) barText.textContent = growth + "/" + GOAL;
    }

    /* growth stages 1-4 ship as data-src (they are invisible until you click):
       they load once the field is half on screen, on the first touch, or right when needed */
    var hydrated = false;
    function hydrate(img) {
      if (img && img.dataset && img.dataset.src) {
        if (img.dataset.srcset) img.srcset = img.dataset.srcset;
        img.src = img.dataset.src;
        delete img.dataset.src;
        delete img.dataset.srcset;
      }
    }
    function hydrateAll() {
      if (hydrated) return;
      hydrated = true;
      imgs.forEach(hydrate);
    }

    function showStage(s) {
      imgs.forEach(function (img) {
        img.classList.toggle("is-on", toInt(img.getAttribute("data-stage")) === s);
      });
    }

    function setStage(s, quiet) {
      if (s === stage) return;
      var first = stage < 0;
      stage = s;
      hydrate(byStage[s]);
      // the next stage too, so a fast clicker never waits (not on the initial reset to stage 0)
      if (!first) hydrate(byStage[s + 1]);
      var im = byStage[s];
      if (first || !im || (im.complete && im.naturalWidth)) {
        showStage(s);
      } else {
        // keep the current picture until the next one has loaded: never a blank frame
        var swap = function () {
          im.removeEventListener("load", swap);
          im.removeEventListener("error", swap);
          if (stage === s) showStage(s);
        };
        im.addEventListener("load", swap);
        im.addEventListener("error", swap);
      }
      if (out.stageNum) out.stageNum.textContent = String(s);
      if (out.stageLabel) out.stageLabel.textContent = STAGE_LABELS[s] || "";
      if (!quiet && s > 0 && !reduced() && canAnimate(art)) {
        art.animate(
          [{ transform: "scale(1, 0.94)" }, { transform: "scale(1.02, 1.04)", offset: 0.45 }, { transform: "none" }],
          { duration: 360, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
        );
      }
    }

    function popup(text, pt, hot) {
      if (!fx || livePops > 14) return;
      var fr = fx.getBoundingClientRect();
      if (!fr.width) return;
      var x = pt ? pt.x - fr.left : fr.width * (0.42 + Math.random() * 0.16);
      var y = pt ? pt.y - fr.top : fr.height * (0.45 + Math.random() * 0.12);
      var el = document.createElement("span");
      el.className = "ac-pop" + (hot ? " ac-pop--hot" : "");
      el.textContent = text;
      el.style.setProperty("--x", clamp(x, 16, fr.width - 16).toFixed(1) + "px");
      el.style.setProperty("--y", clamp(y, 24, fr.height - 8).toFixed(1) + "px");
      el.style.setProperty("--dx", Math.round((Math.random() - 0.5) * 60) + "px");
      el.style.setProperty("--r", Math.round((Math.random() - 0.5) * 16) + "deg");
      fx.appendChild(el);
      livePops++;
      var gone = false;
      function kill() {
        if (gone) return;
        gone = true;
        livePops--;
        if (el.parentNode) el.parentNode.removeChild(el);
      }
      el.addEventListener("animationend", kill);
      window.setTimeout(kill, 1600);
    }

    function squash() {
      if (reduced() || !canAnimate(art)) return;
      art.animate(
        [
          { transform: "scale(1, 1)" },
          { transform: "scale(1.035, 0.955)", offset: 0.3 },
          { transform: "scale(0.985, 1.02)", offset: 0.65 },
          { transform: "scale(1, 1)" }
        ],
        { duration: 230, easing: "ease-out" }
      );
    }

    function shake() {
      if (reduced() || !canAnimate(box)) return;
      box.animate(
        [
          { transform: "translate(0, 0)" },
          { transform: "translate(-6px, 2px)" },
          { transform: "translate(5px, -3px)" },
          { transform: "translate(-3px, 2px)" },
          { transform: "translate(2px, -1px)" },
          { transform: "translate(0, 0)" }
        ],
        { duration: 340, easing: "ease-out" }
      );
    }

    function showBanner() {
      if (!banner) return;
      banner.classList.remove("is-on");
      void banner.offsetWidth; // restart the CSS animation
      banner.classList.add("is-on");
      window.setTimeout(function () {
        banner.classList.remove("is-on");
      }, 1200);
    }

    // from = the gold before this harvest: each landed coin counts up from there
    function flyCoins(from, done) {
      var count = 8;
      var finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        done();
      }
      var tr = coinTarget ? coinTarget.getBoundingClientRect() : null;
      if (reduced() || !coinTarget || !tr || !tr.width || !canAnimate(coinTarget)) {
        finish();
        return;
      }
      if (!coinLayer) {
        coinLayer = document.createElement("div");
        coinLayer.className = "ac-coinfx";
        coinLayer.setAttribute("aria-hidden", "true");
        stageWrap.appendChild(coinLayer);
      }
      var lr = coinLayer.getBoundingClientRect();
      var fr = box.getBoundingClientRect();
      var sx = fr.left + fr.width / 2 - lr.left;
      var sy = fr.top + fr.height * 0.55 - lr.top;
      var ex = tr.left + tr.width / 2 - lr.left;
      var ey = tr.top + tr.height / 2 - lr.top;
      var src = coinTarget.currentSrc || coinTarget.src;
      var landed = 0;
      for (var i = 0; i < count; i++) {
        (function (i) {
          var c = document.createElement("img");
          c.className = "ac-coin";
          c.alt = "";
          c.width = 32;
          c.height = 32;
          c.src = src;
          coinLayer.appendChild(c);
          var ang = Math.random() * Math.PI * 2;
          var dist = 50 + Math.random() * 80;
          var bx = sx + Math.cos(ang) * dist;
          var by = sy + Math.sin(ang) * dist * 0.6 - 40;
          var rot = Math.round((Math.random() - 0.5) * 220);
          var a = c.animate(
            [
              { transform: "translate(" + sx + "px," + sy + "px) scale(0.3)", opacity: 0, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
              { transform: "translate(" + bx + "px," + by + "px) scale(1.15) rotate(" + rot + "deg)", opacity: 1, offset: 0.32, easing: "cubic-bezier(0.55, 0, 0.85, 0.35)" },
              { transform: "translate(" + ex + "px," + ey + "px) scale(0.5) rotate(" + rot * 2 + "deg)", opacity: 1 }
            ],
            { duration: 780 + i * 70, fill: "forwards" }
          );
          a.onfinish = function () {
            if (c.parentNode) c.parentNode.removeChild(c);
            landed++;
            showGold(from + Math.round((GOLD_PER_HARVEST * landed) / count));
            bump(coinTarget);
            if (landed === count) finish();
          };
        })(i);
      }
      window.setTimeout(function () {
        if (coinLayer) {
          while (coinLayer.firstChild) coinLayer.removeChild(coinLayer.firstChild);
        }
        finish();
      }, 2600);
    }

    function harvest() {
      busy = true;
      harvests++;
      gold += GOLD_PER_HARVEST;
      var from = gold - GOLD_PER_HARVEST;
      P.store.set("ac:harvests", harvests);
      P.store.set("ac:coins", gold);
      var builtShed = harvests <= MAX_SHEDS;
      P.sfx.play("coin");
      if (!unlockedGrass) {
        unlockedGrass = true;
        P.ach.unlock("touch-grass");
      }
      showBanner();
      shake();
      popup("+" + GOLD_PER_HARVEST + " GOLD", null, true);
      say(
        "Harvested! +1 wheat for the Motherland." +
          (builtShed ? " Tool Shed built: +1 per click" + (harvests === 1 ? " (website rules)." : ".") : ""),
        true
      );
      flyCoins(from, function () {
        renderHud();
        bump(out.coins);
        if (!greetedGold) {
          greetedGold = true;
          say("Hands off that Gold, Comrade! Every last coin is spoken for.", true);
        }
      });
      window.setTimeout(
        function () {
          growth = 0;
          renderGrowth();
          setStage(0);
          busy = false;
          // the coins are still flying: the gold counter is theirs (flyCoins ends with renderHud)
          renderStats();
          if (builtShed) bump(out.power);
        },
        reduced() ? 450 : 1000
      );
    }

    function hit(pt) {
      hydrateAll();
      total++;
      P.store.set("ac:clicks", total);
      if (nudge && !nudge.hidden) {
        nudge.hidden = true;
        box.classList.remove("is-fresh");
      }
      P.sfx.play("pop");
      var p = power();
      popup("+" + p, pt, false);
      squash();
      if (!busy) {
        growth = Math.min(GOAL, growth + p);
        renderGrowth();
        setStage(stageFor(growth));
        if (growth >= GOAL) harvest();
      }
      if (out.total) out.total.textContent = fmt(total);
      if (CLICK_LINES[total]) say(CLICK_LINES[total], false, !!MINOR_CLICKS[total]);
      if (total >= 250 && !unlockedCarpal) {
        unlockedCarpal = true;
        P.ach.unlock("carpal-tunnel");
      }
    }

    /* switch the static postcard into the playable field */
    imgs.forEach(function (img) {
      img.setAttribute("alt", "");
    });
    btn.hidden = false;
    if (bar) bar.hidden = false;
    if (hud) hud.hidden = false;
    if (total === 0) {
      box.classList.add("is-fresh");
      if (nudge) nudge.hidden = false;
    } else {
      say("I was starting to think you'd never show up.");
    }
    setStage(0, true);
    renderGrowth();
    renderHud();

    // load the hidden growth stages once the field is half on screen (when the browser is idle),
    // or as soon as someone touches it
    box.addEventListener("pointerdown", hydrateAll, { passive: true });
    box.addEventListener("keydown", hydrateAll);
    var offField = null;
    offField = P.onVisible(
      box,
      function (vis) {
        if (!vis) return;
        if (offField) offField();
        if (hydrated) return;
        if (window.requestIdleCallback) window.requestIdleCallback(hydrateAll, { timeout: 1500 });
        else window.setTimeout(hydrateAll, 200);
      },
      { threshold: 0.5 }
    );

    btn.addEventListener(
      "pointerdown",
      function () {
        btn.classList.add("is-pressed");
      },
      { passive: true }
    );
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
      btn.addEventListener(
        ev,
        function () {
          btn.classList.remove("is-pressed");
        },
        { passive: true }
      );
    });
    btn.addEventListener("click", function (e) {
      // keyboard clicks have detail 0 and no useful coordinates
      var pt = e.detail > 0 && (e.clientX || e.clientY) ? { x: e.clientX, y: e.clientY } : null;
      hit(pt);
    });
  }

  /* ---------- Eisenhowler dialog ----------------------------------------- */
  var LETTER_MS = 20; // DialogueController: 0.02 s per letter
  var SENTENCE_MS = 170; // extra pause after . ! ?
  var COMMA_MS = 70; // extra pause after ,
  var WOOFS = ["WOOF!", "WOOF WOOF!", "Hrgmphh...", "*proud bark*"];

  function initDialog() {
    var wrap = one('[data-js="ac-dialog"]');
    if (!wrap) return;
    var list = one('[data-js="ac-dialog-lines"]', wrap);
    var next = one('[data-js="ac-dialog-next"]', wrap);
    var textEl = one('[data-js="ac-dialog-text"]', wrap);
    var label = one('[data-js="ac-dialog-label"]', wrap);
    var counter = one('[data-js="ac-dialog-count"]', wrap);
    var live = one('[data-js="ac-dialog-live"]', wrap);
    var face = one('[data-js="ac-face"]', wrap);
    var dog = one('[data-js="ac-dog"]', wrap);
    var woof = one('[data-js="ac-woof"]', wrap);
    if (!list || !next || !textEl) return;

    var lines = all("li", list).map(function (li) {
      return {
        text: li.textContent.replace(/\s+/g, " ").trim(),
        face: li.getAttribute("data-face") || "neutral"
      };
    });
    if (!lines.length) return;

    var faceBase = face ? (face.getAttribute("src") || "").replace(/eisenhowler-[a-z0-9-]+\.webp$/, "") : "";
    var idx = 0;
    var chars = [];
    var times = [];
    var shown = 0;
    var typing = false;
    var raf = 0;
    var t0 = 0;
    var pausedAt = 0;
    var visible = false;
    var started = false;
    var readAll = false;
    var lineFace = lines[0].face;
    var woofTimer = 0;
    var faceTimer = 0;
    var pats = 0;

    function faceSrc(name) {
      return faceBase + "eisenhowler-" + name + ".webp";
    }
    function preload(name) {
      if (!faceBase) return;
      var im = new Image();
      im.decoding = "async";
      im.src = faceSrc(name);
    }
    // the two "patted" faces: only once the dialog is near or the pat button is about to be used
    var patFaces = false;
    function preloadPatFaces() {
      if (patFaces) return;
      patFaces = true;
      preload("happy");
      preload("happy-2");
    }
    function setFace(name, pop) {
      if (!face || !faceBase) return;
      var src = faceSrc(name);
      if (face.getAttribute("src") === src) return;
      face.setAttribute("src", src);
      if (pop && !reduced() && canAnimate(face)) {
        face.animate(
          [{ transform: "scale(0.92, 1.06)" }, { transform: "scale(1.04, 0.97)", offset: 0.5 }, { transform: "none" }],
          { duration: 260, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
        );
      }
    }

    function build(text) {
      while (textEl.firstChild) textEl.removeChild(textEl.firstChild);
      chars = [];
      times = [];
      var t = 0;
      var words = text.split(" ");
      words.forEach(function (w, wi) {
        var ws = document.createElement("span");
        ws.className = "ac-w";
        for (var i = 0; i < w.length; i++) {
          var ch = w.charAt(i);
          var c = document.createElement("span");
          c.className = "ac-ch";
          c.textContent = ch;
          ws.appendChild(c);
          chars.push(c);
          times.push(t);
          t += LETTER_MS;
          if (i === w.length - 1 && /[.!?]/.test(ch)) t += SENTENCE_MS;
          else if (ch === ",") t += COMMA_MS;
        }
        textEl.appendChild(ws);
        if (wi < words.length - 1) {
          textEl.appendChild(document.createTextNode(" "));
          t += LETTER_MS;
        }
      });
    }

    function updateLabel() {
      if (!label) return;
      var n = lines.length;
      // the name starts with the visible hint (label in name)
      if (typing) label.textContent = "Click to continue: show the whole line";
      else if (idx >= n - 1) label.textContent = "Click to continue: start over with line 1 of " + n;
      else label.textContent = "Click to continue: next line from Eisenhowler, " + (idx + 2) + " of " + n;
    }

    function frame(now) {
      raf = 0;
      var el = now - t0;
      while (shown < chars.length && times[shown] <= el) {
        chars[shown].classList.add("is-on");
        shown++;
      }
      if (shown >= chars.length) finishLine();
      else raf = window.requestAnimationFrame(frame);
    }

    function finishLine() {
      typing = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      for (; shown < chars.length; shown++) chars[shown].classList.add("is-on");
      wrap.classList.add("is-done");
      if (idx === lines.length - 1) {
        wrap.classList.add("is-last");
        if (!readAll) {
          readAll = true;
          P.ach.unlock("hello-comrade");
        }
      }
      updateLabel();
    }

    function startTyping() {
      typing = true;
      shown = 0;
      wrap.classList.remove("is-done");
      updateLabel();
      if (reduced()) {
        finishLine();
        return;
      }
      t0 = window.performance.now();
      pausedAt = 0;
      if (visible && !document.hidden) raf = window.requestAnimationFrame(frame);
      else pausedAt = t0;
    }

    function pauseTyping() {
      if (!typing || !raf) return;
      window.cancelAnimationFrame(raf);
      raf = 0;
      pausedAt = window.performance.now();
    }

    function resumeTyping() {
      if (!typing || raf) return;
      if (pausedAt) t0 += window.performance.now() - pausedAt;
      pausedAt = 0;
      raf = window.requestAnimationFrame(frame);
    }

    function show(i, announce) {
      idx = i;
      var L = lines[i];
      lineFace = L.face;
      if (i === 0) wrap.classList.remove("is-last");
      build(L.text);
      setFace(L.face, announce);
      if (counter) counter.textContent = i + 1 + "/" + lines.length;
      if (announce && live) live.textContent = L.text;
      if (lines[i + 1]) preload(lines[i + 1].face);
      startTyping();
    }

    /* switch to the interactive dialog */
    wrap.classList.add("is-live");
    next.hidden = false;
    if (counter) counter.hidden = false;
    build(lines[0].text);
    setFace(lines[0].face, false);
    updateLabel();

    next.addEventListener("click", function () {
      if (!started) {
        started = true;
        show(0, true);
        return;
      }
      if (typing) {
        finishLine();
        return;
      }
      P.sfx.play("blip");
      show((idx + 1) % lines.length, true);
    });

    P.onVisible(
      wrap,
      function (vis) {
        visible = vis;
        if (vis) {
          preloadPatFaces();
          if (!started) {
            started = true;
            show(0, false);
          } else {
            resumeTyping();
          }
        } else {
          pauseTyping();
        }
      },
      { threshold: 0.3 }
    );
    onHidden(function () {
      if (document.hidden) pauseTyping();
      else if (visible) resumeTyping();
    });

    /* pat the dog: bounce + bark */
    if (dog && face) {
      var pat = document.createElement("button");
      pat.type = "button";
      pat.className = "ac-talk__pat";
      pat.setAttribute("aria-label", "Pat Eisenhowler");
      pat.appendChild(face);
      dog.insertBefore(pat, dog.firstChild);
      pat.addEventListener("click", function () {
        var word = WOOFS[pats % WOOFS.length];
        pats++;
        if (woof) woof.textContent = word;
        dog.classList.add("is-woof");
        window.clearTimeout(woofTimer);
        woofTimer = window.setTimeout(function () {
          dog.classList.remove("is-woof");
        }, 950);
        if (live) live.textContent = "Eisenhowler: " + word;
        P.sfx.play("pop");
        setFace(pats % 2 ? "happy-2" : "happy", false);
        window.clearTimeout(faceTimer);
        faceTimer = window.setTimeout(function () {
          setFace(lineFace, false);
        }, 800);
        if (!reduced() && canAnimate(face)) {
          face.animate(
            [
              { transform: "translateY(0) scale(1, 1)" },
              { transform: "translateY(0) scale(1.14, 0.84)", offset: 0.18 },
              { transform: "translateY(-18%) scale(0.92, 1.1)", offset: 0.5 },
              { transform: "translateY(0) scale(1.06, 0.95)", offset: 0.8 },
              { transform: "translateY(0) scale(1, 1)" }
            ],
            { duration: 560, easing: "ease-out" }
          );
        }
      });
      pat.addEventListener("pointerenter", preloadPatFaces);
      pat.addEventListener("focus", preloadPatFaces);
    }
  }

  /* ---------- feature cards: a swipeable hand on phones ----------------- */
  // the markup ships tabindex="0" (keyboard scrolling of the phone scroller, also without JS);
  // where the cards sit in a grid there is nothing to scroll, so the tab stop goes away
  function initCards() {
    var list = one(".ac-cards");
    if (!list || !window.matchMedia) return;
    var hand = window.matchMedia("(max-width: 639.98px)");
    function sync() {
      if (hand.matches) list.setAttribute("tabindex", "0");
      else list.removeAttribute("tabindex");
    }
    sync();
    if (hand.addEventListener) hand.addEventListener("change", sync);
    else if (hand.addListener) hand.addListener(sync);
  }

  /* ---------- boot -------------------------------------------------------- */
  function init() {
    initSection();
    initSunrise();
    initFest();
    initVideos();
    initField();
    initDialog();
    initCards();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
