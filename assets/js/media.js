/* ==========================================================================
   PypeGames – media.js
   1) Gallery lightbox: [data-js="gallery"] buttons with data-full open the shared
      <dialog class="sys-lightbox" data-js="lightbox">. Pages only through the
      gallery that was clicked. Keys ←/→/Home/End/Esc, swipe on touch (down = close),
      neighbours preloaded, focus returns to the thumbnail.
   2) YouTube facade: [data-js="yt"] – nothing is requested from YouTube/Google
      until the visitor clicks play. Then youtube-nocookie.com is embedded.
   See _tools/DESIGN.md §8.
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  if (!Pype) return;

  var doc = document;
  var root = doc.documentElement;

  function play(name) {
    if (Pype.sfx && Pype.sfx.play) Pype.sfx.play(name);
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
     1) Lightbox
     ======================================================================= */
  var lb = Pype.$('[data-js="lightbox"]');
  var lbImg = lb && Pype.$('[data-js="lb-img"]', lb);
  var lbStage = lb && Pype.$('[data-js="lb-stage"]', lb);

  if (lb && lbImg && lbStage) initLightbox();

  function initLightbox() {
    var capEl = Pype.$('[data-js="lb-caption"]', lb);
    var countEl = Pype.$('[data-js="lb-count"]', lb);
    var prevBtn = Pype.$('[data-js="lb-prev"]', lb);
    var nextBtn = Pype.$('[data-js="lb-next"]', lb);
    var closeBtn = Pype.$('[data-js="lb-close"]', lb);
    var SIZES = "(min-width: 1024px) 88vw, 100vw";

    var items = [];
    var index = 0;
    var opener = null;
    var closing = false;
    var closeTimer = 0;
    var token = 0;
    var preloaded = {};

    function itemData(btn) {
      var thumb = btn.querySelector("img");
      var full = btn.getAttribute("data-full") || (thumb && (thumb.currentSrc || thumb.src)) || "";
      var srcset = btn.getAttribute("data-full-srcset") || "";
      // reuse the thumbnail's srcset when it already lists the full-size file
      if (!srcset && thumb) {
        var ts = thumb.getAttribute("srcset") || "";
        var file = full.split("/").pop();
        if (ts && file && ts.indexOf(file) !== -1) srcset = ts;
      }
      return {
        btn: btn,
        full: full,
        srcset: srcset,
        alt: btn.getAttribute("data-alt") || (thumb && thumb.getAttribute("alt")) || "",
        caption: btn.getAttribute("data-caption") || "",
        w: parseInt((thumb && thumb.getAttribute("width")) || "1920", 10),
        h: parseInt((thumb && thumb.getAttribute("height")) || "1080", 10),
      };
    }

    function preload(i) {
      var it = items[(i + items.length) % items.length];
      if (!it || preloaded[it.full]) return;
      preloaded[it.full] = true;
      var im = new Image();
      im.decoding = "async";
      if (it.srcset) {
        im.sizes = SIZES;
        im.srcset = it.srcset;
      }
      im.src = it.full;
    }

    function show(i, dir) {
      if (!items.length) return;
      index = (i + items.length) % items.length;
      var it = items[index];
      var my = ++token;

      lbStage.classList.add("is-loading");
      lbImg.classList.remove("is-enter-next", "is-enter-prev", "is-enter");
      lbImg.alt = it.alt;
      lbImg.setAttribute("width", String(it.w));
      lbImg.setAttribute("height", String(it.h));
      if (it.srcset) {
        lbImg.sizes = SIZES;
        lbImg.srcset = it.srcset;
      } else {
        lbImg.removeAttribute("srcset");
        lbImg.removeAttribute("sizes");
      }
      lbImg.src = it.full;

      // one handler pair on the element, replaced on every page turn (no listeners pile up)
      var done = function () {
        if (my !== token) return;
        lbImg.onload = lbImg.onerror = null;
        lbStage.classList.remove("is-loading");
        void lbImg.offsetWidth;
        lbImg.classList.add(dir > 0 ? "is-enter-next" : dir < 0 ? "is-enter-prev" : "is-enter");
      };
      if (lbImg.complete && lbImg.naturalWidth) done();
      else lbImg.onload = lbImg.onerror = done;

      if (capEl) capEl.textContent = it.caption || it.alt;
      if (countEl) countEl.textContent = items.length > 1 ? index + 1 + " / " + items.length : "";
      var multi = items.length > 1;
      if (prevBtn) prevBtn.hidden = !multi;
      if (nextBtn) nextBtn.hidden = !multi;
      if (multi) {
        preload(index + 1);
        preload(index - 1);
      }
    }

    function open(gallery, btn) {
      // the dialog wears the world of the gallery that opened it (styles: ac.css, .sys-lightbox[data-world="1"])
      var world = gallery.closest ? gallery.closest("[data-world]") : null;
      if (world) lb.setAttribute("data-world", world.getAttribute("data-world"));
      else lb.removeAttribute("data-world");
      items = Pype.$$("[data-full]", gallery).map(itemData);
      var start = 0;
      items.forEach(function (it, i) {
        if (it.btn === btn) start = i;
      });
      opener = btn;
      // reopened while the close animation runs: cancel the pending close
      window.clearTimeout(closeTimer);
      closing = false;
      lb.classList.remove("is-closing");
      show(start, 0);
      if (!lb.open) {
        if (typeof lb.showModal === "function") lb.showModal();
        else lb.setAttribute("open", "");
      }
      root.classList.add("sys-lock");
      if (closeBtn) closeBtn.focus({ preventScroll: true });
      play("pop");
      Pype.emit("lightbox:open", { index: start, count: items.length });
    }

    function finishClose() {
      if (!closing) return;
      closing = false;
      lb.classList.remove("is-closing");
      if (lb.open) {
        if (typeof lb.close === "function") lb.close();
        else lb.removeAttribute("open");
      }
    }

    function close() {
      if (!lb.open || closing) return;
      closing = true;
      if (Pype.reducedMotion) return finishClose();
      lb.classList.add("is-closing");
      closeTimer = window.setTimeout(finishClose, 200);
    }

    // cleanup lives in "close" so it also runs when the browser closes the dialog itself
    lb.addEventListener("close", function () {
      window.clearTimeout(closeTimer);
      closing = false;
      lb.classList.remove("is-closing");
      if (!anyModalOpen(lb)) root.classList.remove("sys-lock");
      var back = items[index] && items[index].btn;
      if (!back || !doc.contains(back)) back = opener;
      // the thumbnail of the last image seen gets focus (scrolled into view if the gallery moved)
      if (back && back.focus) back.focus({ preventScroll: back === opener });
      Pype.emit("lightbox:close", {});
    });

    lb.addEventListener("cancel", function (e) {
      e.preventDefault();
      close();
    });

    // open from any gallery (event delegation, works for galleries added later)
    doc.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-js="gallery"] [data-full]') : null;
      if (!btn) return;
      var gallery = btn.closest('[data-js="gallery"]');
      e.preventDefault();
      open(gallery, btn);
    });

    if (prevBtn)
      prevBtn.addEventListener("click", function () {
        show(index - 1, -1);
        play("click");
      });
    if (nextBtn)
      nextBtn.addEventListener("click", function () {
        show(index + 1, 1);
        play("click");
      });
    if (closeBtn) closeBtn.addEventListener("click", close);

    lb.addEventListener("keydown", function (e) {
      trapTab(lb, e);
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var multi = items.length > 1;
      if (e.key === "ArrowRight" && multi) {
        e.preventDefault();
        show(index + 1, 1);
        play("click");
      } else if (e.key === "ArrowLeft" && multi) {
        e.preventDefault();
        show(index - 1, -1);
        play("click");
      } else if (e.key === "Home" && multi) {
        e.preventDefault();
        show(0, -1);
      } else if (e.key === "End" && multi) {
        e.preventDefault();
        show(items.length - 1, 1);
      }
    });

    // click on the dark area (not the image, not a control) closes
    var downTarget = null;
    lb.addEventListener("pointerdown", function (e) {
      downTarget = e.target;
    });
    lb.addEventListener("click", function (e) {
      var t = e.target;
      var bg = t === lb || t === lbStage || (t.classList && (t.classList.contains("sys-lightbox__inner") || t.classList.contains("sys-lightbox__figure")));
      if (bg && downTarget === t && !swiped) close();
    });

    /* ---------- swipe (touch / pen) ------------------------------------- */
    var sx = 0,
      sy = 0,
      dx = 0,
      dy = 0,
      tracking = false,
      swiped = false,
      pid = null;

    function setDrag(x, y) {
      lbImg.style.setProperty("--sys-drag-x", x + "px");
      lbImg.style.setProperty("--sys-drag-y", y + "px");
    }

    lbStage.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse") return;
      tracking = true;
      swiped = false;
      pid = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
      dx = dy = 0;
      lbStage.classList.add("is-dragging");
    });
    lbStage.addEventListener(
      "pointermove",
      function (e) {
        if (!tracking || e.pointerId !== pid) return;
        dx = e.clientX - sx;
        dy = e.clientY - sy;
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) swiped = true;
        if (!Pype.reducedMotion) {
          if (Math.abs(dx) >= Math.abs(dy)) setDrag(dx * 0.6, 0);
          else setDrag(0, Math.max(0, dy) * 0.5);
        }
      },
      { passive: true }
    );
    function endDrag(e) {
      if (!tracking || (e && e.pointerId !== pid)) return;
      tracking = false;
      lbStage.classList.remove("is-dragging");
      setDrag(0, 0);
      var ax = Math.abs(dx),
        ay = Math.abs(dy);
      if (items.length > 1 && ax > 50 && ax > ay * 1.2) {
        if (dx < 0) show(index + 1, 1);
        else show(index - 1, -1);
        play("click");
      } else if (dy > 110 && ay > ax * 1.2) {
        close();
      }
      window.setTimeout(function () {
        swiped = false;
      }, 50);
    }
    lbStage.addEventListener("pointerup", endDrag);
    lbStage.addEventListener("pointercancel", endDrag);

    Pype.lightbox = {
      open: function (gallery, i) {
        var g = typeof gallery === "string" ? Pype.$(gallery) : gallery;
        if (!g) return;
        var btns = Pype.$$("[data-full]", g);
        if (btns.length) open(g, btns[Pype.clamp(i || 0, 0, btns.length - 1)]);
      },
      close: close,
    };
  }

  /* =======================================================================
     2) YouTube facade
     ======================================================================= */
  var ID_RE = /^[A-Za-z0-9_-]{6,20}$/;

  function playVideo(facade) {
    if (facade.classList.contains("is-playing")) return;
    var id = facade.getAttribute("data-yt-id") || "";
    if (!ID_RE.test(id)) return;
    var title = facade.getAttribute("data-yt-title") || "YouTube video";
    var frame = doc.createElement("iframe");
    frame.className = "sys-video__frame";
    frame.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?autoplay=1&rel=0&modestbranding=1";
    frame.title = title;
    frame.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    frame.width = "1280";
    frame.height = "720";

    var poster = facade.querySelector(".sys-video__poster");
    var btn = facade.querySelector(".sys-video__play");
    var hadFocus = btn && doc.activeElement === btn;
    if (poster) poster.remove();
    if (btn) btn.remove();
    facade.insertBefore(frame, facade.firstChild);
    facade.classList.add("is-playing");
    if (hadFocus || !btn) {
      try {
        frame.focus({ preventScroll: true });
      } catch (e) {
        /* ignore */
      }
    }
    play("click");
    Pype.emit("video:play", { id: id, title: title });
  }

  doc.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var hit = t.closest('[data-js="yt"] .sys-video__play, [data-js="yt"] .sys-video__poster');
    if (!hit) return;
    var facade = hit.closest('[data-js="yt"]');
    if (!facade) return;
    e.preventDefault();
    playVideo(facade);
  });

  Pype.media = { playVideo: playVideo };
})();
