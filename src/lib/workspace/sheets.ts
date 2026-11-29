// Leaders Workspace and Admin: every add / edit form opens as a window
// (centred on laptops, sliding up from the bottom on phones) instead of
// sitting on the page. Presentation only: the page's own code still fills,
// saves and resets each form exactly as before. This file just listens:
//   - Edit buttons call form.scrollIntoView(), which here opens the window.
//   - A successful save calls form.reset(), which here closes it.
//   - Forms the page shows and hides itself (Cash Box, Leaders' edit form)
//     become windows whenever they're shown.

const TOGGLED = '[data-box-form], [data-lm-form]';

let backdrop: HTMLElement | null = null;

function openSheets(): HTMLFormElement[] {
  return [...document.querySelectorAll<HTMLFormElement>('form.ws-sheet')].filter((f) =>
    f.classList.contains('ws-sheet--toggle')
      ? !f.hidden && !f.classList.contains('ws-sheet--inline') && f.getClientRects().length > 0
      : f.classList.contains('is-open'),
  );
}

function sync() {
  // A shown form with no way to cancel is a required first step (setting
  // up the cash box): it stays on the page instead of opening as a window.
  document.querySelectorAll<HTMLFormElement>('form.ws-sheet--toggle').forEach((f) => {
    f.classList.toggle('ws-sheet--inline', !f.hidden && !cancelButton(f));
  });
  const any = openSheets().length > 0;
  if (backdrop) backdrop.hidden = !any;
  document.documentElement.classList.toggle('ws-sheet-open', any);
}

function cancelButton(form: HTMLFormElement): HTMLButtonElement | undefined {
  // Only buttons that are actually showing (not inside a hidden sub-form),
  // and the form's own "Cancel" first.
  const shown = [...form.querySelectorAll<HTMLButtonElement>('button[type="button"]')].filter((b) => !b.closest('[hidden]'));
  return shown.find((b) => b.classList.contains('ws-form-cancel'))
    || shown.find((b) => [...b.attributes].some((a) => a.name.startsWith('data-') && a.name.endsWith('cancel')));
}

function open(form: HTMLFormElement, tries = 0) {
  // A form in a tab that is still switching in: wait for it to show
  // (about a second at most) rather than dim the screen with nothing on it.
  if (form.closest('[hidden]')) {
    if (tries < 20) setTimeout(() => open(form, tries + 1), 50);
    return;
  }
  form.classList.add('is-open');
  sync();
  requestAnimationFrame(() => {
    form.scrollTop = 0;
    if (window.matchMedia('(min-width: 721px)').matches) {
      form.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="checkbox"]):not([type="file"]), select, textarea')?.focus({ preventScroll: true });
    }
  });
}

function close(form: HTMLFormElement) {
  // Cancel first where the form has one showing (it clears an edit in progress).
  const cancel = cancelButton(form);
  if (cancel) cancel.click();
  if (form.classList.contains('ws-sheet--toggle')) form.hidden = true;
  form.classList.remove('is-open');
  sync();
}

function setup(form: HTMLFormElement) {
  if (form.dataset.sheet) return;
  const toggled = form.matches(TOGGLED);
  const title = form.querySelector('.ws-member-form-title');
  if (!toggled && !title) return; // a form that belongs inline (e.g. Rate a function)
  form.dataset.sheet = '1';
  form.classList.add('ws-sheet', toggled ? 'ws-sheet--toggle' : 'ws-sheet--launch');
  form.setAttribute('role', 'dialog');
  form.setAttribute('aria-modal', 'true');

  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'ws-sheet-x';
  x.setAttribute('aria-label', 'Close');
  x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  x.addEventListener('click', () => close(form));
  form.prepend(x);

  if (toggled) {
    form.scrollIntoView = () => {};
    new MutationObserver(sync).observe(form, { attributes: true, attributeFilter: ['hidden'] });
    return;
  }

  // The button that opens it, where the form used to sit.
  const bar = document.createElement('div');
  bar.className = 'ws-sheet-launch';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-primary ws-sheet-launch-btn';
  btn.innerHTML = `<span aria-hidden="true">+</span> ${(title!.textContent || 'Add').trim()}`;
  btn.addEventListener('click', () => open(form));
  bar.append(btn);
  // data-launch-in="<selector>" puts the button in a control bar of the
  // same section instead of where the form sits.
  const host = form.dataset.launchIn ? form.closest('.ws-panel')?.querySelector(form.dataset.launchIn) : null;
  if (host) host.append(bar); else form.before(bar);
  // The explanation just above becomes the left side of the same row.
  const intro = host ? null : bar.previousElementSibling;
  if (intro?.matches('p.ws-att-hint:not([hidden])')) {
    const row = document.createElement('div');
    row.className = 'ws-intro-row';
    bar.before(row);
    row.append(intro, bar);
  }
  const syncBar = () => { bar.hidden = form.hidden; };
  syncBar();
  new MutationObserver(syncBar).observe(form, { attributes: true, attributeFilter: ['hidden'] });

  form.scrollIntoView = () => open(form);
  form.addEventListener('reset', () => { form.classList.remove('is-open'); sync(); });

  // Forms that clear their fields after saving instead of calling reset():
  // once the submit button comes back, a required field emptied means saved.
  form.addEventListener('submit', () => {
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const filled = [...form.querySelectorAll<HTMLInputElement>('input[required], textarea[required]')].filter((i) => i.value);
    if (!submit || !filled.length) return;
    const watch = new MutationObserver(() => {
      if (submit.disabled) return;
      watch.disconnect();
      if (filled.some((i) => !i.value)) { form.classList.remove('is-open'); sync(); }
    });
    watch.observe(submit, { attributes: true, attributeFilter: ['disabled'] });
    setTimeout(() => watch.disconnect(), 30000);
  });
}

export function initSheets() {
  if (!document.querySelector('.ws-panels')) return; // not the Workspace or Admin
  if (!backdrop || !document.body.contains(backdrop)) {
    backdrop = document.createElement('div');
    backdrop.className = 'ws-sheet-backdrop';
    backdrop.hidden = true;
    backdrop.addEventListener('click', () => openSheets().forEach(close));
    document.body.append(backdrop);
  }
  document.querySelectorAll<HTMLFormElement>('form.ws-member-form').forEach(setup);
  sync();
}

document.addEventListener('click', () => requestAnimationFrame(sync));

// After a save, the rows that are new or changed glow for a moment (and
// scroll into view), so it's clear what just happened. Nothing glows when a
// save fails, since nothing in the list changes.
function rowKey(tr: HTMLTableRowElement): string {
  const id = [...tr.attributes].find((a) => /^data-[\w-]*id$/.test(a.name));
  return id ? `${id.name}=${id.value}` : (tr.textContent || '').replace(/\s+/g, ' ').trim();
}
function snapshot(scope: Element): Map<string, string> {
  const m = new Map<string, string>();
  scope.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((tr) => {
    if (!tr.querySelector('td.ws-empty')) m.set(rowKey(tr), (tr.textContent || '').replace(/\s+/g, ' ').trim());
  });
  return m;
}
document.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement;
  if (!(form instanceof HTMLFormElement) || !form.closest('.ws-panels')) return;
  const scope = form.closest('[data-subpanel]') || form.closest('.ws-panel');
  if (!scope) return;
  const before = snapshot(scope);
  let timer = 0;
  const mo = new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const changed: HTMLTableRowElement[] = [];
      scope.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach((tr) => {
        if (tr.querySelector('td.ws-empty')) return;
        const text = (tr.textContent || '').replace(/\s+/g, ' ').trim();
        if (before.get(rowKey(tr)) !== text) changed.push(tr);
      });
      if (!changed.length || changed.length > 12) return; // nothing new, or a whole new list
      mo.disconnect();
      changed.forEach((tr) => { tr.classList.remove('ws-row-flash'); void tr.offsetWidth; tr.classList.add('ws-row-flash'); });
      const first = changed[0];
      const r = first.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 80) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => changed.forEach((tr) => tr.classList.remove('ws-row-flash')), 2000);
    }, 350);
  });
  mo.observe(scope, { subtree: true, childList: true, characterData: true });
  setTimeout(() => mo.disconnect(), 6000);
}, true);

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const top = openSheets().pop();
  if (top) { e.preventDefault(); close(top); }
});
