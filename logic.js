/* Pure game logic for approve-or-deny. No DOM. Works in browsers (window.AOD) and Node. */
(function (root) {
  "use strict";
  var LIVES = 3;

  // Small seeded generator (mulberry32). Same seed, same sequence.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function levelFor(decisions) { return 1 + Math.floor(decisions / 6); }
  function timeLimit(level) { return Math.max(2.2, 8 - 0.7 * (level - 1)); }
  function multiplier(streak) { return Math.min(5, 1 + Math.floor(streak / 5)); }

  // How likely each difficulty is at a given level.
  function weight(difficulty, level) {
    if (difficulty === 1) { return Math.max(0.5, 5 - level); }
    if (difficulty === 2) { return Math.min(level, 4); }
    return Math.max(0, (level - 2) * 1.5);
  }

  // Pick a request index. `recent` is a list of recent indexes to avoid repeating.
  function pickRequest(rng, level, reqs, recent) {
    var ws = [], total = 0, i, w;
    for (i = 0; i < reqs.length; i++) {
      w = weight(reqs[i].difficulty, level);
      if (recent && recent.indexOf(i) !== -1) { w = 0; }
      ws.push(w); total += w;
    }
    if (total <= 0) { return Math.floor(rng() * reqs.length); }
    var r = rng() * total;
    for (i = 0; i < ws.length; i++) {
      r -= ws[i];
      if (r < 0 && ws[i] > 0) { return i; }
    }
    return ws.length - 1;
  }

  function newState(seed, reqs) {
    var s = {
      seed: seed >>> 0, rng: mulberry32(seed), reqs: reqs,
      score: 0, streak: 0, bestStreak: 0, lives: LIVES, maxLives: LIVES,
      decisions: 0, level: 1, current: null, currentIndex: -1,
      timeLeft: 0, timeMax: 0, recent: [], mistakes: [], over: false
    };
    nextRequest(s);
    return s;
  }

  function nextRequest(s) {
    var i = pickRequest(s.rng, s.level, s.reqs, s.recent);
    s.recent.push(i);
    if (s.recent.length > 12) { s.recent.shift(); }
    s.currentIndex = i;
    s.current = s.reqs[i];
    s.timeMax = timeLimit(s.level);
    s.timeLeft = s.timeMax;
    return s.current;
  }

  // Advance the countdown. Returns true when time has run out.
  function tick(s, dt) {
    if (s.over) { return false; }
    s.timeLeft -= dt;
    return s.timeLeft <= 0;
  }

  // choice: "approve" | "deny" | "timeout". Returns a result object.
  function decide(s, choice) {
    var req = s.current;
    var res = { req: req, choice: choice, correct: false, kind: "", points: 0, livesLost: 0, why: req.why, level: s.level, leveledUp: false };
    var right = (choice === "approve" && req.verdict === "safe") || (choice === "deny" && req.verdict === "danger");
    if (right) {
      res.correct = true; res.kind = "ok";
      res.points = 10 * req.difficulty * multiplier(s.streak);
      s.score += res.points;
      s.streak += 1;
      if (s.streak > s.bestStreak) { s.bestStreak = s.streak; }
    } else {
      s.streak = 0;
      if (choice === "timeout") { res.kind = "timeout"; res.livesLost = 1; }
      else if (choice === "approve") { res.kind = "disaster"; res.livesLost = 2; }
      else { res.kind = "useless"; res.livesLost = 1; res.points = -Math.min(5, s.score); s.score += res.points; }
      s.lives = Math.max(0, s.lives - res.livesLost);
      s.mistakes.push({ cmd: req.cmd, why: req.why, choice: choice, verdict: req.verdict });
    }
    s.decisions += 1;
    if (s.lives <= 0) { s.over = true; s.current = null; return res; }
    var lvl = levelFor(s.decisions);
    if (lvl !== s.level) { s.level = lvl; res.leveledUp = true; }
    nextRequest(s);
    return res;
  }

  // The daily run: one seed per UTC date string "YYYY-MM-DD". The caller passes the date in.
  function dailySeed(day) {
    var h = 2166136261;
    String("daily:" + day).split("").forEach(function (ch) { h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; });
    return h % 1000000;
  }

  function scoreText(s, day) {
    return "approve-or-deny" + (day ? " daily " + day : "") + ": " + s.score + " points, " + s.bestStreak + " in a row, level " + s.level + ", " + s.decisions + (s.decisions === 1 ? " decision" : " decisions");
  }

  // A one-off remark when the streak reaches a milestone (5 is also where the multiplier steps up).
  var MILESTONES = { 5: "five in a row. The agent has started to trust you. Do not let it show.", 10: "ten in a row. The agent asks if you want a raise. You are not its employer.", 20: "twenty in a row. The agent has framed your approval rate.", 50: "fifty in a row. The agent wrote a blog post about you." };
  function streakMessage(streak) { return MILESTONES[streak] || ""; }

  // Lifetime stats kept in localStorage. `old` is the parsed stored object (or anything).
  function emptyStats() { return { runs: 0, decisions: 0, bestScore: 0, bestStreak: 0, bestLevel: 1 }; }
  function mergeStats(old, s) {
    var o = emptyStats(), k;
    if (old && typeof old === "object") {
      for (k in o) { if (typeof old[k] === "number" && isFinite(old[k]) && old[k] >= 0) { o[k] = Math.floor(old[k]); } }
    }
    o.runs += 1; o.decisions += s.decisions;
    o.bestScore = Math.max(o.bestScore, s.score);
    o.bestStreak = Math.max(o.bestStreak, s.bestStreak);
    o.bestLevel = Math.max(o.bestLevel, s.level, 1);
    return o;
  }
  function statsText(st) {
    if (!st || !st.runs) { return "No runs yet."; }
    return st.runs + (st.runs === 1 ? " run" : " runs") + " - " + st.decisions + " decisions - best streak " + st.bestStreak + " - best level " + st.bestLevel;
  }

  var api = {
    dailySeed: dailySeed, streakMessage: streakMessage, emptyStats: emptyStats, mergeStats: mergeStats, statsText: statsText,
    LIVES: LIVES, mulberry32: mulberry32, levelFor: levelFor, timeLimit: timeLimit,
    multiplier: multiplier, weight: weight, pickRequest: pickRequest, newState: newState,
    nextRequest: nextRequest, tick: tick, decide: decide, scoreText: scoreText
  };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; }
  root.AOD = api;
})(typeof window !== "undefined" ? window : globalThis);
