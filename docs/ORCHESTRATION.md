# Orchestration

For the agent that runs the implementation. Read `DESIGN.md` first.

The user asked for **haiku agents to do the implementation**, spawned with `model: haiku`.
You plan, hand out work, review and integrate. Design questions are settled; ask the user only
if two rules in `DESIGN.md` truly conflict.

Nothing exists yet: no git repository, no GitHub repository, no code.

## Sources to reuse

| What | Source | Licence |
|---|---|---|
| Layout generator, solvable dealing | [ffalt/mah](https://github.com/ffalt/mah) at `f3b213158d299639e4bbf1bc6cbe79a3380de2bd` | MIT, keep the copyright notice |
| Riichi faces and back (`Regular/*.svg`) | [riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles) at `26e127ba2117f45cdce5ea0225748cc0cfad3169` | CC0 |
| Traditional faces (`Vectors 矢量图/SVG(透明背景 Transparent background)/`) | [mahjong_graphic](https://github.com/lietxia/mahjong_graphic) at `3e275804ff58325306710bef3a7406860444bc6a` | Permissive M+ font licence, ship its text |
| Backs jade, bamboo, blue, red, ink (`src/backs.ts`) | [jarajara](https://github.com/johnmorrisdotca/jarajara) at `be64ad7d8e2e9e73ee259a139a12193901c4421d` | MIT, keep the copyright notice |

- Generator: `src/app/model/random-layout/`, plus `rng.ts`, `hash.ts`, `types.ts` and `src/app/modules/editor/model/optimize.ts`.
- Dealing: `src/app/model/builder/solvable.ts` shows the method: repeatedly remove two random free stones and give them the same face.
  Do not copy its last-resort random fill, which may be unsolvable.
- Do not take tile images from ffalt/mah. Their licences are mixed and include GPL.
- 34 faces are needed: Man, Pin and Sou 1-9, Ton, Nan, Shaa, Pei, Haku, Hatsu, Chun. Skip the `-Dora` files.

A deal that is solvable pair by pair is also solvable with the holder and with upside-down stones,
because one pair needs at most two slots. No separate solver is needed.

## What was tested

`reference/generator-5wide.patch` applies to the ffalt/mah commit above.
`reference/deal-prototype.ts` runs from that checkout's root and holds the dealing, the bot and the measurement.
It is a throwaway measurement script, not production code.

| Stones (`N`) | `Z` | Layers seen | Layouts generated and dealt | Average bot win rate |
|---|---|---|---|---|
| 48 | 2 | 2-3 | 320 of 320 | 98% |
| 72 | 3 | 3-4 | 320 of 320 | 88% |
| 100 | 4 | 4-5 | 320 of 320 | 68% |

- All were at most 5 wide and 7 tall. Left-right symmetry was always on, top-bottom on in half of them.
- About 13% of Medium and 25% of Hard deals fall in the target range, so expect roughly 8 and 4 candidates on average.
- One candidate including 40 bot games took about 6 ms (Medium) to 13 ms (Hard) on a desktop. Phones were not measured.

To repeat it:

```sh
git clone https://github.com/ffalt/mah && cd mah && git checkout f3b213158d299639e4bbf1bc6cbe79a3380de2bd
git apply <repo>/docs/reference/generator-5wide.patch
cp <repo>/docs/reference/deal-prototype.ts .
npx esbuild deal-prototype.ts --bundle --platform=node --outfile=proto.js
N=100 Z=4 node proto.js
```

## Suggested work packages

Suggested stack: TypeScript and Vite, no UI framework, no backend. Keep the rules free of any browser code so they can be tested alone.

| # | Package | Needs |
|---|---|---|
| 1 | Skeleton, shared types for deal and game state, test setup. Do this yourself. | - |
| 2 | Rules: every row of the action table, win and loss | 1 |
| 3 | Deals: generator, dealing, upside-down stones, bot range | 1 |
| 4 | Board and holder display, tap and peek, four animations | 1 |
| 5 | Stone artwork, app icon, credits | 1 |
| 6 | Screens, menu, saving, statistics | 2, 3, 4 |
| 7 | Offline use, install, GitHub Pages | 6 |

2 to 5 can run in parallel if each agent has its own files. Give every agent the relevant part of `DESIGN.md` word for word,
the shared types, the files it owns and its checks. Review each result yourself before building on it.

## Done when

- Tests cover each row of the action table, and these cases: 4th stone completes a pair; 4th stone loses;
  flipped stone matched by its partner; flip that matches the holder; two upside-down partners; peek keeps the flipped stone open.
- For each level, a batch of generated deals has the right stone count, fits 5 by 7, and is cleared by replaying its construction order.
- In a real browser at phone size (about 390 x 844) and desktop size: tap, flip, peek, win, loss, try again,
  and reload in the middle of a game all work, with touch and with mouse.
- A drag on the board never scrolls, zooms or selects anything on the page.
- Under the `/mahjong-mobile/` path, the installed app starts and plays with the network off.
- Nothing from "Not in scope" was added.

## Git and publishing

- The user approved a public repository `mahjong-mobile` on their `kakaoninja` account, using the logged-in `gh`.
- Before the first commit, set this repository's email to GitHub's anonymous address so the private one is not published:
  `git config user.email "84875849+kakaoninja@users.noreply.github.com"`
- Check `git log --format='%ae %ce'` before the first push.
