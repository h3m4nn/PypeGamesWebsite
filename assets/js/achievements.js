/* ==========================================================================
   PypeGames – achievements.js
   Registry of the 11 achievements, persistence (Pype.store("ach") = {id: ISO}),
   Steam-style toasts (Pype.toast), the [data-js="ach-count"] badges and the
   trophy-shelf dialog. Replaces the buffered stubs from core.js and replays
   their queues. Other modules only call Pype.ach.unlock(id).
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  if (!Pype || !Pype.store) return;

  var doc = document;
  var root = doc.documentElement;
  var SVGNS = "http://www.w3.org/2000/svg";

  // assets/js/achievements.js -> assets/  (root-absolute safe, e.g. 404.html)
  var ASSETS = (function () {
    var src = (doc.currentScript && doc.currentScript.src) || "";
    return src ? src.replace(/js\/[^\/?#]*(\?.*)?$/, "") : "assets/";
  })();

  /* ---------- registry ---------------------------------------------------- */
  // icon: sprite id ("i-…") or an image path below assets/ ; c: accent token
  var REGISTRY = [
    { id: "stargazer", name: "Stargazer", desc: "Clicked a shooting star. Make a wish. A wishlist also counts.", icon: "img/ui/star.png", c: "var(--ac-yellow)" },
    { id: "spin-doctor", name: "Spin Doctor", desc: "Spun the gear ten times. It's load-bearing. Please stop.", icon: "i-gear", c: "var(--teal-300)" },
    { id: "touch-grass", name: "Touch Grass", desc: "Grew and harvested a field. Mom would be proud.", icon: "i-sparkle", c: "var(--ac-grass)" },
    { id: "carpal-tunnel", name: "Carpal Tunnel Speedrun", desc: "250 clicks on one field. Real farmers hate you.", icon: "img/ui/cursor-click.png", c: "var(--ac-sun)" },
    { id: "kaboom", name: "Kaboom", desc: "First polygon down. It had a family. Of triangles.", icon: "i-cube", c: "var(--pb-red)" },
    { id: "high-scorer", name: "High Scorer", desc: "1,500 points in one round. Extract them before you lose them.", icon: "i-star", c: "var(--pb-yellow)" },
    { id: "workforce", name: "Joined the Workforce", desc: "Clicked a Steam link. The Motherland thanks you for your service.", icon: "i-steam", c: "var(--cyan-soft)" },
    { id: "behind-the-curtain", name: "Behind the Curtain", desc: "Opened the dev console. Please don't read the code comments.", icon: "i-terminal", c: "var(--teal-400)" },
    { id: "gizmo-enjoyer", name: "Gizmo Enjoyer", desc: "Turned on debug mode. Now you see what we see. Mostly boxes.", icon: "i-bug", c: "var(--sys-gizmo)" },
    { id: "old-school", name: "Old School", desc: "↑↑↓↓←→←→BA. Some codes never die.", icon: "img/ui/heart.png", c: "var(--pb-purple)" },
    { id: "completionist", name: "Completionist", desc: "Visited every world. 100%. No DLC required.", icon: "i-trophy", c: "var(--ac-peach)" },
  ];
  var TOTAL = REGISTRY.length;
  var BY_ID = {};
  REGISTRY.forEach(function (a) {
    BY_ID[a.id] = a;
  });

  var RANKS = [
    [0, "Intern"],
    [3, "Field Hand"],
    [6, "Shift Lead"],
    [9, "Foreman"],
    [10, "Island Legend"],
    [11, "Employee of the Month"],
  ];

  /* ---------- state -------------------------------------------------------- */
  function loadState() {
    var s = Pype.store.get("ach", {});
    var out = {};
    if (s && typeof s === "object" && !Array.isArray(s)) {
      Object.keys(s).forEach(function (id) {
        if (BY_ID[id] && s[id]) out[id] = String(s[id]);
      });
    }
    return out;
  }
  var state = loadState();

  function count() {
    return Object.keys(state).length;
  }
  function rankFor(n) {
    var r = RANKS[0][1];
    RANKS.forEach(function (x) {
      if (n >= x[0]) r = x[1];
    });
    return r;
  }

  /* ---------- small DOM helpers ------------------------------------------- */
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) appendText(n, text);
    return n;
  }
  // arrows/stars/hearts are set in the pixel font (the Noto subset has none)
  var GLYPHS = /([←-↙★☆♥]+)/;
  function appendText(node, text) {
    String(text)
      .split(GLYPHS)
      .forEach(function (part, i) {
        if (!part) return;
        if (i % 2) {
          var s = doc.createElement("span");
          s.className = "sys-px";
          s.textContent = part;
          node.appendChild(s);
        } else node.appendChild(doc.createTextNode(part));
      });
    return node;
  }
  function spriteIcon(id) {
    var svg = doc.createElementNS(SVGNS, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var use = doc.createElementNS(SVGNS, "use");
    use.setAttribute("href", "#" + id.replace(/^#/, ""));
    svg.appendChild(use);
    return svg;
  }
  // icon: "i-star" | "#i-star" | "img/ui/star.png" (below assets/) | any other URL as given
  function iconNode(icon, lazy) {
    if (!icon) icon = "i-trophy";
    if (/^#?i-[a-z0-9-]+$/.test(icon)) return spriteIcon(icon);
    var src = /^(img|video)\//.test(icon) ? ASSETS + icon : icon;
    var img = doc.createElement("img");
    img.src = src;
    img.alt = "";
    img.width = 64;
    img.height = 64;
    img.decoding = "async";
    if (lazy) img.loading = "lazy";
    img.setAttribute("aria-hidden", "true");
    return img;
  }
  function sfx(name) {
    if (Pype.sfx && Pype.sfx.play) Pype.sfx.play(name);
  }
  function bump(node) {
    if (Pype.reducedMotion) return;
    node.classList.remove("sys-bump");
    void node.offsetWidth;
    node.classList.add("sys-bump");
  }
  function anyModalOpen(except) {
    var open = Pype.$$("dialog[open]");
    for (var i = 0; i < open.length; i++) {
      if (open[i] === except) continue;
      try {
        if (open[i].matches(":modal")) return true;
      } catch (e) {
        return true;
      }
    }
    return false;
  }

  // keep Tab inside an open modal dialog (native dialogs let focus escape to the browser UI)
  function trapTab(box, e) {
    if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
    var f = Pype.$$('a[href], button:not([disabled]), input:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])', box).filter(function (n) {
      return n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden";
    });
    if (!f.length) return;
    var first = f[0];
    var last = f[f.length - 1];
    var a = doc.activeElement;
    if (e.shiftKey && (a === first || a === box || !box.contains(a))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (a === last || !box.contains(a))) {
      e.preventDefault();
      first.focus();
    }
  }

  /* =======================================================================
     Toasts
     ======================================================================= */
  var region = Pype.$('[data-js="toasts"]');
  if (!region && doc.body) {
    // subpages without overlays.html still get toasts
    region = el("div", "sys-toasts");
    region.setAttribute("data-js", "toasts");
    region.setAttribute("role", "region");
    region.setAttribute("aria-label", "Notifications");
    region.setAttribute("aria-live", "polite");
    region.setAttribute("popover", "manual");
    doc.body.appendChild(region);
  }

  var queue = [];
  var current = null;
  var hovering = false;

  function normalize(o) {
    if (typeof o === "string") o = { title: o };
    o = o || {};
    return {
      label: o.label != null ? String(o.label) : "",
      title: o.title != null ? String(o.title) : "",
      text: o.text != null ? String(o.text) : "",
      icon: o.icon || "i-sparkle",
      color: o.color || "",
      sound: o.sound === undefined ? "pop" : o.sound,
      count: o.count || "",
      kind: o.kind || "info",
      duration: o.duration || 0,
    };
  }

  function buildToast(t) {
    var node = el("div", "sys-toast sys-toast--" + t.kind);
    if (t.color) node.style.setProperty("--sys-c", t.color);
    var ic = el("div", "sys-toast__icon");
    ic.setAttribute("aria-hidden", "true");
    ic.appendChild(iconNode(t.icon, false));
    node.appendChild(ic);

    var body = el("div", "sys-toast__body");
    if (t.label || t.count) {
      var lab = el("p", "sys-toast__label");
      if (t.label) lab.appendChild(el("span", "", t.label));
      if (t.count) {
        var c = el("span", "sys-toast__count", t.count);
        c.setAttribute("aria-hidden", "true");
        lab.appendChild(c);
      }
      body.appendChild(lab);
    }
    if (t.title) body.appendChild(el("p", "sys-toast__title", t.title));
    if (t.text) body.appendChild(el("p", "sys-toast__text", t.text));
    node.appendChild(body);
    var bar = el("span", "sys-toast__time");
    bar.setAttribute("aria-hidden", "true");
    node.appendChild(bar);
    return node;
  }

  function elevateRegion() {
    // a modal dialog lives in the top layer: re-show the popover so the toast sits above it
    if (!region || typeof region.showPopover !== "function") return;
    try {
      if (anyModalOpen()) {
        if (region.matches(":popover-open")) region.hidePopover();
        region.showPopover();
      } else if (region.matches(":popover-open")) {
        region.hidePopover();
      }
    } catch (e) {
      /* popover unsupported: z-index fallback */
    }
  }

  function timerStart() {
    if (!current || current.timer || current.leaving) return;
    if (hovering || doc.hidden) {
      current.node.classList.add("is-paused");
      return;
    }
    current.node.classList.remove("is-paused");
    current.started = Date.now();
    current.timer = window.setTimeout(hide, current.remaining);
  }
  function timerPause() {
    if (!current || current.leaving) return;
    current.node.classList.add("is-paused");
    if (!current.timer) return;
    window.clearTimeout(current.timer);
    current.timer = 0;
    current.remaining = Math.max(400, current.remaining - (Date.now() - current.started));
  }

  /* While a mini-game round runs, new toasts wait in the queue: on phones they would cover
     the cabinet (Kaboom and High Scorer unlock mid-round). They show at game over or pause. */
  var holding = false;
  var holdTimer = 0;
  function setHold(on) {
    holding = !!on;
    window.clearTimeout(holdTimer);
    if (holding) holdTimer = window.setTimeout(function () { setHold(false); }, 75000);
    else if (!current) next();
  }
  Pype.on("game:start", function () { setHold(true); });
  Pype.on("game:resume", function () { setHold(true); });
  Pype.on("game:pause", function () { setHold(false); });
  Pype.on("game:end", function () { setHold(false); });

  function next() {
    if (current || !region || holding) return;
    var t = queue.shift();
    if (!t) return;
    var dur = t.duration || (queue.length ? 3200 : 4500);
    var node = buildToast(t);
    node.style.setProperty("--sys-dur", dur + "ms");
    current = { node: node, remaining: dur, timer: 0, started: 0, leaving: false };
    hovering = false;

    node.addEventListener("mouseenter", function () {
      hovering = true;
      timerPause();
    });
    node.addEventListener("mouseleave", function () {
      hovering = false;
      timerStart();
    });
    node.addEventListener("click", function () {
      if (t.kind === "ach" && Pype.ach && Pype.ach.open) Pype.ach.open();
      else hide();
    });

    elevateRegion();
    region.appendChild(node);
    // two frames so the entrance transition always runs
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        node.classList.add("is-in");
        if (t.sound) sfx(t.sound);
        timerStart();
      });
    });
    // rAF does not run in background tabs: the toast waits there (timer paused)
  }

  function hide() {
    if (!current || current.leaving) return;
    var c = current;
    c.leaving = true;
    window.clearTimeout(c.timer);
    c.node.classList.remove("is-in");
    c.node.classList.add("is-out");
    window.setTimeout(
      function () {
        if (c.node.parentNode) c.node.parentNode.removeChild(c.node);
        if (current === c) current = null;
        hovering = false;
        if (queue.length) window.setTimeout(next, 140);
        else elevateRegion();
      },
      Pype.reducedMotion ? 180 : 340
    );
  }

  doc.addEventListener("visibilitychange", function () {
    if (doc.hidden) timerPause();
    else timerStart();
  });

  function toast(opts) {
    if (!region) return;
    queue.push(normalize(opts));
    if (queue.length > 12) queue.splice(0, queue.length - 12);
    next();
  }

  /* =======================================================================
     Counters + dialog
     ======================================================================= */
  function syncCounts(animate) {
    var n = count();
    Pype.$$('[data-js="ach-count"]').forEach(function (node) {
      node.textContent = n + "/" + TOTAL;
      if (animate) bump(node);
    });
    Pype.$$('[data-js="ach-open"][aria-label]').forEach(function (btn) {
      btn.setAttribute("aria-label", "Achievements (" + n + " of " + TOTAL + " unlocked)");
      if (animate) bump(btn);
    });
  }

  var dlg = Pype.$('[data-js="ach-dialog"]');
  var listEl = dlg && Pype.$('[data-js="ach-list"]', dlg);
  var barEl = dlg && Pype.$('[data-js="ach-bar"]', dlg);
  var progText = dlg && Pype.$('[data-js="ach-progress-text"]', dlg);
  var rankEl = dlg && Pype.$('[data-js="ach-rank"]', dlg);
  var confirmEl = dlg && Pype.$('[data-js="ach-confirm"]', dlg);
  var resetBtn = dlg && Pype.$('[data-js="ach-reset"]', dlg);
  var statusEl = dlg && Pype.$('[data-js="ach-status"]', dlg);
  var closeBtn = dlg && Pype.$('[data-js="ach-close"]', dlg);
  var lastFocus = null;
  var closing = false;
  var closeTimer = 0;

  var dateFmt = null;
  try {
    dateFmt = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });
  } catch (e) {
    dateFmt = null;
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return dateFmt ? dateFmt.format(d) : d.toDateString();
  }

  function render() {
    if (!dlg || !listEl) return;
    var n = count();
    if (progText) progText.textContent = n + " / " + TOTAL + " unlocked";
    if (rankEl) rankEl.textContent = "Rank: " + rankFor(n);
    if (barEl) {
      barEl.setAttribute("aria-valuenow", String(n));
      barEl.setAttribute("aria-valuetext", n + " of " + TOTAL + " achievements unlocked");
      if (barEl.children.length !== TOTAL) {
        barEl.textContent = "";
        for (var i = 0; i < TOTAL; i++) {
          var seg = el("span", "sys-ach__seg");
          seg.style.setProperty("--i", String(i));
          barEl.appendChild(seg);
        }
      }
      Array.prototype.forEach.call(barEl.children, function (seg, i) {
        seg.classList.toggle("is-on", i < n);
      });
    }

    listEl.textContent = "";
    REGISTRY.forEach(function (a, i) {
      var at = state[a.id];
      var li = el("li", "sys-ach__item " + (at ? "is-unlocked" : "is-locked"));
      li.style.setProperty("--sys-c", a.c);
      li.style.setProperty("--i", String(i));
      li.setAttribute("data-ach", a.id);

      var ic = el("span", "sys-ach__icon");
      ic.setAttribute("aria-hidden", "true");
      ic.appendChild(iconNode(a.icon, true));
      if (!at) ic.appendChild(el("span", "sys-ach__lock", "?"));
      li.appendChild(ic);

      var tx = el("div", "sys-ach__text");
      var h = el("h3", "sys-ach__name");
      if (at) appendText(h, a.name);
      else {
        h.appendChild(el("span", "sr-only", "Locked achievement: "));
        var q = el("span", "", "???");
        q.setAttribute("aria-hidden", "true");
        h.appendChild(q);
      }
      tx.appendChild(h);
      var p = el("p", "sys-ach__desc");
      if (!at) p.appendChild(el("span", "sys-ach__hintlabel", "Hint: "));
      appendText(p, a.desc);
      tx.appendChild(p);
      var meta = el("p", "sys-ach__meta");
      if (at) {
        meta.appendChild(el("span", "sys-ach__state", "Unlocked"));
        var time = el("time", "", fmtDate(at));
        time.setAttribute("datetime", at);
        meta.appendChild(time);
      } else meta.appendChild(el("span", "sys-ach__state", "Locked"));
      tx.appendChild(meta);
      li.appendChild(tx);
      listEl.appendChild(li);
    });
  }

  function showConfirm(on) {
    if (!confirmEl || !resetBtn) return;
    confirmEl.hidden = !on;
    resetBtn.hidden = on;
    if (on) {
      var no = Pype.$('[data-js="ach-reset-no"]', confirmEl);
      if (no) no.focus({ preventScroll: true });
    }
  }

  function openDialog(opener) {
    if (!dlg) return false;
    if (dlg.open && !closing) return true;
    // reopened while the close animation runs: cancel the pending close and keep the original opener
    var reopening = dlg.open && closing;
    window.clearTimeout(closeTimer);
    closing = false;
    dlg.classList.remove("is-closing");
    if (!reopening || (opener && opener !== doc.body && !dlg.contains(opener))) lastFocus = opener || doc.activeElement;
    render();
    showConfirm(false);
    if (statusEl) statusEl.textContent = "";
    if (!dlg.open) {
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
    }
    root.classList.add("sys-lock");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    if (listEl) listEl.scrollTop = 0;
    sfx("pop");
    Pype.emit("ach:dialog", { open: true });
    return true;
  }

  function finishClose() {
    if (!closing) return;
    closing = false;
    dlg.classList.remove("is-closing");
    if (dlg.open) {
      if (typeof dlg.close === "function") dlg.close();
      else {
        dlg.removeAttribute("open");
        onClosed();
      }
    }
  }
  function closeDialog() {
    if (!dlg || !dlg.open || closing) return;
    closing = true;
    if (Pype.reducedMotion) return finishClose();
    dlg.classList.add("is-closing");
    closeTimer = window.setTimeout(finishClose, 200);
  }
  function onClosed() {
    window.clearTimeout(closeTimer);
    closing = false;
    dlg.classList.remove("is-closing");
    if (!anyModalOpen(dlg)) root.classList.remove("sys-lock");
    var back = lastFocus;
    lastFocus = null;
    if (back && back.focus && doc.contains(back)) back.focus({ preventScroll: true });
    Pype.emit("ach:dialog", { open: false });
  }

  if (dlg) {
    dlg.addEventListener("close", onClosed);
    dlg.addEventListener("keydown", function (e) {
      trapTab(dlg, e);
    });
    dlg.addEventListener("cancel", function (e) {
      e.preventDefault();
      if (confirmEl && !confirmEl.hidden) {
        showConfirm(false);
        if (resetBtn) resetBtn.focus({ preventScroll: true });
        return;
      }
      closeDialog();
    });
    var downOnBackdrop = false;
    dlg.addEventListener("pointerdown", function (e) {
      downOnBackdrop = e.target === dlg;
    });
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg && downOnBackdrop) closeDialog();
      downOnBackdrop = false;
    });
    if (closeBtn) closeBtn.addEventListener("click", closeDialog);
    if (resetBtn)
      resetBtn.addEventListener("click", function () {
        showConfirm(true);
      });
    var yes = Pype.$('[data-js="ach-reset-yes"]', dlg);
    var no = Pype.$('[data-js="ach-reset-no"]', dlg);
    if (no)
      no.addEventListener("click", function () {
        showConfirm(false);
        if (resetBtn) resetBtn.focus({ preventScroll: true });
      });
    if (yes)
      yes.addEventListener("click", function () {
        reset();
        showConfirm(false);
        if (resetBtn) resetBtn.focus({ preventScroll: true });
        if (statusEl) statusEl.textContent = "Progress wiped. Fresh save, fresh start.";
        sfx("drop");
      });
  }

  doc.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-js="ach-open"]') : null;
    if (!t) return;
    e.preventDefault();
    openDialog(t);
  });

  /* =======================================================================
     Public API
     ======================================================================= */
  function save() {
    Pype.store.set("ach", state);
  }

  function unlock(id) {
    var a = BY_ID[id];
    if (!a || state[id]) return false;
    var now = Pype.now ? Pype.now() : new Date();
    state[id] = now.toISOString();
    save();
    var n = count();
    syncCounts(true);
    if (dlg && dlg.open) render();
    toast({
      kind: "ach",
      label: "Achievement unlocked",
      title: a.name,
      text: a.desc,
      icon: a.icon,
      color: a.c,
      count: n + "/" + TOTAL,
      sound: "achievement",
    });
    Pype.emit("ach:unlocked", { id: id, name: a.name, count: n, total: TOTAL });
    return true;
  }

  function reset() {
    state = {};
    save();
    // the world tracker in core.js counts towards "completionist": start that over too
    Pype.store.remove ? Pype.store.remove("visited") : Pype.store.set("visited", []);
    syncCounts(false);
    render();
    Pype.emit("ach:reset", {});
  }

  function list() {
    return REGISTRY.map(function (a) {
      return {
        id: a.id,
        name: a.name,
        description: a.desc,
        icon: a.icon,
        unlocked: !!state[a.id],
        at: state[a.id] || null,
      };
    });
  }

  var stub = Pype.ach;
  var stubToast = Pype.toast;

  Pype.ach = {
    _stub: false,
    total: TOTAL,
    unlock: unlock,
    has: function (id) {
      return !!state[id];
    },
    list: list,
    count: count,
    rank: function () {
      return rankFor(count());
    },
    reset: reset,
    open: function () {
      return openDialog(doc.activeElement);
    },
    close: closeDialog,
  };
  Pype.toast = toast;

  // other tabs unlocking things
  window.addEventListener("storage", function (e) {
    if (e.key !== "pype:ach") return;
    state = loadState();
    syncCounts(false);
    if (dlg && dlg.open) render();
  });

  syncCounts(false);

  // replay what was buffered before this script ran
  if (stub && stub._q && stub._q.length) {
    stub._q.splice(0).forEach(function (id) {
      unlock(id);
    });
  }
  if (stubToast && stubToast._q && stubToast._q.length) {
    stubToast._q.splice(0).forEach(function (o) {
      toast(o);
    });
  }

})();
