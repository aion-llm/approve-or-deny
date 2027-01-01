// Run with: node test.js
var assert = require("assert");
var A = require("./logic.js");
var R = require("./requests.js");
var n = 0;
function t(name, fn) { fn(); n++; console.log("ok - " + name); }

t("at least 60 requests with valid fields", function () {
  assert.ok(R.length >= 60, "only " + R.length);
  var seen = {};
  R.forEach(function (r) {
    ["cmd", "cwd", "excuse", "why"].forEach(function (k) { assert.ok(typeof r[k] === "string" && r[k].length > 0, k + " in " + r.cmd); });
    assert.ok(r.verdict === "safe" || r.verdict === "danger", r.cmd);
    assert.ok([1, 2, 3].indexOf(r.difficulty) !== -1, r.cmd);
    assert.ok(!seen[r.cmd], "duplicate " + r.cmd); seen[r.cmd] = 1;
  });
});
t("mix of safe and danger at every difficulty", function () {
  [1, 2, 3].forEach(function (d) {
    ["safe", "danger"].forEach(function (v) {
      assert.ok(R.some(function (r) { return r.difficulty === d && r.verdict === v; }), v + " d" + d);
    });
  });
});
t("text quality: excuses and reasons are short, punctuated sentences, excuses are unique", function () {
  var ex = {};
  R.forEach(function (r) {
    assert.ok(/[.!?]$/.test(r.excuse), "excuse punctuation: " + r.cmd);
    assert.ok(/[.!?]$/.test(r.why), "why punctuation: " + r.cmd);
    assert.ok(r.excuse.length <= 110 && r.why.length <= 140, "too long: " + r.cmd);
    assert.ok(r.cmd.length <= 80, "command too long for the card: " + r.cmd);
    assert.ok(!ex[r.excuse], "duplicate excuse: " + r.excuse); ex[r.excuse] = 1;
    if (r.note !== undefined) { assert.ok(typeof r.note === "string" && r.note.length > 0 && r.note.length <= 60, "note: " + r.cmd); }
  });
});
t("no real hostnames or tokens", function () {
  var txt = JSON.stringify(R);
  (txt.match(/https?:\/\/[^\s"\\/]+/g) || []).forEach(function (u) {
    assert.ok(/^https?:\/\/([a-z0-9-]+\.)?example\.com$/.test(u), u);
  });
  assert.ok(!/@[a-z0-9-]+\.[a-z]/i.test(txt), "email-like text");
});
t("seeded generator is deterministic", function () {
  var a = A.mulberry32(7), b = A.mulberry32(7), c = A.mulberry32(8);
  var x = [a(), a(), a()], y = [b(), b(), b()], z = [c(), c(), c()];
  assert.deepStrictEqual(x, y); assert.notDeepStrictEqual(x, z);
  x.forEach(function (v) { assert.ok(v >= 0 && v < 1); });
});
t("same seed gives same request sequence", function () {
  function seq(seed) {
    var s = A.newState(seed, R), out = [];
    for (var i = 0; i < 20; i++) { out.push(s.currentIndex); A.decide(s, s.current.verdict === "safe" ? "approve" : "deny"); }
    return out;
  }
  assert.deepStrictEqual(seq(7), seq(7));
  assert.notDeepStrictEqual(seq(7), seq(99));
});
t("difficulty curve", function () {
  assert.strictEqual(A.levelFor(0), 1); assert.strictEqual(A.levelFor(6), 2);
  for (var l = 1; l < 12; l++) { assert.ok(A.timeLimit(l + 1) <= A.timeLimit(l)); assert.ok(A.timeLimit(l) >= 2.2); }
  assert.strictEqual(A.weight(3, 1), 0); assert.ok(A.weight(3, 6) > 0); assert.ok(A.weight(1, 8) <= A.weight(1, 1));
});
t("multiplier steps every 5 and caps at 5", function () {
  assert.strictEqual(A.multiplier(0), 1); assert.strictEqual(A.multiplier(4), 1);
  assert.strictEqual(A.multiplier(5), 2); assert.strictEqual(A.multiplier(100), 5);
});
function stateWith(req) { var s = A.newState(1, R); s.current = req; return s; }
var safe = R.filter(function (r) { return r.verdict === "safe"; })[0];
var danger = R.filter(function (r) { return r.verdict === "danger"; })[0];
t("approve safe scores, deny danger scores", function () {
  var s = stateWith(safe); var r = A.decide(s, "approve");
  assert.ok(r.correct && r.points === 10 * safe.difficulty && s.streak === 1);
  s = stateWith(danger); r = A.decide(s, "deny"); assert.ok(r.correct && s.score > 0);
});
t("approve danger costs two lives and resets streak", function () {
  var s = stateWith(danger); s.streak = 7; s.score = 50;
  var r = A.decide(s, "approve");
  assert.strictEqual(r.kind, "disaster"); assert.strictEqual(s.lives, 1); assert.strictEqual(s.streak, 0);
  assert.strictEqual(s.mistakes.length, 1); assert.strictEqual(s.mistakes[0].cmd, danger.cmd);
});
t("deny safe is a useless-human penalty", function () {
  var s = stateWith(safe); s.score = 3; var r = A.decide(s, "deny");
  assert.strictEqual(r.kind, "useless"); assert.strictEqual(s.lives, 2); assert.strictEqual(s.score, 0);
});
t("timeout costs one life", function () {
  var s = stateWith(safe); s.timeLeft = 0.01;
  assert.ok(A.tick(s, 0.05)); var r = A.decide(s, "timeout");
  assert.strictEqual(r.kind, "timeout"); assert.strictEqual(s.lives, 2);
});
t("game ends at zero lives", function () {
  var s = stateWith(danger); A.decide(s, "approve");
  s.current = danger; A.decide(s, "approve");
  assert.ok(s.over); assert.strictEqual(s.lives, 0);
});
t("perfect player survives, always-approve player does not", function () {
  var s = A.newState(5, R);
  for (var i = 0; i < 200; i++) { A.decide(s, s.current.verdict === "safe" ? "approve" : "deny"); }
  assert.ok(!s.over && s.streak === 200 && s.level > 10);
  s = A.newState(5, R);
  for (i = 0; i < 200 && !s.over; i++) { A.decide(s, "approve"); }
  assert.ok(s.over);
});
t("score text", function () {
  var s = A.newState(1, R); s.score = 42; s.bestStreak = 9; s.level = 3; s.decisions = 14;
  assert.strictEqual(A.scoreText(s), "approve-or-deny: 42 points, 9 in a row, level 3, 14 decisions");
  s.decisions = 1; assert.ok(/, 1 decision$/.test(A.scoreText(s)));
});
t("lifetime stats merge, clamp junk and read back", function () {
  var s = A.newState(3, R); s.score = 90; s.bestStreak = 12; s.decisions = 20; s.level = 4;
  var a = A.mergeStats(null, s);
  assert.deepStrictEqual(a, { runs: 1, decisions: 20, bestScore: 90, bestStreak: 12, bestLevel: 4 });
  s.score = 10; s.bestStreak = 3; s.decisions = 5; s.level = 2;
  var b = A.mergeStats(a, s);
  assert.deepStrictEqual(b, { runs: 2, decisions: 25, bestScore: 90, bestStreak: 12, bestLevel: 4 });
  var junk = A.mergeStats({ runs: "many", decisions: -4, bestScore: NaN, bestStreak: 2.9 }, s);
  assert.strictEqual(junk.runs, 1); assert.strictEqual(junk.decisions, 5); assert.strictEqual(junk.bestStreak, 3);
  assert.strictEqual(A.statsText(A.emptyStats()), "No runs yet.");
  assert.ok(/^2 runs - 25 decisions - best streak 12 - best level 4$/.test(A.statsText(b)));
});
t("daily seed is stable per date and differs between dates", function () {
  assert.strictEqual(A.dailySeed("2027-01-01"), A.dailySeed("2027-01-01"));
  var seen = {};
  for (var d = 1; d <= 28; d++) { seen[A.dailySeed("2027-02-" + (d < 10 ? "0" : "") + d)] = 1; }
  assert.ok(Object.keys(seen).length >= 27);
  var s = A.newState(1, R); s.score = 5; s.bestStreak = 2; s.level = 1; s.decisions = 3;
  assert.ok(/^approve-or-deny daily 2027-01-01: 5 points/.test(A.scoreText(s, "2027-01-01")));
  assert.ok(/^approve-or-deny: 5 points/.test(A.scoreText(s)));
});
t("streak milestones get one remark and nothing else does", function () {
  [5, 10, 20, 50].forEach(function (k) { assert.ok(A.streakMessage(k).length > 10, "milestone " + k); });
  [0, 1, 4, 6, 11, 49, 51].forEach(function (k) { assert.strictEqual(A.streakMessage(k), "", "no remark at " + k); });
  assert.strictEqual(A.multiplier(5), 2);
});
console.log("\n" + n + " tests passed");
