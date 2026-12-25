import { faceUrls } from '../art/faces';
import type { StoneSet } from '../game/types';
import { createSwatch, radioKeys } from './theme';

const SETS: readonly { id: StoneSet; label: string }[] = [
  { id: 'traditional', label: 'Traditional stones' },
  { id: 'riichi', label: 'Riichi stones' },
];
const SHOWN = 5;
/** The white dragon is a blank stone in both sets, so it shows nothing of them. */
const BLANK = 31;
/** Flowers and seasons, from here to the end. Only the Traditional set has them. */
const FIRST_FLOWER = 34;

export interface StoneSets {
  sync(stoneSet: StoneSet): void;
  /** Shows new random faces. */
  shuffle(): void;
}

/** Different random faces of a set. Traditional always has a flower or a season among them, as those tell it from Riichi. */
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

/** Wires the choice of the stone set: one row of stones per set. Only the start screen has it, as the set belongs to a game. */
export function createStoneSets(group: HTMLElement, choose: (stoneSet: StoneSet) => void): StoneSets {
  const rows = SETS.map(({ id, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => choose(id));
    group.append(button);
    return { id, button };
  });
  radioKeys(group, rows, choose);

  return {
    sync(stoneSet) {
      for (const { id, button } of rows) {
        button.setAttribute('aria-checked', String(id === stoneSet));
        button.tabIndex = id === stoneSet ? 0 : -1;
      }
    },
    shuffle() {
      for (const { id, button } of rows) {
        button.replaceChildren(
          ...sample(id).map((face) => {
            const cell = document.createElement('span');
            cell.className = 'swatch';
            const piece = createSwatch(faceUrls[id][face], 'face');
            cell.append(piece.shadow, piece.el);
            return cell;
          }),
        );
      }
    },
  };
}
