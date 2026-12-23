import { credits } from '../art/credits';
import type { Level } from '../game/types';
import { loadStats, type KeyValue, type Stats } from './storage';

const LEVELS: readonly { level: Level; label: string }[] = [
  { level: 'easy', label: 'Easy' },
  { level: 'medium', label: 'Medium' },
  { level: 'hard', label: 'Hard' },
  { level: 'extreme', label: 'Extreme' },
];

/**
 * Wires the menu dialog and returns the function that opens it. The menu only shows things:
 * it has no control that could end or restart a running game.
 */
export function createMenu(dialog: HTMLDialogElement, store: KeyValue): () => void {
  const rows = dialog.querySelector<HTMLTableSectionElement>('tbody')!;
  const list = dialog.querySelector<HTMLUListElement>('.credits')!;
  const licences = dialog.querySelector<HTMLParagraphElement>('.licences')!;

  for (const c of credits) {
    const li = document.createElement('li');
    const link = externalLink(c.url, c.what);
    li.append(link, `: ${c.who}, ${c.licence}`);
    list.append(li);
  }
  licences.append(externalLink(`${import.meta.env.BASE_URL}licences.txt`, 'Licences'));

  function fill(stats: Stats) {
    rows.replaceChildren(
      ...LEVELS.map(({ level, label }) => {
        const tr = document.createElement('tr');
        for (const text of [label, stats[level].played, stats[level].won]) {
          const td = document.createElement('td');
          td.textContent = String(text);
          tr.append(td);
        }
        return tr;
      }),
    );
  }

  dialog.querySelector('[data-close]')!.addEventListener('click', () => dialog.close());
  // A tap on the backdrop reaches the dialog itself; taps inside the body do not.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  return () => {
    fill(loadStats(store));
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
