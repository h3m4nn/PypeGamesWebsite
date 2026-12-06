/* ==========================================================================
   PypeGames – talkies.js
   The band on its cloud in the Talkies section (pictures rendered from the
   game's own drawing, see assets/img/talkies/band-*.webp):
   - floats (CSS), and a click / tap gives it a little shove with a few notes
   - from 1280 px it now and then drifts off behind a curtain and comes back
     on the other side as the other band (jazz and blues take turns)
   - below that it stays above the ticket and swaps the band in place
   Nothing runs while the section is off screen or the tab is hidden.
   ========================================================================== */
(function () {
  "use strict";

  var P = window.Pype || {};
  var section = document.getElementById("talkies");
  var band = section && section.querySelector('[data-js="tk-band"]');
  if (!band) return;

  var trip = band.querySelector('[data-js="tk-band-trip"]');
  var fx = band.querySelector('[data-js="tk-band-fx"]');
  var imgs = Array.prototype.slice.call(band.querySelectorAll(".tk-band__img"));
  var wide = window.matchMedia ? window.matchMedia("(min-width: 1280px)") : { matches: false };
  var reduced = function () {
    return !!P.reducedMotion;
  };

  var visible = false;
  var busy = false;
  var timer = 0;

  var NOTE =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 17.5V5.2l11-2.2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="6.2" cy="17.6" rx="3.2" ry="2.6"/><ellipse cx="17.2" cy="15.2" rx="3.2" ry="2.6"/></svg>';

  /* ---------- the other band ------------------------------------------------ */
  function swapBand() {
    imgs.forEach(function (img) {
      img.classList.toggle("is-on");
    });
  }

  /* ---------- a trip behind the curtain (wide screens only) ------------------ */
  function schedule() {
    window.clearTimeout(timer);
    timer = 0;
    if (!visible || document.hidden || reduced()) return;
    timer = window.setTimeout(go, 16000 + Math.random() * 12000);
  }

  function go() {
    timer = 0;
    if (!visible || document.hidden || reduced() || busy) return schedule();
    if (!wide.matches || !trip.animate) {
      swapBand();
      return schedule();
    }
    busy = true;
    var right = band.getAttribute("data-side") === "right";
    var box = band.getBoundingClientRect();
    var sec = section.getBoundingClientRect();
    // far enough to be fully behind the curtain at its own edge
    var away = right ? sec.right - box.left + 40 : -(box.right - sec.left + 40);
    var leave = trip.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(" + away + "px) rotate(" + (right ? 6 : -6) + "deg)" }],
      { duration: 4200, easing: "cubic-bezier(0.55, 0, 0.75, 0.3)", fill: "forwards" }
    );
    leave.onfinish = function () {
      band.setAttribute("data-side", right ? "left" : "right");
      swapBand();
      var nb = band.getBoundingClientRect();
      var from = right ? -(nb.right - sec.left + 40) : sec.right - nb.left + 40;
      leave.cancel();
      var come = trip.animate(
        [{ transform: "translateX(" + from + "px) rotate(" + (right ? 6 : -6) + "deg)" }, { transform: "translateX(0)" }],
        { duration: 4800, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" }
      );
      come.onfinish = come.oncancel = function () {
        busy = false;
        schedule();
      };
    };
  }

  /* ---------- a shove and a few notes ----------------------------------------- */
  function poke() {
    if (reduced()) return;
    band.classList.remove("is-poked");
    void band.offsetWidth; // restart the animation
    band.classList.add("is-poked");
    window.setTimeout(function () {
      band.classList.remove("is-poked");
    }, 700);
    if (!fx || !fx.animate) return;
    for (var i = 0; i < 3; i++) {
      var n = document.createElement("span");
      n.className = "tk-band__note";
      n.innerHTML = NOTE;
      n.style.setProperty("left", 22 + Math.random() * 56 + "%");
      fx.appendChild(n);
      var dx = (Math.random() - 0.5) * 60;
      var anim = n.animate(
        [
          { transform: "translate(0, 0) scale(0.6)", opacity: 0 },
          { transform: "translate(" + dx * 0.4 + "px, -30px) scale(1)", opacity: 1, offset: 0.25 },
          { transform: "translate(" + dx + "px, -90px) scale(0.9) rotate(" + dx * 0.4 + "deg)", opacity: 0 }
        ],
        { duration: 1300 + Math.random() * 500, delay: i * 120, easing: "ease-out", fill: "backwards" }
      );
      anim.onfinish = (function (el) {
        return function () {
          el.remove();
        };
      })(n);
    }
  }

  band.addEventListener("click", poke);

  // for tests and the curious: Pype.talkiesBand.trip() starts a trip right away
  P.talkiesBand = { trip: go, poke: poke };

  /* ---------- only while it can be seen ------------------------------------- */
  function setVisible(on) {
    visible = on;
    section.classList.toggle("is-off", !on);
    if (on) schedule();
    else {
      window.clearTimeout(timer);
      timer = 0;
    }
  }

  if (P.onVisible) P.onVisible(section, setVisible, { threshold: 0.05 });
  else setVisible(true);

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      window.clearTimeout(timer);
      timer = 0;
    } else schedule();
  });

  // leaving the wide layout mid-trip: back to the normal place
  var onWide = function () {
    if (!wide.matches) {
      if (trip.getAnimations) trip.getAnimations().forEach(function (a) { a.cancel(); });
      busy = false;
      band.setAttribute("data-side", "left");
    }
  };
  if (wide.addEventListener) wide.addEventListener("change", onWide);
})();
