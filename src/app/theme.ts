import { BACKS } from '../art/backs';
import { E, RATIO, snap } from '../view/stone';
import { BLANK, show, still, whileShown } from './still';
import type { Settings } from './storage';

/** The settings these controls show and change: the backs, the backface padding and the selection highlight. */
type ThemeSettings = Pick<Settings, 'back' | 'padding' | 'highlight'>;

/** A swatch: the stone is 28 px wide, in a 38 x 44 px target. It is centred with its visible edge on the right and bottom. */
const STONE_W = 28;
const TARGET_W = 38;
const TARGET_H = 44;
/** Room for the shadow round the target, in px, as in app.css. */
const MARGIN = 6;
const STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

export interface Theme {
  /** Shows a changed look on the controls. */
  sync(look: ThemeSettings): void;
}

function drawSwatch(canvas: HTMLCanvasElement, back: Settings['back'], padding: boolean) {
  const w = snap(STONE_W);
  const left = snap(MARGIN + (TARGET_W - w * (1 + E)) / 2);
  const top = snap(MARGIN + (TARGET_H - w * (RATIO + E)) / 2);
  void show(canvas, {
    width: TARGET_W + 2 * MARGIN,
    height: TARGET_H + 2 * MARGIN,
    w,
    set: 'traditional',
    look: { back, padding, highlight: false },
    stones: [still(BLANK, left, top, true)],
  });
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
    const canvas = document.createElement('canvas');
    button.append(canvas);
    backs.append(button);
    button.addEventListener('click', () => change('back', id));
    return { id, button, canvas };
  });

  const draw = whileShown(backs, () => {
    for (const { id, canvas } of swatches) drawSwatch(canvas, id, padding.checked);
  });

  function sync(look: ThemeSettings) {
    padding.checked = look.padding;
    highlight.checked = look.highlight;
    for (const { id, button } of swatches) {
      const on = id === look.back;
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
    }
    draw();
  }

  padding.addEventListener('change', () => change('padding', padding.checked));
  highlight.addEventListener('change', () => change('highlight', highlight.checked));

  radioKeys(backs, swatches, (id) => change('back', id));

  return { sync };
}
