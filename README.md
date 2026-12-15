# Paradox Shift

A time-travel first-person shooter for **OpenGame Game Jam #1** (Shooter & survival track).

The world runs in real time. **Aiming** down the sight (right mouse or Z) gives a couple of seconds of
**bullet time**: the world slows right down while you slow much less. Its meter refills slowly on its
own and quickly with every kill. Time speed moves on a spring, so going in and out of slow motion is
elastic. One key (Q) **stops** time (the world winds down first) and opens a director's slider: drag
it back to rewind, forward again up to the moment you stopped, look around and aim, then resume, and
time snaps back up from a beat of slow motion. Rewinds are unlimited; each level has an allowance of
rewinds that still earn a bonus at the end. A fatal hit plays out in slow motion before the director
opens. Clearing a level waits for you: finish, or stop time and rewind for a higher score. Every stop
leaves a **ghost**, a see-through copy of you frozen where you stopped. You go for the highest score
through combos, multi-kills, kill variety and speed. The final timeline plays back as a replay that
can be watched with a director camera, recorded to a video file, or shared as a short code.

You and the enemies both have **health**. Yours comes back on its own a moment after you stop
getting hit, and headshots do two and a half times the damage. Ammo never runs out, but magazines
do, so you reload. There are five weapons: pistol, shotgun, sniper rifle, a burst-fire assault
rifle and a boomerang that always comes back.

Fights are built from **stunts**: kick enemies into the air and juggle them with gunfire, shoot the
gun out of a hand, slide-tackle someone off their feet, kick them into a wall, or grind a rail while
you shoot. New players start in **Training**, a hall of dummies that do not shoot back, with a
checklist that teaches every control and mechanic in turn.

## Menus, stars and settings

The game opens on a title screen over the first level. **Play** goes to level select. Picking a level
opens its start screen: its par time, the two score marks, your best score and tips on scoring to
page through (Enter or Start to play). Each level awards up to three stars: one for clearing it, and
two more for beating its two score marks. The stars you hold unlock the next levels. There are
sixteen, with the classic-map nods mixed in among the originals: First Second, Crossfire, Stalls,
Atrium, Cul-de-Sac, Hangar Zero, Sightlines, Long Doors, Express, The Keep, Two Bases, Grind Park,
Last Stand, Rust Yard, Backrooms (needs 34 stars) and Reactor (the finale, needs 36).

The nods use layouts of their own: **Hangar Zero** (a zigzag entry, a toxic channel and a pillared
hall), **Stalls** (a washroom with someone in every stall), **Cul-de-Sac** (two houses facing each
other across a street, a bus in the middle), **Long Doors** (double doors and a long sniper lane),
**Express** (you start on a rail loop above the floor and never need to touch it), **The Keep**
(nine stone rooms with doorways in every wall), **Two Bases** (a mirrored capture-the-flag map with
a centre rail), **Grind Park** (a skate park of chained rails and drones), **Rust Yard** (a central
tower in a ring of rails among containers), **Backrooms** (endless yellow wallpapered rooms under a
low ceiling of flickering fluorescent panels, damp carpet and a yellow haze, with doorways
everywhere and rushers coming through them) and **Reactor** (a core, cooling towers and a catwalk
ring).

**Esc** in a level opens the pause menu: resume, restart, settings, controls, level select or quit
to title. Restart, level select and quit ask for a second press.

**Settings** has five tabs: Mouse (sensitivity, sensitivity while aiming, invert, raw input),
Keyboard (two keys per action; binding a key that another action holds swaps them), Video (field of
view, graphics quality, crosshair style and colour, screen shake), Audio and Game (unlock all
levels). Settings are saved in the browser.

The look is white and minimal (apart from the Backrooms): pale rooms, graphite enemies with a
coloured visor and core for each type, teal for the player's side, and a gun held off to the right
with a crosshair that opens as you move and closes as you aim. The HUD shows score and combo at the
top right, the bullet-time meter at the top, and health, weapon and magazine at the bottom right.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Shift | Sprint |
| Space | Jump; jump onto a glowing rail to grind it, and again to jump off. On a rail, forward and back push you along it the way you look: momentum carries, so pushing against your motion brakes you and then reverses you |
| C | Crouch; press while sprinting to slide. Steer a slide with the movement keys (or hold forward and turn the view); pull back to brake |
| Mouse | Look |
| Left click | Shoot (the assault rifle fires a three-round burst per click), throw the boomerang, or punch when your hand is empty (also while the boomerang is in flight) |
| Right click (hold) / Z | Aim: zoom in (a full scope on the sniper rifle, a red dot on the assault rifle). Each press also gives up to 2 s of bullet time while the meter lasts |
| F / V | Kick |
| G / middle click | Throw your gun (a kill sends it flying back: catch it empty-handed). With the boomerang, the same as left click |
| R | Reload (an empty magazine also reloads when you pull the trigger) |
| E | Swap your gun for one on the floor. Walking over a gun with empty hands picks it up by itself. You cannot swap while the boomerang is out |
| Q | Stop / resume time |
| While stopped: drag the slider, hold A/D (or ← →, or , and .), Home/End | Move through time, from the level start up to where you stopped. Holding a key scrubs smoothly, slow at first and faster the longer you hold (Shift for more) |
| While stopped: Restart button | Start the level again (click twice) |
| While stopped: drag the view | Look around and aim |
| Esc | Pause menu |

Every key can be changed under Settings → Keyboard. There is no separate bullet-time key: aiming
gives it. Saves from earlier builds keep swap on E, and their old bullet-time key becomes a second
aim key.

The layout follows common PC shooter defaults (Space jump, Shift sprint, crouch to slide, F for
melee). Crouch is C rather than Ctrl because a browser game cannot stop Ctrl+W from closing the tab.

## Guns

Ammo never runs out, but magazines do: reload with R, or pull the trigger on an empty one.

| Gun | Magazine | Damage (headshot ×2.5) | Aim zoom |
| --- | --- | --- | --- |
| Pistol | 12 | 48 | 1.4× |
| Shotgun | 6 | 6 pellets × 24 | 1.3× |
| Sniper rifle | 5 | 110 | 5×, full scope |
| Assault rifle | 30, three-round bursts | 30 a round | 2.2×, red dot |
| Boomerang | — | kills whatever it passes through | — |

The **boomerang** flies about 12 m, slowing, then turns for home. A wall turns it round early, and
on the way back it passes through walls, so it always reaches your hand. It kills everyone it passes
through, out and back (BOOMERANG). While it flies your hand is free to punch.

Enemies with guns drop them when they die, with half a magazine; shooting the gun out of a hand
drops it too. Each level starts you with a gun or puts some on the floor near the start, and the
assault rifle and boomerang lie in Training and in most levels.

## Health

You have 100 health. Enemy rounds and swings take some of it (a pistol round 25, a shotgun pellet
12, a sniper round 70, a rusher's swing 45), and it comes back on its own after 2.5 s without a hit.
The edge of the view reddens as it runs low, and a red arc round the crosshair shows where a hit
came from. Melee enemies cannot reach you on a rail or a table.

Enemies have health too (gunner 100, shotgunner 120, rusher 80, sniper 90, drone 70), shown as a
bar over the head once hurt, with the damage of each hit floating up. A headshot does 2.5 times a
body shot's damage, so a pistol or sniper headshot drops any of them at once. Punches, wall slams,
thrown guns, the boomerang, crossfire, juggle kills and kicked-down drones still kill outright.

## Bullet time and drones

Bullet time slows the world to 0.14× and you to 0.45×, so you move about three times as fast as
everything else. Each press of aim gives up to two real seconds of it (it ends when you let go), so
a full meter holds about three scoped moments; it refills from empty in about 17 seconds of play,
and each kill adds a fifth of it. The meter lives in the simulation, so replays show bullet time as
slow motion.

Drones fly at head height and above over low cover, and shoot from the air. Their eye is their
head: a shot there does headshot damage. Shooting one down is an AIRSHOT. Jump and kick one out of
the air and it CRASHES when it hits the floor (or slams into a wall).

An enemy kicked into the air takes no damage from body shots: each one bumps it higher (a juggle
hit), and the third is a JUGGLE kill. A headshot in the air is an AIRSHOT.

## Throwing

A thrown gun that kills flies back toward you in an arc. If your hands are empty when it reaches
you, you catch it (CATCH). On the way back it can hit someone else (RICOCHET), and then return
again, up to three times. A gun nobody catches lands on the floor.

## Music

The score is generated in the browser, with no audio files: soft pads over four chords in D
dorian, a sparse plucked pattern with an echo, and a quiet pulse in play. Bullet time halves its
tempo and darkens it, stopped time leaves only the pads, and it has its own volume slider under
Settings → Audio.

## Scoring

- Kills chain into a combo while they land within 2.5 s of game time of each other, up to x5. The
  combo and the time left on it show under the score.
- Kills within 1.25 s of each other are a DOUBLE, TRIPLE, QUAD or MULTI KILL: +150, +300, +500 or
  +800, called out in the middle of the view, and each pushes the combo up two steps instead of one.
- Three different kill types in a row score STYLE x1.5. The first kill of each type scores +250.
- Kill types: shot, headshot, punch, thrown weapon, ricochet, boomerang, crossfire (an enemy's bullet
  kills another enemy), wall slam (kicked into a wall), airshot (headshot on an enemy in the air, or
  shooting down a drone), juggle (third hit in the air) and crash (a drone kicked out of the sky).
- How you were moving also counts: a kill while sliding scores x1.25, in midair x1.25, on a rail
  x1.5, and each is a kind of its own for the variety bonus.
- Stunts score without killing and keep a combo from timing out: launch (kick someone up), tackle
  (slide into them), disarm (shoot the gun out of a hand; they can only punch after that), juggle
  hits, catch (catching your thrown gun) and parry (shooting a bullet out of the air).
- A kick sends an enemy on the ground mostly up rather than away, so you can follow it. Kick it again
  in the air and it goes where you look: up to pop it higher, level to drive it forward (into a wall
  for a slam), down to spike it.
- Kicked enemies fly, then lie on the ground for a moment. An enemy in flight knocks over anyone it
  hits.
- End of level: a time bonus under par, +400 for each rewind of the level's allowance you did not
  use, +1000 for no rewinds, and a variety bonus of +500 for each kill type past three.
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
                  # Training, and weapon, health and multi-kill checks; replays must
                  # re-simulate identically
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

## Hosting on Cloudflare Pages

The jam entry is hosted on OpenGame. The same static build can also be served from Cloudflare
Pages as a live mirror:

- **Automatic:** `.github/workflows/cloudflare-pages.yml` tests, builds and deploys on every
  push. Add two repository secrets, `CLOUDFLARE_API_TOKEN` (a token with the *Cloudflare Pages:
  Edit* permission) and `CLOUDFLARE_ACCOUNT_ID`. Pushes to the default branch go to production
  at `https://paradox-shift.pages.dev`; other branches get their own preview URL. Until the
  secrets exist, the workflow skips the deploy step.
- **By hand:** `npx wrangler login`, then `npm run deploy:cloudflare`.

`cloudflare/_headers` is copied into the Cloudflare build only: hashed assets are cached for a
year and the page is always revalidated. The OpenGame build is unchanged. Leaderboards and
achievements come from the OpenGame SDK, so on the Cloudflare copy the leaderboard panel reads
as unavailable; everything else, saves included, works the same.
