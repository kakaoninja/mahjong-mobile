import { credits } from '../art/credits';
import { LEVELS } from '../game/types';
import type { Mode } from '../game/types';
import { LEVEL_NAMES } from './start';
import { loadStats, type KeyValue, type Stats } from './storage';

const MODE_NAMES: Readonly<Record<Mode, string>> = { shelf: 'Shelf mode', classic: 'Classic mode' };

/**
 * Wires the menu dialog and returns the function that opens it for one mode. The dialog shows one page at a time: the statistics,
 * the theme (only in a game: the start screen has it already) or the credits. In a game it also has a button that calls `leave`, without asking.
 */
export function createMenu(dialog: HTMLDialogElement, store: KeyValue, leave: () => void): (mode: Mode, inGame: boolean) => void {
  const pages = [...dialog.querySelectorAll<HTMLElement>('.page')];
  const themeButton = dialog.querySelector<HTMLButtonElement>('[data-open="theme"]')!;
  const themePage = dialog.querySelector<HTMLElement>('[data-page="theme"]')!;
  const leaveButton = dialog.querySelector<HTMLButtonElement>('[data-leave]')!;
  const body = dialog.querySelector<HTMLTableSectionElement>('tbody')!;
  const modeName = dialog.querySelector<HTMLElement>('.mode-name')!;
  const list = dialog.querySelector<HTMLUListElement>('.credits')!;
  const licences = dialog.querySelector<HTMLParagraphElement>('.licences')!;

  for (const c of credits) {
    const li = document.createElement('li');
    const link = externalLink(c.url, c.what);
    li.append(link, `: ${c.who}, ${c.licence}`);
    list.append(li);
  }
  licences.append(externalLink(`${import.meta.env.BASE_URL}licences.txt`, 'Licences'));

  function fill(stats: Stats, mode: Mode) {
    modeName.textContent = MODE_NAMES[mode];
    body.replaceChildren(
      ...LEVELS.map((level) => {
        const tr = document.createElement('tr');
        const count = stats[mode][level];
        for (const text of [LEVEL_NAMES[level], count.played, count.won]) {
          const td = document.createElement('td');
          td.textContent = String(text);
          tr.append(td);
        }
        return tr;
      }),
    );
  }

  function showPage(name: string): HTMLElement {
    for (const page of pages) page.classList.toggle('active', page.dataset.page === name);
    dialog.setAttribute('aria-labelledby', `menu-${name}`);
    dialog.scrollTop = 0;
    return pages.find((page) => page.dataset.page === name)!;
  }

  dialog.querySelector('[data-close]')!.addEventListener('click', () => dialog.close());
  leaveButton.addEventListener('click', () => {
    dialog.close();
    leave();
  });
  dialog.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((button) => {
    button.addEventListener('click', () => {
      const from = pages.find((page) => page.classList.contains('active'))!.dataset.page!;
      const to = button.dataset.open!;
      const page = showPage(to);
      // Back returns to the button that led here; a page starts at its Back button.
      page.querySelector<HTMLElement>(`[data-open="${to === 'main' ? from : 'main'}"]`)!.focus({ preventScroll: true });
    });
  });
  // A tap on the backdrop reaches the dialog itself; taps inside the body do not.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  return (mode, inGame) => {
    fill(loadStats(store), mode);
    // Without its page hidden too, its swatches would be drawn for nothing.
    themeButton.hidden = themePage.hidden = !inGame;
    leaveButton.hidden = !inGame;
    showPage('main');
    dialog.showModal();
  };
}

function externalLink(href: string, text: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = text;
  return a;
}
