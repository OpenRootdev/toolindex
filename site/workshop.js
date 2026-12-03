'use strict';
// Shows the signed-in maker what they need to enter next week's workshop, and lets them enter.
(() => {
  const box = document.getElementById('workshop-me'); if (!box) return;
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const render = async () => {
    const r = await fetch('/api/workshop', {credentials: 'same-origin'}); if (!r.ok) return;
    const s = await r.json(), me = s.me, parts = [];
    if (!me) { const a = make('a', 'Sign in to enter a tool'); a.href = '/account/sign-in/?next=%2Fworkshop%2F'; parts.push(a); }
    else if (!me.profile) { const a = make('a', 'Create your profile to enter'); a.href = '/account/'; parts.push(a); }
    else if (me.entered) parts.push(make('p', 'You entered ' + me.entered + ' for ' + s.next + '. Good luck.', 'entered'));
    else if (!me.tools.length) parts.push(make('p', 'You need an approved tool of your own to enter. Submit one from your account, or link GitHub to claim tools hosted under your account.', 'hint'));
    else {
      parts.push(make('p', 'Your accepted reviews from the last 7 days: ' + me.reviewsAvailable + ' of ' + me.reviewsNeeded + ' needed.', 'hint'));
      const form = make('form', undefined, 'workshop-enter'), label = make('label', 'Tool to enter'), select = make('select'), send = make('button', 'Enter for ' + s.next, 'button'), note = make('p', undefined, 'hint');
      note.setAttribute('role', 'status');
      for (const t of me.tools) select.append(new Option(t.name, t.id));
      label.append(select); send.disabled = me.reviewsAvailable < me.reviewsNeeded;
      form.append(label, send, note);
      form.onsubmit = async e => {
        e.preventDefault(); send.disabled = true;
        try {
          const res = await fetch('/api/workshop/enter', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({toolId: select.value})});
          const d = await res.json(); if (!res.ok) throw new Error(d.error || 'Could not enter.');
          location.reload();
        } catch (err) { note.textContent = err.message; send.disabled = false; }
      };
      parts.push(form);
    }
    if (me?.running) parts.push(make('p', 'Your tool ' + me.running + ' is competing this week.', 'entered'));
    box.replaceChildren(...parts);
  };
  render().catch(() => {});
})();
