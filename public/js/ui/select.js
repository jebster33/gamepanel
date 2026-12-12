/* ------------------------------------------------------------- dropdowns */

// Every single-choice <select> in the panel gets a styled button and menu in
// place of the browser's own. The <select> stays in the page, hidden, as the
// source of truth: code keeps reading and setting .value and listening for
// "change" exactly as before, and the button follows along.
//
// Multi-selects (and ones with a size) stay native, as does anything inside an
// element with data-native-select.

const CHEVRON = '<svg class="gp-select-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const TICK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17 19 7"/></svg>';
const FILTER_AT = 12; // longer lists get a box to type in

const buttons = new WeakMap(); // select -> its button
let current = null; // the open menu
let uid = 0;

export function enhanceSelects() {
  scan(document.body);
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node.nodeType === 1) scan(node);
      for (const node of record.removedNodes) if (node.nodeType === 1) cleanup(node);
    }
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (current && !current.menu.contains(event.target) && !current.button.contains(event.target)) close();
    },
    true
  );
  window.addEventListener('resize', () => close());
  document.addEventListener(
    'scroll',
    (event) => {
      if (current && !current.menu.contains(event.target)) close();
    },
    true
  );
}

function scan(node) {
  const found = node.matches('select') ? [node] : node.querySelectorAll('select');
  for (const select of found) enhance(select);
}

/** A select taken out of the page on its own leaves its button behind; take that too. */
function cleanup(node) {
  const found = node.matches('select') ? [node] : node.querySelectorAll('select');
  for (const select of found) {
    const button = buttons.get(select);
    if (button?.isConnected && !select.isConnected) button.remove();
    if (current?.select === select) close();
  }
}

function labelFor(select) {
  if (select.getAttribute('aria-label')) return select.getAttribute('aria-label');
  const wrapping = select.closest('label');
  if (wrapping) return (wrapping.querySelector('span')?.textContent || wrapping.textContent || '').trim();
  if (select.id) {
    const label = document.querySelector(`label[for="${CSS.escape(select.id)}"]`);
    if (label) return label.textContent.trim();
  }
  return select.title || '';
}

function enhance(select) {
  if (buttons.has(select) || select.multiple || select.size > 1 || select.closest('[data-native-select]')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `gp-select ${select.className}`.trim();
  button.style.cssText = select.style.cssText;
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  const label = labelFor(select);
  if (label) button.setAttribute('aria-label', label);
  if (select.title) button.title = select.title;
  button.innerHTML = `<span class="gp-select-text"></span>${CHEVRON}`;
  buttons.set(select, button);
  select.after(button);
  select.classList.add('gp-select-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');

  const sync = () => {
    const option = select.options[select.selectedIndex];
    button.querySelector('.gp-select-text').textContent = option ? option.textContent : '';
    // Classes, hiding and inline style follow the select, so code that styles or hides it still works.
    const own = [...select.classList].filter((c) => c !== 'gp-select-native');
    const open = button.classList.contains('is-open');
    button.className = ['gp-select', ...own, open ? 'is-open' : '', !option || (option.value === '' && option.disabled) ? 'is-placeholder' : ''].filter(Boolean).join(' ');
    button.hidden = select.hidden;
    if (button.style.cssText !== select.style.cssText) button.style.cssText = select.style.cssText;
    button.disabled = select.disabled;
  };

  // Code that sets .value, .selectedIndex or .disabled moves the button too.
  for (const prop of ['value', 'selectedIndex', 'disabled']) {
    const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
    if (!native?.set) continue;
    Object.defineProperty(select, prop, {
      configurable: true,
      get() {
        return native.get.call(this);
      },
      set(value) {
        native.set.call(this, value);
        sync();
      },
    });
  }
  new MutationObserver(sync).observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'selected', 'label', 'class', 'style', 'hidden'] });
  select.addEventListener('change', sync);
  // A <label> click focuses the hidden select: pass that on to the button.
  select.addEventListener('focus', () => button.focus());

  button.addEventListener('click', () => (current?.select === select ? close() : openMenu(select, button)));
  button.addEventListener('keydown', (event) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key) && current?.select !== select) {
      event.preventDefault();
      openMenu(select, button);
    } else if (current?.select === select) menuKeys(event);
  });
  sync();
}

function choose(select, index) {
  if (index < 0) return;
  const changed = select.selectedIndex !== index;
  select.selectedIndex = index;
  if (changed) {
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function openMenu(select, button) {
  close();
  const id = `gp-select-${++uid}`;
  const menu = document.createElement('div');
  menu.className = 'gp-select-menu';
  menu.id = id;
  const long = select.options.length > FILTER_AT;
  menu.innerHTML = `${long ? '<input class="gp-select-filter" type="text" placeholder="Type to filter…" aria-label="Filter" spellcheck="false" autocomplete="off" />' : ''}<div class="gp-select-list" role="listbox" tabindex="-1"></div>`;
  document.body.appendChild(menu);
  button.setAttribute('aria-expanded', 'true');
  button.setAttribute('aria-controls', id);
  button.classList.add('is-open');

  const list = menu.querySelector('.gp-select-list');
  const filter = menu.querySelector('.gp-select-filter');
  current = { select, button, menu, list, filter, active: select.selectedIndex, typed: '', typedAt: 0 };

  const draw = () => {
    const q = (filter?.value || '').trim().toLowerCase();
    let html = '';
    let group = null;
    [...select.options].forEach((option, index) => {
      if (q && !option.textContent.toLowerCase().includes(q)) return;
      const parent = option.parentElement.tagName === 'OPTGROUP' ? option.parentElement : null;
      if (parent && parent !== group) html += `<div class="gp-select-group">${escapeHtml(parent.label)}</div>`;
      group = parent;
      if (option.hidden) return;
      const selected = index === select.selectedIndex;
      const disabled = option.disabled || parent?.disabled;
      html += `<div class="gp-select-opt${selected ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}" role="option" id="${id}-${index}" data-i="${index}" aria-selected="${selected}"${disabled ? ' aria-disabled="true"' : ''}><span class="gp-select-tick">${selected ? TICK : ''}</span><span>${escapeHtml(option.textContent)}</span></div>`;
    });
    list.innerHTML = html || '<div class="gp-select-empty">Nothing matches</div>';
    const visible = enabledOptions();
    if (!visible.includes(current.active)) current.active = visible[0] ?? -1;
    highlight();
  };
  current.draw = draw;
  draw();
  place(menu, button);

  list.addEventListener('pointermove', (event) => {
    const opt = event.target.closest('.gp-select-opt:not(.is-disabled)');
    if (opt && Number(opt.dataset.i) !== current.active) {
      current.active = Number(opt.dataset.i);
      highlight(false);
    }
  });
  list.addEventListener('click', (event) => {
    const opt = event.target.closest('.gp-select-opt:not(.is-disabled)');
    if (!opt) return;
    choose(select, Number(opt.dataset.i));
    close(true);
  });
  if (filter) {
    filter.addEventListener('input', draw);
    filter.addEventListener('keydown', menuKeys);
    filter.focus();
  }
}

function enabledOptions() {
  return [...current.list.querySelectorAll('.gp-select-opt:not(.is-disabled)')].map((el) => Number(el.dataset.i));
}

function highlight(scroll = true) {
  const { list, button, active } = current;
  list.querySelectorAll('.is-active').forEach((el) => el.classList.remove('is-active'));
  const el = list.querySelector(`[data-i="${active}"]`);
  if (!el) return button.removeAttribute('aria-activedescendant');
  el.classList.add('is-active');
  button.setAttribute('aria-activedescendant', el.id);
  if (scroll) el.scrollIntoView({ block: 'nearest' });
}

function menuKeys(event) {
  if (!current) return;
  const order = enabledOptions();
  const at = order.indexOf(current.active);
  const move = (to) => {
    event.preventDefault();
    if (!order.length) return;
    current.active = order[Math.max(0, Math.min(order.length - 1, to))];
    highlight();
  };
  switch (event.key) {
    case 'ArrowDown':
      return move(at + 1);
    case 'ArrowUp':
      return move(at - 1);
    case 'Home':
      return move(0);
    case 'End':
      return move(order.length - 1);
    case 'PageDown':
      return move(at + 8);
    case 'PageUp':
      return move(at - 8);
    case 'Enter':
      event.preventDefault();
      choose(current.select, current.active);
      return close(true);
    case 'Escape':
      event.preventDefault();
      event.stopPropagation();
      return close(true);
    case 'Tab':
      return close();
    case ' ':
      if (event.target === current.filter) return;
      event.preventDefault();
      choose(current.select, current.active);
      return close(true);
    default:
      // Typing jumps to the first option that starts with what was typed (when there is no filter box).
      if (event.key.length === 1 && !current.filter && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const now = Date.now();
        current.typed = now - current.typedAt > 700 ? event.key.toLowerCase() : current.typed + event.key.toLowerCase();
        current.typedAt = now;
        const hit = order.find((i) => current.select.options[i].textContent.trim().toLowerCase().startsWith(current.typed));
        if (hit !== undefined) {
          current.active = hit;
          highlight();
        }
      }
  }
}

/** Under the button, or above it when there is no room below; never wider than the window. */
function place(menu, button) {
  const r = button.getBoundingClientRect();
  const gap = 6;
  const width = Math.min(Math.max(r.width, 180), window.innerWidth - 16);
  menu.style.minWidth = `${width}px`;
  menu.style.maxWidth = `${Math.max(width, Math.min(420, window.innerWidth - 16))}px`;
  const below = window.innerHeight - r.bottom - gap - 8;
  const above = r.top - gap - 8;
  const up = below < 220 && above > below;
  menu.style.maxHeight = `${Math.max(120, Math.min(340, up ? above : below))}px`;
  const left = Math.min(Math.max(8, r.left), window.innerWidth - menu.offsetWidth - 8);
  menu.style.left = `${left}px`;
  if (up) {
    menu.style.bottom = `${window.innerHeight - r.top + gap}px`;
    menu.classList.add('is-up');
  } else menu.style.top = `${r.bottom + gap}px`;
}

function close(refocus = false) {
  if (!current) return;
  const { menu, button } = current;
  current = null;
  menu.remove();
  button.setAttribute('aria-expanded', 'false');
  button.removeAttribute('aria-activedescendant');
  button.removeAttribute('aria-controls');
  button.classList.remove('is-open');
  if (refocus) button.focus();
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
