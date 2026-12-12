/* ------------------------------------------------------ settings: tabs */

// The settings page used to be one long list. Each card now belongs to a
// category, chosen from the tabs along the top; the System card stays at the
// bottom of every one. Cards that other modules add later (log retention,
// extensions and the like) are sorted the moment they appear.

export const SETTINGS_TABS = [
  ['general', 'General'],
  ['alerts', 'Alerts'],
  ['network', 'Network'],
  ['backups', 'Backups'],
  ['security', 'Security'],
  ['integrations', 'Integrations'],
];

/** Which tab each card (by id) lives on. Anything not listed goes on General. */
export const CARD_TAB = {
  general: 'general',
  runtime: 'general',
  limits: 'general',
  updates: 'general',
  events: 'general',
  'log-rules': 'general',

  notifications: 'alerts',
  'settings-notify-prefs': 'alerts',
  reports: 'alerts',
  'discord-bot': 'alerts',

  bridge: 'network',
  https: 'network',
  sftp: 'network',
  hosting: 'network',
  vpn: 'network',
  wizard: 'network',
  'status-page': 'network',

  'backup-checks': 'backups',
  backups: 'backups',
  cloud: 'backups',
  'node-copies': 'backups',

  password: 'security',
  oauth: 'security',
  security2: 'security',

  integrations: 'integrations',
  'config-sync': 'integrations',
  'servers-file': 'integrations',
  extensions: 'integrations',
};

const PINNED = 'system';
const KEY = 'gp-settings-tab';

export const tabFor = (cardId) => CARD_TAB[cardId] || 'general';

/**
 * Sort the cards in `body` under the tab bar `bar`. `section` comes from the
 * address (#/settings/<tab or card>): a tab opens that tab, a card opens its
 * tab and scrolls to it.
 */
export function mountSettingsTabs(bar, body, section) {
  let active = SETTINGS_TABS.some(([id]) => id === section) ? section : section ? tabFor(section) : sessionStorage.getItem(KEY) || 'general';
  if (!SETTINGS_TABS.some(([id]) => id === active)) active = 'general';

  bar.innerHTML = SETTINGS_TABS.map(([id, label]) => `<button type="button" class="tab" role="tab" data-tab="${id}" id="settings-tab-${id}" aria-controls="settings-body">${label}</button>`).join('');

  const cards = () => [...body.querySelectorAll('.card')].filter((el) => !el.parentElement.closest('.card'));
  const apply = () => {
    for (const card of cards()) {
      if (card.id === PINNED) continue;
      card.dataset.tab ||= tabFor(card.id);
      card.hidden = card.dataset.tab !== active;
    }
    for (const btn of bar.querySelectorAll('[data-tab]')) {
      const on = btn.dataset.tab === active;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
      btn.tabIndex = on ? 0 : -1;
    }
    body.setAttribute('aria-labelledby', `settings-tab-${active}`);
  };

  const select = (id, focus = false) => {
    active = id;
    sessionStorage.setItem(KEY, id);
    // Keep the address in step without reloading the page.
    history.replaceState(null, '', `#/settings/${id}`);
    apply();
    if (focus) bar.querySelector(`[data-tab="${id}"]`)?.focus();
    // Scrolled far down a long tab? Start the new one from its top.
    const head = bar.previousElementSibling;
    if (head && head.getBoundingClientRect().bottom < 0) head.scrollIntoView({ block: 'start' });
  };

  bar.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-tab]');
    if (btn) select(btn.dataset.tab);
  });
  bar.addEventListener('keydown', (event) => {
    const ids = SETTINGS_TABS.map(([id]) => id);
    const at = ids.indexOf(active);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ids.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    select(ids[(to + ids.length) % ids.length], true);
  });

  // Cards added later get sorted too.
  new MutationObserver(() => apply()).observe(body, { childList: true, subtree: true });
  apply();

  if (section && !SETTINGS_TABS.some(([id]) => id === section)) requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
