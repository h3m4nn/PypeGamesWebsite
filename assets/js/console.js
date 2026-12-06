/* ==========================================================================
   PypeGames – console.js
   Dev console (bottom sheet, key left of "1" or [data-js="console-open"]),
   debug/gizmo mode (html.is-debug), FPS meter, spawned critters, animal rain,
   UI gravity and the ↑↑↓↓←→←→BA code. Talks to other modules only via window.Pype.
   Everything decorative stops when the tab is hidden; reduced motion skips the
   physics and just tells you about it.
   ========================================================================== */
(function () {
  "use strict";

  var Pype = window.Pype;
  if (!Pype || !Pype.store) return;

  var doc = document;
  var root = doc.documentElement;
  var win = window;
  var raf = win.requestAnimationFrame.bind(win);
  var caf = win.cancelAnimationFrame.bind(win);

  var ASSETS = (function () {
    var src = (doc.currentScript && doc.currentScript.src) || "";
    return src ? src.replace(/js\/[^\/?#]*(\?.*)?$/, "") : "assets/";
  })();

  var UTM = "?utm_source=pypegames.com&utm_medium=website&utm_content=";
  var STEAM_AC = "https://store.steampowered.com/app/4646290/Animal_Clicking/" + UTM;
  var STEAM_PB = "https://store.steampowered.com/app/3992660/Polybomber/" + UTM;

  var WORLDS = [
    { id: "start", file: "00_title-screen/", name: "The Studio", alias: ["title", "studio", "home", "0", "00"] },
    { id: "animal-clicking", file: "01_animal-clicking/", name: "Sunset Island", alias: ["ac", "island", "1", "01"] },
    { id: "polybomber", file: "02_polybomber/", name: "Neon Void", alias: ["pb", "void", "2", "02"] },
    { id: "community", file: "03_community/", name: "Community", alias: ["multiplayer", "socials", "3", "03"] },
  ];

  // Worker heads. demo: true = in the free demo; the rest is full game only (never call it demo content).
  var HEADS = {
    koala: {
      demo: true,
      names: ["Branch Manager", "Pouch Potato", "Bearly Awake", "Yawnathan", "Koalaty Time", "Sir Snooze-a-Lot", "Dropbear Dave"],
      quotes: ["If yawning was a job, I'd be CEO by now.", "Some say lazy - I say energy-efficient.", "Woke up twice today - that's ambitious, even for me."],
    },
    bunny: {
      demo: true,
      names: ["Lettuce Eat", "Sir Hop-a-Lot", "Captain Carrots", "Carrotina", "Carrot Cruncher", "Bunny McBounce"],
      quotes: ["A-a-a-all these c-c-c-c-carrots! I keep eating them, I can't stop!"],
    },
    cat: {
      demo: true,
      names: ["Meowchiato", "Pouncifer", "Hisstory", "Purrito", "Biscuit Maker", "Purrfecto", "Sir Paws-a-Lot"],
      quotes: ["If I fit, I sit. If I don't fit, I lay down anyway.", "Can I get paid with milk instead of chores?"],
    },
    wolf: {
      demo: true,
      names: ["Howlitzer", "Bitey McBiterson", "Growlbert", "Fangtastic", "Sir Howls-a-Lot", "Winter Snout"],
      quotes: ["Built different. Born to lead, forced to clock in.", "Deadlines? I kill lines."],
    },
    fox: { demo: false, names: ["Outfoxed", "Slyboots"] },
    raccoon: { demo: false, names: ["Trash Panda", "Binjamin"] },
    monkey: { demo: false, names: ["Chimpionship", "Baboonatic", "Sir Banana Pants"] },
    cheetah: { demo: false, names: ["The Cheetah"] },
    duck: { demo: false, names: ["Sir Waddlesworth", "Puddlefoot"] },
    owl: { demo: false, names: ["Professor Fluff", "Perchington"] },
    giraffe: { demo: false, names: ["Necktacular", "Neckromancer"] },
    otter: { demo: false, names: ["Significant Otter", "Otterly Ridiculous"] },
    eisenhowler: {
      demo: true,
      boss: true,
      img: "img/ui/eisenhowler-hello-2.webp",
      w: 204,
      h: 320,
      names: ["Eisenhowler"],
      quotes: ["Phase one: LANDING. Success! Now, phase two: HAUL!"],
    },
  };
  var HEAD_KINDS = Object.keys(HEADS).filter(function (k) {
    return !HEADS[k].boss;
  });
  var DEMO_KINDS = HEAD_KINDS.filter(function (k) {
    return HEADS[k].demo;
  });

  var COPY = {
    welcome: "PYPE ENGINE dev console v0.0.1-probably. Type 'help'. Do not type 'divide 0'.",
    unknown: "Unknown command: {cmd}. Eisenhowler disapproves. Type 'help'.",
    credits: "Made by a small indie studio from Bavaria. Tutorial by a dog. QA by one question.",
    creditsRows: [
      ["Made by", "PypeGames, a small indie studio from Bavaria"],
      ["Tutorial & morale", "Eisenhowler"],
      ["Quality assurance", "One playtester, one question"],
      ["Orbital mechanics", "The cheetah"],
      ["Not working", "The frog on the boat"],
      ["Special thanks", "You, for scrolling this far"],
    ],
    lsFallback: "animal-clicking/  polybomber/  bugs/ (empty, we swear)  frog.txt",
  };

  var CMDS = [
    { name: "help", usage: "help", desc: "List commands. You just did that." },
    { name: "clear", usage: "clear", desc: "Clear the console. The bugs stay." },
    { name: "debug", usage: "debug [on|off]", desc: "Toggle debug gizmos. See the boxes behind the magic.", args: ["on", "off"] },
    { name: "fps", usage: "fps", desc: "Toggle the FPS meter. Bigger number, happier engine." },
    { name: "spawn", usage: "spawn <animal>", desc: "Send a worker on a short walk. Try: spawn koala.", args: Object.keys(HEADS) },
    { name: "rain", usage: "rain", desc: "Animal-head rain, 3 seconds. No umbrellas provided." },
    { name: "gravity", usage: "gravity [reset]", desc: "Switch gravity on for the UI. 'gravity reset' cleans up.", args: ["reset"] },
    { name: "wishlist", usage: "wishlist", desc: "Open Animal Clicking on Steam. The Motherland approves." },
    { name: "demo", usage: "demo", desc: "Same, but with the free demo in mind." },
    { name: "polybomber", usage: "polybomber", desc: "Open Polybomber on Steam." },
    { name: "play", usage: "play", desc: "Jump to Polybomber and start the mini arcade." },
    { name: "star", usage: "star", desc: "Order one shooting star on the title screen. Make a wish (list)." },
    { name: "achievements", usage: "achievements", desc: "Show your trophy shelf." },
    { name: "sfx", usage: "sfx", desc: "Toggle UI sounds (off by default, you're welcome)." },
    { name: "keys", usage: "keys off|on", desc: "'keys off' retires the ` shortcut, reloads included. 'keys on' rehires it. The console button never clocks out.", args: ["on", "off"] },
    { name: "ls", usage: "ls", desc: "List the worlds on this page." },
    { name: "cd", usage: "cd <world>", desc: "Travel to a world. 'cd ..' goes back to the title screen.", args: WORLDS.map(function (w) { return w.id; }).concat([".."]) },
    { name: "whoami", usage: "whoami", desc: "Read your employee file." },
    { name: "credits", usage: "credits", desc: "Roll the credits." },
    { name: "sudo", usage: "sudo <anything>", desc: "Try it. We dare you." },
    { name: "exit", usage: "exit", desc: "Close the console and pretend this never happened." },
  ];
  var CMD_NAMES = CMDS.map(function (c) {
    return c.name;
  });

  var EGGS = {
    "divide 0": { text: "outline.size = Infinity. A black hole has formed. (We fixed this one. Probably.)", fx: "shake" },
    motherland: { text: "The Motherland. Fair. Free. Forever." },
    comrade: { text: "Comrade! An event stands before you and you do NOTHING?" },
    hire: { text: "We don't hire. The Motherland catapults." },
    frog: { text: "There's a frog on a boat. He has a lantern. He doesn't click. Leave him alone." },
    queue: { text: "You are in line. A bunny just skipped you. Legally." },
    cheetah: { text: "Still orbiting… kidding. 'Close enough' now counts as 'arrived'." },
    barrel: { text: "New decoration unlocked: Barrel. Buy Barrels when you're bored." },
    "touch grass": { text: "Grass touched. Mom notified." },
    "rm -rf /": { text: "Denied. The Motherland does not delete. It repurposes.", cls: "is-err" },
    coffee: { text: "418: I'm a teapot. Eisenhowler runs on labor." },
    "cat frog.txt": { text: "He has a lantern." },
    hello: { text: "Hello, Comrade." },
  };
  EGGS["divide by 0"] = EGGS["divide by zero"] = EGGS["divide 0"];
  EGGS.hi = EGGS.hello;

  /* ---------- helpers ------------------------------------------------------ */
  function sfx(name) {
    if (Pype.sfx && Pype.sfx.play) Pype.sfx.play(name);
  }
  function unlock(id) {
    if (Pype.ach && Pype.ach.unlock) Pype.ach.unlock(id);
  }
  function rand(a, b) {
    return a + Math.random() * (b - a);
  }
  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }
  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function now() {
    return win.performance && performance.now ? performance.now() : Date.now();
  }
  function isEditable(t) {
    if (!t || t === doc.body) return false;
    if (t.isContentEditable) return true;
    var tag = t.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
      var type = (t.getAttribute("type") || "text").toLowerCase();
      return ["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image"].indexOf(type) === -1;
    }
    return false;
  }
  function anyModalOpen() {
    var open = Pype.$$("dialog[open]");
    for (var i = 0; i < open.length; i++) {
      try {
        if (open[i].matches(":modal")) return true;
      } catch (e) {
        return true;
      }
    }
    return false;
  }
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
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) appendText(n, text);
    return n;
  }
  function openUrl(url) {
    try {
      win.open(url, "_blank", "noopener");
    } catch (e) {
      /* popup blocked: the printed link still works */
    }
  }
  var coarse = !!(win.matchMedia && win.matchMedia("(pointer: coarse)").matches);

  /* =======================================================================
     Console UI
     ======================================================================= */
  var con = Pype.$('[data-js="console"]');
  var logEl = con && Pype.$('[data-js="console-log"]', con);
  var form = con && Pype.$('[data-js="console-form"]', con);
  var input = con && Pype.$('[data-js="console-input"]', con);
  var caretEl = con && Pype.$('[data-js="console-caret"]', con);
  var hasConsole = !!(con && logEl && form && input);

  var isOpen = false;
  var greeted = false;
  var lastFocus = null;
  var closeTimer = 0;
  var MAX_LINES = 240;

  var history = Pype.store.get("console-history", []);
  if (!Array.isArray(history)) history = [];
  var hpos = history.length;
  var draft = "";

  function trimLog() {
    while (logEl.childNodes.length > MAX_LINES) logEl.removeChild(logEl.firstChild);
  }
  function scrollLog() {
    logEl.scrollTop = logEl.scrollHeight;
  }
  function line(text, cls) {
    if (!hasConsole) return null;
    var n = el("p", "sys-console__line" + (cls ? " " + cls : ""), text);
    logEl.appendChild(n);
    trimLog();
    scrollLog();
    return n;
  }
  function echo(cmd) {
    var n = el("p", "sys-console__line is-echo");
    n.appendChild(el("span", "sys-console__ps", "pype> "));
    n.appendChild(doc.createTextNode(cmd));
    logEl.appendChild(n);
    trimLog();
  }
  function rows(list, cls) {
    var box = el("div", "sys-console__rows" + (cls ? " " + cls : ""));
    list.forEach(function (r) {
      box.appendChild(el("span", "sys-console__key", r[0]));
      box.appendChild(el("span", "sys-console__val", r[1]));
    });
    logEl.appendChild(box);
    trimLog();
    scrollLog();
    return box;
  }
  function action(label, fn, href, steamKind) {
    var wrap = el("p", "sys-console__line");
    var b;
    if (href) {
      b = el("a", "sys-console__action", label);
      b.href = href;
      b.target = "_blank";
      b.rel = "noopener";
      if (steamKind) b.setAttribute("data-steam", steamKind);
    } else {
      b = el("button", "sys-console__action", label);
      b.type = "button";
      b.addEventListener("click", fn);
    }
    wrap.appendChild(b);
    logEl.appendChild(wrap);
    trimLog();
    scrollLog();
    return b;
  }

  /* ---------- caret (block caret on a monospace grid) ---------------------- */
  var cw = 0;
  var typingTimer = 0;
  function measure() {
    if (!input) return;
    var s = el("span", "sys-console__measure", "0000000000");
    input.parentNode.appendChild(s);
    cw = s.getBoundingClientRect().width / 10 || 9;
    s.parentNode.removeChild(s);
  }
  function caret(typing) {
    if (!caretEl || !input) return;
    if (!cw) measure();
    var a = input.selectionStart;
    var b = input.selectionEnd;
    if (a == null) a = b = input.value.length;
    var x = a * cw - input.scrollLeft;
    caretEl.style.setProperty("--sys-cx", Math.max(0, x).toFixed(1) + "px");
    caretEl.style.setProperty("--sys-cw", cw.toFixed(1) + "px");
    caretEl.classList.toggle("is-hidden", a !== b);
    if (typing) {
      caretEl.classList.add("is-typing");
      win.clearTimeout(typingTimer);
      typingTimer = win.setTimeout(function () {
        caretEl.classList.remove("is-typing");
      }, 650);
    }
  }
  function caretSoon(typing) {
    raf(function () {
      caret(typing);
    });
  }

  /* ---------- open / close ------------------------------------------------ */
  function syncOpeners() {
    if (!hasConsole) return;
    var keys = keysOn();
    Pype.$$('[data-js="console-open"]').forEach(function (b) {
      b.setAttribute("aria-expanded", isOpen ? "true" : "false");
      if (con.id) b.setAttribute("aria-controls", con.id);
      // aria-keyshortcuts only while the shortcut actually works ('keys off')
      if (b.hasAttribute("aria-keyshortcuts")) b.setAttribute("data-sys-keys", b.getAttribute("aria-keyshortcuts"));
      var ks = b.getAttribute("data-sys-keys");
      if (ks && keys) b.setAttribute("aria-keyshortcuts", ks);
      else if (ks) b.removeAttribute("aria-keyshortcuts");
    });
  }
  // other overlays (toasts, critters, rain) stand on top of the open console
  var consoleH = 0;
  function setConsoleHeight() {
    consoleH = isOpen && con ? Math.round(con.getBoundingClientRect().height + kbOffset) : 0;
    root.style.setProperty("--sys-console-h", consoleH + "px");
  }
  var kbOffset = 0;
  function syncKeyboard() {
    var vv = win.visualViewport;
    if (!vv || !con) return;
    var off = Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop));
    if (off < 40) off = 0; // toolbars, not a keyboard
    if (off !== kbOffset) {
      kbOffset = off;
      con.style.setProperty("--sys-kb", off + "px");
      setConsoleHeight();
    }
  }

  function greet() {
    greeted = true;
    line(COPY.welcome, "is-hello");
    line("Tab completes, ↑↓ walks the history, Esc closes. Touch? Use the chips below.", "is-dim");
  }

  // the backquote shortcut can be switched off for good ('keys off'), e.g. for keyboard layouts that type with it
  function keysOn() {
    return Pype.store.get("console-keys", true) !== false;
  }

  // keyboard focus outside the open sheet never stays hidden behind it (html.is-console sets scroll-padding-bottom)
  function onPageFocus(e) {
    var t = e.target;
    if (!isOpen || !t || t === doc.body || t === root || !t.scrollIntoView) return;
    if (con.contains(t) || (t.closest && t.closest("dialog, .sys-toasts"))) return;
    var keyboard = true;
    try {
      keyboard = t.matches(":focus-visible");
    } catch (err) {
      /* no :focus-visible: treat it as keyboard focus */
    }
    // mouse focus stays put: scrolling under a pressed button would eat the click
    if (!keyboard) return;
    t.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    // reveals, parallax and late layout shifts can move the target after the jump: keep an eye on it
    // for ~0.6 s and nudge it back above the sheet whenever it slides under again
    var until = now() + 600;
    var settle = function () {
      if (!isOpen || doc.activeElement !== t || now() > until) return;
      var limit = win.innerHeight - consoleH - 16;
      var r = t.getBoundingClientRect();
      if (r.bottom > limit + 1 && r.height <= limit) win.scrollBy({ top: r.bottom - limit, behavior: "instant" });
      raf(settle);
    };
    raf(settle);
  }

  function openConsole(opener) {
    if (!hasConsole || isOpen) return;
    if (anyModalOpen()) return;
    isOpen = true;
    win.clearTimeout(closeTimer);
    lastFocus = opener || doc.activeElement;
    con.hidden = false;
    void con.offsetWidth;
    con.classList.add("is-open");
    root.classList.add("is-console");
    syncOpeners();
    if (!greeted) greet();
    if (coarse) {
      con.setAttribute("tabindex", "-1");
      con.focus({ preventScroll: true });
    } else input.focus({ preventScroll: true });
    measure();
    caret(false);
    setConsoleHeight();
    raf(setConsoleHeight);
    win.setTimeout(setConsoleHeight, 450);
    if (win.visualViewport) {
      win.visualViewport.addEventListener("resize", syncKeyboard);
      win.visualViewport.addEventListener("scroll", syncKeyboard);
    }
    doc.addEventListener("focusin", onPageFocus);
    unlock("behind-the-curtain");
    sfx("blip");
    Pype.emit("console:toggle", { open: true });
  }

  function closeConsole(restoreFocus) {
    if (!hasConsole || !isOpen) return;
    isOpen = false;
    var hadFocus = con.contains(doc.activeElement);
    con.classList.remove("is-open");
    root.classList.remove("is-console");
    consoleH = 0;
    root.style.setProperty("--sys-console-h", "0px");
    syncOpeners();
    if (win.visualViewport) {
      win.visualViewport.removeEventListener("resize", syncKeyboard);
      win.visualViewport.removeEventListener("scroll", syncKeyboard);
    }
    doc.removeEventListener("focusin", onPageFocus);
    var done = function () {
      if (!isOpen) con.hidden = true;
    };
    if (Pype.reducedMotion) done();
    else closeTimer = win.setTimeout(done, 380);
    if (hadFocus) {
      var back = restoreFocus === false ? null : lastFocus;
      if (back && back !== doc.body && doc.contains(back) && !con.contains(back) && back.focus) {
        back.focus({ preventScroll: true });
        // the opener can sit in a closed (hidden) menu, e.g. the level select's console button: then the burger
        if (doc.activeElement !== back) {
          var burger = doc.querySelector(".nav__burger");
          if (burger && burger.offsetParent !== null) burger.focus({ preventScroll: true });
        }
      }
      if (con.contains(doc.activeElement) && doc.activeElement.blur) doc.activeElement.blur();
    }
    lastFocus = null;
    if (grav.active) win.setTimeout(gravityRefloor, 60);
    Pype.emit("console:toggle", { open: false });
  }

  function toggleConsole(opener) {
    if (isOpen) closeConsole();
    else openConsole(opener);
  }

  /* ---------- history + completion ---------------------------------------- */
  function pushHistory(cmd) {
    if (history[history.length - 1] !== cmd) history.push(cmd);
    if (history.length > 40) history = history.slice(-40);
    hpos = history.length;
    draft = "";
    Pype.store.set("console-history", history);
  }
  function setInput(v) {
    input.value = v;
    var n = v.length;
    try {
      input.setSelectionRange(n, n);
    } catch (e) {
      /* ignore */
    }
    caretSoon(true);
  }
  function commonPrefix(list) {
    if (!list.length) return "";
    var p = list[0];
    list.forEach(function (s) {
      while (s.indexOf(p) !== 0) p = p.slice(0, -1);
    });
    return p;
  }
  function argsFor(name) {
    for (var i = 0; i < CMDS.length; i++) if (CMDS[i].name === name) return CMDS[i].args || null;
    return null;
  }
  function complete() {
    var v = input.value.replace(/^\s+/, "");
    if (!v) return false;
    var parts = v.split(/\s+/);
    var pool, prefix, head;
    if (parts.length === 1) {
      pool = CMD_NAMES;
      prefix = parts[0].toLowerCase();
      head = "";
    } else if (parts.length === 2) {
      pool = argsFor(parts[0].toLowerCase());
      if (!pool) return false;
      prefix = parts[1].toLowerCase();
      head = parts[0].toLowerCase() + " ";
    } else return false;
    var hits = pool.filter(function (c) {
      return c.indexOf(prefix) === 0;
    });
    if (!hits.length) return false;
    if (hits.length === 1) {
      // a command that takes arguments gets a trailing space, ready for the next Tab
      setInput(head + hits[0] + (!head && argsFor(hits[0]) ? " " : ""));
      return true;
    }
    var common = commonPrefix(hits);
    if (common.length > prefix.length) setInput(head + common);
    else line(hits.join("   "), "is-dim");
    return true;
  }

  /* =======================================================================
     Commands
     ======================================================================= */
  function cmdHelp() {
    line("Commands:", "is-head");
    rows(
      CMDS.map(function (c) {
        return [c.usage, c.desc];
      }),
      "is-help"
    );
    line("Psst: not every command is on this list. The frog knows more.", "is-dim");
  }

  function cmdDebug(args) {
    var a = args[0];
    var want = a === "on" ? true : a === "off" ? false : !debug.on;
    if (a && a !== "on" && a !== "off") return line("usage: debug [on|off]", "is-err");
    if (want === debug.on) return line("Debug gizmos are already " + (want ? "on." : "off."), "is-dim");
    setDebug(want);
    line(want ? "Debug gizmos: ON. Hover anything with a box. Green means it probably works." : "Debug gizmos: OFF. The magic is back.", "is-ok");
  }

  function cmdFps() {
    setFps(!fpsOn);
    line("FPS meter: " + (fpsOn ? "on. Watch the number, not the gameplay." : "off."), "is-ok");
  }

  function cmdSpawn(args) {
    var kind = (args[0] || "").replace(/s$/, "");
    if (!args[0]) kind = pick(DEMO_KINDS);
    if (!HEADS[kind]) {
      line("No such worker: " + args[0] + ".", "is-err");
      line("Available: " + Object.keys(HEADS).join(", "), "is-dim");
      return;
    }
    var h = HEADS[kind];
    var r = spawn(kind);
    var who = r && r.name ? r.name : h.names[0];
    var species = cap(kind);
    var label =
      kind === "eisenhowler"
        ? "Spawned Eisenhowler. He was already awake."
        : "Spawned " + who + " the " + species + ". " + (h.demo ? "Demo worker, clocking in." : "Full game only, not in the demo. Consider it a sneak peek.");
    if (r === "reduced") line(label.replace(/^Spawned/, "Hired") + " (Reduced motion: no walking animation.)", "is-ok");
    else if (r === "busy") line("Break room is full. Wait for someone to clock out.", "is-warn");
    else if (!r) line("Spawn failed: no ground to walk on here.", "is-err");
    else line(label, "is-ok");
  }

  function cmdRain() {
    if (Pype.reducedMotion) return line("Rain canceled: reduced motion is on. Forecast: dry and cozy.", "is-warn");
    if (startRain(3000)) line("It's raining workers. 3 seconds. Hallelujah.", "is-ok");
    else line("The sky is busy. Try again in a moment.", "is-warn");
  }

  function cmdGravity(args) {
    if (args[0] === "reset" || grav.active) {
      if (!grav.active) return line("Gravity is already off. Everything is where we left it.", "is-dim");
      gravityOff();
      return line("Gravity reset. Everything floats back to work.", "is-ok");
    }
    if (Pype.reducedMotion) return line("Gravity request denied: reduced motion is on. Nothing falls today.", "is-warn");
    var n = gravityOn();
    if (!n) return line("Nothing loose enough to fall in view. Scroll somewhere busier.", "is-warn");
    line("Gravity enabled. " + n + " UI objects have left the building. Type 'gravity reset' to undo.", "is-ok");
    action("Undo gravity", function () {
      run("gravity reset");
    });
  }

  function steam(kind, placement) {
    var url = (kind === "pb" ? STEAM_PB : STEAM_AC) + placement;
    openUrl(url);
    unlock("workforce");
    sfx("coin");
    return url;
  }
  function cmdWishlist() {
    var url = steam("ac", "console");
    line("Opening Animal Clicking on Steam. The Motherland approves.", "is-ok");
    action("Not open? Click here: store.steampowered.com/app/4646290", null, url, "ac");
  }
  function cmdDemo() {
    var url = steam("ac", "console-demo");
    line("Opening Steam. The free demo is the big 'Download' button. Wishlist while you're there.", "is-ok");
    action("Not open? Click here: Animal Clicking demo on Steam", null, url, "ac");
  }
  function cmdPolybomber() {
    var url = steam("pb", "console");
    line("Opening Polybomber on Steam. Out now. Polygons beware.", "is-ok");
    action("Not open? Click here: store.steampowered.com/app/3992660", null, url, "pb");
  }

  function cmdPlay() {
    var target = doc.getElementById("polybomber");
    if (!target) return line("No arcade cabinet on this page. The home page has one.", "is-err");
    line("Inserting coin…", "is-ok");
    closeConsole(false);
    target.scrollIntoView({ behavior: Pype.reducedMotion ? "auto" : "smooth", block: "start" });
    Pype.emit("pb:start", { source: "console" });
  }

  var STAGES = ["idea", "prototype", "playtest", "break", "polish", "ship"];
  function cmdGoto(args) {
    var q = (args[0] || "").replace(/^loop-stage-/, "");
    if (q === "bug" || q === "break-it") q = "break";
    var target = doc.getElementById("loop-stage-" + q);
    if (!target || STAGES.indexOf(q) === -1)
      return line("goto: no such stage" + (q ? ": " + q : "") + ". Stages: " + STAGES.join(", ") + ".", "is-err");
    // 'goto idea' = the loop's own GOTO button (it counts an iteration)
    var link = q === "idea" ? doc.querySelector('[data-js="loop-goto"]') : null;
    line("GOTO " + q + (q === "idea" ? ". Here we go again." : "."), "is-ok");
    closeConsole(false);
    if (link) link.click();
    else target.scrollIntoView({ behavior: Pype.reducedMotion ? "auto" : "smooth", block: "center" });
  }

  function cmdStar() {
    if (!Pype.hero || !Pype.hero.shootingStar) return line("No night sky on this page. The home page has one.", "is-err");
    if (Pype.reducedMotion) return line("Reduced motion is on, so the sky holds still. Respect.", "is-dim");
    if (Pype.hero.shootingStar()) line("One shooting star, coming up. Scroll to the top and catch it.", "is-ok");
    else line("The sky is paused while the title screen is out of view. Scroll up and try again.", "is-dim");
  }

  function cmdAchievements() {
    if (!Pype.ach || !Pype.ach.list) return line("Trophy shelf not installed on this page.", "is-err");
    var all = Pype.ach.list();
    var got = all.filter(function (a) {
      return a.unlocked;
    }).length;
    line("Achievements: " + got + "/" + all.length + (Pype.ach.rank ? " · Rank: " + Pype.ach.rank() : ""), "is-head");
    rows(
      all.map(function (a) {
        return [a.unlocked ? "[x] " + a.name : "[ ] ???", a.unlocked ? a.description : "Hint: " + a.description];
      }),
      "is-ach"
    );
    if (Pype.ach.open)
      action("Open the trophy shelf", function () {
        Pype.ach.open();
      });
  }

  function cmdSfx() {
    if (!Pype.sfx || !Pype.sfx.toggle) return line("Sound module not loaded.", "is-err");
    var on = Pype.sfx.toggle();
    line("UI sounds: " + (on ? "ON. Clicks now go 'click'." : "OFF. Blessed silence."), "is-ok");
  }

  function cmdKeys(args) {
    var a = args[0];
    if (!a) return line("The ` shortcut is " + (keysOn() ? "on" : "off") + ". 'keys off' retires it, 'keys on' rehires it.", "is-dim");
    if (a !== "on" && a !== "off") return line("usage: keys off|on", "is-err");
    var want = a === "on";
    if (want === keysOn()) return line("The ` shortcut is already " + a + ".", "is-dim");
    Pype.store.set("console-keys", want);
    syncOpeners();
    line(
      want
        ? "Shortcut rehired: ` opens and closes the console again."
        : "Shortcut retired: ` is just a key now, reloads included. 'keys on' brings it back. The console button still works.",
      "is-ok"
    );
  }

  function presentWorlds() {
    return WORLDS.filter(function (w) {
      return !!doc.getElementById(w.id);
    });
  }
  function cmdLs() {
    var list = presentWorlds();
    if (!list.length) return line(COPY.lsFallback);
    rows(
      list
        .map(function (w) {
          return ["drwxr-xr-x  " + w.file, w.name];
        })
        .concat([
          ["drwxr-xr-x  bugs/", "(empty, we swear)"],
          ["-rw-r--r--  frog.txt", ""],
        ]),
      "is-ls"
    );
    line("Type 'cd <world>' to travel, e.g. cd polybomber.", "is-dim");
  }
  function findWorld(q) {
    q = (q || "").replace(/\/$/, "").replace(/^\.\//, "");
    for (var i = 0; i < WORLDS.length; i++) {
      var w = WORLDS[i];
      if (w.id === q || w.file.replace(/\/$/, "") === q || w.alias.indexOf(q) !== -1) return w;
    }
    return null;
  }
  function cmdCd(args) {
    var q = args[0] || "~";
    var w = q === ".." || q === "~" || q === "/" ? WORLDS[0] : findWorld(q);
    var target = w && doc.getElementById(w.id);
    if (!target) return line("cd: no such world: " + q + ". Try 'ls'.", "is-err");
    line("Traveling to " + w.name + "…", "is-ok");
    target.scrollIntoView({ behavior: Pype.reducedMotion ? "auto" : "smooth", block: "start" });
  }

  function cmdWhoami() {
    var n = Pype.ach && Pype.ach.count ? Pype.ach.count() : 0;
    var total = (Pype.ach && Pype.ach.total) || 13;
    var mins = Math.max(1, Math.round(now() / 60000));
    rows([
      ["uid", "1(player-one)  gid=13(island-workforce)"],
      ["rank", (Pype.ach && Pype.ach.rank ? Pype.ach.rank() : "Intern") + " · " + n + "/" + total + " achievements"],
      ["shift", "on duty for " + mins + " min. Overtime: unpaid. Morale: mandatory."],
    ]);
  }

  function cmdCredits() {
    line(COPY.credits, "is-head");
    rows(COPY.creditsRows, "is-credits");
    line("Thanks for playing.", "is-ok");
  }

  function cmdSudo(args) {
    if (!args.length) return line("usage: sudo <anything>. Not that it helps.", "is-dim");
    line("Permission denied. Only Eisenhowler has root.", "is-err");
  }

  var HANDLERS = {
    help: cmdHelp,
    "?": cmdHelp,
    clear: function () {
      logEl.textContent = "";
    },
    cls: function () {
      logEl.textContent = "";
    },
    debug: cmdDebug,
    fps: cmdFps,
    spawn: cmdSpawn,
    rain: cmdRain,
    gravity: cmdGravity,
    wishlist: cmdWishlist,
    demo: cmdDemo,
    polybomber: cmdPolybomber,
    play: cmdPlay,
    star: cmdStar,
    achievements: cmdAchievements,
    sfx: cmdSfx,
    keys: cmdKeys,
    ls: cmdLs,
    dir: cmdLs,
    cd: cmdCd,
    whoami: cmdWhoami,
    credits: cmdCredits,
    sudo: cmdSudo,
    exit: function () {
      line("Bye. Your progress is saved. Your posture is not.", "is-dim");
      closeConsole();
    },
    quit: function () {
      closeConsole();
    },
    cat: function (args) {
      line("cat: " + (args[0] || "") + ": No such file. The frog took it.", "is-err");
    },
  };

  function shake() {
    if (Pype.reducedMotion || !con) return;
    con.classList.remove("is-shake");
    void con.offsetWidth;
    con.classList.add("is-shake");
    win.setTimeout(function () {
      con.classList.remove("is-shake");
    }, 500);
  }

  function run(raw) {
    if (!hasConsole) return;
    var text = String(raw == null ? "" : raw)
      .replace(/\s+/g, " ")
      .trim();
    echo(text);
    if (!text) return scrollLog();
    pushHistory(text);
    var low = text.toLowerCase();
    var egg = EGGS[low];
    if (egg) {
      line(egg.text, egg.cls || "is-egg");
      if (egg.fx === "shake") {
        shake();
        sfx("boom");
      } else sfx("blip");
      return;
    }
    var parts = low.split(" ");
    var handler = HANDLERS[parts[0]];
    if (!handler) {
      line(COPY.unknown.replace("{cmd}", text.split(" ")[0]), "is-err");
      sfx("drop");
      return;
    }
    try {
      handler(parts.slice(1), text);
    } catch (e) {
      line("Something broke. It's a feature now.", "is-err");
    }
    sfx("blip");
    scrollLog();
  }

  /* ---------- wiring ------------------------------------------------------- */
  if (hasConsole) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value;
      input.value = "";
      caret(false);
      run(v);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowUp") {
        if (!history.length) return;
        e.preventDefault();
        if (hpos === history.length) draft = input.value;
        if (hpos > 0) hpos--;
        setInput(history[hpos] || "");
      } else if (e.key === "ArrowDown") {
        if (hpos >= history.length) return;
        e.preventDefault();
        hpos++;
        setInput(hpos === history.length ? draft : history[hpos]);
      } else if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (complete()) e.preventDefault();
      } else if ((e.key === "l" || e.key === "L") && e.ctrlKey) {
        e.preventDefault();
        logEl.textContent = "";
      } else {
        caretSoon(true);
      }
    });
    ["input", "keyup", "pointerup", "focus", "select", "scroll"].forEach(function (ev) {
      input.addEventListener(ev, function () {
        caret(ev === "input");
      });
    });
    con.addEventListener("click", function (e) {
      var chip = e.target.closest ? e.target.closest("[data-cmd]") : null;
      if (chip) {
        run(chip.getAttribute("data-cmd"));
        if (!coarse && isOpen) input.focus({ preventScroll: true });
        return;
      }
      if (e.target.closest && e.target.closest('[data-js="console-close"]')) closeConsole();
    });
    // tapping the empty log area puts the cursor back into the prompt (desktop)
    logEl.addEventListener("mouseup", function () {
      var sel = win.getSelection ? String(win.getSelection()) : "";
      if (!sel && !coarse) input.focus({ preventScroll: true });
    });
    if (doc.fonts && doc.fonts.ready && doc.fonts.ready.then) {
      doc.fonts.ready.then(function () {
        cw = 0;
        if (isOpen) caret(false);
      });
    }
    win.addEventListener(
      "resize",
      function () {
        if (!isOpen) return;
        cw = 0;
        caret(false);
        setConsoleHeight();
      },
      { passive: true }
    );
  }

  doc.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-js="console-open"]') : null;
    if (!t) return;
    e.preventDefault();
    toggleConsole(t);
  });

  function isToggleKey(e) {
    return e.code === "Backquote" || e.key === "`";
  }

  doc.addEventListener("keydown", function (e) {
    var t = e.target;
    var inConsole = hasConsole && con.contains(t);
    if (isToggleKey(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (Pype.store.get("console-keys", true) === false) return; // retired with 'keys off'
      if (isEditable(t) && !inConsole) return; // typing somewhere else
      if (!hasConsole) return;
      if (!isOpen && anyModalOpen()) return;
      e.preventDefault();
      toggleConsole(null);
      return;
    }
    if (e.key === "Escape" && isOpen && !anyModalOpen()) {
      e.preventDefault();
      closeConsole();
      return;
    }
    if (!isEditable(t)) konamiKey(e);
  });

  /* =======================================================================
     Debug / gizmo mode
     ======================================================================= */
  var debug = { on: false, layer: null, boxes: [], stats: null, cells: {}, dirty: true, last: 0, sel: null, offs: [] };
  var fpsOn = false;
  var fpsEl = Pype.$('[data-js="fps"]');
  var fpsVal = fpsEl && Pype.$('[data-js="fps-value"]', fpsEl);
  var loop = { raf: 0, frames: 0, last: 0, fps: 0, ms: 0 };

  function pascal(s) {
    return String(s)
      .split(/[^a-z0-9]+/i)
      .map(cap)
      .join("");
  }
  function sectionLabel(s) {
    var w = null;
    for (var i = 0; i < WORLDS.length; i++) if (WORLDS[i].id === s.id) w = WORLDS[i];
    return w ? "World." + pascal(w.name) + " (Scene)" : "Section." + pascal(s.id || "Unnamed");
  }
  function inOverlay(n) {
    return !!(n.closest && n.closest(".sys-debug, .sys-fx, .sys-toasts"));
  }

  function collect() {
    var list = [];
    var seen = [];
    function add(node, name, section) {
      if (!node || seen.indexOf(node) !== -1 || inOverlay(node)) return;
      seen.push(node);
      list.push({ el: node, name: name, section: section });
    }
    Pype.$$("main > section[id], main > .world, body > section[id]").forEach(function (s) {
      add(s, s.getAttribute("data-gizmo") || sectionLabel(s), true);
    });
    Pype.$$("[data-gizmo]").forEach(function (g) {
      add(g, g.getAttribute("data-gizmo"), false);
    });
    return list;
  }

  function buildDebug() {
    var layer = Pype.$('[data-js="debug-layer"]');
    if (!layer) {
      layer = el("div", "sys-debug");
      layer.setAttribute("data-js", "debug-layer");
      layer.setAttribute("aria-hidden", "true");
      doc.body.appendChild(layer);
    }
    layer.textContent = "";
    layer.hidden = false;
    debug.layer = layer;
    layer.appendChild(el("div", "sys-debug__grid"));
    var boxes = el("div", "sys-debug__boxes");
    layer.appendChild(boxes);

    debug.boxes = collect().map(function (t) {
      var box = el("div", "sys-gz" + (t.section ? " sys-gz--section" : ""));
      var label = el("span", "sys-gz__label", t.name);
      box.appendChild(label);
      if (!t.section) {
        box.appendChild(el("span", "sys-gz__axis sys-gz__axis--x"));
        box.appendChild(el("span", "sys-gz__axis sys-gz__axis--y"));
        box.appendChild(el("span", "sys-gz__pivot"));
      }
      boxes.appendChild(box);
      return { el: t.el, name: t.name, section: t.section, box: box, label: label, vis: null, x: null, y: null, w: null, h: null, size: "", ly: null };
    });

    var stats = el("div", "sys-debug__stats");
    stats.appendChild(el("p", "sys-debug__title", "PYPE ENGINE · DEBUG"));
    debug.cells = {};
    ["FPS", "Frame", "Objects", "Visible", "Scroll", "Viewport", "Selected"].forEach(function (k) {
      var row = el("p", "sys-debug__row");
      row.appendChild(el("span", "", k));
      var v = el("b", "", "-");
      row.appendChild(v);
      debug.cells[k] = v;
      stats.appendChild(row);
    });
    layer.appendChild(stats);
    debug.stats = stats;

    var mark = el("div", "sys-debug__mark");
    mark.appendChild(el("span", "sys-debug__mark-big", "DEBUG BUILD – NOT FOR RETAIL"));
    mark.appendChild(el("span", "", "pype-engine 0.0.1-probably · gizmos " + debug.boxes.length));
    layer.appendChild(mark);
    debug.dirty = true;
  }

  function layoutDebug() {
    var vw = win.innerWidth;
    var vh = win.innerHeight;
    var navH = 0;
    var nav = Pype.$(".nav");
    if (nav) navH = nav.getBoundingClientRect().bottom;
    var rects = debug.boxes.map(function (b) {
      return b.el.isConnected ? b.el.getBoundingClientRect() : null;
    });
    var visible = 0;
    debug.boxes.forEach(function (b, i) {
      var r = rects[i];
      var vis = !!(r && r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw);
      if (vis !== b.vis) {
        b.vis = vis;
        b.box.classList.toggle("is-off", !vis);
      }
      if (!vis) return;
      visible++;
      var x = Math.round(r.left),
        y = Math.round(r.top),
        w = Math.round(r.width),
        h = Math.round(r.height);
      var s = b.box.style;
      if (x !== b.x) s.setProperty("--x", (b.x = x) + "px");
      if (y !== b.y) s.setProperty("--y", (b.y = y) + "px");
      if (w !== b.w) s.setProperty("--w", (b.w = w) + "px");
      if (h !== b.h) s.setProperty("--h", (b.h = h) + "px");
      var size = w + "×" + h;
      if (size !== b.size) {
        b.size = size;
        b.label.textContent = b.name + " · " + size;
      }
      if (b.section) {
        // section labels stick below the nav while you scroll through the section
        var ly = Math.round(Pype.clamp(navH + 6 - y, 0, Math.max(0, h - 28)));
        if (ly !== b.ly) s.setProperty("--ly", (b.ly = ly) + "px");
      } else {
        b.box.classList.toggle("is-flip", y < navH + 22);
      }
    });
    var c = debug.cells;
    if (c.Objects) {
      c.Objects.textContent = String(debug.boxes.length);
      c.Visible.textContent = String(visible);
      c.Scroll.textContent = Math.round(win.scrollY || win.pageYOffset || 0) + " px";
      c.Viewport.textContent = vw + "×" + vh;
      c.Selected.textContent = debug.sel ? debug.sel.name : "none";
    }
  }

  function select(b) {
    if (debug.sel === b) return;
    if (debug.sel) debug.sel.box.classList.remove("is-selected");
    debug.sel = b;
    if (b) b.box.classList.add("is-selected");
    debug.dirty = true;
  }
  function findBox(node) {
    var g = node && node.closest ? node.closest("[data-gizmo]") : null;
    if (!g) return null;
    for (var i = 0; i < debug.boxes.length; i++) if (debug.boxes[i].el === g && !debug.boxes[i].section) return debug.boxes[i];
    return null;
  }
  function onPointer(e) {
    select(findBox(e.target));
  }
  function onFocusIn(e) {
    var b = findBox(e.target);
    if (b) select(b);
  }
  function markDirty() {
    debug.dirty = true;
  }

  function setDebug(on) {
    on = !!on;
    if (on === debug.on) return;
    debug.on = on;
    root.classList.toggle("is-debug", on);
    if (on) {
      buildDebug();
      win.addEventListener("scroll", markDirty, { passive: true });
      win.addEventListener("resize", markDirty, { passive: true });
      doc.addEventListener("pointerover", onPointer, { passive: true });
      doc.addEventListener("focusin", onFocusIn);
      unlock("gizmo-enjoyer");
      sfx("blip");
    } else {
      win.removeEventListener("scroll", markDirty);
      win.removeEventListener("resize", markDirty);
      doc.removeEventListener("pointerover", onPointer);
      doc.removeEventListener("focusin", onFocusIn);
      if (debug.layer) {
        debug.layer.textContent = "";
        debug.layer.hidden = true;
      }
      debug.boxes = [];
      debug.sel = null;
      debug.cells = {};
    }
    syncFpsEl();
    ensureLoop();
    Pype.emit("debug:toggle", { on: on });
  }

  function syncFpsEl() {
    if (fpsEl) fpsEl.hidden = !(fpsOn && !debug.on);
  }
  function setFps(on) {
    fpsOn = !!on;
    syncFpsEl();
    ensureLoop();
  }

  function ensureLoop() {
    if (loop.raf || doc.hidden) return;
    if (!debug.on && !fpsOn) return;
    loop.last = 0;
    loop.frames = 0;
    loop.raf = raf(tick);
  }
  function tick(t) {
    loop.raf = 0;
    if (!debug.on && !fpsOn) return;
    if (!loop.last) loop.last = t;
    loop.frames++;
    var span = t - loop.last;
    if (span >= 500) {
      loop.fps = Math.round((loop.frames * 1000) / span);
      loop.ms = span / loop.frames;
      loop.frames = 0;
      loop.last = t;
      if (fpsVal) fpsVal.textContent = String(loop.fps);
      if (debug.cells.FPS) {
        debug.cells.FPS.textContent = String(loop.fps);
        debug.cells.Frame.textContent = loop.ms.toFixed(1) + " ms";
      }
      if (fpsEl) fpsEl.classList.toggle("is-low", loop.fps < 40);
    }
    if (debug.on && (debug.dirty || t - debug.last > 300)) {
      debug.dirty = false;
      debug.last = t;
      layoutDebug();
    }
    loop.raf = raf(tick);
  }
  doc.addEventListener("visibilitychange", function () {
    if (doc.hidden) {
      if (loop.raf) caf(loop.raf);
      loop.raf = 0;
    } else ensureLoop();
  });

  /* =======================================================================
     FX layer: critters + animal rain
     ======================================================================= */
  function fxLayer() {
    var fx = Pype.$('[data-js="fx-layer"]');
    if (!fx && doc.body) {
      fx = el("div", "sys-fx");
      fx.setAttribute("data-js", "fx-layer");
      fx.setAttribute("aria-hidden", "true");
      doc.body.appendChild(fx);
    }
    return fx;
  }

  var critters = 0;
  function headSrc(kind) {
    var h = HEADS[kind];
    return ASSETS + (h && h.img ? h.img : "img/ui/head-" + kind + ".webp");
  }
  function spawn(kind) {
    var h = HEADS[kind];
    if (!h) return null;
    var name = pick(h.names);
    if (Pype.reducedMotion) return "reduced";
    var fx = fxLayer();
    if (!fx) return null;
    if (critters >= 6) return "busy";
    var rev = Math.random() < 0.5;
    var node = el("div", "sys-critter" + (rev ? " sys-critter--rev" : "") + (h.boss ? " sys-critter--boss" : ""));
    var dur = h.boss ? 11 : rand(6.5, 9.5);
    node.style.setProperty("--sys-dur", dur.toFixed(2) + "s");
    node.style.setProperty("--sys-size", (h.boss ? 84 : Math.round(rand(62, 88))) + "px");
    node.style.setProperty("--sys-step", rand(0.3, 0.44).toFixed(2) + "s");
    if (h.quotes && Math.random() < 0.85) node.appendChild(el("span", "sys-critter__bubble", pick(h.quotes)));
    node.appendChild(el("span", "sys-critter__plate", name));
    var img = doc.createElement("img");
    img.className = "sys-critter__head";
    img.src = headSrc(kind);
    img.alt = "";
    img.width = h.w || 192;
    img.height = h.h || 192;
    img.decoding = "async";
    node.appendChild(img);
    var gone = false;
    var remove = function () {
      if (gone) return;
      gone = true;
      if (node.parentNode) node.parentNode.removeChild(node);
      critters--;
    };
    node.addEventListener("animationend", function (e) {
      if (e.target === node) remove();
    });
    win.setTimeout(remove, (dur + 1.5) * 1000);
    fx.appendChild(node);
    critters++;
    sfx("pop");
    Pype.emit("console:spawn", { kind: kind, name: name });
    return { name: name };
  }

  var rain = { canvas: null, ctx: null, parts: [], raf: 0, until: 0, acc: 0, last: 0, imgs: null, dpr: 1 };
  function rainImages() {
    if (!rain.imgs) {
      rain.imgs = HEAD_KINDS.map(function (k) {
        var im = new Image();
        im.decoding = "async";
        im.src = headSrc(k);
        return im;
      });
    }
    return rain.imgs;
  }
  function sizeCanvas() {
    var c = rain.canvas;
    var dpr = Math.min(2, win.devicePixelRatio || 1);
    var w = Math.round(win.innerWidth * dpr);
    var h = Math.round(win.innerHeight * dpr);
    if (c.width !== w || c.height !== h || rain.dpr !== dpr) {
      c.width = w;
      c.height = h;
      rain.dpr = dpr;
    }
    rain.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function startRain(ms) {
    if (Pype.reducedMotion) return false;
    var fx = fxLayer();
    if (!fx) return false;
    if (!rain.canvas) {
      rain.canvas = el("canvas", "sys-fx__rain");
      rain.canvas.setAttribute("aria-hidden", "true");
      rain.ctx = rain.canvas.getContext("2d");
      if (!rain.ctx) return false;
    }
    if (!rain.canvas.parentNode) fx.appendChild(rain.canvas);
    rainImages();
    sizeCanvas();
    rain.until = Math.max(rain.until, now() + ms);
    if (!rain.raf) {
      rain.last = 0;
      rain.raf = raf(rainTick);
    }
    sfx("drop");
    Pype.emit("console:rain", { ms: ms });
    return true;
  }
  function dropOne(W) {
    var s = rand(44, 86);
    rain.parts.push({
      img: pick(rain.imgs),
      x: rand(s / 2, W - s / 2),
      y: -s,
      vx: rand(-70, 70),
      vy: rand(0, 260),
      r: rand(-0.6, 0.6),
      vr: rand(-3.2, 3.2),
      s: s,
      b: 0,
    });
  }
  function rainTick(t) {
    rain.raf = 0;
    var ctx = rain.ctx;
    var dt = rain.last ? Math.min(0.05, (t - rain.last) / 1000) : 1 / 60;
    rain.last = t;
    sizeCanvas();
    var W = win.innerWidth;
    var H = win.innerHeight;
    var floor = H - consoleH;
    if (now() < rain.until) {
      rain.acc += dt * 15;
      while (rain.acc >= 1 && rain.parts.length < 90) {
        rain.acc -= 1;
        dropOne(W);
      }
    }
    ctx.clearRect(0, 0, W, H);
    var alive = [];
    for (var i = 0; i < rain.parts.length; i++) {
      var p = rain.parts[i];
      p.vy += 1700 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += p.vr * dt;
      if (p.b < 2 && p.vy > 0 && p.y + p.s * 0.42 > floor) {
        p.y = floor - p.s * 0.42;
        p.vy *= -0.45;
        p.vx *= 0.85;
        p.vr *= 0.6;
        p.b++;
        if (p.b === 1 && Math.random() < 0.3) sfx("pop");
      }
      if (p.y - p.s > H + 40 || p.x < -120 || p.x > W + 120) continue;
      alive.push(p);
      if (p.img.complete && p.img.naturalWidth) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.drawImage(p.img, -p.s / 2, -p.s / 2, p.s, p.s);
        ctx.restore();
      }
    }
    rain.parts = alive;
    if (alive.length || now() < rain.until) rain.raf = raf(rainTick);
    else {
      ctx.clearRect(0, 0, W, H);
      if (rain.canvas.parentNode) rain.canvas.parentNode.removeChild(rain.canvas);
    }
  }

  /* =======================================================================
     Gravity
     ======================================================================= */
  var GRAV_SEL = ".nav__brand, .nav__link, .nav__icon-btn, .nav__cta, .world__label, .tag, .social, .footer__heading, .footer__respawn, [data-gravity]";
  var grav = { active: false, items: [], raf: 0, last: 0, t0: 0, backTimer: 0 };

  function shown(n) {
    if (n.checkVisibility) {
      try {
        return n.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      } catch (e) {
        /* fall through */
      }
    }
    return getComputedStyle(n).visibility !== "hidden";
  }
  // the nearest clipping ancestor is the floor (sections clip), else the viewport
  function clipBottom(n) {
    for (var p = n.parentElement; p && p !== doc.body && p !== root; p = p.parentElement) {
      var cs = getComputedStyle(p);
      if (cs.position === "fixed") break;
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") return p.getBoundingClientRect().bottom;
    }
    return Infinity;
  }
  // an open console is solid ground too
  function floorOf(it) {
    return Math.max(0, Math.min(it.clip, win.innerHeight - consoleH) - it.base - 1);
  }
  function gravityOn() {
    if (grav.active) return grav.items.length;
    win.clearTimeout(grav.backTimer);
    var vw = win.innerWidth;
    var vh = win.innerHeight;
    var picked = Pype.$$(GRAV_SEL).filter(function (n) {
      if (inOverlay(n) || (hasConsole && con.contains(n))) return false;
      var r = n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return false;
      if (getComputedStyle(n).display === "inline") return false;
      return shown(n);
    });
    picked = picked.slice(0, 40);
    grav.items = picked.map(function (n) {
      var r = n.getBoundingClientRect();
      n.classList.remove("sys-fall--back");
      n.classList.add("sys-fall");
      var it = {
        el: n,
        x: 0,
        y: 0,
        vx: rand(-90, 90),
        vy: rand(-300, -60),
        r: 0,
        vr: rand(-240, 240),
        base: r.bottom,
        clip: clipBottom(n),
        minX: -r.left,
        maxX: vw - r.right,
        rest: false,
        hit: false,
      };
      it.floor = floorOf(it);
      return it;
    });
    if (!grav.items.length) return 0;
    grav.active = true;
    grav.last = 0;
    grav.t0 = now();
    root.classList.add("is-gravity");
    grav.raf = raf(gravTick);
    Pype.emit("console:gravity", { on: true, count: grav.items.length });
    return grav.items.length;
  }
  function gravTick(t) {
    grav.raf = 0;
    if (!grav.active) return;
    var dt = grav.last ? Math.min(0.04, (t - grav.last) / 1000) : 1 / 60;
    grav.last = t;
    var moving = false;
    grav.items.forEach(function (it) {
      if (it.rest) return;
      it.vy += 2300 * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      it.r += it.vr * dt;
      if (it.x < it.minX) {
        it.x = it.minX;
        it.vx = Math.abs(it.vx) * 0.5;
      } else if (it.x > it.maxX) {
        it.x = it.maxX;
        it.vx = -Math.abs(it.vx) * 0.5;
      }
      if (it.y >= it.floor) {
        it.y = it.floor;
        if (!it.hit) {
          it.hit = true;
          sfx("drop");
        }
        if (Math.abs(it.vy) < 140) {
          it.vy = 0;
          it.vx *= 0.7;
          it.vr *= 0.5;
          if (Math.abs(it.vx) < 6 && Math.abs(it.vr) < 6) it.rest = true;
        } else {
          it.vy *= -0.36;
          it.vx *= 0.8;
          it.vr *= 0.6;
        }
      }
      var s = it.el.style;
      s.setProperty("--sys-gx", it.x.toFixed(1) + "px");
      s.setProperty("--sys-gy", it.y.toFixed(1) + "px");
      s.setProperty("--sys-gr", it.r.toFixed(1) + "deg");
      if (!it.rest) moving = true;
    });
    if (moving && now() - grav.t0 < 9000) grav.raf = raf(gravTick);
  }
  // the console closed: whatever stood on it falls the rest of the way
  function gravityRefloor() {
    if (!grav.active || Pype.reducedMotion) return;
    grav.items.forEach(function (it) {
      var f = floorOf(it);
      if (f > it.floor + 1) {
        it.floor = f;
        it.rest = false;
        it.hit = false;
      }
    });
    grav.t0 = now();
    if (!grav.raf) {
      grav.last = 0;
      grav.raf = raf(gravTick);
    }
  }

  function gravityOff() {
    if (!grav.active) return;
    grav.active = false;
    if (grav.raf) caf(grav.raf);
    grav.raf = 0;
    var items = grav.items;
    grav.items = [];
    root.classList.remove("is-gravity");
    items.forEach(function (it) {
      it.el.classList.add("sys-fall--back");
      it.el.style.setProperty("--sys-gx", "0px");
      it.el.style.setProperty("--sys-gy", "0px");
      it.el.style.setProperty("--sys-gr", "0deg");
    });
    grav.backTimer = win.setTimeout(
      function () {
        items.forEach(function (it) {
          it.el.classList.remove("sys-fall", "sys-fall--back");
          it.el.style.removeProperty("--sys-gx");
          it.el.style.removeProperty("--sys-gy");
          it.el.style.removeProperty("--sys-gr");
        });
      },
      Pype.reducedMotion ? 0 : 800
    );
    Pype.emit("console:gravity", { on: false });
  }

  /* =======================================================================
     ↑↑↓↓←→←→BA
     ======================================================================= */
  var SEQ = "arrowup,arrowup,arrowdown,arrowdown,arrowleft,arrowright,arrowleft,arrowright,b,a";
  var keys = [];
  function konamiKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = (e.key || "").toLowerCase();
    if (!k || k === "shift") return;
    keys.push(k);
    if (keys.length > 10) keys.shift();
    if (keys.join(",") === SEQ) {
      keys = [];
      oldSchool();
    }
  }
  function oldSchool() {
    unlock("old-school");
    var rained = !Pype.reducedMotion && startRain(3000);
    if (Pype.toast)
      Pype.toast({
        label: "Cheat code accepted",
        title: "30 extra lives granted",
        text: rained ? "Non-transferable. Have some animals instead." : "Non-transferable. Animal rain skipped: reduced motion is on.",
        icon: "img/ui/heart.png",
        color: "var(--pb-purple)",
        sound: "coin",
      });
    if (isOpen) line("Cheat code accepted. Old habits, new animals.", "is-ok");
    Pype.emit("cheat:konami", {});
  }

  /* =======================================================================
     Public API + boot
     ======================================================================= */
  Pype.console = {
    open: function () {
      openConsole(doc.activeElement);
    },
    close: closeConsole,
    toggle: function () {
      toggleConsole(doc.activeElement);
    },
    run: function (cmd) {
      if (!isOpen) openConsole(doc.activeElement);
      run(cmd);
    },
    print: function (text, cls) {
      return line(text, cls);
    },
    get isOpen() {
      return isOpen;
    },
  };
  Pype.debug = {
    set: setDebug,
    toggle: function () {
      setDebug(!debug.on);
    },
    get on() {
      return debug.on;
    },
  };
  Pype.fx = { spawn: spawn, rain: startRain, gravity: gravityOn, gravityReset: gravityOff };

  syncOpeners();

  // ?debug=1 starts in debug mode (handy for screenshots and QA)
  try {
    var q = new URLSearchParams(win.location.search);
    if (q.get("debug") === "1") setDebug(true);
    if (q.get("console") === "1" && hasConsole) {
      if (doc.readyState === "complete") openConsole(null);
      else
        win.addEventListener(
          "load",
          function () {
            openConsole(null);
          },
          { once: true }
        );
    }
  } catch (e) {
    /* ignore */
  }

  Pype.on("motion:change", function (d) {
    if (d && d.reduced) gravityOff();
  });
})();
