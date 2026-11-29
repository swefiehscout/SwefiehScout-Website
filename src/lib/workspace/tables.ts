// Leaders Workspace and Admin: any table wider than the screen gets a line
// above it saying it scrolls sideways, and a soft shadow on the edge that
// has more to see. Presentation only.

const touch = () => window.matchMedia('(pointer: coarse)').matches;

function update(wrap: HTMLElement) {
  const more = wrap.scrollWidth - wrap.clientWidth > 4 && wrap.getClientRects().length > 0;
  let hint = wrap.previousElementSibling as HTMLElement | null;
  if (!hint?.classList.contains('ws-swipe-hint')) hint = null;
  if (!more) { hint?.remove(); wrap.classList.remove('is-scrollable', 'can-left', 'can-right'); return; }
  if (!hint) {
    hint = document.createElement('p');
    hint.className = 'ws-swipe-hint';
    hint.setAttribute('aria-hidden', 'true');
    wrap.before(hint);
  }
  const text = touch() ? 'Swipe sideways to see more columns' : 'Scroll sideways to see more columns';
  if (hint.textContent !== text) hint.textContent = text;
  wrap.classList.add('is-scrollable');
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
  const root = document.querySelector('.ws-panels') || document.body;
  mo = new MutationObserver(scan);
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  scan();
}
window.addEventListener('resize', scan);
document.addEventListener('click', scan);
