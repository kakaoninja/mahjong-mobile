import type { Level } from '../game/types';
import { createStoneSets } from './stone-sets';
import type { Settings } from './storage';

/** The level names as the player sees them. */
export const LEVEL_NAMES: Readonly<Record<Level, string>> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  extreme: 'Extreme',
  large: 'Large',
  huge: 'Huge',
};

export interface StartActions {
  play(level: Level): void;
  change<K extends keyof Settings>(key: K, value: Settings[K]): void;
}

export interface Start {
  /** Shows changed settings on the controls. */
  sync(settings: Settings): void;
  /** The start screen opens: the rows of the stone sets show new random faces. */
  open(): void;
}

/** Wires the start screen in `choice`: the levels, the switches of the rules, and the stone set, which the menu does not have: it belongs to a game. */
export function createStart(choice: HTMLElement, actions: StartActions): Start {
  const find = <T extends Element>(selector: string) => choice.querySelector<T>(selector)!;
  const box = (key: string) => find<HTMLInputElement>(`input[data-setting="${key}"]`);
  const textOf = (key: string) => box(key).closest('label')!.querySelector('.text')!;

  const stoneSets = createStoneSets(find('.sets'), (id) => actions.change('stoneSet', id));

  function sync(s: Settings) {
    box('mode').checked = s.mode === 'classic';
    box('upsideDown').checked = s.upsideDown;
    stoneSets.sync(s.stoneSet);
    find<HTMLElement>('.holder-hint').hidden = s.mode !== 'shelf';
    textOf('mode').textContent = s.mode === 'classic' ? 'Classic mode' : 'Shelf mode';
  }

  choice.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((button) => {
    button.addEventListener('click', () => actions.play(button.dataset.level as Level));
  });
  box('mode').addEventListener('change', () => actions.change('mode', box('mode').checked ? 'classic' : 'shelf'));
  box('upsideDown').addEventListener('change', () => actions.change('upsideDown', box('upsideDown').checked));

  return { sync, open: stoneSets.shuffle };
}
