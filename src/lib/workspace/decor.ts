// Leaders Workspace and Admin: small touches that make the pages easier to
// read. Presentation only: it reads what is already on the page and never
// changes how anything loads or saves.
//   - body[data-group]: which group is open, so workspace.css can give each
//     group its own colour.
//   - Initials circles next to people's names.
//   - A fleur-de-lis and a "+ Add the first one" button on empty lists.
//   - A thin progress bar under "x of y paid / present".
//   - Fees on phones: one line per member; Edit opens the amount.

const GROUP_BY_NAME: Record<string, string> = {
  'Baraem': 'Baraem', 'Ashbal & Zahrat': 'Ashbal-Zahrat', 'Mubtadi': 'Mubtadi', 'Mutaqaddim': 'Mutaqaddim',
  'Jawalah': 'Jawalah', 'Leaders': 'Leaders', 'Music': 'Music', 'General': 'General', 'Social Media': 'SocialMedia',
};

function syncGroup() {
  const active = document.querySelector<HTMLElement>('.ws-group-switch .curr-tab--active');
  const single = document.querySelector<HTMLElement>('.ws-group-switch .ws-single-group');
  const key = active?.dataset.group || (single ? GROUP_BY_NAME[(single.textContent || '').trim()] : '') || '';
  if (document.body.dataset.group !== key) {
    if (key) document.body.dataset.group = key; else delete document.body.dataset.group;
  }
}

// ---------- Table cells: the value as one piece ----------
// On phones each cell shows its label on the left and its value on the
// right. Wrapping the value's pieces (name, time stamp, tags, amounts) in one
// span keeps them together beside the label, however long the label is.
const SPECIAL_TABLES = '.ws-table--compact-row, .ws-table--collapsible, .ws-table--people, .ws-table--entries';
function wrapCells(root: ParentNode) {
  root.querySelectorAll<HTMLTableCellElement>('table.ws-table tbody td[data-label]').forEach((td) => {
    if (td.dataset.wrapped || td.closest(SPECIAL_TABLES)) return;
    const first = td.firstElementChild;
    if (first?.classList.contains('ws-cell-v') && td.childNodes.length === 1) { td.dataset.wrapped = '1'; return; }
    const v = document.createElement('span');
    v.className = 'ws-cell-v';
    while (td.firstChild) v.append(td.firstChild);
    td.append(v);
    td.dataset.wrapped = '1';
  });
}

// ---------- Initials circles ----------
// People tables only (not vendors, items or sponsors), plus "who did it" columns.
const PEOPLE_PANELS = ['roster', 'archive', 'approvals', 'leaderroster', 'leaderarchive', 'people'];
const WHO_LABELS = ['Added by', 'By', 'Who', 'Uploaded by', 'Updated by', 'Counted by', 'Recorded by', 'Leader'];
const TONES = 6;

function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const first = Array.from(parts[0])[0] || '';
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] || '' : '';
  return (first + last).toUpperCase();
}
function tone(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % TONES;
}
function addAvatar(host: HTMLElement, name: string) {
  const ini = initials(name);
  if (!ini) return;
  const a = document.createElement('span');
  a.className = `ws-av ws-av--${tone(name)}`;
  a.setAttribute('aria-hidden', 'true');
  a.textContent = ini;
  host.prepend(a);
}
// The name is the cell's first text, before any badge or date stamp.
function leadingText(el: HTMLElement): string {
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim()) return (n.textContent || '').trim();
    if (n.nodeType === Node.ELEMENT_NODE) {
      const e = n as HTMLElement;
      if (e.classList.contains('ws-person-name')) return (e.textContent || '').trim();
      if (e.matches('.ws-av, .ws-badge, .ws-allergy-badge, .ws-stamp, button, select, input')) continue;
      return '';
    }
  }
  return '';
}
function decoratePeople(root: ParentNode) {
  const cells: HTMLElement[] = [];
  root.querySelectorAll<HTMLElement>('td[data-label="Name"]').forEach((td) => {
    const panel = td.closest<HTMLElement>('[data-panel]')?.dataset.panel || '';
    if (PEOPLE_PANELS.includes(panel)) cells.push(td);
  });
  WHO_LABELS.forEach((l) => root.querySelectorAll<HTMLElement>(`td[data-label="${l}"]`).forEach((td) => cells.push(td)));
  cells.forEach((td) => {
    const host = td.querySelector<HTMLElement>(':scope > .ws-cell-v') || td;
    if (host.querySelector(':scope > .ws-av')) return;
    const name = leadingText(host);
    if (!name || name === '-' || /^\d/.test(name)) return;
    addAvatar(host, name);
  });
  // Admin People rows keep the name in its own span
  root.querySelectorAll<HTMLElement>('.ws-person-name').forEach((n) => {
    const td = n.closest<HTMLElement>('td');
    if (td && !td.querySelector(':scope > .ws-av')) addAvatar(td, (n.textContent || '').trim());
  });
}

// ---------- Empty lists ----------
function decorateEmpty(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('td.ws-empty, p.ws-empty').forEach((el) => {
    if (el.dataset.decor || el.hidden) return;
    el.dataset.decor = '1';
    el.classList.add('ws-empty--decor');
    const scope = el.closest<HTMLElement>('[data-subpanel]') || el.closest<HTMLElement>('.ws-panel');
    const launch = scope?.querySelector<HTMLButtonElement>('.ws-sheet-launch-btn');
    if (!launch || launch.closest('[hidden]') || /match|search/i.test(el.textContent || '')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ws-edit-btn ws-empty-add';
    b.textContent = '+ Add the first one';
    b.addEventListener('click', () => launch.click());
    el.append(b);
  });
}

// ---------- "x of y" progress ----------
function decorateProgress(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[data-fee-summary], [data-att-summary], [data-latt-summary]').forEach((s) => {
    // The bar sits right under the text: both go in one small wrapper.
    let bar = s.nextElementSibling as HTMLElement | null;
    if (!bar?.classList.contains('ws-progress')) {
      const wrap = document.createElement('span');
      wrap.className = 'ws-progress-wrap';
      s.before(wrap);
      wrap.append(s);
      bar = document.createElement('span');
      bar.className = 'ws-progress';
      bar.setAttribute('aria-hidden', 'true');
      bar.innerHTML = '<span></span>';
      wrap.append(bar);
    }
    const m = (s.textContent || '').match(/(\d+)\s+of\s+(\d+)/);
    const pct = m && +m[2] > 0 ? Math.min(100, Math.round((+m[1] / +m[2]) * 100)) : 0;
    bar.hidden = !m;
    (bar.firstElementChild as HTMLElement).style.width = `${pct}%`;
  });
}

// ---------- Phones: compact rows with a button that opens the rest ----------
// Fees: one line per member, Edit opens the amount. Ledger: category and
// amount, Details opens who added it, the receipt and Edit / delete.
function addRowToggle(tr: HTMLTableRowElement, label: string) {
  const td = document.createElement('td');
  td.className = 'ws-row-toggle';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ws-edit-btn';
  b.textContent = label;
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', () => {
    const open = !tr.classList.contains('is-open');
    tr.classList.toggle('is-open', open);
    b.textContent = open ? 'Close' : label;
    b.setAttribute('aria-expanded', String(open));
  });
  td.append(b);
  tr.append(td);
}
function decorateFees(root: ParentNode) {
  root.querySelectorAll<HTMLTableRowElement>('[data-panel="fees"] tbody tr').forEach((tr) => {
    if (tr.querySelector('[data-fee-amount]') && !tr.querySelector('.ws-row-toggle')) addRowToggle(tr, 'Edit');
  });
  root.querySelectorAll<HTMLTableRowElement>('.ws-table--entries tbody tr').forEach((tr) => {
    if (tr.querySelector('[data-fin-edit]') && !tr.querySelector('.ws-row-toggle')) addRowToggle(tr, 'Details');
  });
}

let queued = false;
function run() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    syncGroup();
    const panels = document.querySelector('.ws-panels');
    if (!panels) return;
    wrapCells(panels);
    decoratePeople(panels);
    decorateEmpty(panels);
    decorateProgress(panels);
    decorateFees(panels);
  });
}

// Belt and braces: after any click or change (a date, a month, a group, a
// tick), look again shortly after, once the page has redrawn.
function later() {
  if (!document.querySelector('.ws-panels')) return;
  setTimeout(run, 250);
  setTimeout(run, 1200);
}
document.addEventListener('click', later);
document.addEventListener('change', later);

let mo: MutationObserver | null = null;
export function initDecor() {
  mo?.disconnect();
  const panels = document.querySelector('.ws-panels');
  if (!panels) { delete document.body.dataset.group; return; }
  mo = new MutationObserver(run);
  mo.observe(panels, { subtree: true, childList: true, characterData: true });
  const sw = document.querySelector('.ws-group-switch');
  if (sw) mo.observe(sw, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  run();
}
