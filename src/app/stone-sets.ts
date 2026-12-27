import { faceUrls } from '../art/faces';
import type { StoneSet } from '../game/types';
import { E, RATIO, snap } from '../view/stone';
import { BLANK, show, still, whileShown } from './still';

const SHOWN = 3;
/** Between two stones, and room for the shadow round all of them, in px, as in app.css. */
const GAP = 3;
const MARGIN = 10;
/** Flowers and seasons, from here to the end. Only the Traditional set has them. */
const FIRST_FLOWER = 34;

export interface StoneSets {
  sync(stoneSet: StoneSet): void;
  /** Shows new random faces of the chosen set. */
  shuffle(): void;
}

/** Different random faces of a set, never the blank one, which shows nothing of it. Traditional always has a flower or a season among them, as those tell it from Riichi. */
function sample(set: StoneSet): number[] {
  const pool = shuffled(faceUrls[set].map((_, face) => face).filter((face) => face !== BLANK));
  const extra = pool.find((face) => face >= FIRST_FLOWER);
  if (extra === undefined) return pool.slice(0, SHOWN);
  return shuffled([extra, ...pool.filter((face) => face !== extra).slice(0, SHOWN - 1)]);
}

function shuffled(list: readonly number[]): number[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Wires the choice of the stone set: a switch, with the stones of the chosen set at its right end. Only the start screen has it, as the set belongs to a game. */
export function createStoneSets(row: HTMLElement, choose: (stoneSet: StoneSet) => void): StoneSets {
  const box = row.querySelector<HTMLInputElement>('input')!;
  const text = row.querySelector<HTMLElement>('.text')!;
  const stones = row.querySelector<HTMLElement>('.stones')!;
  let canvas = stones.appendChild(document.createElement('canvas'));
  /** The set on the switch and in the row; none before the first sync. */
  let shown: StoneSet | null = null;
  let faces: number[] = [];

  box.addEventListener('change', () => choose(box.checked ? 'riichi' : 'traditional'));

  /** The stones are as big as the row of app.css. */
  const draw = whileShown(stones, () => {
    if (shown === null) return;
    const { clientWidth, clientHeight } = stones;
    const w = snap(clientHeight / (RATIO + E));
    void show(canvas, {
      width: clientWidth + 2 * MARGIN,
      height: clientHeight + 2 * MARGIN,
      w,
      set: shown,
      look: { back: 'plain', padding: true, highlight: false },
      stones: faces.map((face, i) => still(face, snap(MARGIN + i * (w * (1 + E) + GAP)), MARGIN)),
    });
  });

  return {
    sync(stoneSet) {
      box.checked = stoneSet === 'riichi';
      text.textContent = stoneSet === 'riichi' ? 'Riichi' : 'Traditional';
      // Sync runs on every settings change: new faces only come when the set changes.
      if (stoneSet === shown) return;
      shown = stoneSet;
      faces = sample(stoneSet);
      draw();
    },
    shuffle() {
      // Before the first sync there is no set yet.
      if (shown === null) return;
      faces = sample(shown);
      // A new canvas, so that the old faces do not show until the new ones are drawn.
      const empty = document.createElement('canvas');
      canvas.replaceWith(empty);
      canvas = empty;
      draw();
    },
  };
}
