/* UI for approve-or-deny. Logic lives in logic.js, data in requests.js. */
(function () {
  "use strict";
  var A = window.AOD, REQS = window.AOD_REQUESTS;
  var q = new URLSearchParams(location.search);
  var demo = q.get("demo") === "1";
  var tParam = q.get("t");
  var seedParam = q.get("seed");
  var FIXED = 0.05;            // demo step, seconds
  var BOT_DELAY = 1.5;         // demo "thinks" this long per request
  var MISTAKES = { 4: true, 8: true }; // demo gets these decisions wrong (per run)
  var GRUMPY = ["The agent sighs audibly.", "The agent says it was only trying to help.", "The agent has noted this in its diary.", "The agent stares at the cursor."];
  var STORE = "approve-or-deny.best";

  function $(id) { return document.getElementById(id); }
  var el = {};
  ["term", "score", "streak", "mult", "level", "hearts", "heartsText", "log", "card", "excuse", "cmd", "cwd", "cwdPrompt", "note", "bar", "secs",
   "approve", "deny", "muteBtn", "stats", "startOv", "startBtn", "dailyBtn", "pauseOv", "resumeBtn", "overOv", "finalScore", "finalStreak", "bestScore", "newBest", "mistakes", "copyBtn", "againBtn", "copyStatus"]
    .forEach(function (id) { el[id] = $(id); });

  var seed = parseSeed(seedParam);
  var state = null, phase = "start", ff = false, paused = false, dailyDay = null;
  var botT = 0, overT = 0, acc = 0, lastNow = 0, logLines = [];

  function parseSeed(v) {
    if (v !== null && /^\d+$/.test(v)) { return parseInt(v, 10) >>> 0; }
    return demo ? 7 : null;
  }
  function freshSeed() { return seed !== null ? seed : (Math.floor(Math.random() * 4294967296) >>> 0); }

  function getBest() { try { return parseInt(localStorage.getItem(STORE), 10) || 0; } catch (e) { return 0; } }
  var STATS = "approve-or-deny.stats";
  function getStats() { try { return JSON.parse(localStorage.getItem(STATS)); } catch (e) { return null; } }
  function saveStats() {
    if (demo) { return; }
    try { localStorage.setItem(STATS, JSON.stringify(A.mergeStats(getStats(), state))); } catch (e) { /* ignore */ }
  }
  function renderStats() { el.stats.textContent = A.statsText(statsNow()); }
  function statsNow() { var s = getStats(); if (!s || !s.runs) { return null; } return s; }
  function setBest(n) { try { localStorage.setItem(STORE, String(n)); } catch (e) { /* ignore */ } }

  // ---- sound: tiny synthesized beeps, off when muted, nothing in demo mode ----
  var MUTE_KEY = "approve-or-deny.muted";
  var muted = false; try { muted = localStorage.getItem(MUTE_KEY) === "1"; } catch (e) { muted = false; }
  var audio = null;
  function beep(freq, len, type, delay) {
    if (muted || demo || ff) { return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) { return; }
      audio = audio || new AC();
      var t0 = audio.currentTime + (delay || 0), o = audio.createOscillator(), g = audio.createGain();
      o.type = type || "square"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.06, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(g); g.connect(audio.destination); o.start(t0); o.stop(t0 + len);
    } catch (e) { /* no audio: fine */ }
  }
  var SFX = {
    ok: function () { beep(660, 0.08); beep(880, 0.1, "square", 0.08); },
    bad: function () { beep(180, 0.25, "sawtooth"); },
    level: function () { beep(523, 0.08); beep(659, 0.08, "square", 0.08); beep(784, 0.12, "square", 0.16); },
    over: function () { beep(300, 0.2, "sawtooth"); beep(220, 0.2, "sawtooth", 0.2); beep(140, 0.4, "sawtooth", 0.4); }
  };
  function renderMute() { el.muteBtn.textContent = "sound: " + (muted ? "off" : "on"); el.muteBtn.setAttribute("aria-pressed", muted ? "true" : "false"); }
  function toggleMute() {
    muted = !muted; renderMute();
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (e) { /* ignore */ }
    if (!muted) { SFX.ok(); }
  }

  // ---- log ----
  function addLog(text, cls, tag) {
    logLines.push({ text: text, cls: cls, tag: tag });
    if (logLines.length > 40) { logLines.shift(); }
    if (!ff) { el.log.appendChild(lineNode(logLines[logLines.length - 1])); trimLog(); }
  }
  function lineNode(l) {
    var d = document.createElement("div"); d.className = "line " + l.cls;
    if (l.tag) { var s = document.createElement("span"); s.className = "tag"; s.textContent = l.tag + " "; d.appendChild(s); }
    d.appendChild(document.createTextNode(l.text));
    return d;
  }
  function trimLog() { while (el.log.children.length > 7) { el.log.removeChild(el.log.firstChild); } }
  function rebuildLog() {
    el.log.textContent = "";
    logLines.slice(-7).forEach(function (l) { el.log.appendChild(lineNode(l)); });
  }

  // ---- rendering ----
  function heartsStr(n, max) { var s = ""; for (var i = 0; i < max; i++) { s += i < n ? "\u2665" : "\u2661"; } return s; }
  function renderHud() {
    el.score.textContent = state.score;
    el.streak.textContent = state.streak;
    el.mult.textContent = "\u00D7" + A.multiplier(state.streak);
    el.level.textContent = state.level;
    el.hearts.textContent = heartsStr(state.lives, state.maxLives);
    el.heartsText.textContent = " " + state.lives + " of " + state.maxLives;
  }
  function renderRequest() {
    var r = state.current; if (!r) { return; }
    el.excuse.textContent = r.excuse;
    el.cmd.textContent = r.cmd;
    el.cwd.textContent = r.cwd;
    el.cwdPrompt.textContent = r.cwd;
    el.note.textContent = r.note || "";
  }
  function renderTimer() {
    if (!state || !state.current) { return; }
    var f = Math.max(0, state.timeLeft / state.timeMax);
    el.bar.style.width = (f * 100).toFixed(1) + "%";
    el.bar.className = "bar" + (f < 0.3 ? " low" : "");
    el.secs.textContent = Math.max(0, state.timeLeft).toFixed(1) + "s";
  }
  function setPhaseUI() {
    el.startOv.hidden = phase !== "start";
    el.overOv.hidden = phase !== "over";
    el.pauseOv.hidden = !paused;
    el.approve.disabled = el.deny.disabled = phase !== "play" || paused;
  }
  function setPaused(p) {
    if (demo || phase !== "play" || paused === p) { return; }
    paused = p; setPhaseUI();
    if (p) { el.resumeBtn.focus(); } else { el.approve.blur(); }
  }

  // ---- game flow ----
  function todayUtc() { return new Date().toISOString().slice(0, 10); }
  function startRun(daily) {
    dailyDay = daily === true ? todayUtc() : null;
    state = A.newState(dailyDay ? A.dailySeed(dailyDay) : freshSeed(), REQS);
    paused = false; phase = "play"; botT = 0; overT = 0;
    logLines = []; if (!ff) { el.log.textContent = ""; }
    addLog("agent booted. permissions: ask. human: you.", "sys");
    setPhaseUI(); renderHud(); renderRequest(); renderTimer();
    if (!ff && !demo) { el.approve.blur(); }
  }

  function flash(cls, shake) {
    if (ff) { return; }
    el.card.classList.remove("flash-ok", "flash-bad", "shake");
    void el.card.offsetWidth;
    el.card.classList.add(cls);
    if (shake) { el.card.classList.add("shake"); }
    setTimeout(function () { el.card.classList.remove("flash-ok", "flash-bad", "shake"); }, 600);
  }

  function handle(choice) {
    if (phase !== "play" || paused) { return; }
    var res = A.decide(state, choice);
    var verb = choice === "approve" ? "approved" : choice === "deny" ? "denied" : "dithered on";
    if (res.kind === "ok") {
      addLog(res.req.cmd + "  -  " + res.why, "ok", "\u2714 +" + res.points);
      flash("flash-ok", false); SFX.ok();
    } else if (res.kind === "disaster") {
      addLog("Approved " + res.req.cmd + "  -  " + res.why, "bad", "\u2716 -2\u2665");
      flash("flash-bad", true); SFX.bad();
    } else if (res.kind === "useless") {
      addLog("Denied " + res.req.cmd + "  -  " + res.why + " " + GRUMPY[state.decisions % GRUMPY.length], "bad", "\u2716 -1\u2665 " + res.points + "pts");
      flash("flash-bad", true); SFX.bad();
    } else {
      addLog("Too slow. The agent waited, then got bored. (" + verb + " " + res.req.cmd + ")", "bad", "\u2026 -1\u2665");
      flash("flash-bad", true); SFX.bad();
    }
    if (res.kind === "ok" && A.streakMessage(state.streak)) { addLog(A.streakMessage(state.streak), "sys", "\u2605 x" + A.multiplier(state.streak)); }
    if (res.leveledUp && !state.over) { SFX.level(); }
    if (res.leveledUp) { addLog("level " + state.level + ": the agent is getting impatient (" + state.timeMax.toFixed(1) + "s per request).", "sys"); }
    renderHud();
    if (state.over) { endGame(); } else { renderRequest(); renderTimer(); }
  }

  function endGame() {
    phase = "over"; overT = 0; SFX.over();
    var best = getBest(), isNew = state.score > best;
    if (!demo && isNew) { setBest(state.score); best = state.score; }
    saveStats(); renderStats();
    el.finalScore.textContent = state.score;
    el.finalStreak.textContent = state.bestStreak;
    el.bestScore.textContent = demo ? state.score : best;
    el.newBest.hidden = demo || !isNew || state.score === 0;
    el.mistakes.textContent = "";
    if (!state.mistakes.length) {
      var n = document.createElement("li"); n.className = "none"; n.textContent = "None. Suspiciously perfect."; el.mistakes.appendChild(n);
    }
    state.mistakes.forEach(function (m) {
      var li = document.createElement("li");
      var verb = m.choice === "approve" ? "You approved " : m.choice === "deny" ? "You denied " : "You froze on ";
      li.appendChild(document.createTextNode(verb));
      var c = document.createElement("code"); c.textContent = m.cmd; li.appendChild(c);
      var w = document.createElement("span"); w.className = "why"; w.textContent = m.why; li.appendChild(w);
      el.mistakes.appendChild(li);
    });
    setPhaseUI();
    if (!ff) { el.againBtn.focus(); }
  }

  // ---- demo bot (fixed step, fixed timing) ----
  function press(choice) {
    if (ff) { return; }
    var b = el[choice]; b.classList.add("pressed");
    setTimeout(function () { b.classList.remove("pressed"); }, 160);
  }
  function step(dt) {
    if (phase === "play") {
      if (A.tick(state, dt)) { handle("timeout"); botT = 0; return; }
      botT += dt;
      if (botT >= BOT_DELAY) {
        botT = 0;
        var right = state.current.verdict === "safe" ? "approve" : "deny";
        var wrong = right === "approve" ? "deny" : "approve";
        var choice = MISTAKES[state.decisions] ? wrong : right;
        press(choice); handle(choice);
      }
    } else if (phase === "over") {
      overT += dt;
      if (overT >= 3.5) { startRun(); }
    }
  }

  function frame(now) {
    var dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
    if (demo) {
      acc += dt;
      while (acc >= FIXED) { step(FIXED); acc -= FIXED; }
    } else if (phase === "play" && !paused && A.tick(state, dt)) {
      handle("timeout");
    }
    renderTimer();
    requestAnimationFrame(frame);
  }

  // ---- input ----
  el.approve.addEventListener("click", function () { if (!demo) { handle("approve"); } });
  el.deny.addEventListener("click", function () { if (!demo) { handle("deny"); } });
  el.startBtn.addEventListener("click", function () { startRun(); });
  el.dailyBtn.addEventListener("click", function () { startRun(true); });
  el.muteBtn.addEventListener("click", toggleMute);
  el.resumeBtn.addEventListener("click", function () { setPaused(false); });
  document.addEventListener("visibilitychange", function () { if (document.hidden) { setPaused(true); } });
  window.addEventListener("blur", function () { setPaused(true); });
  el.againBtn.addEventListener("click", function () { startRun(); });
  el.copyBtn.addEventListener("click", function () {
    var text = A.scoreText(state, dailyDay);
    function done(ok) {
      el.copyStatus.textContent = ok ? "Copied: " + text : "Could not copy. Select and copy: " + text;
      el.copyBtn.textContent = ok ? "\u2714 Copied!" : "Copy failed";
      setTimeout(function () { el.copyBtn.textContent = "\u274D Copy my score"; }, 1800);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
    } else { done(legacyCopy(text)); }
  });
  function legacyCopy(text) {
    var ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }

  document.addEventListener("keydown", function (e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || demo) { return; }
    var k = e.key;
    if (k === "m" || k === "M") { e.preventDefault(); toggleMute(); return; }
    if (phase === "play" && paused) {
      if (k === "p" || k === "P" || k === " ") { e.preventDefault(); setPaused(false); }
    } else if (phase === "play") {
      if (k === "p" || k === "P") { e.preventDefault(); setPaused(true); return; }
      if (k === "y" || k === "Y" || k === "ArrowRight") { e.preventDefault(); press("approve"); handle("approve"); }
      else if (k === "n" || k === "N" || k === "ArrowLeft") { e.preventDefault(); press("deny"); handle("deny"); }
    } else if (phase === "start" && (k === "d" || k === "D")) {
      e.preventDefault(); startRun(true);
    } else if (phase === "start" && k === "Enter" && document.activeElement !== el.startBtn) {
      e.preventDefault(); startRun();
    }
  });

  // ---- boot ----
  renderMute(); renderStats();
  el.bestScore.textContent = getBest();
  if (demo) {
    document.body.classList.add("static-off");
    el.term.setAttribute("data-demo", "1");
    startRun();
    if (tParam !== null && isFinite(parseFloat(tParam))) {
      ff = true;
      var n = Math.round(parseFloat(tParam) / FIXED);
      for (var i = 0; i < n; i++) { step(FIXED); }
      ff = false;
      rebuildLog(); setPhaseUI();
      if (phase === "play") { renderHud(); renderRequest(); renderTimer(); }
      el.term.classList.add("static"); // frozen frame for screenshots
      el.cursorOff = true;
    } else {
      lastNow = performance.now(); requestAnimationFrame(frame);
    }
  } else {
    state = A.newState(freshSeed(), REQS);
    renderHud(); renderRequest(); renderTimer(); setPhaseUI();
    el.startBtn.focus();
    lastNow = performance.now(); requestAnimationFrame(frame);
  }
})();
