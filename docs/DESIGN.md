# Design

Agreed with the user on 2026-12-23; Classic mode, larger levels and themes on 2026-12-25. Items marked *(default)* were not discussed and fill a gap;
everything else is a user decision.

## Purpose

Mobile games are full of trash. This is a mahjong the user can always come back to:
no ads, accounts, tracking, notifications, streaks or timers. It is made for one person,
may be publicly accessible, and must never sleep, expire or need a connection once installed.

## Words

| Word | Meaning |
|---|---|
| Stone | One mahjong tile |
| Board | The play area with the stacked stones |
| Shelf mode | The game with the holder |
| Classic mode | The game without a holder: pairs are removed straight from the board |
| Holder | Shelf only: the 4 slots at the top of the screen |
| Free | Nothing on top, and the left or the right side is open |
| Upside-down stone | A stone on the board showing its back |
| Flipped stone | The one upside-down stone currently turned face up |
| Selected stone | Classic only: the one stone waiting for its partner. A flipped stone is also the selected stone |
| Peek | Holding and dragging a stone aside to see what is under it |
| Deal | A layout plus the faces and upside-down stones on it |
| Stone set | Riichi (34 faces, 136 stones) or Traditional (42 faces, 144 stones) |
| Back | The pattern on an upside-down stone |

## Rules

Only free stones react. A blocked stone does nothing at all when tapped or dragged.
There is no undo, hint or shuffle.

**Matching**, in both modes:

- Riichi: only identical faces match.
- Traditional: any flower matches any flower, and any season matches any season. All other faces match only themselves.
- A set has each flower and each season once, and every other face four times. No stone may appear more often than that.
- Whether flowers and seasons appear is left to chance. Only the 144-stone levels always contain them all.

A running game cannot be restarted. It ends by winning, by losing, or with "Back to main menu" in the menu, which discards it at once.
Even without that button nothing can trap the player: in Shelf at least one stone is always free to tap while stones remain, and Classic ends when no free pair is left.

Every deal has a winning path in its own mode. With hidden stones the player can still lose by not knowing them; that is accepted.

### Shelf mode

| Action | Result |
|---|---|
| Tap a free face-up stone, partner in the holder | The pair is removed |
| Tap a free face-up stone, partner is the flipped stone, at least 2 open slots | Both are removed, with no second tap on the flipped stone |
| Tap a free face-up stone, no partner in either place, or its partner is the flipped stone but only 1 slot is open | It goes to the holder; any flipped stone turns back |
| Tap a free upside-down stone, partner in the holder | It flips and the pair is removed automatically |
| Tap a free upside-down stone that was seen before, partner is the flipped stone, at least 2 open slots | It flips and both are removed |
| Tap any other free upside-down stone | It becomes the flipped stone; a previous one turns back |
| Tap the flipped stone, partner is the upside-down stone that turned back when it was flipped, at least 2 open slots | The partner flips and both are removed |
| Tap the flipped stone otherwise | It goes to the holder |
| Tap outside the stones | The flipped stone turns back |
| Tap a blocked stone | Nothing; the flipped stone stays open |
| Drag a free stone | Peek. On release it always glides back |

- At most one stone is flipped at any time.
- An upside-down stone counts as seen once it has been flipped. Peeking does not count.
- Two matching upside-down stones A and B take 2 taps if the second one was seen before (A, B), otherwise 3 in any order (A, B, B or A, B, A).
  Taking one into the holder first stays possible.
- Two stones that both come from the board need 2 open slots. With 3 stones in the holder they do not pair by themselves.
- A peek is not a turn: it changes nothing and does not turn back the flipped stone.
  An upside-down stone keeps its face hidden while dragged, and an upside-down stone underneath shows only its back.
- Stones in the holder cannot be taken back. *(default)* Tapping the holder counts as tapping outside the stones.
- **Win:** board and holder are empty.
- **Loss:** 4 stones in the holder and no pair among them. A 4th stone that completes a pair is safe.

### Classic mode

At most one stone is selected at a time.

| Tap | Result |
|---|---|
| Free face-up stone, matches the selected stone (also a flipped one) | Both are removed |
| Free face-up stone, no match | It becomes the selected stone; the previous one is deselected or turns back |
| Free upside-down stone, matches a selected face-up stone | It flips and both are removed |
| Free upside-down stone that was seen before, matches the flipped stone | It flips and both are removed |
| Any other free upside-down stone | It flips and becomes the selected stone; the previous one is deselected or turns back |
| The flipped stone again, partner is the upside-down stone that turned back when it was flipped | The partner flips and both are removed |
| The flipped stone again otherwise | It turns back |
| The selected face-up stone again | It is deselected |
| Outside the stones | The selected stone is deselected or turns back |
| A blocked stone | Nothing; the selection stays |
| Drag a free stone | Peek, as in Shelf mode. It does not change the selection |

- "Seen" means the same as in Shelf mode.
- **Win:** the board is empty.
- **Loss:** stones remain, but no two free stones match. It ends at once, after the last pair's animation, with the existing fall and result panel.
  Hidden faces count: while a free pair exists, the game goes on even if the player cannot see it.

## Levels

They apply to both modes. In Shelf mode the holder always has 4 slots.

| Level | Board (wide x tall) | Stones, Traditional | Stones, Riichi | Layers | Upside down | Bot win rate |
|---|---|---|---|---|---|---|
| Easy | 5x7 | 80 | 80 | 2-3 | 8 | at least 90% |
| Medium | 5x7 | 100 | 100 | 3-4 | 20 | 50-80% |
| Hard | 5x7 | 120 | 120 | 4-5 | 48 | below 40% |
| Extreme | 5x7 | 144 | 136 | 5-6 | 48 | below 5% |
| Large | 6x8 | 144 | 136 | 4-5 *(default)* | 48 | below 5% |
| Huge | 7x9 | 144 | 136 | 4-5 *(default)* | 48 | below 5% |

- Large and Huge are bigger versions of Extreme.
- Boards are centred horizontally and vertically in the free area. Large and Huge have smaller stones so that the whole board fits,
  and in Shelf mode the holder's stones shrink with them.
- Every new game has a newly generated layout.

**Shelf** Extreme, Large and Huge are also dealt differently:

- The four stones of one face are never all visible at the start. The same goes for the four flowers and the four seasons. *(default)*
- The partner of a stone that is free at the start is usually blocked. Pairs that are open at the start are allowed.
- The winning path fills 3 of the 4 holder slots.

**Classic** never uses this: such a winning path needs the holder. There only the win rate decides.

**Bot win rate** decides whether a deal is hard enough. Both bots see all faces.
The Shelf bot takes any available pair, and otherwise moves a random free stone to the holder.
The Classic bot removes a random free matching pair until none is left. Deal candidates and keep one inside the range.
*(default)* After a capped number of candidates, use the closest one, which must still be solvable.

A switch on the start screen turns upside-down stones off for new games. It is on at first and is remembered.

## Screen and controls

- Portrait and one-handed. In Shelf mode the holder is at the top, the board below it.
  In Classic the board also uses the space of the holder. A strip at the top stays free only when a stone would otherwise reach the menu button.
- The whole board always fits. The view never moves or zooms.
- Desktop shows the same table centred and larger. There is no separate landscape design.
- Touch and mouse behave the same. *(default)* A press becomes a peek once it moves about 8 px; otherwise it is a tap.
- During play only the board, the holder and one small menu button are visible.
- The menu is one overlay with three pages. It opens on the statistics; two buttons there lead to "Theme" and to "Licences and credits".
  One page shows at a time, and pages change with a swipe animation *(default: 300 ms)*. The two inner pages have a button "Back".
  *(default)* "Theme" is offered only during a game, as the start screen already shows it.
  During a game its first page also has a red button "Back to main menu". It leads to the start screen without asking for confirmation.
- The phone's "back" (swipe or button) opens the menu, on the start screen and in a game. With the menu open, it closes it. It does not leave the app.
- All overlays are centred on the screen: the start screen's card, the menu on every page, and the result panel.
- The statistics cover only the currently selected mode, named above the table: its six levels with their played and won games.

| Moment | Shown |
|---|---|
| Opening the app with a running game | That game, exactly as it was left |
| Opening the app without one | The start screen |
| Win | A simple panel with "New game" |
| Loss | All stones fall off the screen, then a simple panel with "Try again" (same deal) and "New game" |

## Start screen

From top to bottom:

1. Title.
2. Six level buttons in two columns and three rows: Easy, Medium, Hard, Extreme, Large, Huge.
3. A switch whose text changes between "Shelf mode" and "Classic mode".
4. The switch "Upside-down stones".
5. The theme controls, always shown.
6. After a slight gap: a switch whose text changes between "Traditional" and "Riichi", with 3 different random faces of the chosen set to its right, at its right end.
   Its stones are bigger than the backs. The Traditional faces always include a flower or a season.
   New faces appear every time the start screen opens and every time this switch is used. The blank white dragon is never shown.
   The set belongs to a game, so a running game keeps its stones.

- While Shelf mode is chosen, the four empty slots of the holder show at the top of the screen, drawn exactly as in a game, at the place and size they have on a 5 x 7 board. The card lies over them where they meet. They are only a sign and cannot be tapped.
- Switches are aligned left. The switch itself never moves when its text changes.
- The mode and stone set switches look the same in both states, as neither is "off": their track keeps the off colour, and only the knob moves.
- Nothing scrolls, at phone size and on desktop.

**The theme controls** are the same here and on the menu's "Theme" page. A change shows at once on the background or on the table:

1. The switch "Selection highlight", on by default (see "Classic: selection and pairs").
2. The switch "Backface padding".
3. The seven backs as small stones without any text. Tapping one selects it; the chosen one is outlined.
   Each is centred together with its visible side, so the space around it is even. Each has an accessible name for screen readers. *(default)*

- Nothing in it is greyed out, hidden or moved when upside-down stones are off.

**Background of the start screen:**

- About 20 stones at random positions, at most 3 layers high, looking as they do on the board.
- Straight, not rotated; still; not tappable; never cut off by the screen edge.
- Random over the whole board area of the chosen mode, also behind the controls, which lie on top on solid surfaces (Shelf: below the holder; Classic: the whole height). The stones have a slight Gaussian blur; the controls stay sharp.
- It uses the chosen back, padding and stone set. A change in the theme updates the stones in place, without scattering them again.
- With upside-down stones on, about a third show their back. With them off, all show faces. The mode only changes the area they lie in.
- A new random scatter appears **every time** the start screen opens and every time the mode is switched.

## Look and feel

- Calm and traditional: ivory stones on a muted dark green table. The player chooses the stone set, the back, its padding and the selection highlight, nothing else.
- Layers are readable through a slight offset, a visible stone edge with a darker bottom outline, and a soft static shadow.
  A stone only casts its shadow on the layer directly below it, and the bottom layer on the table. Never further down, nor on stones of the same height.
  Stacked stones lie flush, so a stone casts no shadow on the sides of those under it, nor on those of other stones with something on them.
  Only where a neighbouring pile sticks out at the right end of a bottom side, or at the lower end of a right side, its top stone shades that corner, evenly from the top layer of the shaded pile to the lowest.
  Instead, sides darken downwards in one gradient from layer to layer, and all sides in one layer look the same. In the top layer of the deal they have one even colour, apart from the shades below.
  Where a stone stands on the table or on a face, its soft shadow also climbs a bit up its own right and bottom side: darkest at the ground, and less far than on the ground, as we see the side from an angle. Not where the side goes on in that of a stone below.
  The short bottom side is a little darker than the long right side, as if light came from one direction.
  The soft shadow has the outline of the whole stone, face and side together, a little larger, and is equally dark all round.
  A side is shaded at the corners where it meets other stones of its layer, like ambient occlusion: narrow, starting softly and getting darker into the corner. It runs on over the sides below in a pile:
  - Next to a stone that lies level with it: a short shade along the slant of the side, from inside the rounded corner on, and 2 to 3px on the side of that next stone.
  - Where a stone sticks out at its left or upper end, two sides meet in an inner corner: both are darker there, the bottom side a bit more. Where a third stone lies level in that corner, all three get another shade on top, like that next to a level stone.
  - Where two stones only meet diagonally: both sides have a shade from the lower right corner of the upper left stone on, a fifth of a stone wide and less dark than the others, not along the edge of the other stone. Next to a higher pile, its shadow goes on over all layers instead. On the other diagonal, the sides of both stones have a dark one at the corner, a tenth of a stone wide. Not where stones all round hide the corner.
  - The gaps between rounded corners are dark, also where a stone starts in the middle of a side. The shade fades out from there over the side.
  The bottom outline is a darker tone of the side's own colour.
  Where a stone stands on the table or on a face, that line is the last pixel of its side, on the long and the short side alike. Nothing of the stone is drawn beyond its edge.
- The dotted lines of the holder mark where the base of a stone lies, not its face: one stone edge further right and down.
- With backface padding, the back cover has the same padding on all sides and the same corner radius as the stone.
  Without it, the back fills the whole stone, also while it turns over.
- Blocked stones are not dimmed.
- Shelf mode has exactly five animations during play, 0.3 s each unless noted: glide to the holder, two matching stones clank together,
  pair bounces apart and fades out, stone flips, peeked stone glides back. They run at the same speed in every browser.
  A pair plays them in order: upside-down stones flip where they lie, each stone from the board glides to a place
  one layer above an open slot (up and left, as on the board) and waits there for the other. A stone already in the holder rises by one layer
  during that glide. The shadows move on to the stones below without a jump. Both rest there for 0.05 s,
  the two speed up towards each other until they touch side by side, never on top of each other
  (always at the same speed, so the time follows from the distance: 0.3 s from the first to the last slot, less for nearer slots),
  then bounce apart to a small gap while they fade out. Their shadows stay during the whole flight and fade out with them (in every mode). Meanwhile the holder closes its gaps.
  A glide to the holder eases in and out. A longer way takes longer, but less than in proportion:
  0.12 s times the square root of the way in stone widths.
  A flip turns the stone over in 3D, around the upright axis through its centre (middle of its width and thickness).
  Its side shows while it turns (0.2 stone widths). It takes 0.2 s and settles with a gentle ease-out.
  The others settle with a soft ease-out; only the way to the clank speeds up, and a released stone keeps a lowest speed (see below). The bounce has a gentler ease-out, the fade eases in (in every mode).
  A grabbed stone counts as lifted off the board: it no longer shades the corners of its old neighbours. Under the finger it looks as before.
  Released, it glides straight back into its place. It has the same soft ease-out over 0.3 s as the others, but never gets slower than 2 stone widths per second, so it arrives earlier and still visibly moving. Its face glides above all other stones, but its side in the stone's own layer, so the side always lies under the faces of its neighbours. The shades and cut shadows between it and its neighbours are drawn at once and show as it lands, not later: drawing them starts earlier by the time it took at the last grab, at most 0.1 s. The animations never block the next tap.
- A press of less than 150 ms that moves at most half a stone width is still a tap: the drag only begins past either limit.
- In Shelf mode, a tap that moves stones to the holder is ignored within 150 ms of the previous such tap. All other taps, such as flipping
  a stone or turning it back, always count at once.
- A lost game falls apart: the stones, also those in the holder, drop off the bottom of the screen with a clear ease-in.
  A stone falls only once it is free. The number of falling stones grows exponentially; each one falls equally fast, in its own layer.
- A new game, also a "Try again", builds itself up as the reverse of that: the stones fly in from off the screen, each from a random direction,
  with a clear ease-out. Most come at the start and the last ones one by one. A stone comes only after every stone that has to be there before it: played backwards, only free stones leave.
  It flies in its own layer.
  Opening the app with a running game shows it at once, without this animation.
- Nothing on the table can be tapped or dragged during the start and the end animation.
  Flying and falling stones keep their z level, and their wide soft shadow stays on them unchanged.
  They have no dark outline: it fades out as a stone starts to fall and fades in as it lands, never at once.
- No particles, screen shake, sound or vibration.
- English only, with very little text.

### Classic: selection and pairs

**Selected stone:** it lifts by half a layer, so that a strip half a layer wide shows of the stone under it, and gets a 3px warm outline around its face, inside its edge; its side has the same colour, dimmed. It is drawn over the side edges of the stones one layer up, but not over the stones right of and below it in its own layer. Its shadow, soft and round like the stone, falls on its neighbours and, darkest, on the stone under it. The narrow part of that shadow is two thirds as dark as that of a lying stone. The shades of its neighbours stay on it, also two thirds as dark: the shadow of stones one layer up, the shades at the corners of its side (they stay down where they are at rest, up to the height of its neighbours' faces, and do not rise with the stone), and a soft shade on its side along the line where the stones of its own layer meet it. Once it is matched, the pair is drawn over the neighbours too. An upside-down stone lifts first, then flips.
It comes down again when it is deselected or has turned back. In Shelf mode a flipped stone is neither lifted nor outlined.
With the switch "Selection highlight" off, it only lifts: no outline, no coloured side.

**Removing a pair:**

1. Upside-down stones that still need to flip lift and flip where they lie.
2. Both stones rise to one layer above the highest layer now on the board. They start and arrive together, also from different layers. 0.2 s.
   **Rule: rising is only straight up**, with no movement towards the partner. As everywhere on the board, one layer up is drawn as a small shift up and left.
3. Only if they are too close for a visible clank, they move slightly apart. *(default: until the facing edges are 0.4 stone widths apart)*
4. They speed up towards each other until they clank at the midpoint between them: hardest at the start, but never coasting.
   Every pair starts with the same acceleration, near or far, so a far pair is never slower than a near one at the same moment and clanks faster.
   *(default: 0.15 s times the square root of the way in stone widths)*
5. They bounce off as from a mirror: the movement towards each other reverses, the movement along the touching edges continues.
   The bounce is 1x as far as in Shelf mode for the slowest clank, up to 2x for the fastest the board allows. The fade is as in Shelf mode.

**Which edges touch** is calculated for each pair:

- Take the sideways distance in stone widths and the vertical distance in stone heights.
- Sideways is larger or equal: the long edges touch, the stones are side by side at exactly the same height.
- Vertical is larger: the short edges touch, the stones are exactly above each other.

They never clank on top of each other. The animations never block the next tap.

### Stone sets

A new game uses the set chosen on the start screen: Traditional (at first) or Riichi.
A running game and its "Try again" keep their set.

- **Riichi stones:** the faces of FluffyStuff/riichi-mahjong-tiles.
- **Traditional stones:** the faces of lietxia/mahjong_graphic. Styles are never mixed.
- The white dragon is a blank stone in both. *(default)*

### Backs

Seven, in this order: plain light blue (the default), jade, bamboo, blue, red, ink, riichi.
Backface padding is a switch, on by default. It works for all seven.

## Remembered on the device

- The running game, saved after every move, with the selected stone in Classic.
- Mode, stone set, back, backface padding, selection highlight, and whether new games have upside-down stones.
- Games played and won, per mode and level, not split by stone set. *(default)* Every finished game counts, including a "Try again". A game left with "Back to main menu" does not count.

| | New players | Existing players |
|---|---|---|
| Mode | Classic | Shelf |
| Stone set | Traditional | Traditional |
| Back, padding | Plain light blue, on | Plain light blue, on |
| Selection highlight | On | On |

- An existing player is someone with any saved data of this game (`mahjong.game`, `mahjong.stats` or `mahjong.upsideDown`) and no saved mode.
- This is decided once, at the first start, and saved immediately. Otherwise a new player who finishes a game would look like an existing one at the next start.
- The mode and the stone set belong to the game: a running game and its "Try again" keep theirs. Back, padding and selection highlight are only looks.
- A game saved before there were modes loads as Shelf mode, exactly as it was left, with its old stone count.
- Statistics from before there were modes belong to Shelf mode and keep counting, although the levels are larger now.

## Hosting

GitHub Pages from the public repository `kakaoninja/mahjong-mobile`,
at `https://kakaoninja.github.io/mahjong-mobile/`. Installable from the browser and fully playable offline.

## Not in scope

Undo, hints, shuffle, score, combos, timer, zoom, pan, dark mode, sound, vibration, translations,
accounts, backend, analytics, layout picker, cloths or table colours,
a stone set or back per level, more than one full set of stones, settings other than those of the start screen.
