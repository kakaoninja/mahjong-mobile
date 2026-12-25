import './backs.css';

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
