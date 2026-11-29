// Leaders Workspace and Admin: any table wider than the screen gets a line
// above it saying it scrolls sideways, and a soft shadow on the edge that
// has more to see. Presentation only.

const touch = () => window.matchMedia('(pointer: coarse)').matches;

function update(wrap: HTMLElement) {
  const more = wrap.scrollWidth - wrap.clientWidth > 4 && wrap.getClientRects().length > 0;
  let hint = wrap.previousElementSibling as HTMLElement | null;
  if (!hint?.classList.contains('ws-swipe-hint')) hint = null;
  if (!more) {
    hint?.remove();
    // toggle(name, false) leaves the class attribute alone when it's already off,
    // so this doesn't re-trigger the observer below.
    wrap.classList.toggle('is-scrollable', false);
    wrap.classList.toggle('can-left', false);
    wrap.classList.toggle('can-right', false);
    return;
  }
  if (!hint) {
    hint = document.createElement('p');
    hint.className = 'ws-swipe-hint';
    hint.setAttribute('aria-hidden', 'true');
    wrap.before(hint);
  }
  const text = touch() ? 'Swipe sideways to see more columns' : 'Scroll sideways to see more columns';
  if (hint.textContent !== text) hint.textContent = text;
  wrap.classList.toggle('is-scrollable', true);
  wrap.classList.toggle('can-left', wrap.scrollLeft > 2);
  wrap.classList.toggle('can-right', wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 2);
  if (!wrap.dataset.swipeBound) {
    wrap.dataset.swipeBound = '1';
    wrap.addEventListener('scroll', () => update(wrap), { passive: true });
  }
}

let queued = false;
function scan() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    document.querySelectorAll<HTMLElement>('.ws-table-wrap').forEach(update);
  });
}

let mo: MutationObserver | null = null;
export function initTables() {
  mo?.disconnect();
  const root = document.querySelector('.ws-panels');
  if (!root) return; // not the Workspace or Admin
  mo = new MutationObserver(scan);
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  scan();
}
window.addEventListener('resize', () => { if (document.querySelector('.ws-panels')) scan(); });
document.addEventListener('click', () => { if (document.querySelector('.ws-panels')) scan(); });
