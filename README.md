# Paradox Shift

A time-travel first-person shooter for **OpenGame Game Jam #1** (Shooter & survival track).

Time moves only when you move. One key **stops** time and opens a director's slider: drag it
back to rewind, forward again up to the moment you stopped, look around and aim, then resume.
Resuming from an earlier moment costs one of the level's limited rewind charges. Every stop leaves
a **ghost**, a see-through copy of you frozen where you stopped. You go for the highest score through
combos, kill variety and speed. The final timeline plays back as a replay that can be watched with a
director camera, recorded to a video file, or shared as a short code.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move (time flows as you move) |
| Mouse | Aim |
| Left click | Shoot, or punch when empty-handed |
| Right click / G | Throw your weapon (kills on hit) |
| E | Swap for a weapon on the floor |
| Q / Space | Stop / resume time |
| While stopped: drag slider, A/D, Home/End | Move through time, from the level start up to where you stopped |
| While stopped: drag the view | Look around and aim |
| Esc | Pause menu |

## Scoring

- Kills chain into a combo while they land within 2.5 s of game time of each other, up to x5.
- Three different kill types in a row score STYLE x1.5. The first kill of each type scores +250.
- Kill types: shot, headshot, punch, thrown weapon, crossfire (an enemy's bullet kills another enemy),
  and parry (shooting a bullet out of the air).
- End of level: time bonus under par, +400 per unused rewind charge, +1000 for no rewinds, and a
  variety bonus for four or more kill types.
- Each level has its own OpenGame leaderboard, plus a campaign total.

## How the time travel works

The world is a deterministic fixed-step simulation (`src/sim/`). It uses only IEEE-exact operations
(its own sine and cosine, a seeded PRNG), so the same inputs give bit-identical results in every
browser. Each actor in the world is driven by a recorded pose track: position, view angles and
action bits per tick.

- **Scrubbing** restores a keyframe (kept every 10 ticks) and re-simulates forward to the slider's
  tick, so any moment up to the stop is shown exactly. Resuming earlier truncates the player's track
  there. (The sim also supports echo tracks, a replayed copy of an abandoned timeline, though the
  game does not currently create them.)
- **Ghosts** are stored with the replay and appear in it from the moment each was made.
- **Replays** store only the tracks. `src/sim/codec.js` delta-encodes them, deflates them and
  base64url-encodes them into a code of about 1-3 KB. Watching a code re-simulates the run, so the
  score shown is recomputed rather than trusted.
- **Video**: the replay is drawn into a 1280x720 canvas with a burned-in caption, and recorded with
  `MediaRecorder` together with the game audio.

## Build and run

```bash
npm install
npm run dev       # local dev server
npm run build     # static build in dist/
npm test          # headless check: bot plays every level, replays must re-simulate identically
```

The OpenGame SDK runs a local stand-in under `npx opengame dev`; under a plain Vite server it
resolves without services, and leaderboards show as unavailable.

## Deploy to OpenGame

`opengame.json` declares the leaderboards and achievements. With the CLI signed in
(`npx opengame login`):

```bash
npx opengame check . --json
npx opengame deploy --json
```

Everything in the game (geometry, effects, sound) is generated in code: there are no third-party
art or audio assets.
