# Unused stone faces in the sources

Background only, not a plan: solitaire needs none of these. What to build is in `../DESIGN.md`.

The Traditional source, [mahjong_graphic](https://github.com/lietxia/mahjong_graphic), is a general kit for
four-player mahjong and its regional variants, so it has far more faces than we use. Checked on 2026-12-26 at our
pinned commit `3e275804ff58325306710bef3a7406860444bc6a`, mostly from its `preview.png`.

We use 42 faces: 41 drawn ones and the blank white dragon.

| Extra faces | Meaning | Used in |
|---|---|---|
| Red 5s (`0m`, `0p`, `0s`), with or without a small red dot | Play as a normal 5, score a bonus | Japanese riichi |
| Red 3s and 7s | The same bonus | Riichi house rules |
| 百搭 in an ornamental frame | Joker | Some Chinese variants, such as some Shanghai-area rules |
| Framed 花 喜 元 合 (red), 總 筒 索 萬 (blue) | Extra flowers or jokers; 筒 索 萬 may be wild for one suit, 總 for any stone | Regional sets, such as Vietnamese |
| 一皇 to 四皇, 一后 to 四后 (emperors, empresses) | Bonus stones, like flowers | Regional sets, such as Vietnamese |
| Second circle and bamboo designs | Another drawing style, not other stones | - |

Other folders hold sideways stones, kan groups, backs and teaching pictures (`?`, "B C" for a two-sided wait).

- **How sure:** the source does not explain its faces. The meanings are general mahjong knowledge, not looked up.
  The red 5s are certain; the regional rows are not, and rules vary by place.
- **Why the red 5s are left out:** they are the only extras in the SVG folder we took the faces from.
  In solitaire a red 5 would look different from a normal 5, although players would expect them to match.
