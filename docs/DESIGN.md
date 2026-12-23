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
| Tap a free face-up stone, partner is the flipped stone | Both are removed, with no second tap on the flipped stone |
| Tap a free face-up stone, no partner in either place | It goes to the holder; any flipped stone turns back |
| Tap a free upside-down stone, partner in the holder | It flips and the pair is removed automatically |
| Tap a free upside-down stone, no partner in the holder | It becomes the flipped stone; a previous one turns back |
| Tap the flipped stone | It goes to the holder |
| Tap outside the stones | The flipped stone turns back |
| Tap a blocked stone | Nothing; the flipped stone stays open |
| Drag a free stone | Peek. On release it always glides back |

- At most one stone is flipped at any time.
- Two matching upside-down stones are paired by flipping one, tapping it into the holder, then flipping the other.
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
| Opening the app without one | A plain choice of four levels |
| Win | A simple panel with "New game" |
| Loss | All stones fall off the screen, then a simple panel with "Try again" (same deal) and "New game" |

## Look and feel

- Calm and traditional: classic faces on ivory stones with dimmed light blue backs, muted dark green table. One theme only.
- Layers are readable through a slight offset, a visible stone edge with a darker bottom outline, and a soft static shadow.
- Blocked stones are not dimmed.
- Exactly four animations during play, 0.3 s each with a soft ease-out: glide to the holder, pair fades out, stone flips, peeked stone glides back.
  Matching stones also glide to the holder first, meet there, and then fade out.
  They never block the next tap.
- A lost game falls apart: the stones, also those in the holder, drop off the bottom of the screen with an ease-in.
  A stone falls only once it is free. The number of falling stones grows exponentially; each one falls equally fast.
- No particles, screen shake, sound or vibration.
- English only, with very little text.

## Remembered on the device

- The running game, saved after every move.
- Games played and won, per level. *(default)* Every finished game counts, including a "Try again".

## Hosting

GitHub Pages from the public repository `kakaoninja/mahjong-mobile`,
at `https://kakaoninja.github.io/mahjong-mobile/`. Installable from the browser and fully playable offline.

## Not in scope

Undo, hints, shuffle, score, combos, timer, zoom, pan, dark mode, sound, vibration, translations,
accounts, backend, analytics, layout picker, tile sets, settings.
