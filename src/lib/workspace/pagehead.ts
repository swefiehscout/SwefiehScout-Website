// Leaders Workspace and Admin: a plain title at the top of the content,
// naming the open tab (and the group being viewed, where there is one).
// Presentation only; it reads the tab and group buttons, never changes them.

function label(el: Element | null): string {
  if (!el) return '';
  const c = el.cloneNode(true) as HTMLElement;
  c.querySelectorAll('.ws-tab-badge, svg').forEach((n) => n.remove());
  return (c.textContent || '').replace(/\s+/g, ' ').trim();
}

let mo: MutationObserver | null = null;
export function initPageHead() {
  const panels = document.querySelector('.ws-panels');
  const tabs = document.querySelector('.ws-tabs');
  if (!panels || !tabs) return;
  let head = panels.querySelector<HTMLElement>(':scope > .ws-pagehead');
  if (!head) {
    head = document.createElement('div');
    head.className = 'ws-pagehead';
    head.innerHTML = '<p class="ws-pagehead-group"></p><h1 class="ws-pagehead-title"></h1>';
    panels.prepend(head);
  }
  const groupEl = head.querySelector('.ws-pagehead-group') as HTMLElement;
  const titleEl = head.querySelector('.ws-pagehead-title') as HTMLElement;
  const update = () => {
    const title = label(tabs.querySelector('.ws-tab--active'));
    const group = label(document.querySelector('.ws-group-switch .curr-tab--active'))
      || label(document.querySelector('.ws-group-switch .ws-single-group'));
    if (titleEl.textContent !== title) titleEl.textContent = title;
    if (groupEl.textContent !== group) groupEl.textContent = group;
    groupEl.hidden = !group;
    head!.hidden = !title;
  };
  update();
  mo?.disconnect();
  mo = new MutationObserver(update);
  mo.observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  const sw = document.querySelector('.ws-group-switch');
  if (sw) mo.observe(sw, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}
