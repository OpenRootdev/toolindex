'use strict';
// Visitor analytics with PostHog (EU cloud), cookieless: no cookies or local storage,
// no identification and no session recording. Unique visitors are counted by
// PostHog with a daily rotating server-side hash, so nothing needs a consent banner.
(() => {
  const KEY = 'phc_rcYWww3ZDLrJjpexfGqSFHReRTR4G55wt22RGFVJn7Nr'; // public project key, safe to publish
  const API = 'https://eu.i.posthog.com';
  const ASSETS = 'https://eu-assets.i.posthog.com';
  if (!KEY.startsWith('phc_') || navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return;
  let testing = false;
  try { testing = localStorage.getItem('toolindex-analytics-test') === '1'; } catch { /* storage blocked */ }
  if (!/^(www\.)?toolindex\.org$/.test(location.hostname) && !testing) return;

  // The standard PostHog loader queue: calls made before array.js arrives are replayed by it.
  const ph = window.posthog = [];
  ph._i = [];
  ph.__SV = 1;
  ph.init = (key, config, name) => ph._i.push([key, config, name]);
  for (const method of ['capture', 'register', 'register_for_session', 'opt_out_capturing', 'opt_in_capturing'])
    ph[method] = (...args) => ph.push([method, ...args]);
  const loader = document.createElement('script');
  loader.async = true;
  loader.crossOrigin = 'anonymous';
  loader.src = ASSETS + '/static/array.js';
  document.head.append(loader);

  ph.init(KEY, {
    api_host: API,
    ui_host: 'https://eu.posthog.com',
    cookieless_mode: 'always',
    autocapture: false,
    capture_pageview: true,
    capture_pageleave: true,
    disable_session_recording: true,
    disable_surveys: true,
    disable_web_experiments: true,
    disable_product_tours: true,
    disable_conversations: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: false,
    capture_performance: { web_vitals: true, network_timing: false },
    mask_all_text: true,
    mask_all_element_attributes: true,
    person_profiles: 'never'
  });

  // Detect AI assistant referrals (referrer host OR utm_source tag like ChatGPT's utm_source=chatgpt.com / openai).
  // Cookieless & anonymous: no storage or user IDs, just tags events so PostHog can chart AI referral traffic.
  const detectAiReferral = () => {
    const utm = (new URLSearchParams(location.search).get('utm_source') || '').toLowerCase().trim();
    let refHost = '';
    try { refHost = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ''; } catch {}
    const hostRules = [
      ['chatgpt', /(^|\.)(chatgpt\.com|chat\.openai\.com)$/],
      ['claude', /(^|\.)claude\.ai$/],
      ['perplexity', /(^|\.)perplexity\.ai$/],
      ['gemini', /(^|\.)gemini\.google\.com$/],
      ['copilot', /(^|\.)(copilot\.microsoft\.com|edgeservices\.bing\.com)$/],
      ['mistral', /(^|\.)mistral\.ai$/],
      ['grok', /(^|\.)grok\.com$/],
      ['you', /(^|\.)you\.com$/],
      ['phind', /(^|\.)phind\.com$/],
      ['kagi', /(^|\.)kagi\.com$/]
    ];
    for (const [name, re] of hostRules) if (refHost && re.test(refHost)) return { engine: name, signal: 'referrer', host: refHost };
    const utmRules = [
      ['chatgpt', /^(chatgpt(\.com)?|openai)$/],
      ['claude', /^claude(\.ai)?$/],
      ['perplexity', /^perplexity(\.ai)?$/],
      ['gemini', /^gemini(\.google\.com)?$/],
      ['copilot', /^copilot(\.microsoft\.com)?$/],
      ['mistral', /^mistral(\.ai)?$/],
      ['grok', /^grok(\.com)?$/]
    ];
    for (const [name, re] of utmRules) if (utm && re.test(utm)) return { engine: name, signal: 'utm', host: refHost || utm };
    return null;
  };
  const aiRef = detectAiReferral();

  const body = document.body.dataset;
  const detail = document.querySelector('main [data-tool-id]');
  const page = {
    page_type: body.page || 'other',
    is_ai_referral: Boolean(aiRef),
    ...(aiRef ? { ai_referrer: aiRef.engine, ai_referral_signal: aiRef.signal } : {})
  };
  if (body.page === 'detail' && detail) {
    page.tool_id = detail.dataset.toolId;
    const home = document.querySelector('.listing[data-tool-id="' + CSS.escape(page.tool_id) + '"]');
    if (home) { page.tool_category = home.dataset.category; page.tool_type = home.dataset.type; }
  }
  ph.register(page);
  // window.posthog is the queue until array.js loads, then the real client; always use the current one.
  // sendBeacon lets a click event leave even when the page is navigating away.
  const track = (event, props) => window.posthog.capture(event, props, { transport: 'sendBeacon' });
  if (aiRef) {
    track('ai_referral_landing', {
      ai_referrer: aiRef.engine, ai_referral_signal: aiRef.signal,
      ai_referrer_host: aiRef.host, landing_path: location.pathname
    });
  }

  // Which link on a tool page people follow: install, repository, docs, release.
  const linkKind = link => {
    const text = link.textContent.toLowerCase(), href = link.href;
    if (link.classList.contains('button') || /download|install|get |add to/.test(text)) return 'install';
    if (link.classList.contains('review-link') || /source|repository/.test(text)) return 'repository';
    if (/release/.test(text)) return 'release';
    if (/doc|guide|readme|usage/.test(text)) return 'docs';
    if (/website|homepage|site/.test(text)) return 'website';
    return /github\.com/.test(href) ? 'github' : 'other';
  };

  document.addEventListener('click', e => {
    const link = e.target.closest('a[href]');
    const copy = e.target.closest('button.copy[data-copy-target]');
    if (copy) {
      const target = copy.dataset.copyTarget;
      track(/^copy-badge-/.test(target) ? 'badge_code_copied' : 'install_command_copied',
        { tool_id: page.tool_id || null, copy_target: target });
      return;
    }
    if (!link) return;
    const url = new URL(link.href, location.href);
    const card = link.closest('.listing[data-tool-id]');
    if (card && url.origin === location.origin && /\/tools\//.test(url.pathname)) {
      const shown = [...document.querySelectorAll('#listings .listing:not([hidden])')];
      track('listing_opened', {
        tool_id: card.dataset.toolId, tool_category: card.dataset.category, tool_type: card.dataset.type,
        position: shown.indexOf(card) + 1, search_query: document.querySelector('#search')?.value || '',
        category_filter: document.querySelector('#categories [aria-pressed="true"]')?.textContent?.trim() || 'All',
        type_filter: document.querySelector('#tool-type')?.value || 'All',
        sort_order: document.querySelector('#sort-order')?.value || 'random'
      });
    } else if (url.origin !== location.origin) {
      track('outbound_link_clicked', {
        tool_id: page.tool_id || card?.dataset.toolId || null,
        link_kind: page.tool_id ? linkKind(link) : 'site',
        link_host: url.hostname, link_url: url.origin + url.pathname
      });
    }
  }, { capture: true });

  // Searches, once the visitor pauses typing, with how many tools matched.
  const search = document.querySelector('#search');
  if (search) {
    let timer;
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const query = search.value.trim().toLowerCase();
        if (query.length < 2) return;
        const results = document.querySelectorAll('#listings .listing:not([hidden])').length;
        track('search_performed', { search_query: query.slice(0, 100), result_count: results, no_results: results === 0 });
      }, 1200);
    });
  }
  for (const [selector, name] of [['#tool-type', 'type'], ['#sort-order', 'sort']]) {
    document.querySelector(selector)?.addEventListener('change', e => track('filter_changed', { filter: name, value: e.target.value }));
  }
  document.querySelector('#categories')?.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (button) track('filter_changed', { filter: 'category', value: button.textContent.trim() });
  });
})();
