# Mahjong Mobile

Browser mahjong solitaire, installable on a phone. No ads, accounts or tracking. Works offline once installed.

Play: https://kakaoninja.github.io/mahjong-mobile/

## Install

- **Android (Chrome):** open the link, then menu (⋮) → Install app.
- **iPhone (Safari):** open the link, then Share → Add to Home Screen.

## Development

```sh
npm ci
npm run dev        # local server
npm run typecheck  # tsc
npm test           # unit tests (vitest)
npm run build      # production build into dist/
npx playwright install chromium
npm run e2e        # end-to-end tests against dist/, so build first
```

## Licences and credits

The code is under the [MIT licence](LICENSE). It includes third-party work:

- Riichi stone faces and back: [riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles), CC0 1.0.
- Traditional stone faces: [mahjong_graphic](https://github.com/lietxia/mahjong_graphic), M+ font licence.
- Jade, bamboo, blue, red and ink backs: [jarajara](https://github.com/johnmorrisdotca/jarajara), MIT.
- Layout generator: [ffalt/mah](https://github.com/ffalt/mah), MIT, Copyright (c) 2016 ffalt.

Full sources and the MIT licence text: [licences.txt](https://kakaoninja.github.io/mahjong-mobile/licences.txt), also linked from the app menu.
