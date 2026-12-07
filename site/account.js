'use strict';
(() => {
  const host=document.querySelector('[data-account-page]'); if(!host)return;
  const mode=host.dataset.accountPage, status=document.getElementById('account-status');
  const say=(message,error=false)=>{status.textContent=message;status.classList.toggle('error',error);};
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  async function api(url,method='GET',body){const r=await fetch(url,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok){const e=new Error(d.error||'Request failed');e.status=r.status;throw e;}return d;}
  function safeNext(value){try{if(!value?.startsWith('/'))return '/account/';const url=new URL(value,location.origin);return url.origin===location.origin?url.pathname+url.search+url.hash:'/account/';}catch{return '/account/';}}
  function signIn(){location.assign('/account/sign-in/?next='+encodeURIComponent(location.pathname+location.search));}
  async function firebase(action,body){const config=await api('/api/config');if(!config.apiKey)throw new Error('Account service is being configured. Please try again shortly.');if(action==='sendOobCode')body.continueUrl=config.publicOrigin+'/account/sign-in/';const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+action+'?key='+encodeURIComponent(config.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok){const code=d.error?.message||'';throw new Error(code.startsWith('EMAIL_EXISTS')?'An account already exists. Sign in or reset your password.':code.startsWith('WEAK_PASSWORD')?'Choose a stronger password of at least 10 characters.':code.includes('EXPIRED')?'This link expired. Request a new one.':code.includes('INVALID_OOB_CODE')?'This link was already used or is invalid.':'Could not complete authentication. Check your details or try password recovery.');}return d;}
  function fields(form){return Object.fromEntries(new FormData(form));}
  function mediaList(text){return String(text||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const i=l.indexOf('|');return i<0?{url:l,alt:''}:{url:l.slice(0,i).trim(),alt:l.slice(i+1).trim()};});}
  function mediaText(list){return (list||[]).map(m=>m.url+' | '+m.alt).join('\n');}
  async function attempt(fn){try{await fn();}catch(e){if(e.status===401&&mode!=='auth'&&mode!=='email-action'){signIn();return;}say(e.message,true);}}

  if(mode==='auth'){
    let socialBusy=false;
    api('/api/config').then(async config=>{
      if(!config.signInProviders?.length)return;
      const social=await import('/social-auth.js'), connect=social.prepareSocialSignIn(config);
      const box=document.getElementById('social-sign-in');
      for(const [providerId,label]of [['google.com','Google'],['github.com','GitHub']]){
        if(!config.signInProviders.includes(providerId))continue;
        const button=el('button','Continue with '+label,'button');button.type='button';
        button.onclick=async()=>{
          if(socialBusy)return;socialBusy=true;say('Opening '+label+' sign-in...');
          try{await connect(providerId,async idToken=>{await api('/api/account/session','POST',{idToken});});location.assign(safeNext(new URLSearchParams(location.search).get('next')));}
          catch(error){say(error.status?error.message:social.socialError(error),true);}finally{socialBusy=false;}
        };
        box.append(button);
      }
      box.hidden=false;
    }).catch(()=>say('Social sign-in could not load. You can still sign in with email.',true));
    document.getElementById('auth-form').addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{
      if(socialBusy)return;
      const form=e.currentTarget, data=fields(form), action=e.submitter?.value||'signin';
      if(action==='reset'){if(!data.email||!form.elements.email.validity.valid)throw new Error('Enter your email address first.');await firebase('sendOobCode',{requestType:'PASSWORD_RESET',email:data.email});say('If an account uses this address, a password reset email will arrive.');return;}
      say(action==='signup'?'Creating your account...':'Signing in...');
      const d=await firebase(action==='signup'?'signUp':'signInWithPassword',{email:data.email,password:data.password,returnSecureToken:true});
      const account=await firebase('lookup',{idToken:d.idToken});
      if(!account.users?.[0]?.emailVerified)await firebase('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:d.idToken});
      await api('/api/account/session','POST',{idToken:d.idToken});
      form.reset();location.assign(safeNext(new URLSearchParams(location.search).get('next')));
    });});
    return;
  }
  if(mode==='email-action'){
    const params=new URLSearchParams(location.search), code=params.get('oobCode'), action=params.get('mode');
    history.replaceState({},'',location.pathname);
    attempt(async()=>{
      if(!code)throw new Error('No verification code. Open the link from your account email.');
      if(action==='verifyEmail'){await firebase('update',{oobCode:code});say('Email verified. Sign in again to refresh your account.');}
      else if(action==='resetPassword'){
        await firebase('resetPassword',{oobCode:code});say('Choose a new password.');
        const f=document.getElementById('password-reset-form');f.hidden=false;f.addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{await firebase('resetPassword',{oobCode:code,newPassword:fields(f).password});f.hidden=true;f.reset();say('Password updated. You can sign in now.');});});
      }else throw new Error('Unsupported account action.');
    });return;
  }
  if(mode==='consent'){
    const request=new URLSearchParams(location.search).get('request');
    attempt(async()=>{
      await api('/api/me');const d=await api('/api/account/consent/'+encodeURIComponent(request));
      const box=document.getElementById('consent-details');box.append(el('h2',d.clientName),el('p','Redirect after approval: '+new URL(d.redirectUri).origin));
      const ul=el('ul');const labels={'tools:read':'Read published tools and your private submissions','tools:write':'Save, edit, submit for review and withdraw your tools','profile:write':'Customize your creator profile'};d.scopes.forEach(s=>ul.append(el('li',labels[s]||s)));box.append(ul);
      document.getElementById('consent-actions').hidden=false;
      for(const [id,allow] of [['allow-agent',true],['deny-agent',false]])document.getElementById(id).addEventListener('click',()=>attempt(async()=>{document.getElementById('consent-actions').hidden=true;const result=await api('/api/account/consent/'+encodeURIComponent(request),'POST',{allow});location.assign(result.redirect);}));
    });return;
  }
  if(mode==='review'){
    attempt(async()=>{
      const me=await api('/api/me');if(!me.user.admin)throw new Error('Reviewer access required.');
      const {submissions}=await api('/api/review'), box=document.getElementById('review-queue');
      if(!submissions.length)box.append(el('p','No submissions are waiting for review.'));
      submissions.forEach(row=>{
        const article=el('article',undefined,'submission-row');article.append(el('h2',row.data.name),el('p','Submitted by @'+row.author+' · revision '+row.revision));
        for(const [key,value] of Object.entries(row.data)){article.append(el('h3',key),el('p',value||'None declared.','preserve-lines'));}
        const form=el('form'), label=el('label','Public review scope, or private rejection feedback'), input=el('textarea');input.required=true;input.minLength=5;input.maxLength=4000;input.rows=4;label.append(input);form.append(label);
        for(const [value,text] of [['publish','Approve and publish'],['reject','Return with feedback']]){const b=el('button',text,value==='publish'?'button':'');b.value=value;form.append(b);}
        form.addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{await api('/api/review/'+row.id,'POST',{revision:row.revision,decision:e.submitter.value,evidence:input.value});article.remove();say('Review saved.');});});article.append(form);box.append(article);
      });
      const {items}=await api('/api/review/community'), held=el('section');held.append(el('h2','Held reviews and posts'));
      if(!items.length)held.append(el('p','Nothing is waiting for moderation.'));
      const kinds={reviews:'Review',feedPosts:'Feed post',feedReplies:'Feed reply'};
      items.forEach(item=>{
        const article=el('article',undefined,'submission-row');
        article.append(el('h3',kinds[item.collection]+(item.toolId?' of '+item.toolId:'')+' by @'+item.handle),el('p',(item.status==='hidden'?'Hidden after '+item.reports+' reports':'Held: '+(item.moderation.reason||'no reason given'))+' · '+item.createdAt.slice(0,16).replace('T',' ')),el('p',item.text,'preserve-lines'));
        for(const [value,text] of [['allow','Publish'],['remove','Remove']]){const b=el('button',text,value==='allow'?'button':'');b.type='button';b.onclick=()=>attempt(async()=>{await api('/api/review/community/'+item.collection+'/'+encodeURIComponent(item.id),'POST',{decision:value});article.remove();say(value==='allow'?'Published.':'Removed.');});article.append(b);}
        held.append(article);
      });
      box.after(held);
    });return;
  }

  let current, lastStanding, trackFilter = 'all';

  function styleClassList(st, isListing) {
    const out = [];
    if (st?.theme === 'ascii') out.push('style-ascii', 'ascii-' + (st.color || 'ink'));
    else if (st?.theme === 'blueprint') out.push('style-blueprint', 'bp-' + (st.color || 'ink'));
    else if (st?.theme === 'dotmatrix') out.push('style-dotmatrix');
    if (!isListing && st?.frame && st.frame !== 'none') out.push('style-' + st.frame);
    return out.join(' ');
  }

  function appendStyleDecor(parent, st, isListing) {
    if (st?.theme === 'ascii') {
      const box = el('span', undefined, 'ascii-corners'); box.setAttribute('aria-hidden', 'true');
      for (const [c, ch] of [['tl','┌'],['tr','┐'],['bl','└'],['br','┘']]) box.append(el('span', ch, 'c ' + c));
      box.append(el('span', isListing ? '── TOOL ──' : '── MAKER ──', 'lbl'));
      parent.append(box);
    } else if (st?.theme === 'blueprint') {
      const box = el('span', undefined, 'bp-marks'); box.setAttribute('aria-hidden', 'true');
      for (const c of ['tl','tr','bl','br']) box.append(el('span', '+', c));
      parent.append(box);
    }
    if (isListing || !st?.frame || st.frame === 'none') return;
    const f = st.frame;
    if (f === 'copper-rivets' || f === 'iron-brackets') {
      const wrap = el('span', undefined, 'corner-deco ' + (f === 'copper-rivets' ? 'deco-copper' : 'deco-iron'));
      wrap.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 4; i++) wrap.append(el('i'));
      parent.append(wrap);
    } else {
      const map = {
        'img-vines': [['vines-tl','fs-vines-tl pixelated'],['vines-br','fs-vines-br pixelated']],
        'img-forge': [['forge-tl','fs-forge-tl pixelated'],['forge-tr','fs-forge-tr pixelated'],['forge-bl','fs-forge-bl pixelated'],['forge-br','fs-forge-br pixelated']],
        'img-brass': [['brass-tl','fs-brass-tl'],['brass-tr','fs-brass-tr'],['brass-bl','fs-brass-bl'],['brass-br','fs-brass-br'],['brass-crown','fs-brass-crown']],
        'img-gauntlet': [['gauntlet-tr','fs-gauntlet-tr'],['gauntlet-bl','fs-gauntlet-bl']]
      }[f] || [];
      for (const [file, cls] of map) {
        const img = el('img', undefined, 'frame-sprite ' + cls);
        img.src = '/assets/frames/' + file + '.png'; img.alt = ''; img.setAttribute('aria-hidden', 'true');
        parent.append(img);
      }
    }
  }

  async function load(){
    current=await api('/api/me');const p=current.profile, form=document.getElementById('profile-form');
    if(p){for(const key of ['handle','displayName','bio','website','avatar'])form.elements[key].value=p[key]||'';form.elements.handle.readOnly=true;form.elements.discoverable.checked=p.discoverable;
      const link=document.getElementById('profile-link');link.replaceChildren();if(p.discoverable){const a=el('a','View public profile →');a.href='/people/'+p.handle+'/';link.append(a);}}
    document.getElementById('verification-panel').hidden=current.user.verified;
    const box=document.getElementById('my-submissions');box.replaceChildren();
    if(!current.submissions.length)box.append(el('p','Your drafts and review updates will appear here.'));
    current.submissions.forEach(row=>{
      const section=el('article',undefined,'submission-row');section.append(el('h3',row.data.name),el('p',row.status+' · revision '+row.revision));if(row.reviewNote)section.append(el('p',row.reviewNote));
      const edit=el('button','Edit draft');edit.type='button';edit.onclick=()=>{const f=document.getElementById('tool-form');for(const [k,v]of Object.entries(row.data))if(f.elements[k])f.elements[k].value=k==='media'?mediaText(v):v;f.elements.id.value=row.id;f.elements.revision.value=row.revision;openEditor('tool-editor','Edit '+row.data.name);f.elements.name.focus({preventScroll:true});};section.append(edit);
      if(['draft','rejected'].includes(row.status)){const submit=el('button','Request review');submit.type='button';submit.onclick=()=>attempt(async()=>{await api('/api/me/tools/'+row.id+'/submit','POST',{revision:row.revision});say('Submitted for review.');await load();});section.append(submit);}
      if(row.status==='published')section.append(badgePanel(row));if(row.status!=='withdrawn'){const withdraw=el('button','Withdraw');withdraw.type='button';withdraw.onclick=()=>{if(confirm('Withdraw this tool and remove its public listing, if any?'))attempt(async()=>{await api('/api/me/tools/'+row.id+'/withdraw','POST',{});await load();say('Tool withdrawn.');});};section.append(withdraw);}box.append(section);
    });
    const agents=document.getElementById('agent-connections');agents.replaceChildren();
    if(!current.connections.length)agents.append(el('p','No agents connected yet.'));
    current.connections.forEach(c=>{const row=el('div',undefined,'submission-row'),revoke=el('button','Revoke access');revoke.type='button';revoke.onclick=()=>attempt(async()=>{await api('/api/me/connections/'+encodeURIComponent(c.id),'DELETE');await load();say('Agent access revoked.');});row.append(el('strong',c.clientName),el('p',c.scopes.join(', ')),revoke);agents.append(row);});
    if(!p)openEditor('profile-editor');
    else if(location.hash==='#new-submission'){history.replaceState({},'',location.pathname);resetTool();openEditor('tool-editor');}
    await loadStanding();
    if(current.user.admin&&!document.getElementById('review-link')){const a=el('a','Open review queue');a.id='review-link';a.href='/account/review/';host.prepend(a);}
  }

  function badgePanel(row){
    const box=el('details',undefined,'badge-claim'),st=el('p',undefined,'badge-status'),code=el('pre',undefined,'code-snippet'),form=el('form'),input=el('input');
    box.append(el('summary','Badge boost: 14 days free'));
    input.type='url';input.name='pageUrl';input.required=true;input.placeholder='https://your-site.example/';input.maxLength=2000;
    const label=el('label','Page with the badge');label.append(input);const check=el('button','Check badge','button');check.type='submit';form.append(label,check);
    const show=b=>{
      if(!b){st.textContent='Not claimed yet. Add the badge to your tool’s site, your profile website or the repository README, then check it here.';return;}
      input.value=b.pageUrl;
      const until=b.expiresAt?' until '+b.expiresAt.slice(0,10):'';
      st.textContent=b.active?'Boost active'+until+'. Checked daily; removing the badge stops it.'
        :b.grantedAt&&Date.parse(b.expiresAt)<=Date.now()?'Your 14-day boost has ended. The badge can stay.'
        :b.status==='absent'?(b.grantedAt?'Badge missing, so the boost is paused'+until+'. Put it back and check again.':'No badge found on that page yet.')
        :b.status==='unreachable'?'Could not read the page: '+b.message
        :'Checking…';
    };
    box.addEventListener('toggle',()=>{if(!box.open||box.dataset.loaded)return;box.dataset.loaded='1';attempt(async()=>{const r=await api('/api/me/tools/'+row.id+'/badge');code.textContent=r.snippet+'\n\n'+r.html;show(r.badge);});});
    form.onsubmit=e=>{e.preventDefault();attempt(async()=>{check.disabled=true;try{const r=await api('/api/me/tools/'+row.id+'/badge','POST',{pageUrl:input.value});show(r.badge);say(r.badge.active?'Badge found. Your boost is on.':'Checked.');}finally{check.disabled=false;}});};
    box.append(el('p','Add this to the page (Markdown or HTML). The badge must link to your listing. Pages built only by JavaScript are not read.'),code,form,st);
    return box;
  }

  function openEditor(id,title){
    const box=document.getElementById(id);box.hidden=false;
    if(id==='tool-editor')document.getElementById('tool-editor-title').textContent=title||'New submission';
    document.querySelector('[aria-controls="'+id+'"]')?.setAttribute('aria-expanded','true');
    box.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function closeEditor(id){document.getElementById(id).hidden=true;document.querySelector('[aria-controls="'+id+'"]')?.setAttribute('aria-expanded','false');}

  const LABELS={builderXp:'Builder XP',toolsPublished:'Tools published',toolVisits:'Visits to your tools',contributions:'Contributions to ToolIndex',reviews:'Reviews written',helpfulVotes:'Helpful votes received',feedPosts:'Feed posts shared',feedLikes:'Feed likes received',awardsReceived:'Awards received',awardsGiven:'Awards given',competitionsEntered:'Workshop weeks entered',podiums:'Podium finishes',wins:'Workshop wins',longestStreak:'Longest daily streak'};

  function renderTracks(s) {
    const tracks = document.getElementById('standing-tracks'); tracks.replaceChildren();
    (s.tracks || []).filter(t => {
      if (trackFilter === 'unlocked') return t.reached > 0;
      if (trackFilter === 'progress') return t.reached < t.levels.length;
      return true;
    }).forEach(t => {
      const maxed = t.reached >= t.levels.length;
      const box = el('article', undefined, 'track' + (t.reached ? '' : ' locked') + (maxed ? ' maxed' : ''));
      const head = el('p', undefined, 'track-head'), top = t.levels[t.reached - 1], next = t.levels[t.reached];
      head.append(el('strong', top ? top.name : t.name), el('small', t.name + ' · level ' + t.reached + ' of ' + t.levels.length));
      // Numeric progress bar using native <progress> (100% CSP safe, zero inline styles!)
      const progRow = el('div', undefined, 'track-prog-row');
      progRow.append(el('span', next ? next.description : 'All levels reached.'), el('strong', Math.min(t.current, t.target) + ' / ' + t.target));
      const bar = el('progress', undefined, 'track-bar'); bar.max = Math.max(1, t.target); bar.value = Math.min(t.current, bar.max);
      const pips = el('ol', undefined, 'track-levels');
      t.levels.forEach(l => {
        const li = el('li', l.name, (l.unlockedAt ? 'got' : '') + (l.special ? ' special' : ''));
        li.title = l.description; pips.append(li);
      });
      box.append(head, progRow, bar, pips);
      if (t.id === 'stargazer' && !t.reached) {
        const a = el('a', 'Star ToolIndex on GitHub ↗', 'button-secondary star-link');
        a.href = 'https://github.com/OpenRootdev/toolindex'; a.target = '_blank'; a.rel = 'noopener';
        box.append(a, el('p', s.github ? 'Starred it? Reload in a few minutes; ToolIndex also checks daily.' : 'Link your GitHub account below first so ToolIndex can see your star.', 'hint'));
      } else if (t.cta && !maxed) {
        const a = el('a', t.cta.label + ' →', 'track-cta'); a.href = t.cta.href;
        if (t.cta.href.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener'; }
        box.append(a);
      }
      tracks.append(box);
    });
  }

  function renderWardrobe(s) {
    const body = document.getElementById('wardrobe-body'); if (!body) return;
    body.replaceChildren();
    const cat = s.cosmeticCatalog || {themes: [], frames: [], colors: ['ink']};
    const cur = s.cosmetics || {theme: 'default', color: 'ink', frame: 'none'};
    const balance = s.wallet?.balance || 0;

    // Color picker helper for ASCII / Blueprint
    const colorRow = el('div', undefined, 'color-picker-row');
    colorRow.append(el('span', 'Theme color (ASCII / Blueprint): ', 'hint'));
    for (const c of cat.colors) {
      const b = el('button', c, 'color-chip color-' + c); b.type = 'button';
      b.setAttribute('aria-pressed', String(cur.color === c));
      b.onclick = () => attempt(async () => { await api('/api/me/cosmetics', 'PUT', {...cur, color: c}); say('Updated theme color.'); await loadStanding(); });
      colorRow.append(b);
    }

    const makeShopGrid = (title, items, slot) => {
      const sec = el('div', undefined, 'wardrobe-sec');
      sec.append(el('h3', title));
      const grid = el('div', undefined, 'wardrobe-grid');
      for (const it of items) {
        const card = el('div', undefined, 'wardrobe-card');
        const active = cur[slot] === it.id;
        card.append(el('strong', it.name), el('p', it.desc, 'hint'));
        const foot = el('div', undefined, 'wardrobe-foot');
        if (active) foot.append(el('span', 'Equipped', 'label category'));
        else if (it.unlocked) {
          const eq = el('button', 'Equip', 'button-secondary'); eq.type = 'button';
          eq.onclick = () => attempt(async () => { await api('/api/me/cosmetics', 'PUT', {...cur, [slot]: it.id}); say('Equipped ' + it.name + '.'); await loadStanding(); });
          foot.append(eq);
        } else if (it.cost === null) {
          foot.append(el('span', 'Unlock at ' + (it.unlockTier || 'achievement'), 'label'));
        } else {
          const buy = el('button', 'Buy · ' + it.cost, 'button'); buy.type = 'button'; buy.disabled = balance < it.cost;
          buy.onclick = () => attempt(async () => { await api('/api/me/cosmetics/buy', 'POST', {itemId: it.id}); await api('/api/me/cosmetics', 'PUT', {...cur, [slot]: it.id}); say('Bought and equipped ' + it.name + '!'); await loadStanding(); });
          foot.append(buy);
        }
        card.append(foot); grid.append(card);
      }
      sec.append(grid); return sec;
    };

    body.append(colorRow, makeShopGrid('Card Themes (Profile + Listings)', cat.themes, 'theme'), makeShopGrid('Over-the-Border Frames (Profile Only)', cat.frames, 'frame'));

    // Per-listing clean theme customization (never allows loud profile frames on Browse!)
    if (s.publishedTools?.length) {
      const lSec = el('div', undefined, 'wardrobe-sec');
      lSec.append(el('h3', 'Customize Your Published Listings (Clean Browse Styles)'));
      for (const t of s.publishedTools) {
        const row = el('div', undefined, 'listing-style-row');
        const themeSel = el('select'), colorSel = el('select');
        for (const th of cat.themes.filter(x => x.unlocked)) themeSel.append(new Option(th.name, th.id));
        themeSel.value = t.style?.theme || 'default';
        for (const c of cat.colors) colorSel.append(new Option(c, c));
        colorSel.value = t.style?.color || 'ink';
        const save = el('button', 'Apply', 'button-secondary'); save.type = 'button';
        save.onclick = () => attempt(async () => { await api('/api/me/tools/' + encodeURIComponent(t.id) + '/cosmetics', 'PUT', {theme: themeSel.value, color: colorSel.value}); say('Updated listing style for ' + t.name + '.'); await loadStanding(); });
        row.append(el('strong', t.name), themeSel, colorSel, save);
        lSec.append(row);
      }
      body.append(lSec);
    }
  }

  async function loadStanding(){
    const panel=document.getElementById('standing-panel');if(!current.profile){panel.hidden=true;return;}
    const s=await api('/api/me/standing'); lastStanding = s; panel.hidden=false;
    const tier=s.tiers.find(t=>t.id===s.tier), special=new Set(s.special||[]);

    // 1. Public Profile Mirror (See your profile as visitors see it + live /people/ card preview!)
    const mirror = document.getElementById('profile-mirror'); mirror.replaceChildren();
    const bar = el('div', undefined, 'mirror-bar');
    bar.append(el('span', 'Your Public Profile (As Visitors See It)', 'mirror-bar-title'));
    const barActions = el('div', undefined, 'mirror-bar-actions');
    if (s.profile.discoverable) { const pub = el('a', 'Open /people/' + s.profile.handle + '/ →', 'quiet-link'); pub.href = '/people/' + encodeURIComponent(s.profile.handle) + '/'; barActions.append(pub); }
    bar.append(barActions);

    const body = el('div', undefined, 'mirror-body');
    const head = el('div', undefined, 'mirror-head');
    if (s.profile.avatar) {
      const av = el('img', undefined, 'profile-avatar mirror-avatar');
      Object.assign(av, {src: s.profile.avatar, alt: '', width: 76, height: 76, referrerpolicy: 'no-referrer'}); head.append(av);
    } else {
      head.append(el('span', (s.profile.displayName || '?').slice(0, 1).toUpperCase(), 'profile-avatar avatar-initials mirror-avatar'));
    }
    const idCol = el('div', undefined, 'mirror-id');
    const nameH = el('h2', s.profile.displayName, 'mirror-name');
    if (s.title) nameH.append(el('span', s.title, 'user-title' + (special.has(s.title) ? ' special' : '')));
    if (s.emblemSvg) { const j = el('span', undefined, 'identity-jewel' + (s.showEmblem ? '' : ' hidden-jewel')); j.innerHTML = s.emblemSvg; nameH.append(j); }
    idCol.append(nameH, el('p', '@' + s.profile.handle + (s.github ? ' · GitHub @' + s.github : '') + (s.contributor ? ' · ToolIndex contributor' : ''), 'person-handle'));
    head.append(idCol);
    body.append(head);
    if (s.profile.bio) body.append(el('p', s.profile.bio, 'preserve-lines mirror-bio'));
    if (s.profile.website) { const wa = el('a', s.profile.website.replace(/^https?:\/\//, '') + ' ↗', 'mirror-site'); wa.href = s.profile.website; wa.target = '_blank'; wa.rel = 'noopener'; body.append(wa); }

    // Builder XP Rank Journey progress bar
    const xpBox = el('div', undefined, 'xp-box');
    const xpHead = el('div', undefined, 'xp-head');
    xpHead.append(el('span', 'Builder XP · ' + (tier ? tier.name + ' Shield' : 'Starter')), el('strong', (s.xp || 0).toLocaleString('en') + (s.nextTier ? ' / ' + s.nextTier.xp.toLocaleString('en') + ' → ' + s.nextTier.name : ' XP (Max Rank)')));
    const xpBar = el('progress', undefined, 'track-bar');
    xpBar.max = s.nextTier ? s.nextTier.xp : Math.max(1, s.xp || 1);
    xpBar.value = s.xp || 0;
    xpBox.append(xpHead, xpBar);
    body.append(xpBox);

    // Compact preview of your Creators (/people/) card with live cosmetics!
    const cardWrap = el('div', undefined, 'mirror-card-preview');
    cardWrap.append(el('p', 'Your Card on /people/ (Creators)', 'mirror-sublabel'));
    const pCard = el('article', undefined, 'person ' + styleClassList(s.cosmetics, false));
    appendStyleDecor(pCard, s.cosmetics, false);
    if (s.profile.avatar) { const a = el('img', undefined, 'person-avatar'); Object.assign(a, {src: s.profile.avatar, alt: '', width: 54, height: 54, referrerpolicy: 'no-referrer'}); pCard.append(a); }
    else pCard.append(el('span', (s.profile.displayName || '?').slice(0, 1).toUpperCase(), 'person-avatar avatar-initials'));
    const pInfo = el('div');
    const pName = el('h3', s.profile.displayName);
    if (s.emblemSvg && s.showEmblem) { const j = el('span', undefined, 'identity-jewel'); j.innerHTML = s.emblemSvg; pName.append(j); }
    pInfo.append(pName, el('p', '@' + s.profile.handle, 'person-handle'));
    pCard.append(pInfo, el('p', s.profile.bio || 'Add a short bio so people know what you build.', 'person-bio'));
    if (s.title) { const tags = el('div', undefined, 'person-tags'); tags.append(el('span', s.title, 'user-title' + (special.has(s.title) ? ' special' : ''))); pCard.append(tags); }
    cardWrap.append(pCard);
    body.append(cardWrap);
    mirror.append(bar, body);

    // 2. Wallet & 7-Day Escalating Daily Streak Card
    const w = s.wallet || {balance: 0, entries: [], streak: {days: 0, cycleDay: 0, ladder: [2,3,4,5,6,8,15]}, tasks: {}};
    const wsCard = document.getElementById('wallet-streak-card'); wsCard.replaceChildren();
    const wTop = el('div', undefined, 'wallet-top');
    const wFig = el('div', undefined, 'wallet-figure');
    const emImg = el('img'); Object.assign(emImg, {src: '/assets/emerald.svg', alt: 'Emeralds', width: 17, height: 28});
    wFig.append(emImg, el('strong', String(w.balance)));
    const boostLink = el('a', 'Boost a listing →', 'button-secondary'); boostLink.href = '/workshop/';
    wTop.append(wFig, boostLink);

    const stHead = el('div', undefined, 'streak-head');
    const stTitle = el('span', undefined, 'streak-title');
    const fireImg = el('img'); Object.assign(fireImg, {src: '/assets/streak-fire.svg', alt: '', width: 18, height: 18});
    stTitle.append(fireImg, el('strong', 'Day ' + (w.streak?.days || 0) + ' streak'));
    stHead.append(stTitle, el('small', 'Best: ' + (w.streak?.longest || 0) + 'd'));

    const days = el('div', undefined, 'streak-days');
    (w.streak?.ladder || [2,3,4,5,6,8,15]).forEach((amt, idx) => {
      const d = idx + 1, curDay = w.streak?.cycleDay || 0;
      const cell = el('div', undefined, 'streak-day' + (d < curDay ? ' done' : (d === curDay ? ' today' : (d === 7 ? ' bonus' : ''))));
      cell.append(el('span', 'D' + d, 'd'), el('span', '+' + amt, 'v'));
      days.append(cell);
    });
    wsCard.append(wTop, stHead, days, el('p', 'Visit daily to climb +2 → +15 on Day 7. 36h grace window protects travel.', 'hint'));

    // 3. Emerald Tasks Card
    const tCard = document.getElementById('emerald-tasks-card'); tCard.replaceChildren();
    tCard.append(el('h3', 'Earn Emeralds'));
    const tasks = [
      {title: 'Daily visit check-in', meta: 'Auto-claimed on visit (+2 to +15)', done: Boolean(w.tasks?.dailyDone), href: null},
      {title: 'Write a tool review (+10)', meta: 'Browse tools and share honest setup feedback', done: false, href: '/'},
      {title: 'Share a useful Feed post (+5)', meta: '40+ chars · +2 per like from other makers', done: (w.tasks?.feedPostEarnedToday || 0) >= 5, href: '/feed/'},
      {title: 'Reply helpfully in Feed (+2)', meta: 'Up to 3 rewarded replies each day', done: (w.tasks?.feedReplyEarnedToday || 0) >= 6, href: '/feed/'},
      {title: 'Star ToolIndex on GitHub (+25)', meta: 'Unlocks Stargazer achievement once', done: Boolean(s.tracks?.find(x => x.id === 'stargazer')?.reached), href: 'https://github.com/OpenRootdev/toolindex'}
    ];
    const tList = el('ul', undefined, 'task-list');
    for (const t of tasks) {
      const li = el('li', undefined, 'task-item' + (t.done ? ' done' : ''));
      li.append(el('span', t.done ? '✓' : '', 'task-check'));
      const info = el('div'); info.append(el('strong', t.title), el('span', t.meta, 'task-meta'));
      li.append(info);
      if (t.done) li.append(el('span', 'Done', 'label'));
      else if (t.href) { const a = el('a', 'Go →', 'task-go'); a.href = t.href; if (t.href.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener'; } li.append(a); }
      tList.append(li);
    }
    tCard.append(tList);

    // 4. Ledger, Stats, Achievements, Wardrobe, Form Controls & GitHub
    const wallet = document.getElementById('emerald-wallet');
    const rows = el('ul', undefined, 'ledger');
    w.entries.forEach(e => { const li = el('li'); li.append(el('span', (e.amount > 0 ? '+' : '') + e.amount, e.amount > 0 ? 'gain' : 'spend'), el('span', e.reason), el('time', e.createdAt.slice(0, 10))); rows.append(li); });
    wallet.replaceChildren(el('p', 'Emeralds are earn-only. Spend them on awards, listing boosts in Workshop, or permanent styles right here.', 'hint'), ...(w.entries.length ? [rows] : []));

    const stats = document.getElementById('standing-stats'); stats.replaceChildren();
    for (const [k, label] of Object.entries(LABELS)) { const d = el('div'); d.append(el('dt', label), el('dd', Number(s.stats[k] || 0).toLocaleString('en'))); stats.append(d); }

    renderTracks(s);
    renderWardrobe(s);

    const select = document.querySelector('#profile-form [name=title]');
    select.replaceChildren(new Option('No title', ''), ...s.titles.map(t => new Option(t, t)));
    select.value = s.titles.includes(s.title) ? s.title : '';
    document.querySelector('#profile-form [name=showEmblem]').checked = s.showEmblem;
    const gh = document.getElementById('github-link'); gh.replaceChildren();
    if (s.github) { const a = el('a', '@' + s.github); a.href = 'https://github.com/' + s.github; const p = el('p', 'Linked: '); p.append(a); const b = el('button', 'Unlink GitHub'); b.type = 'button'; b.onclick = () => attempt(async () => { await api('/api/me/github/unlink', 'POST', {}); await load(); say('GitHub unlinked.'); }); gh.append(p, b); }
    else if (s.githubAvailable) { const a = el('a', 'Link GitHub', 'button'); a.href = '/account/github/connect'; gh.append(el('p', 'Link your GitHub account to show your contributor badge and claim tools hosted under your GitHub account.'), a); }
    else gh.append(el('p', 'GitHub linking is coming soon.'));
  }

  document.querySelectorAll('#track-filters button').forEach(b => b.addEventListener('click', () => {
    trackFilter = b.dataset.filter;
    document.querySelectorAll('#track-filters button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (lastStanding) renderTracks(lastStanding);
  }));

  document.querySelectorAll('input[data-upload]').forEach(input=>input.addEventListener('change',()=>{const file=input.files[0];if(!file)return;
    const target=input.form.elements[input.dataset.target];input.disabled=true;say('Uploading '+file.name+'…');
    attempt(async()=>{try{const r=await fetch('/api/me/uploads/'+input.dataset.upload,{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});
      const d=await r.json().catch(()=>({error:r.status===413?'That file is too large.':'Upload failed.'}));if(!r.ok)throw new Error(d.error||'Upload failed.');
      if(input.dataset.upload==='media'){target.value=(target.value.trim()?target.value.trimEnd()+String.fromCharCode(10):'')+d.url+' | ';target.focus();target.setSelectionRange(target.value.length,target.value.length);}
      else target.value=d.url;
      say(input.dataset.upload==='media'?'Uploaded. Add a short description after the |, then save the draft.':'Uploaded. Save to use it.');}
    finally{input.disabled=false;input.value='';}});}));
  const ghResult={linked:'GitHub linked.',taken:'That GitHub account is already linked to another profile.',expired:'The GitHub link request expired. Try again.',profile:'Save your profile first, then link GitHub.',failed:'GitHub linking failed. Try again.'}[new URLSearchParams(location.search).get('github')];
  if(ghResult){history.replaceState({},'',location.pathname);setTimeout(()=>say(ghResult,!ghResult.startsWith('GitHub linked')),0);}
  document.getElementById('profile-form').addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{const d=fields(e.currentTarget);d.discoverable=e.currentTarget.elements.discoverable.checked;d.showEmblem=e.currentTarget.elements.showEmblem.checked;await api('/api/me/profile','PUT',d);closeEditor('profile-editor');await load();say('Profile saved.');});});
  document.getElementById('tool-form').addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{const f=e.currentTarget,d=fields(f),id=d.id,revision=Number(d.revision);delete d.id;delete d.revision;d.media=mediaList(d.media);const saved=await api(id?'/api/me/tools/'+id:'/api/me/tools',id?'PUT':'POST',id?{data:d,revision}:d);f.elements.id.value=saved.id;f.elements.revision.value=saved.revision;await load();say('Draft saved. Choose Request review when it is ready.');});});
  document.getElementById('new-draft').onclick=()=>{resetTool();document.getElementById('tool-editor-title').textContent='New submission';};
  function resetTool(){document.getElementById('tool-form').reset();document.querySelector('#tool-form [name=id]').value='';document.querySelector('#tool-form [name=revision]').value='';}
  document.getElementById('open-profile').onclick=()=>{const box=document.getElementById('profile-editor');box.hidden?openEditor('profile-editor'):closeEditor('profile-editor');};
  document.getElementById('open-wardrobe').onclick=()=>{const box=document.getElementById('wardrobe-panel');box.hidden?openEditor('wardrobe-panel'):closeEditor('wardrobe-panel');};
  document.getElementById('open-tool').onclick=()=>{resetTool();openEditor('tool-editor');};
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeEditor(b.dataset.close));
  document.getElementById('sign-out').onclick=()=>attempt(async()=>{await api('/api/account/logout','POST',{});location.assign('/');});
  document.getElementById('send-verification').onclick=()=>location.assign('/account/sign-in/?next=%2Faccount%2F');
  attempt(load);
})();
