import { faceUrls } from '../art/faces';
import type { StoneSet } from '../game/types';
import { RATIO, createPiece, style } from '../view/stone';

const SHOWN = 3;
/** The white dragon is a blank stone in both sets, so it shows nothing of them. */
const BLANK = 31;
/** Flowers and seasons, from here to the end. Only the Traditional set has them. */
const FIRST_FLOWER = 34;

export interface StoneSets {
  sync(stoneSet: StoneSet): void;
  /** Shows new random faces of both sets. */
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

/** Wires the choice of the stone set: a switch, with the stones of the chosen set at its right end. Only the start screen has it, as the set belongs to a game. */
export function createStoneSets(row: HTMLElement, choose: (stoneSet: StoneSet) => void): StoneSets {
  const box = row.querySelector<HTMLInputElement>('input')!;
  const text = row.querySelector<HTMLElement>('.text')!;
  const stones = row.querySelector<HTMLElement>('.stones')!;
  /** The faces of each set since the last opening. */
  let faces: Record<StoneSet, number[]> = { traditional: [], riichi: [] };
  /** The set on the switch and in the row; none before the first sync. */
  let shown: StoneSet | null = null;

  box.addEventListener('change', () => choose(box.checked ? 'riichi' : 'traditional'));

  /** Draws the stones of a set, with the faces it has since the last opening. */
  function draw(set: StoneSet) {
    stones.replaceChildren(
      ...faces[set].map((face) => {
        const cell = document.createElement('span');
        cell.className = 'swatch';
        const piece = createPiece(0, faceUrls[set][face], 'face');
        style(piece, { width: 'var(--stone)', height: `calc(var(--stone) * ${RATIO})`, left: '0', top: '0' });
        cell.append(piece.shadow, piece.el);
        return cell;
      }),
    );
  }

  return {
    sync(stoneSet) {
      box.checked = stoneSet === 'riichi';
      text.textContent = stoneSet === 'riichi' ? 'Riichi' : 'Traditional';
      // Sync runs on every settings change: the stones are only drawn when the set changes.
      if (stoneSet === shown) return;
      shown = stoneSet;
      draw(stoneSet);
    },
    shuffle() {
      faces = { traditional: sample('traditional'), riichi: sample('riichi') };
      // Before the first sync there is no set to draw yet; the sync draws the faces then.
      if (shown !== null) draw(shown);
    },
  };
}
