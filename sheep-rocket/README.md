# Sheep Rocket

A math game for kids (single digit addition and subtraction). A sheep has built a rickety rocket
and is flying off the farm. Each question shows three gates with answers and a timer bar. Tapping
an answer boosts the rocket through that gate (when time runs out it takes the lane it is in).
Past the gate, slow motion shows the paths: the right one green with a check, the wrong ones red
with fence posts, a mud pit or a herd of cows. Hit one and the rocket goes BONK, explodes, and pops
back together.

- 6 levels that get faster (adding to 10, adding, taking away, mixed, faster, super fast).
  A missed question comes back once at the end of the level.
- After each level, a voxel diorama shows the sheep upgrading the rocket, ending on the moon.
- Finishing level 6 unlocks endless flight (3 hearts, speeds up as you go).
- Unlockable pilots (black sheep, pig, cow, chick, robo sheep, unicorn, golden sheep) and rocket trails.
- Progress saves on the device.

It is one HTML file with no dependencies besides Google Fonts. Open `index.html` in any browser.
Controls: tap an answer button or a lane; arrow keys or 1/2/3 on a keyboard.

## On a Kindle Fire

The Silk browser runs it as is. To install it as an app, wrap `index.html` with a WebView shell
(for example Capacitor, or Amazon's web app packaging) and submit the APK to the Amazon Appstore.
