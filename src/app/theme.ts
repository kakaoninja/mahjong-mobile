import { BACKS, applyLook } from '../art/backs';
import { E, RATIO, createPiece, style } from '../view/stone';
import type { Piece } from '../view/stone';
import type { Settings } from './storage';

/** The settings these controls show and change: the backs, the backface padding and the selection highlight. */
type ThemeSettings = Pick<Settings, 'back' | 'padding' | 'highlight'>;

/** A swatch: the stone is 28 px wide, in a 38 x 44 px target. It is centred with its visible edge on the right and bottom (and the 1 px line round that). */
const STONE_W = 28;
const TARGET_W = 38;
const TARGET_H = 44;
const EDGE = E * STONE_W + 1;
const STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

export interface Theme {
  /** Shows a changed look on the controls. */
  sync(look: ThemeSettings): void;
}

/** A small back stone for a swatch, placed in its target. */
function createSwatch(): Piece {
  const piece = createPiece(0, null, 'back');
  style(piece, {
    width: `${STONE_W}px`,
    height: `${RATIO * STONE_W}px`,
    left: `${(TARGET_W - STONE_W - EDGE) / 2}px`,
    top: `${(TARGET_H - RATIO * STONE_W - EDGE) / 2}px`,
  });
  return piece;
}

/** The arrow keys move the choice within a radio group, round its ends. */
function radioKeys<T>(group: HTMLElement, options: readonly { id: T; button: HTMLElement }[], choose: (id: T) => void): void {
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

/** Wires one set of theme controls: the backs, the backface padding and the selection highlight. The start screen has one, the menu has another. */
export function createTheme(panel: HTMLElement, change: <K extends keyof ThemeSettings>(key: K, value: Settings[K]) => void): Theme {
  const backs = panel.querySelector<HTMLElement>('.backs')!;
  const padding = panel.querySelector<HTMLInputElement>('input[data-setting="padding"]')!;
  const highlight = panel.querySelector<HTMLInputElement>('input[data-setting="highlight"]')!;

  const swatches = BACKS.map(({ id, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-label', label);
    button.dataset.backChoice = id;
    const piece = createSwatch();
    button.append(piece.shadow, piece.el);
    backs.append(button);
    button.addEventListener('click', () => change('back', id));
    return { id, button };
  });

  function sync(look: ThemeSettings) {
    padding.checked = look.padding;
    highlight.checked = look.highlight;
    for (const { id, button } of swatches) {
      const on = id === look.back;
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
      applyLook(button, { back: id, padding: look.padding });
    }
  }

  padding.addEventListener('change', () => change('padding', padding.checked));
  highlight.addEventListener('change', () => change('highlight', highlight.checked));

  radioKeys(backs, swatches, (id) => change('back', id));

  return { sync };
}
