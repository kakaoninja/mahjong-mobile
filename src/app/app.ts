import './app.css';
import { generateDeal } from '../game/deal';
import * as rules from '../game/rules';
import type { GameState, MoveResult } from '../game/types';
import { createTable } from '../view/table';
import { onBack } from './back';
import { createMenu } from './menu';
import { createScatter } from './scatter';
import { createStart } from './start';
import { createTheme } from './theme';
import { clearGame, deviceStore, finishGame, loadGame, loadSettings, saveGame, saveSetting } from './storage';
import type { Settings } from './storage';

/** A tap that moves stones to the holder is ignored this soon after the last one that did. Shelf mode only. */
const HOLDER_GAP_MS = 150;

export function startApp(app: HTMLElement): void {
  if (!document.createElement('canvas').getContext('webgl2')) {
    app.textContent = 'This game needs WebGL 2, which is not available in this browser.';
    return;
  }
  const find = <T extends Element>(selector: string) => app.querySelector<T>(selector)!;
  const tableHost = find<HTMLElement>('.table-host');
  const choice = find<HTMLElement>('.choice');
  const result = find<HTMLElement>('.result');
  const resultTitle = find<HTMLElement>('.result-title');
  const again = find<HTMLButtonElement>('[data-action="again"]');
  const store = deviceStore();

  if (matchMedia('(display-mode: standalone)').matches) void navigator.storage?.persist?.();

  // First, before anything is saved: loadSettings decides new or existing player and saves that choice.
  const settings: Settings = loadSettings(store);
  let game: GameState | null = loadGame(store);

  function change<K extends keyof Settings>(key: K, value: Settings[K]) {
    settings[key] = value;
    saveSetting(store, key, value);
    table.setLook(settings);
    start.sync(settings);
    for (const theme of themes) theme.sync(settings);
    // A new mode has other room for the stones, so they are scattered again.
    if (key === 'mode') scatter.place(settings);
    else scatter.update(settings);
  }

  const start = createStart(choice, {
    play: (level) => startGame(rules.newGame(generateDeal(level, settings))),
    change,
  });
  const themes = [...app.querySelectorAll<HTMLElement>('.theme')].map((panel) => createTheme(panel, change));
  const scatter = createScatter(find('.scatter'), find('.holder-hint'));

  let lastToHolder = -Infinity;
  const table = createTable(tableHost, {
    tapStone: (stone, time) => {
      if (!game) return;
      const next = rules.tapStone(game, stone);
      if (game.deal.mode === 'shelf' && next.events.some((e) => e.type === 'toHolder' || e.type === 'pair')) {
        if (time - lastToHolder < HOLDER_GAP_MS) return;
        lastToHolder = time;
      }
      move(next);
    },
    tapOutside: () => {
      if (game) move(rules.tapOutside(game));
    },
  });
  table.setLook(settings);
  const menuButton = find<HTMLButtonElement>('.menu-button');
  const dialog = find<HTMLDialogElement>('dialog');
  const openMenu = createMenu(dialog, store, () => {
    // The game is gone and not counted: only finished games are.
    clearGame(store);
    toStart();
  });
  // A running game shows its own mode; otherwise the mode setting.
  const showMenu = () => openMenu(game ? game.deal.mode : settings.mode, game !== null);
  menuButton.addEventListener('click', showMenu);
  // The system back opens the menu, and the next one leaves the app. A menu opened with its button is closed by back.
  const armBack = onBack(() => {
    if (dialog.open) return dialog.close();
    // Or the browser itself closes the menu on the next back, and that would not leave the app.
    dialog.setAttribute('closedby', 'none');
    showMenu();
  });
  dialog.addEventListener('close', () => {
    // A menu opened with its button is left to the browser: Firefox drops a back while a dialog has closedby="none".
    dialog.removeAttribute('closedby');
    armBack();
  });
  // Escape would count as a back too, so it is handled here: it only closes the menu.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    dialog.close();
  });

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
    finishGame(store, game.deal, game.status === 'won');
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
      scatter.hide();
      table.show(game);
      if (game.status !== 'playing') showResult();
    } else {
      start.open();
      scatter.place(settings);
    }
  }

  function startGame(next: GameState) {
    game = next;
    saveGame(store, game);
    render();
    table.flyIn();
  }

  function toStart() {
    game = null;
    render();
  }

  find<HTMLButtonElement>('[data-action="new"]').addEventListener('click', toStart);
  again.addEventListener('click', () => {
    if (game) startGame(rules.newGame(game.deal));
  });

  start.sync(settings);
  for (const theme of themes) theme.sync(settings);
  render();
}
