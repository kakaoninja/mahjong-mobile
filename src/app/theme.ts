import { BACKS, applyLook } from '../art/backs';
import type { Look } from '../art/backs';
import { E, RATIO, createPiece, style } from '../view/stone';
import type { Piece, Side } from '../view/stone';
import type { Settings } from './storage';

/** A swatch: the stone is 28 px wide, in a 38 x 44 px target. It is centred with its visible edge on the right and bottom (and the 1 px line round that). */
const STONE_W = 28;
const TARGET_W = 38;
const TARGET_H = 44;
const EDGE = E * STONE_W + 1;
const STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

export interface Theme {
  /** Shows a changed look on the controls. */
  sync(look: Look): void;
}

/** A small stone for a swatch, placed in its target. */
export function createSwatch(faceUrl: string | null, side: Side): Piece {
  const piece = createPiece(0, faceUrl, side);
  style(piece, {
    width: `${STONE_W}px`,
    height: `${RATIO * STONE_W}px`,
    left: `${(TARGET_W - STONE_W - EDGE) / 2}px`,
    top: `${(TARGET_H - RATIO * STONE_W - EDGE) / 2}px`,
  });
  return piece;
}

/** The arrow keys move the choice within a radio group, round its ends. */
export function radioKeys<T>(group: HTMLElement, options: readonly { id: T; button: HTMLElement }[], choose: (id: T) => void): void {
  group.addEventListener('keydown', (e) => {
    const step = STEP[e.key];
    const at = options.findIndex((o) => o.button === document.activeElement);
    if (step === undefined || at < 0) return;
    e.preventDefault();
    const next = options[(at + step + options.length) % options.length];
    next.button.focus();
    choose(next.id);
  });
}

/** Wires one set of theme controls: the backs and the backface padding. The start screen has one, the menu has another. */
export function createTheme(panel: HTMLElement, change: <K extends keyof Look>(key: K, value: Settings[K]) => void): Theme {
  const backs = panel.querySelector<HTMLElement>('.backs')!;
  const padding = panel.querySelector<HTMLInputElement>('input[data-setting="padding"]')!;

  const swatches = BACKS.map(({ id, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-label', label);
    button.dataset.backChoice = id;
    const piece = createSwatch(null, 'back');
    button.append(piece.shadow, piece.el);
    backs.append(button);
    button.addEventListener('click', () => change('back', id));
    return { id, button };
  });

  function sync(look: Look) {
    padding.checked = look.padding;
    for (const { id, button } of swatches) {
      const on = id === look.back;
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
      applyLook(button, { back: id, padding: look.padding });
    }
  }

  padding.addEventListener('change', () => change('padding', padding.checked));

  radioKeys(backs, swatches, (id) => change('back', id));

  return { sync };
}
