import './app.css';
import { generateDeal } from '../game/deal';
import * as rules from '../game/rules';
import type { GameState, Level, MoveResult } from '../game/types';
import { createTable } from '../view/table';
import { createMenu } from './menu';
import { deviceStore, finishGame, loadGame, loadUpsideDown, saveGame, saveUpsideDown } from './storage';

/** A tap that moves stones to the holder is ignored this soon after the last one that did. */
const HOLDER_GAP_MS = 150;

export function startApp(app: HTMLElement): void {
  const find = <T extends Element>(selector: string) => app.querySelector<T>(selector)!;
  const tableHost = find<HTMLElement>('.table-host');
  const choice = find<HTMLElement>('.choice');
  const result = find<HTMLElement>('.result');
  const resultTitle = find<HTMLElement>('.result-title');
  const again = find<HTMLButtonElement>('[data-action="again"]');
  const store = deviceStore();

  if (matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.();

  let game: GameState | null = loadGame(store);
  let upsideDown = loadUpsideDown(store);
  const toggle = find<HTMLInputElement>('.switch input');
  toggle.checked = upsideDown;
  toggle.addEventListener('change', () => {
    upsideDown = toggle.checked;
    saveUpsideDown(store, upsideDown);
  });

  let lastToHolder = -Infinity;
  const table = createTable(tableHost, {
    tapStone: (stone, time) => {
      if (!game) return;
      const next = rules.tapStone(game, stone);
      if (next.events.some((e) => e.type === 'toHolder' || e.type === 'pair')) {
        if (time - lastToHolder < HOLDER_GAP_MS) return;
        lastToHolder = time;
      }
      move(next);
    },
    tapOutside: () => {
      if (game) move(rules.tapOutside(game));
    },
  });
  const openMenu = createMenu(find<HTMLDialogElement>('dialog'), store);
  find<HTMLButtonElement>('.menu-button').addEventListener('click', openMenu);

  function move(next: MoveResult) {
    if (!game || next.events.length === 0) return;
    game = next.state;
    // A won panel waits for the last pair: its glide and its fade.
    const played = table.play(next);
    if (game.status === 'playing') {
      saveGame(store, game);
      return;
    }
    // Counting and removing the running game happen in one step, so a reload never counts it twice.
    finishGame(store, game.deal.level, game.status === 'won');
    setTimeout(showResult, game.status === 'won' ? played : table.fall());
  }

  function showResult() {
    if (!game || game.status === 'playing') return;
    const won = game.status === 'won';
    resultTitle.textContent = won ? 'Won' : 'Lost';
    again.hidden = won;
    result.hidden = false;
  }

  /** Shows the screen that matches the current game. */
  function render() {
    result.hidden = true;
    tableHost.hidden = game === null;
    choice.hidden = game !== null;
    if (game) {
      table.show(game);
      if (game.status !== 'playing') showResult();
    }
  }

  function startGame(next: GameState) {
    game = next;
    saveGame(store, game);
    render();
    table.flyIn();
  }

  choice.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((button) => {
    button.addEventListener('click', () => startGame(rules.newGame(generateDeal(button.dataset.level as Level, upsideDown))));
  });
  find<HTMLButtonElement>('[data-action="new"]').addEventListener('click', () => {
    game = null;
    render();
  });
  again.addEventListener('click', () => {
    if (game) startGame(rules.newGame(game.deal));
  });

  render();
}
