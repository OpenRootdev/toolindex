'use strict';
// Workshop page: weekly competition entry + emerald listing boost bidding.
(() => {
  const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };

  // 1. Weekly competition entry box
  const box = document.getElementById('workshop-me');
  if (box) {
    (async () => {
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
    })().catch(() => {});
  }

  // 2. Listing boosts & competitive spot bidding form
  const boostFormHost = document.getElementById('workshop-boost-form');
  if (boostFormHost) {
    (async () => {
      const r = await fetch('/api/workshop/boosts', {credentials: 'same-origin'}); if (!r.ok) return;
      const data = await r.json(), me = data.me;
      if (!me) { const a = make('a', 'Sign in to boost one of your listings'); a.href = '/account/sign-in/?next=%2Fworkshop%2F'; boostFormHost.replaceChildren(a); return; }
      if (!me.profile) { const a = make('a', 'Create your profile to boost listings'); a.href = '/account/'; boostFormHost.replaceChildren(a); return; }
      if (!me.tools.length) { boostFormHost.replaceChildren(make('p', 'Publish a tool (or link GitHub to claim your repo listing) to boost it here.', 'hint')); return; }

      const form = make('form', undefined, 'workshop-enter boost-bid-form');
      const toolLabel = make('label', 'Listing'), select = make('select');
      for (const t of me.tools) {
        const cur = data.boosts.find(b => b.toolId === t.id);
        select.append(new Option(t.name + (cur ? ` (active #${cur.spot} · ${cur.bid})` : ''), t.id));
      }
      toolLabel.append(select);

      const durLabel = make('label', 'Window (new boost)'), dur = make('select');
      dur.append(new Option('24 hours (15 min)', '24h'), new Option('72 hours (30 min)', '72h'), new Option('7 days (60 min)', '7d'));
      durLabel.append(dur);

      const amtLabel = make('label', 'Emeralds to stake'), amt = make('input');
      amt.type = 'number'; amt.min = '5'; amt.step = '5'; amt.value = '15'; amt.required = true;
      amtLabel.append(amt);

      const send = make('button', 'Stake emeralds', 'button');
      const bal = make('p', 'Your balance: ' + me.balance + ' · Top bid: ' + (data.boosts[0]?.bid || 0), 'hint');
      const note = make('p', undefined, 'hint'); note.setAttribute('role', 'status');

      const syncDefaults = () => {
        const active = data.boosts.find(b => b.toolId === select.value);
        durLabel.hidden = Boolean(active);
        if (active) { amt.min = '5'; amt.value = '5'; send.textContent = 'Raise bid'; }
        else { const min = dur.value === '7d' ? 60 : dur.value === '72h' ? 30 : 15; amt.min = String(min); amt.value = String(min); send.textContent = 'Start boost'; }
      };
      select.onchange = syncDefaults;
      dur.onchange = syncDefaults;
      syncDefaults();

      form.append(toolLabel, durLabel, amtLabel, send);
      form.onsubmit = async e => {
        e.preventDefault(); send.disabled = true; note.textContent = 'Submitting bid…';
        try {
          const res = await fetch('/api/workshop/boosts/' + encodeURIComponent(select.value) + '/bid', {
            method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({amount: Number(amt.value), duration: dur.value})
          });
          const d = await res.json(); if (!res.ok) throw new Error(d.error || 'Could not place bid.');
          location.reload();
        } catch (err) { note.textContent = err.message; send.disabled = false; }
      };
      boostFormHost.replaceChildren(bal, form, note);
    })().catch(() => {});
  }
})();
