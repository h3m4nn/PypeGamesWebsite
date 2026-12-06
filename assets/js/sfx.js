/* ==========================================================================
   PypeGames – sfx.js
   Optional UI sounds. OFF by default; the choice lives in Pype.store("sfx").
   Files load only after the first enable (or on the first interaction when a
   returning visitor had sound on). Small pool per sound so rapid clicks overlap,
   a minimum gap per sound (the arcade can fire several booms per frame), a global
   throttle of ~12 plays per second (achievements always get through), nothing
   plays while the tab is hidden.
   API: Pype.sfx.play(name) · Pype.sfx.toggle([force]) · Pype.sfx.enabled
   Names: click | pop | coin | achievement | drop | boom | blip
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  if (!Pype || !Pype.store) return;

  var doc = document;
  var VOLUME = 0.45;
  var MAX_PER_SEC = 12;
  var POOL_MAX = { click: 4, pop: 4, coin: 3, achievement: 2, drop: 3, boom: 2, blip: 4 };
  // polyphony caps: minimum ms between two starts of the same sound, and sounds that are
  // skipped (not restarted) when every voice is busy, so a chain of explosions does not stutter
  var MIN_GAP = { click: 30, pop: 45, coin: 50, achievement: 0, drop: 70, boom: 110, blip: 40 };
  var SKIP_WHEN_BUSY = { boom: true, drop: true, pop: true };
  var lastAt = {};
  var NAMES = Object.keys(POOL_MAX);

  // assets/js/sfx.js -> assets/sfx/  (works for relative and root-absolute pages)
  var BASE = (function () {
    var src = (doc.currentScript && doc.currentScript.src) || "";
    return src ? src.replace(/js\/[^\/?#]*(\?.*)?$/, "") + "sfx/" : "assets/sfx/";
  })();

  var canPlay = (function () {
    try {
      var a = doc.createElement("audio");
      return !!(a.canPlayType && a.canPlayType("audio/mpeg").replace(/no/, ""));
    } catch (e) {
      return false;
    }
  })();

  var enabled = Pype.store.get("sfx", false) === true;
  var pools = null; // name -> { items: [Audio], broken: bool }
  var stamps = [];

  function makeAudio(name) {
    var a = new Audio();
    a.preload = "auto";
    a.volume = VOLUME;
    a.addEventListener("error", function () {
      if (pools && pools[name]) pools[name].broken = true;
    });
    a.src = BASE + name + ".mp3";
    return a;
  }

  function load() {
    if (pools || !canPlay) return;
    pools = {};
    NAMES.forEach(function (name) {
      pools[name] = { items: [makeAudio(name)], broken: false };
    });
  }

  function pick(pool, name) {
    for (var i = 0; i < pool.items.length; i++) {
      var a = pool.items[i];
      if (a.paused || a.ended) return a;
    }
    if (pool.items.length < POOL_MAX[name]) {
      var b = pool.items[0].cloneNode(true);
      b.volume = VOLUME;
      pool.items.push(b);
      return b;
    }
    if (SKIP_WHEN_BUSY[name]) return null;
    // all busy: restart the oldest one
    var first = pool.items.shift();
    pool.items.push(first);
    return first;
  }

  function throttled(name) {
    var now = window.performance && performance.now ? performance.now() : Date.now();
    if (MIN_GAP[name] && lastAt[name] && now - lastAt[name] < MIN_GAP[name]) return true;
    while (stamps.length && now - stamps[0] > 1000) stamps.shift();
    if (stamps.length >= MAX_PER_SEC && name !== "achievement") return true;
    stamps.push(now);
    lastAt[name] = now;
    return false;
  }

  function play(name) {
    if (!enabled || !canPlay || doc.hidden) return;
    if (!POOL_MAX.hasOwnProperty(name)) return;
    load();
    var pool = pools && pools[name];
    if (!pool || pool.broken || !pool.items.length) return;
    if (throttled(name)) return;
    var a = pick(pool, name);
    if (!a) return;
    try {
      a.currentTime = 0;
    } catch (e) {
      /* not seekable yet: plays from the start anyway */
    }
    try {
      var p = a.play();
      if (p && typeof p.catch === "function") p.catch(function () {});
    } catch (e) {
      /* autoplay policy or decoding issue: stay silent */
    }
  }

  /* ---------- nav toggle(s) ---------------------------------------------- */
  function syncButtons() {
    Pype.$$('[data-js="sfx-toggle"]').forEach(function (btn) {
      // static name, the state lives in aria-pressed only (a changing name would be read twice)
      btn.setAttribute("aria-pressed", enabled ? "true" : "false");
      btn.setAttribute("aria-label", "Sound effects");
      btn.removeAttribute("title");
      btn.classList.toggle("is-on", enabled);
      var use = btn.querySelector("use");
      if (use) {
        var ref = enabled ? "#i-sound-on" : "#i-sound-off";
        use.setAttribute("href", ref);
        if (use.hasAttribute("xlink:href")) use.setAttribute("xlink:href", ref);
      }
    });
  }

  function toggle(force) {
    enabled = typeof force === "boolean" ? force : !enabled;
    Pype.store.set("sfx", enabled);
    if (enabled) load();
    syncButtons();
    if (enabled) play("blip");
    Pype.emit("sfx:toggle", { on: enabled });
    return enabled;
  }

  var api = {
    _stub: false,
    play: play,
    toggle: toggle,
    names: NAMES.slice(),
  };
  Object.defineProperty(api, "enabled", {
    enumerable: true,
    get: function () {
      return enabled;
    },
  });
  Pype.sfx = api;

  doc.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-js="sfx-toggle"]') : null;
    if (!btn) return;
    e.preventDefault();
    toggle();
    btn.classList.remove("sys-bump");
    void btn.offsetWidth;
    btn.classList.add("sys-bump");
  });

  // A returning visitor with sound on: warm the files on the first interaction
  if (enabled) {
    var warm = function () {
      load();
      doc.removeEventListener("pointerdown", warm, true);
      doc.removeEventListener("keydown", warm, true);
    };
    doc.addEventListener("pointerdown", warm, { capture: true, passive: true });
    doc.addEventListener("keydown", warm, true);
  }

  syncButtons();
})();
