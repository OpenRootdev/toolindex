'use strict';
// ToolIndex Accessibility Suite: high contrast, colorblind-safe palettes,
// layout-safe text scaling, simplified readable view, and keyboard-only navigation.
// Persists in localStorage (no account needed) and uses zero inline styles for strict CSP.
(() => {
  const STORAGE_KEY = 'toolindex:a11y:v1';
  const DEFAULTS = {
    contrast: 'default',   // 'default' | 'high-light' | 'high-dark'
    cvd: 'default',        // 'default' | 'rg' | 'by'
    scale: '100',          // '100' | '115' | '130' | '150'
    simple: false,         // Simplified / Readable View
    kbd: false,            // Keyboard Navigation Mode
    charKeys: true         // Single-character shortcuts (when kbd is on or anytime)
  };

  const make = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {...DEFAULTS};
      const parsed = JSON.parse(raw);
      return {
        contrast: ['default', 'high-light', 'high-dark'].includes(parsed.contrast) ? parsed.contrast : 'default',
        cvd: ['default', 'rg', 'by'].includes(parsed.cvd) ? parsed.cvd : 'default',
        scale: ['100', '115', '130', '150'].includes(String(parsed.scale)) ? String(parsed.scale) : '100',
        simple: Boolean(parsed.simple),
        kbd: Boolean(parsed.kbd),
        charKeys: parsed.charKeys !== false
      };
    } catch {
      return {...DEFAULTS};
    }
  }

  let state = loadState();

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }

  function announce(msg) {
    const el = document.getElementById('announcement');
    if (!el) return;
    el.textContent = '';
    requestAnimationFrame(() => { el.textContent = msg; });
  }

  function activeCount(s) {
    let n = 0;
    if (s.contrast !== 'default') n++;
    if (s.cvd !== 'default') n++;
    if (s.scale !== '100') n++;
    if (s.simple) n++;
    if (s.kbd) n++;
    return n;
  }

  function applyState(s) {
    const d = document.documentElement.dataset;
    if (s.contrast !== 'default') d.a11yContrast = s.contrast; else delete d.a11yContrast;
    if (s.cvd !== 'default') d.a11yCvd = s.cvd; else delete d.a11yCvd;
    if (s.scale !== '100') d.a11yScale = s.scale; else delete d.a11yScale;
    if (s.simple) d.a11ySimple = '1'; else delete d.a11ySimple;
    if (s.kbd) d.a11yKbd = '1'; else delete d.a11yKbd;
    if (s.kbd && s.charKeys) d.a11yCharKeys = '1'; else delete d.a11yCharKeys;

    const trigger = document.getElementById('a11y-trigger');
    if (trigger) {
      const count = activeCount(s);
      trigger.classList.toggle('is-active', count > 0);
      let badge = trigger.querySelector('.a11y-active-count');
      if (count > 0) {
        if (!badge) {
          badge = make('span', '', 'a11y-active-count');
          badge.setAttribute('aria-hidden', 'true');
          trigger.append(badge);
        }
        badge.textContent = String(count);
        trigger.setAttribute('aria-label', `Accessibility settings (${count} active)`);
      } else {
        badge?.remove();
        trigger.setAttribute('aria-label', 'Accessibility settings');
      }
    }
    syncModalControls();
  }

  function update(patch, note) {
    state = {...state, ...patch};
    saveState();
    applyState(state);
    if (note) announce(note);
  }

  function resetAll() {
    state = {...DEFAULTS};
    saveState();
    applyState(state);
    announce('Accessibility settings reset to default.');
  }

  // Modal dialog builder (created lazily once, reused cleanly)
  let modalEl = null;
  let helpEl = null;
  let lastTrigger = null;

  function focusablesIn(root) {
    return [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.hidden && el.offsetParent !== null);
  }

  function trapFocus(e, container) {
    if (e.key !== 'Tab') return;
    const list = focusablesIn(container);
    if (!list.length) return;
    const first = list[0], last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function syncModalControls() {
    if (!modalEl) return;
    for (const btn of modalEl.querySelectorAll('[data-a11y-set]')) {
      const [key, val] = btn.dataset.a11ySet.split(':');
      btn.setAttribute('aria-pressed', String(state[key] === val));
    }
    for (const cb of modalEl.querySelectorAll('[data-a11y-toggle]')) {
      const key = cb.dataset.a11yToggle;
      cb.checked = Boolean(state[key]);
    }
    const charWrap = modalEl.querySelector('[data-char-keys-wrap]');
    if (charWrap) charWrap.classList.toggle('is-muted', !state.kbd);
    const resetBtn = modalEl.querySelector('[data-a11y-reset]');
    if (resetBtn) resetBtn.disabled = activeCount(state) === 0 && state.charKeys === true;
  }

  function buildChoiceGroup(title, hint, key, options) {
    const sec = make('section', undefined, 'a11y-group');
    const h = make('h3', title);
    sec.append(h);
    if (hint) sec.append(make('p', hint, 'a11y-group-hint'));
    const row = make('div', undefined, 'a11y-seg');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', title);
    for (const opt of options) {
      const b = make('button', opt.label, 'a11y-seg-btn');
      b.type = 'button';
      b.dataset.a11ySet = `${key}:${opt.value}`;
      b.setAttribute('aria-pressed', String(state[key] === opt.value));
      b.onclick = () => update({[key]: opt.value}, `${title}: ${opt.label}`);
      row.append(b);
    }
    sec.append(row);
    return sec;
  }

  function buildToggleRow(id, title, desc, key) {
    const label = make('label', undefined, 'a11y-toggle-row');
    label.htmlFor = id;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = id;
    cb.checked = Boolean(state[key]);
    cb.dataset.a11yToggle = key;
    cb.onchange = () => update({[key]: cb.checked}, `${title} ${cb.checked ? 'enabled' : 'disabled'}`);
    const text = make('span', undefined, 'a11y-toggle-copy');
    text.append(make('strong', title), make('small', desc));
    label.append(cb, text);
    return label;
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    const backdrop = make('div', undefined, 'a11y-backdrop');
    backdrop.id = 'a11y-modal';
    backdrop.hidden = true;

    const dialog = make('div', undefined, 'a11y-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'a11y-dialog-title');

    const head = make('div', undefined, 'a11y-dialog-head');
    const titleWrap = make('div');
    const title = make('h2', 'Accessibility & Display');
    title.id = 'a11y-dialog-title';
    titleWrap.append(title, make('p', 'Saved in this browser — works with or without an account.', 'a11y-dialog-sub'));
    const closeBtn = make('button', '× Close', 'a11y-close-btn');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close accessibility settings');
    closeBtn.onclick = () => closeModal();
    head.append(titleWrap, closeBtn);

    const body = make('div', undefined, 'a11y-dialog-body');

    // Quick preset buttons
    const presetSec = make('section', undefined, 'a11y-group');
    presetSec.append(make('h3', 'Quick presets'));
    const presetRow = make('div', undefined, 'a11y-presets');
    const lowVision = make('button', 'Low vision (Large + High contrast + Simple)', 'a11y-preset-btn');
    lowVision.type = 'button';
    lowVision.onclick = () => update({contrast: 'high-light', scale: '130', simple: true}, 'Applied Low vision preset.');
    const darkRead = make('button', 'High contrast dark + Simple', 'a11y-preset-btn');
    darkRead.type = 'button';
    darkRead.onclick = () => update({contrast: 'high-dark', simple: true}, 'Applied High contrast dark preset.');
    const kbdPreset = make('button', 'Keyboard-only mode', 'a11y-preset-btn');
    kbdPreset.type = 'button';
    kbdPreset.onclick = () => update({kbd: true, charKeys: true}, 'Keyboard navigation mode enabled.');
    presetRow.append(lowVision, darkRead, kbdPreset);
    presetSec.append(presetRow);
    body.append(presetSec);

    body.append(
      buildChoiceGroup('Contrast', 'Solid canvas plus WCAG AAA text, borders, code blocks and focus outlines.', 'contrast', [
        {value: 'default', label: 'Default'},
        {value: 'high-light', label: 'High Contrast Light'},
        {value: 'high-dark', label: 'High Contrast Dark'}
      ]),
      buildChoiceGroup('Colorblind palette', 'Remap red/green or blue/yellow accents, badges and cards across all contrast modes.', 'cvd', [
        {value: 'default', label: 'Default'},
        {value: 'rg', label: 'Red-Green safe'},
        {value: 'by', label: 'Blue-Yellow safe'}
      ]),
      buildChoiceGroup('Text size', 'Scale page typography smoothly without clipping headers or cards.', 'scale', [
        {value: '100', label: '100%'},
        {value: '115', label: '115%'},
        {value: '130', label: '130%'},
        {value: '150', label: '150%'}
      ])
    );

    const modesSec = make('section', undefined, 'a11y-group');
    modesSec.append(make('h3', 'Reading & Keyboard'));
    modesSec.append(buildToggleRow(
      'a11y-simple-cb',
      'Simplified readable view',
      'Removes dotted/blueprint card backgrounds, expands truncated card summaries, widens line spacing and shows listing review details inline.',
      'simple'
    ));
    modesSec.append(buildToggleRow(
      'a11y-kbd-cb',
      'Keyboard navigation mode',
      'Strong focus outlines on every control plus I/J/K/L or Arrow keys (Up/Left/Down/Right) across all pages, Enter to open, P to preview, / to search, and ? for shortcuts.',
      'kbd'
    ));
    const charWrap = make('div', undefined, 'a11y-sub-toggle');
    charWrap.dataset.charKeysWrap = '1';
    charWrap.append(buildToggleRow(
      'a11y-charkeys-cb',
      'Enable single-character shortcuts (I, J, K, L, P, /, ?)',
      'Turn off if you use a screen reader or voice control with single-key commands. Tab, Arrow keys, Enter, Escape and Alt+A always work.',
      'charKeys'
    ));
    modesSec.append(charWrap);
    body.append(modesSec);

    const foot = make('div', undefined, 'a11y-dialog-foot');
    const resetBtn = make('button', 'Reset defaults', 'a11y-reset-btn');
    resetBtn.type = 'button';
    resetBtn.dataset.a11yReset = '1';
    resetBtn.onclick = resetAll;
    const footLinks = make('div', undefined, 'a11y-foot-links');
    const kbdHelpBtn = make('button', 'Keyboard shortcuts (?)', 'a11y-link-btn');
    kbdHelpBtn.type = 'button';
    kbdHelpBtn.onclick = () => { closeModal({restoreFocus: false}); openHelpModal(lastTrigger); };
    const docLink = make('a', 'Accessibility statement ↗');
    docLink.href = '/about/#accessibility';
    docLink.onclick = () => closeModal({restoreFocus: false});
    footLinks.append(kbdHelpBtn, docLink);
    foot.append(resetBtn, footLinks);

    dialog.append(head, body, foot);
    backdrop.append(dialog);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });
    dialog.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); return; }
      trapFocus(e, dialog);
    });

    document.body.append(backdrop);
    modalEl = backdrop;
    syncModalControls();
    return backdrop;
  }

  function openModal(trigger) {
    closeHelpModal({restoreFocus: false});
    const m = ensureModal();
    lastTrigger = trigger || document.activeElement;
    m.hidden = false;
    const btn = document.getElementById('a11y-trigger');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    syncModalControls();
    m.querySelector('.a11y-close-btn')?.focus();
  }

  function closeModal({restoreFocus = true} = {}) {
    if (!modalEl || modalEl.hidden) return;
    modalEl.hidden = true;
    const btn = document.getElementById('a11y-trigger');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (restoreFocus && lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus({preventScroll: true});
    }
  }

  // Keyboard shortcuts help modal (?)
  function ensureHelpModal() {
    if (helpEl) return helpEl;
    const backdrop = make('div', undefined, 'a11y-backdrop');
    backdrop.id = 'a11y-kbd-help';
    backdrop.hidden = true;

    const dialog = make('div', undefined, 'a11y-dialog a11y-help-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'a11y-help-title');

    const head = make('div', undefined, 'a11y-dialog-head');
    const title = make('h2', 'Keyboard Shortcuts');
    title.id = 'a11y-help-title';
    const closeBtn = make('button', '× Close', 'a11y-close-btn');
    closeBtn.type = 'button';
    closeBtn.onclick = () => closeHelpModal();
    head.append(title, closeBtn);

    const body = make('div', undefined, 'a11y-dialog-body');
    const rows = [
      ['Tab / Shift+Tab', 'Move forward or backward through interactive elements'],
      ['Escape', 'Close open dialogs, menus, previews, lightboxes or tooltips'],
      ['Alt + A', 'Open Accessibility & Display settings from any page'],
      ['/', 'Focus the tool search box (Browse)'],
      ['I / K or ↑ / ↓', 'Move Up or Down across cards, links and sections on any page (Keyboard mode)'],
      ['J / L or ← / →', 'Move Left or Right across cards and controls on any page (Keyboard mode)'],
      ['Enter', 'Open or activate the focused card, link or button'],
      ['P', 'Toggle inline preview for the active listing card'],
      ['?', 'Open this keyboard shortcuts guide']
    ];
    const table = make('table', undefined, 'a11y-kbd-table');
    const tbody = document.createElement('tbody');
    for (const [keys, desc] of rows) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.append(make('kbd', keys));
      const td = make('td', desc);
      tr.append(th, td);
      tbody.append(tr);
    }
    table.append(tbody);
    body.append(table);
    body.append(make('p', 'Tip: You can turn off single-character keys (I, J, K, L, P, /, ?) inside Accessibility settings if they conflict with assistive tech.', 'a11y-group-hint'));

    dialog.append(head, body);
    backdrop.append(dialog);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeHelpModal(); });
    dialog.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeHelpModal(); return; }
      trapFocus(e, dialog);
    });
    document.body.append(backdrop);
    helpEl = backdrop;
    return backdrop;
  }

  function openHelpModal(trigger) {
    closeModal({restoreFocus: false});
    const h = ensureHelpModal();
    lastTrigger = trigger || document.activeElement;
    h.hidden = false;
    h.querySelector('.a11y-close-btn')?.focus();
  }

  function closeHelpModal({restoreFocus = true} = {}) {
    if (!helpEl || helpEl.hidden) return;
    helpEl.hidden = true;
    if (restoreFocus && lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus({preventScroll: true});
    }
  }

  // Spatial 2D keyboard navigation (I/J/K/L + Arrow keys) across grids and all pages
  let activeCard = null;
  const GRID_CARD_SEL = '#listings .listing, .people-grid .person, .submit-methods .submit-method, .ws-boost-plans .ws-plan-card[tabindex]';
  const PAGE_FOCUS_SEL = 'main a[href], main button:not([disabled]), main summary, main [tabindex="0"], header a[href], header button:not([disabled])';

  function visibleEls(selector) {
    return [...document.querySelectorAll(selector)].filter(el => {
      if (el.hidden || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
  }

  function setActiveCard(card) {
    if (activeCard && activeCard !== card) activeCard.classList.remove('a11y-card-active');
    activeCard = card || null;
    if (!activeCard) return;
    activeCard.classList.add('a11y-card-active');
    const target = activeCard.matches('a, button, [tabindex="0"]')
      ? activeCard
      : (activeCard.querySelector('h2 a, h3 a, a[href], button:not([disabled])') || activeCard);
    if (target && typeof target.focus === 'function') target.focus({preventScroll: false});
    activeCard.scrollIntoView({block: 'nearest', behavior: 'auto'});
  }

  function pickSpatial(fromEl, candidates, dir) {
    const fr = fromEl.getBoundingClientRect();
    const fcx = fr.left + fr.width / 2;
    const fcy = fr.top + fr.height / 2;
    let best = null;
    let bestScore = Infinity;
    for (const el of candidates) {
      if (el === fromEl) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = cx - fcx;
      const dy = cy - fcy;
      let primary = 0, cross = 0;
      if (dir === 'up') {
        if (dy >= -8) continue;
        primary = -dy; cross = Math.abs(dx);
      } else if (dir === 'down') {
        if (dy <= 8) continue;
        primary = dy; cross = Math.abs(dx);
      } else if (dir === 'left') {
        if (dx >= -8) continue;
        primary = -dx; cross = Math.abs(dy);
      } else if (dir === 'right') {
        if (dx <= 8) continue;
        primary = dx; cross = Math.abs(dy);
      }
      const score = primary + cross * 2.4;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    return best;
  }

  function moveDirection(dir) {
    const cards = visibleEls(GRID_CARD_SEL);
    const focused = document.activeElement;
    const focusedCard = focused?.closest?.(GRID_CARD_SEL) || null;

    // 1. Inside a card grid (or starting on a grid page when nothing else in header/controls is focused)
    if (cards.length && (focusedCard || !focused || focused === document.body || focused.id === 'main')) {
      const current = focusedCard || (activeCard && activeCard.isConnected && !activeCard.hidden ? activeCard : null);
      if (!current) {
        setActiveCard(dir === 'up' || dir === 'left' ? cards[cards.length - 1] : cards[0]);
        return;
      }
      if (dir === 'left' || dir === 'right') {
        const idx = cards.indexOf(current);
        const nextIdx = Math.max(0, Math.min(cards.length - 1, idx + (dir === 'right' ? 1 : -1)));
        setActiveCard(cards[nextIdx]);
        return;
      }
      const spatial = pickSpatial(current, cards, dir);
      if (spatial) { setActiveCard(spatial); return; }
      // Fallback: if moving up past the top row of the grid, step into controls/header above
    }

    // 2. General spatial navigation across interactive elements on ANY page
    if (activeCard) { activeCard.classList.remove('a11y-card-active'); activeCard = null; }
    const pool = visibleEls(PAGE_FOCUS_SEL);
    if (!pool.length) {
      if (dir === 'up' || dir === 'down') window.scrollBy({top: dir === 'down' ? 220 : -220, behavior: 'auto'});
      return;
    }
    const anchor = focused && pool.includes(focused) ? focused : null;
    if (!anchor) {
      const firstInMain = pool.find(el => el.closest('main')) || pool[0];
      firstInMain.focus({preventScroll: false});
      firstInMain.scrollIntoView({block: 'nearest', behavior: 'auto'});
      return;
    }
    const nextEl = pickSpatial(anchor, pool, dir);
    if (nextEl) {
      const cardParent = nextEl.closest?.(GRID_CARD_SEL);
      if (cardParent) { setActiveCard(cardParent); return; }
      nextEl.focus({preventScroll: false});
      nextEl.scrollIntoView({block: 'nearest', behavior: 'auto'});
    } else if (dir === 'up' || dir === 'down') {
      window.scrollBy({top: dir === 'down' ? 220 : -220, behavior: 'auto'});
    }
  }

  function isEditable(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function modalIsOpen() {
    return Boolean((modalEl && !modalEl.hidden) || (helpEl && !helpEl.hidden) ||
      document.querySelector('.cl-modal-backdrop, .media-lightbox:not([hidden])'));
  }

  // Wire triggers
  const triggerBtn = document.getElementById('a11y-trigger');
  if (triggerBtn) {
    triggerBtn.addEventListener('click', () => {
      if (modalEl && !modalEl.hidden) closeModal();
      else openModal(triggerBtn);
    });
  }
  document.addEventListener('click', e => {
    const openBtn = e.target.closest?.('[data-open-a11y]');
    if (openBtn) { e.preventDefault(); openModal(openBtn); return; }
    // Make info-tip buttons toggleable on click/Enter too (not only hover)
    const tipBtn = e.target.closest?.('.info-tip-btn');
    if (tipBtn) {
      const wrap = tipBtn.closest('.info-tip-wrap');
      if (wrap) {
        const wasOpen = wrap.classList.contains('is-pinned');
        for (const w of document.querySelectorAll('.info-tip-wrap.is-pinned')) w.classList.remove('is-pinned');
        if (!wasOpen) wrap.classList.add('is-pinned');
      }
      return;
    }
    if (!e.target.closest?.('.info-tip-wrap')) {
      for (const w of document.querySelectorAll('.info-tip-wrap.is-pinned')) w.classList.remove('is-pinned');
    }
  });

  // Global keyboard handler
  document.addEventListener('keydown', e => {
    // Alt+A opens/closes Accessibility panel anywhere (even in inputs)
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      if (modalEl && !modalEl.hidden) closeModal();
      else openModal(document.activeElement);
      return;
    }
    if (e.key === 'Escape') {
      for (const w of document.querySelectorAll('.info-tip-wrap.is-pinned')) w.classList.remove('is-pinned');
      const openAwardPop = document.querySelector('.award-popover:not([hidden])');
      if (openAwardPop) {
        openAwardPop.hidden = true;
        const trig = openAwardPop.closest('.award-menu-host')?.querySelector('.award-trigger');
        if (trig) { trig.setAttribute('aria-expanded', 'false'); trig.focus(); }
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target) || modalIsOpen()) return;

    // Arrow keys work in Keyboard mode even when single-character keys are turned off
    const arrowMap = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right'};
    if (state.kbd && arrowMap[e.key]) {
      e.preventDefault();
      moveDirection(arrowMap[e.key]);
      return;
    }
    if (!state.charKeys) return;

    if (e.key === '?') {
      e.preventDefault();
      openHelpModal(document.activeElement);
      return;
    }
    if (e.key === '/') {
      const search = document.getElementById('search');
      if (search) { e.preventDefault(); search.focus(); search.select(); }
      return;
    }
    if (!state.kbd) return;

    const k = e.key.toLowerCase();
    if (k === 'i') { e.preventDefault(); moveDirection('up'); }
    else if (k === 'k') { e.preventDefault(); moveDirection('down'); }
    else if (k === 'j') { e.preventDefault(); moveDirection('left'); }
    else if (k === 'l') { e.preventDefault(); moveDirection('right'); }
    else if (k === 'p') {
      const card = document.activeElement?.closest?.('#listings .listing') || activeCard;
      const prevBtn = card?.querySelector('.preview-btn');
      if (prevBtn) { e.preventDefault(); prevBtn.click(); }
    }
  });

  // Expose small hook for testing/inspection
  window.ToolIndexA11y = {
    get: () => ({...state}),
    set: update,
    reset: resetAll,
    open: () => openModal(document.getElementById('a11y-trigger'))
  };

  applyState(state);
})();
