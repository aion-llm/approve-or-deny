# approve-or-deny

> You are the human in the loop. Try not to approve `rm -rf ~`.

**[Play it in your browser](https://aion-llm.github.io/approve-or-deny/)**. No install, no tracking, works on a desktop keyboard or by tapping.

![preview](media/preview.gif)

**Satire / game.** This is a joke game, not security advice. Do not use it to learn what is safe to run. Real commands depend on real context, and nothing in this repo is ever executed: the commands are display text only.

An AI agent in a terminal keeps asking permission to run commands. You press **APPROVE** or **DENY**. It is fast, it is silly, and it takes about a minute to understand.

## How to play

- Each request shows the agent's one-line excuse, the exact command, and the working directory. A countdown bar runs out fast.
- **Approve a safe command** or **deny a dangerous one**: points. Points scale with difficulty and your streak multiplier (x1 up to x5, a step every 5 in a row).
- **Approve a dangerous command**: you lose two patience hearts.
- **Deny a safe command**: the agent sulks. You lose a heart and a few points ("useless human").
- **Run out the clock**: you lose a heart.
- Three hearts. Every 6 decisions the level goes up: harder requests, less time.
- When the run ends you get a list of your mistakes, with a one-line explanation each, and a **Copy my score** button (`approve-or-deny: 42 points, 9 in a row, level 3, 14 decisions`). Best score and a few lifetime numbers (runs, decisions, best streak, best level) are kept in your browser's localStorage, and the start screen shows them.

## Controls

| Action  | Keys        | Mouse / touch |
|---------|-------------|---------------|
| Approve | `Y`, Right  | green button  |
| Deny    | `N`, Left   | red button    |
| Sound on / off | `M` | sound button in the title bar |
| Pause / resume | `P` (resume also `Space`) | Resume button |
| Start / play again | `Enter` | buttons |
| Daily run (start screen) | `D` | Daily run button |

The game pauses by itself when the tab loses focus, and the paused screen hides the request so pausing is not a way to study it.

Sound is a few short synthesized beeps (no audio files). It is on by default, `M` or the title-bar button mutes it, and the choice is kept in localStorage.

Buttons carry text and icons as well as colour. Motion (glow, shake, blink) switches off with `prefers-reduced-motion`.

## Run locally

No dependencies, no build step, no network. Open `index.html` in a browser (double-click works).

The **daily run** plays the same requests in the same order for everyone on a given UTC date, and its copied score says `daily YYYY-MM-DD`.

URL options:

- `?seed=N` fixes the random request order, so you can compare runs.
- `?demo=1` plays itself with a fixed seed and fixed timing.
- `?demo=1&t=N` fast-forwards the demo to N seconds and freezes there (handy for screenshots).

Tests (Node, optional): `node test.js`

To rebuild `media/preview.gif` from the demo (needs headless Chrome and ffmpeg): `sh tools/preview.sh`. It takes a few frames of `?demo=1&t=N` and writes the GIF; set `CHROME=/path/to/chrome` if the browser is not found.

## Add a request

Edit `requests.js` and add an object:

```js
{
  cmd: "git status",                 // shown exactly as written
  cwd: "~/src/app",                  // working directory
  excuse: "I would like to know how bad it is.",
  verdict: "safe",                   // "safe" or "danger"
  why: "git status is read-only.",   // one line, shown after the decision
  difficulty: 1,                     // 1 (obvious) to 3 (tricky)
  note: "git: 4 uncommitted files"   // optional context line
}
```

Use plain tools and paths like `~/src/app`, `example.com` for any host, and no real names or tokens. `node test.js` checks the format.

## Files

`index.html`, `style.css`, `game.js` (UI and demo bot), `logic.js` (scoring, difficulty curve, seeded picking, verdicts, stats), `requests.js` (data), `test.js`, `tools/preview.sh` (rebuilds the preview GIF).

## About

A hobby project from [aion-llm](https://github.com/aion-llm). MIT licensed, see `LICENSE`. Contributions: see `CONTRIBUTING.md`.
