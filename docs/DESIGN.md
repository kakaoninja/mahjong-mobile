# Design

Agreed with the user on 2026-12-23. Items marked *(default)* were not discussed and fill a gap;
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
| Holder | The 4 slots at the top of the screen |
| Free | Nothing on top, and the left or the right side is open |
| Upside-down stone | A stone on the board showing its back |
| Flipped stone | The one upside-down stone currently turned face up |
| Peek | Holding and dragging a stone aside to see what is under it |
| Deal | A layout plus the faces and upside-down stones on it |

## Rules

Only identical stones match. There are no flowers or seasons.
Only free stones react. A blocked stone does nothing at all when tapped or dragged.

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
- There is no undo, hint or shuffle.
- A running game cannot be abandoned or restarted. It ends by winning or losing.
  This cannot trap the player: while stones remain, at least one is always free to tap.

Every deal has a winning path. With hidden stones the player can still lose by not knowing them; that is accepted.

## Levels

The holder always has 4 slots.

| Level | Stones | Layers | Upside down | Bot win rate |
|---|---|---|---|---|
| Easy | 48 | 2-3 | about 10% | at least 90% |
| Medium | 72 | 3-4 | about 20% | 50-80% |
| Hard | 100 | 4-5 | about 40% | below 40% |
| Extreme | 120 | 5-6 | 40 stones, as many as Hard | below 5% |

Extreme is also dealt differently:

- The four stones of one face are never all visible at the start.
- The partner of a stone that is free at the start is usually blocked. Pairs that are open at the start are allowed.
- The winning path fills 3 of the 4 holder slots.

**Bot win rate** decides whether a deal is hard enough. The bot sees all faces, takes any available pair,
and otherwise moves a random free stone to the holder. Deal candidates and keep one inside the range.
*(default)* After a capped number of candidates, use the closest one, which must still be solvable.

A toggle below the level choice turns upside-down stones off for new games. It is on at first and is remembered.

Every new game has a newly generated layout, at most 5 stones wide and 7 tall.

## Screen and controls

- Portrait and one-handed. The holder is at the top, the board below it.
- The whole board always fits. The view never moves or zooms.
- Desktop shows the same table centred and larger. There is no separate landscape design.
- Touch and mouse behave the same. *(default)* A press becomes a peek once it moves about 8 px; otherwise it is a tap.
- During play only the board, the holder and one small menu button are visible.
- The menu shows statistics and *(default)* artwork and code credits.

| Moment | Shown |
|---|---|
| Opening the app with a running game | That game, exactly as it was left |
| Opening the app without one | A plain choice of four levels, with the toggle for upside-down stones below |
| Win | A simple panel with "New game" |
| Loss | All stones fall off the screen, then a simple panel with "Try again" (same deal) and "New game" |

## Look and feel

- Calm and traditional: classic faces on ivory stones with dimmed light blue backs, muted dark green table. One theme only.
- Layers are readable through a slight offset, a visible stone edge with a darker bottom outline, and a soft static shadow.
  A shadow only falls on lower layers and the table, never on stones of the same height.
- The dotted lines of the holder mark where the base of a stone lies, not its face: one stone edge further right and down.
- The back cover has the same padding on all sides and the same corner radius as the stone.
- Blocked stones are not dimmed.
- Exactly five animations during play, 0.3 s each unless noted: glide to the holder, two matching stones clank together,
  pair bounces apart and fades out, stone flips, peeked stone glides back. They run at the same speed in every browser.
  A pair plays them in order: upside-down stones flip where they lie, each stone from the board glides to a place
  one layer above an open slot (up and left, as on the board) and waits there for the other. A stone already in the holder rises by one layer
  during that glide. The shadows move on to the stones below without a jump. Both rest there for 0.05 s,
  the two speed up towards each other until they touch side by side, never on top of each other
  (always at the same speed, so the time follows from the distance: 0.3 s from the first to the last slot, less for nearer slots),
  then bounce apart to a small gap while they fade out. Meanwhile the holder closes its gaps.
  A glide to the holder eases in and out. A longer way takes longer, but less than in proportion:
  0.12 s times the square root of the way in stone widths.
  A flip turns the stone over in 3D, around the upright axis through its centre (middle of its width and thickness).
  Its side shows while it turns (0.2 stone widths). It takes 0.2 s and settles with a gentle ease-out.
  The others settle with a soft ease-out; only the way to the clank speeds up. The bounce and the fade share the same, gentler ease-out.
  A released stone glides back above all other stones and drops into its own layer when it arrives. These five never block the next tap.
- A tap that moves stones to the holder is ignored within 150 ms of the previous such tap. All other taps, such as flipping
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

## Remembered on the device

- The running game, saved after every move.
- Whether new games have upside-down stones.
- Games played and won, per level. *(default)* Every finished game counts, including a "Try again".

## Hosting

GitHub Pages from the public repository `kakaoninja/mahjong-mobile`,
at `https://kakaoninja.github.io/mahjong-mobile/`. Installable from the browser and fully playable offline.

## Not in scope

Undo, hints, shuffle, score, combos, timer, zoom, pan, dark mode, sound, vibration, translations,
accounts, backend, analytics, layout picker, tile sets, settings other than the toggle for upside-down stones.
