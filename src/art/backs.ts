import './backs.css';
import bamboo from './backs/bamboo.svg?raw';
import blue from './backs/blue.svg?raw';
import ink from './backs/ink.svg?raw';
import jade from './backs/jade.svg?raw';
import red from './backs/red.svg?raw';

/** All backs in the order in which they are shown. The first one is the default. */
export const BACKS = [
  { id: 'plain', label: 'Light blue' },
  { id: 'jade', label: 'Jade' },
  { id: 'bamboo', label: 'Bamboo' },
  { id: 'blue', label: 'Blue' },
  { id: 'red', label: 'Red' },
  { id: 'ink', label: 'Ink' },
  { id: 'riichi', label: 'Riichi' },
] as const;

export type Back = (typeof BACKS)[number]['id'];

/** How upside-down stones look. */
export interface Look {
  readonly back: Back;
  /** The light rim around the back. */
  readonly padding: boolean;
}

/** Every stone inside the element shows this look from now on: backs.css turns the attributes into CSS variables. */
export function applyLook(el: HTMLElement, look: Look): void {
  el.dataset.back = look.back;
  el.dataset.padding = look.padding ? 'on' : 'off';
}

/** The backs as in backs.css, for drawing on a canvas: a colour, on it either a drawing that covers the back or the stripes, and a rim inside the edge. */
export interface BackArt {
  readonly colour: string;
  readonly svg?: string;
  /** Stripes of 2 px every 7 px, up and down the slant at 45 degrees. */
  readonly stripes?: readonly [up: string, down: string];
  readonly rim: { readonly width: number; readonly colour: string };
}

const DARK_RIM = { width: 1, colour: 'rgba(0, 0, 0, 0.3)' };

export const backArt: Readonly<Record<Back, BackArt>> = {
  plain: { colour: '#9ab4c6', stripes: ['rgba(255, 255, 255, 0.16)', 'rgba(0, 0, 0, 0.12)'], rim: { width: 2, colour: '#7894a8' } },
  jade: { colour: '#2f7a5a', svg: jade, rim: DARK_RIM },
  bamboo: { colour: '#d9b774', svg: bamboo, rim: DARK_RIM },
  blue: { colour: '#2a5ea8', svg: blue, rim: DARK_RIM },
  red: { colour: '#b23a33', svg: red, rim: DARK_RIM },
  ink: { colour: '#26282d', svg: ink, rim: DARK_RIM },
  riichi: { colour: '#ff3737', rim: DARK_RIM },
};

/** The light rim that padding leaves round a back, in stone widths. */
export const BACK_PADDING = 0.07;
