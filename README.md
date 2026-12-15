# Paradox Shift

A time-travel first-person shooter for **OpenGame Game Jam #1** (Shooter & survival track).

Time moves only when you move. One key **stops** time and opens a director's slider: drag it
back to rewind, forward again up to the moment you stopped, look around and aim, then resume.
Resuming from an earlier moment costs one of the level's limited rewind charges. Every stop leaves
a **ghost**, a see-through copy of you frozen where you stopped. You go for the highest score through
combos, kill variety and speed. The final timeline plays back as a replay that can be watched with a
director camera, recorded to a video file, or shared as a short code.

Fights are built from **stunts**: kick enemies into the air and juggle them with gunfire, shoot the
gun out of a hand, slide-tackle someone off their feet, kick them into a wall, or grind a rail while
you shoot. New players start in **Training**, a hall of dummies that do not shoot back, with a
checklist that teaches every control and mechanic in turn.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move (time flows as you move) |
| Shift | Sprint |
| Space | Jump; jump onto a glowing rail to grind it, and again to jump off |
| C | Crouch; press while sprinting to slide |
| Mouse | Look |
| Left click | Shoot, or punch when empty-handed |
| Right click (hold) | Aim (zoom) |
| F | Kick |
| G / middle click | Throw your weapon (kills on hit) |
| E | Swap for a weapon on the floor |
| Q | Stop / resume time |
| While stopped: drag slider, A/D, Home/End | Move through time, from the level start up to where you stopped |
| While stopped: drag the view | Look around and aim |
| Esc | Pause menu |

The layout follows common PC shooter defaults (Space jump, Shift sprint, crouch to slide, F for
melee). Crouch is C rather than Ctrl because a browser game cannot stop Ctrl+W from closing the tab.

## Scoring

- Kills chain into a combo while they land within 2.5 s of game time of each other, up to x5.
- Three different kill types in a row score STYLE x1.5. The first kill of each type scores +250.
- Kill types: shot, headshot, punch, thrown weapon, crossfire (an enemy's bullet kills another enemy),
  wall slam (kicked into a wall), airshot (headshot on an enemy in the air) and juggle (third hit in
  the air).
- How you were moving also counts: a kill while sliding scores x1.25, in midair x1.25, on a rail
  x1.5, and each is a kind of its own for the variety bonus.
- Stunts score without killing and keep a combo from timing out: launch (kick someone up), tackle
  (slide into them), disarm (shoot the gun out of a hand; they can only punch after that), juggle
  hits and parry (shooting a bullet out of the air).
- Kicked enemies fly, then lie on the ground for a moment. An enemy in flight knocks over anyone it
  hits. Melee enemies cannot reach you on a rail or a table.
- End of level: time bonus under par, +400 per unused rewind charge, +1000 for no rewinds, and a
  variety bonus for four or more kill types.
- Each level has its own OpenGame leaderboard, plus a campaign total.

## How the time travel works

The world is a deterministic fixed-step simulation (`src/sim/`). It uses only IEEE-exact operations
(its own sine and cosine, a seeded PRNG), so the same inputs give bit-identical results in every
browser. Each actor in the world is driven by a recorded pose track: position, height, view angles
and action bits (fire, kick, slide, grind, ...) per tick. Jumping, sliding and rail grinding are
done by the real-time controller in `src/play.js`; the simulation only reads the recorded result, so
replays reproduce them exactly.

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
npm test          # headless checks: a bot plays every level, a script performs every stunt in
                  # Training; replays must re-simulate identically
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
