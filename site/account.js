'use strict';
(() => {
  const host=document.querySelector('[data-account-page]'); if(!host)return;
  const mode=host.dataset.accountPage, status=document.getElementById('account-status');
  const say=(message,error=false)=>{
    if(status){status.textContent=message;status.classList.toggle('error',Boolean(error));}
    const text=String(message||'').trim();
    if(!text)return;
    const tone=error===true?'error':(error==='info'||/^(Uploading|Saving|Signing in|Creating|Opening|Checking)/i.test(text)?'info':'success');
    if(typeof window.ToolIndexToast==='function') window.ToolIndexToast(text,tone);
  };
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const svgIcon=(id,viewBox='0 0 256 256',cls='section-brand-icon')=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox',viewBox);svg.setAttribute('class',cls);svg.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','/assets/icons.svg#'+id);svg.append(use);return svg;};
  async function api(url,method='GET',body){const r=await fetch(url,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok){const e=new Error(d.error||'Request failed');e.status=r.status;throw e;}return d;}
  function safeNext(value){try{if(!value?.startsWith('/'))return '/account/';const url=new URL(value,location.origin);return url.origin===location.origin?url.pathname+url.search+url.hash:'/account/';}catch{return '/account/';}}
  function signIn(){location.assign('/account/sign-in/?next='+encodeURIComponent(location.pathname+location.search));}
  async function firebase(action,body){const config=await api('/api/config');if(!config.apiKey)throw new Error('Account service is being configured. Please try again shortly.');if(action==='sendOobCode')body.continueUrl=config.publicOrigin+'/account/sign-in/';const r=await fetch((config.authBase||'https://identitytoolkit.googleapis.com')+'/v1/accounts:'+action+'?key='+encodeURIComponent(config.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok){const code=d.error?.message||'';throw new Error(code.startsWith('EMAIL_EXISTS')?'An account already exists. Sign in or reset your password.':code.startsWith('WEAK_PASSWORD')?'Choose a stronger password of at least 10 characters.':code.includes('EXPIRED')?'This link expired. Request a new one.':code.includes('INVALID_OOB_CODE')?'This link was already used or is invalid.':'Could not complete authentication. Check your details or try password recovery.');}return d;}
  function fields(form){return Object.fromEntries(new FormData(form));}
  function mediaList(text){return String(text||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const i=l.indexOf('|');return i<0?{url:l,alt:''}:{url:l.slice(0,i).trim(),alt:l.slice(i+1).trim()};});}
  function mediaText(list){return (list||[]).map(m=>m.url+' | '+m.alt).join('\n');}
  async function attempt(fn){try{await fn();}catch(e){if(e.status===401&&mode!=='auth'&&mode!=='email-action'){saveLocalDraft();signIn();return;}say(e.message,true);}}

  if(mode==='auth'){
    let socialBusy=false, socialConnect=null;
    api('/api/config').then(async config=>{
      if(!config.signInProviders?.length)return;
      const social=await import('/social-auth.js'), connect=social.prepareSocialSignIn(config);socialConnect=connect;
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
      let d=await firebase(action==='signup'?'signUp':'signInWithPassword',{email:data.email,password:data.password,returnSecureToken:true});
      // A provider sign-in in this page found this email's account: link that provider now that the person has signed in with it.
      const link=action==='signin'?socialConnect?.pendingLinkFor?.(data.email):null;
      if(link){socialConnect.clearPending();try{d=await firebase('signInWithIdp',{idToken:d.idToken,postBody:link.postBody,requestUri:location.origin+'/account/sign-in/',returnSecureToken:true});}catch{say('Signed in, but the other sign-in method could not be linked. You can try again later.',true);}}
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
        if(row.prerequisite?.summary){article.append(el('p','Prerequisite ('+(row.prerequisite.method||'check')+'): '+row.prerequisite.summary,'review-prereq'));}
        for(const [key,value] of Object.entries(row.data)){article.append(el('h3',key),el('p',typeof value==='boolean'?(value?'Yes':'No'):value||'None declared.','preserve-lines'));}
        const form=el('form'), label=el('label','Public review scope, revision request, or rejection note'), input=el('textarea');input.required=true;input.minLength=5;input.maxLength=4000;input.rows=4;label.append(input);form.append(label);
        for(const [value,text] of [['publish','Approve and publish'],['revise','Request revision (email)'],['reject','Reject']]){const b=el('button',text,value==='publish'?'button':'');b.value=value;form.append(b);}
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

  let current, lastStanding, trackFilter = 'all', previewStyle = null, previewTab = 'card';
  const openCustomizers = new Set();
  const openBadgePanels = new Set();
  const listingStyleDrafts = new Map();
  const selectedTrackLevels = new Map();
  const toastedAchievements = new Set();

  const TIER_PERKS = {
    copper: 'Unlocks Copper Bevel frame',
    silver: 'Unlocks Silver Forged frame',
    gold: 'Unlocks Royal Brass & Crown frame + gold sheen',
    forge: 'Unlocks Pixel Forge & Flame frame + ember sheen',
    crystal: 'Unlocks Pixel Crystal Shards frame + crystal glint',
    emerald: 'Unlocks Pixel Emerald Vines frame + gold sheen',
    gauntlet: 'Exclusive Gauntlet Crystal Shards frame + prismatic sheen'
  };
  const XP_SOURCES = [
    ['Publish a tool', '+150 XP'],
    ['Merged GitHub PR (up to 5)', '+100 XP'],
    ['Achievement (Lvl 1 / 2 / 3 / 4)', '+50 / +100 / +200 / +300 XP'],
    ['Accepted review', '+25 XP'],
    ['Helpful review vote', '+10 XP'],
    ['Useful Feed post', '+15 XP'],
    ['Feed like received', '+5 XP'],
    ['Awards received', '+18 × weight'],
    ['Workshop entry', '+50 XP'],
    ['Workshop podium', '+250 XP'],
    ['Workshop win', '+500 XP'],
    ['Tool visits', '+1 XP / 10'],
    ['Daily streak', '+8 XP / day']
  ];

  function emeraldBtnIcon() {
    const img = el('img', undefined, 'btn-emerald-icon');
    Object.assign(img, {src: '/assets/emerald.svg', alt: '', width: 10, height: 16});
    return img;
  }

  function shieldBadgeEl(t, sizeCls = '') {
    const wrap = el('span', undefined, 'emblem emblem-' + t.id + (sizeCls ? ' ' + sizeCls : '') + (t.shine ? ' shine-wrap shine-' + t.shine : ''));
    wrap.title = t.name + ' rank shield';
    const img = el('img'); Object.assign(img, {src: t.img, alt: t.name + ' rank shield', loading: 'lazy'});
    wrap.append(img);
    if (t.shine) {
      const m = el('i', undefined, 'shine-mask mask-badge-' + t.id); m.setAttribute('aria-hidden', 'true');
      wrap.append(m);
    }
    return wrap;
  }

  function buildPersonCard(s, style) {
    const special = new Set(s.special || []);
    const pCard = el('article', undefined, 'person ' + styleClassList(style, false));
    appendStyleDecor(pCard, style, false);
    if (s.profile.avatar) {
      const a = el('img', undefined, 'person-avatar');
      Object.assign(a, {src: s.profile.avatar, alt: '', width: 54, height: 54, referrerpolicy: 'no-referrer'});
      pCard.append(a);
    } else {
      pCard.append(el('span', (s.profile.displayName || '?').slice(0, 1).toUpperCase(), 'person-avatar avatar-initials'));
    }
    const pInfo = el('div', undefined, 'person-info');
    const pName = el('h2');
    pName.append(el('span', s.profile.displayName, 'author-name'));
    if (s.emblemSvg && s.showEmblem) { const j = el('span', undefined, 'identity-jewel'); j.innerHTML = s.emblemSvg; pName.append(j); }
    pInfo.append(pName, el('p', '@' + s.profile.handle, 'person-handle'));
    pCard.append(pInfo, el('p', s.profile.bio || 'Add a short bio so people know what you build.', 'person-bio'));
    if (s.title) { const tags = el('div', undefined, 'person-tags'); tags.append(el('span', s.title, 'user-title' + (special.has(s.title) ? ' special' : ''))); pCard.append(tags); }
    return pCard;
  }

  function buildProfileHeader(s, style) {
    const special = new Set(s.special || []);
    const cls = styleClassList(style, false);
    const head = el('header', undefined, 'profile-head profile-styled' + (cls ? ' ' + cls : ''));
    appendStyleDecor(head, style, false);
    if (s.profile.avatar) {
      const av = el('img', undefined, 'profile-avatar');
      Object.assign(av, {src: s.profile.avatar, alt: '', width: 96, height: 96, referrerpolicy: 'no-referrer'});
      head.append(av);
    } else {
      head.append(el('span', (s.profile.displayName || '?').slice(0, 1).toUpperCase(), 'profile-avatar avatar-initials'));
    }
    const idCol = el('div', undefined, 'profile-id');
    idCol.append(el('p', 'ToolIndex creator', 'welcome-label'));
    const nameH = el('h2', s.profile.displayName, 'profile-name');
    if (s.title) nameH.append(el('span', s.title, 'user-title' + (special.has(s.title) ? ' special' : '')));
    if (s.emblemSvg) { const j = el('span', undefined, 'identity-jewel' + (s.showEmblem && s.equippedBadge !== 'none' ? '' : ' hidden-jewel')); j.innerHTML = s.emblemSvg; nameH.append(j); }
    idCol.append(nameH, el('p', '@' + s.profile.handle + (s.github ? ' · GitHub @' + s.github : '') + (s.contributor ? ' · ToolIndex contributor' : ''), 'profile-handle'));
    if (Array.isArray(s.profileMilestones) && s.profileMilestones.length) {
      const shelf = el('ul', undefined, 'profile-awards');
      shelf.setAttribute('aria-label', 'Profile milestone pixel awards');
      for (const m of s.profileMilestones) {
        const li = el('li', undefined, 'award-badge profile-milestone'); li.title = m.desc || m.name;
        const wrap = el('span', undefined, 'award-icon' + (m.shine ? ' shine-wrap shine-' + m.shine : ''));
        const img = el('img', undefined, 'pixelated'); Object.assign(img, {src: m.img, alt: '', width: 22, height: 22});
        wrap.append(img);
        if (m.shine) { const mk = el('i', undefined, 'shine-mask mask-award-' + m.id); mk.setAttribute('aria-hidden', 'true'); wrap.append(mk); }
        li.append(wrap); shelf.append(li);
      }
      idCol.append(shelf);
    }
    head.append(idCol);
    return head;
  }

  const LANG_META = {
    rust: {name: 'Rust', slug: 'rust', icon: 'rust'}, rs: {name: 'Rust', slug: 'rust', icon: 'rust'},
    'c++': {name: 'C++', slug: 'cpp', icon: 'cpp'}, cpp: {name: 'C++', slug: 'cpp', icon: 'cpp'}, cxx: {name: 'C++', slug: 'cpp', icon: 'cpp'},
    c: {name: 'C', slug: 'c', icon: 'c'},
    assembly: {name: 'Assembly', slug: 'assembly', icon: 'assembly'}, asm: {name: 'Assembly', slug: 'assembly', icon: 'assembly'}, x86: {name: 'Assembly', slug: 'assembly', icon: 'assembly'}, x86_64: {name: 'Assembly', slug: 'assembly', icon: 'assembly'}, arm64: {name: 'Assembly', slug: 'assembly', icon: 'assembly'}, nasm: {name: 'Assembly', slug: 'assembly', icon: 'assembly'},
    blood: {name: 'Blood', slug: 'blood', icon: 'blood'},
    python: {name: 'Python', slug: 'python', icon: 'python'}, py: {name: 'Python', slug: 'python', icon: 'python'},
    typescript: {name: 'TypeScript', slug: 'typescript', icon: 'typescript'}, ts: {name: 'TypeScript', slug: 'typescript', icon: 'typescript'},
    javascript: {name: 'JavaScript', slug: 'javascript', icon: 'javascript'}, js: {name: 'JavaScript', slug: 'javascript', icon: 'javascript'}, node: {name: 'JavaScript', slug: 'javascript', icon: 'javascript'}, nodejs: {name: 'JavaScript', slug: 'javascript', icon: 'javascript'},
    go: {name: 'Go', slug: 'go', icon: 'go'}, golang: {name: 'Go', slug: 'go', icon: 'go'},
    zig: {name: 'Zig', slug: 'zig', icon: 'zig'},
    shell: {name: 'Shell', slug: 'shell', icon: 'shell'}, bash: {name: 'Shell', slug: 'shell', icon: 'shell'}, sh: {name: 'Shell', slug: 'shell', icon: 'shell'}, pwsh: {name: 'Shell', slug: 'shell', icon: 'shell'}, powershell: {name: 'Shell', slug: 'shell', icon: 'shell'}
  };
  function buildLangBadge(raw) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return null;
    const hit = LANG_META[cleaned.toLowerCase()];
    const name = hit ? hit.name : cleaned;
    const slug = hit ? hit.slug : cleaned.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const icon = hit ? hit.icon : 'code';
    const a = el('a', undefined, 'label label-lang');
    a.href = '/?language=' + encodeURIComponent(slug || cleaned.toLowerCase());
    const img = el('img', undefined, 'lang-icon pixelated');
    img.src = '/assets/languages/' + icon + '.png'; img.alt = ''; img.width = 16; img.height = 16;
    a.append(img, document.createTextNode(name));
    return a;
  }

  function buildListingPreviewCard(s, style, toolOverride = null) {
    const tool = toolOverride || s.publishedTools?.[0] || {name: 'Your Tool', id: 'preview-tool', summary: 'Listings stay clean on Browse (themes & colors only, no over-the-border frames).', type: 'CLI', category: 'Coding'};
    const clean = {theme: style?.theme || 'default', color: style?.color || 'ink', frame: 'none'};
    const card = el('article', undefined, 'listing preview-listing ' + styleClassList(clean, true));
    appendStyleDecor(card, clean, true);
    const imgUrl = tool.image?.url ? (tool.image.url.startsWith('assets/') ? '/' + tool.image.url : tool.image.url) : '';
    const thumb = makeThumbEl(tool.name || 'TL', imgUrl, tool.image?.alt || tool.name || '');
    const body = el('div', undefined, 'listing-body');
    body.append(el('h2', tool.name || 'Your Tool'), el('p', tool.summary || 'Listings stay clean on Browse (themes & colors only, no over-the-border frames).'));
    const by = el('p', 'by ', 'by');
    by.append(el('span', s.profile?.displayName || 'Creator', 'author-name'));
    if (s.emblemSvg && s.showEmblem) { const j = el('span', undefined, 'identity-jewel'); j.innerHTML = s.emblemSvg; by.append(j); }
    const labels = el('div', undefined, 'labels');
    labels.append(el('span', tool.type || 'CLI', 'label'), el('span', tool.category || 'Coding', 'label category'));
    const langEl = buildLangBadge(tool.language);
    if (langEl) labels.append(langEl);
    if (tool.open_source === true) labels.append(el('span', 'Open source', 'label'));
    labels.append(el('span', 'Setup reviewed', 'label'));
    body.append(by, labels);
    if (thumb) card.append(thumb);
    card.append(body);
    return card;
  }

  function styleClassList(st, isListing) {
    const out = [];
    if (st?.theme === 'blueprint') out.push('style-blueprint', 'bp-' + (st.color || 'ink'));
    else if (st?.theme === 'dotmatrix') out.push('style-dotmatrix');
    if (!isListing && st?.frame && st.frame !== 'none') out.push('style-' + st.frame);
    return out.join(' ');
  }

  function appendStyleDecor(parent, st, isListing) {
    if (st?.theme === 'blueprint') {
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
        'img-crystal': [['crystal-tr','fs-crystal-tr pixelated'],['crystal-tr','fs-crystal-bl pixelated']],
        'img-vines': [['vines-tl','fs-vines-tl pixelated'],['vines-br','fs-vines-br pixelated']],
        'img-forge': [['forge-tl','fs-forge-tl pixelated'],['forge-tr','fs-forge-tr pixelated'],['forge-bl','fs-forge-bl pixelated'],['forge-br','fs-forge-br pixelated']],
        'img-brass': [['brass-tl','fs-brass-tl'],['brass-tr','fs-brass-tr'],['brass-bl','fs-brass-bl'],['brass-br','fs-brass-br'],['brass-crown','fs-brass-crown']],
        'img-gauntlet': [['gauntlet-tr','fs-gauntlet-tr'],['gauntlet-bl','fs-gauntlet-bl']],
        'img-chosen': [['chosen-center','fs-chosen-center pixelated'],['chosen-tl','fs-chosen-tl pixelated'],['chosen-tl','fs-chosen-tr pixelated'],['chosen-bl','fs-chosen-bl pixelated'],['chosen-bl','fs-chosen-br pixelated']]
      }[f] || [];
      for (const [file, cls] of map) {
        const img = el('img', undefined, 'frame-sprite ' + cls);
        img.src = '/assets/frames/' + file + '.png'; img.alt = ''; img.setAttribute('aria-hidden', 'true');
        parent.append(img);
      }
    }
  }

  function openSubmissionInEditor(row, tab = 'edit', {isGithub = false} = {}) {
    const f = document.getElementById('tool-form');
    if (!f) return;
    for (const [k, v] of Object.entries(row.data)) {
      if (k === 'openSource' || k === 'showHeaderLogo' || k === 'imageTransparent' || k === 'mediaLayout') continue;
      if (f.elements[k]) f.elements[k].value = k === 'media' ? mediaText(v) : v;
    }
    f.elements.openSource.checked = row.data.openSource === true;
    if (f.elements.showHeaderLogo) f.elements.showHeaderLogo.checked = row.data.showHeaderLogo !== false;
    if (f.elements.imageTransparent) f.elements.imageTransparent.checked = row.data.imageTransparent === true;
    const layoutVal = row.data.mediaLayout === 'carousel' ? 'carousel' : 'grid';
    const rad = f.querySelector('input[name="mediaLayout"][value="' + layoutVal + '"]');
    if (rad) rad.checked = true;
    f.elements.id.value = row.id;
    f.elements.revision.value = String(row.revision ?? 0);
    setToolStatus(isGithub ? 'Editing GitHub PR listing in Web UI — saving creates a draft you can submit to the normal review queue while your live page stays online.' : '', isGithub ? 'info' : 'info');
    openEditor('tool-editor', 'Edit ' + row.data.name);
    setToolEditorTab(tab);
    if (tab === 'edit') f.elements.name.focus({preventScroll: true});
  }

  function buildInlineCustomizer(tool, s) {
    const panel = el('div', undefined, 'listing-customizer');
    const cat = s.cosmeticCatalog || {themes: [], colors: ['ink']};
    const saved = tool.style || {theme: 'default', color: 'ink'};
    if (!listingStyleDrafts.has(tool.id)) listingStyleDrafts.set(tool.id, {theme: saved.theme || 'default', color: saved.color || 'ink'});
    const draft = listingStyleDrafts.get(tool.id);
    const balance = s.wallet?.balance || 0;
    const themeMap = new Map(cat.themes.map(t => [t.id, t]));

    const head = el('div', undefined, 'listing-customizer-head');
    head.append(
      el('strong', 'Customize Browse card for ' + tool.name),
      el('span', 'Preview live before saving — each listing keeps its own theme & grid color.', 'hint')
    );

    const previewWrap = el('div', undefined, 'listing-customizer-preview');
    previewWrap.append(buildListingPreviewCard(s, draft, tool));

    const controls = el('div', undefined, 'listing-customizer-controls');
    const themeRow = el('div', undefined, 'listing-theme-grid');
    for (const th of cat.themes) {
      const isSelected = draft.theme === th.id;
      const isSaved = (saved.theme || 'default') === th.id;
      const tile = el('div', undefined, 'listing-theme-tile' + (isSelected ? ' is-selected' : '') + (isSaved ? ' is-equipped' : ''));
      const top = el('div', undefined, 'listing-theme-top');
      top.append(el('strong', th.name));
      if (isSaved) top.append(el('span', 'Active', 'label category'));
      else if (th.unlocked) top.append(el('span', 'Owned', 'label'));
      else if (th.cost !== null) top.append(el('span', th.cost + ' emeralds', 'label'));
      tile.append(top, el('p', th.desc, 'hint'));
      const tileActs = el('div', undefined, 'listing-theme-acts');
      const prevBtn = el('button', isSelected ? 'Previewing' : 'Preview', 'shop-btn-prev');
      prevBtn.type = 'button';
      prevBtn.setAttribute('aria-pressed', String(isSelected));
      prevBtn.onclick = () => {
        listingStyleDrafts.set(tool.id, {...draft, theme: th.id});
        renderMyListings();
      };
      tileActs.append(prevBtn);
      if (!th.unlocked && th.cost !== null) {
        const canBuy = balance >= th.cost;
        const buyBtn = el('button', undefined, 'shop-btn-buy' + (canBuy ? '' : ' cant-afford'));
        buyBtn.type = 'button';
        buyBtn.disabled = !canBuy;
        buyBtn.append(document.createTextNode('Buy '), emeraldBtnIcon(), document.createTextNode(String(th.cost)));
        buyBtn.onclick = () => attempt(async () => {
          await api('/api/me/cosmetics/buy', 'POST', {itemId: th.id});
          const nextSt = {theme: th.id, color: draft.color || 'ink'};
          await api('/api/me/tools/' + encodeURIComponent(tool.id) + '/cosmetics', 'PUT', nextSt);
          listingStyleDrafts.set(tool.id, nextSt);
          say('Bought ' + th.name + ' and applied to ' + tool.name + '!');
          await loadStanding();
        });
        tileActs.append(buyBtn);
      }
      tile.append(tileActs);
      themeRow.append(tile);
    }
    controls.append(themeRow);

    if (draft.theme === 'blueprint') {
      const colorRow = el('div', undefined, 'color-picker-row');
      colorRow.append(el('span', 'Blueprint grid color:', 'hint'));
      for (const c of cat.colors) {
        const cb = el('button', undefined, 'color-chip chip-' + c);
        cb.type = 'button';
        cb.setAttribute('aria-pressed', String((draft.color || 'ink') === c));
        cb.append(el('i', undefined, 'swatch-dot dot-' + c), document.createTextNode(c));
        cb.onclick = () => {
          listingStyleDrafts.set(tool.id, {...draft, color: c});
          renderMyListings();
        };
        colorRow.append(cb);
      }
      controls.append(colorRow);
    }

    const chosenTheme = themeMap.get(draft.theme);
    const isDirty = (draft.theme || 'default') !== (saved.theme || 'default') || (draft.theme === 'blueprint' && (draft.color || 'ink') !== (saved.color || 'ink'));
    const foot = el('div', undefined, 'listing-customizer-foot');
    const saveBtn = el('button', chosenTheme && !chosenTheme.unlocked ? 'Buy theme above to apply' : 'Save style for ' + tool.name, 'button');
    saveBtn.type = 'button';
    saveBtn.disabled = !isDirty || Boolean(chosenTheme && !chosenTheme.unlocked);
    saveBtn.onclick = () => attempt(async () => {
      saveBtn.disabled = true;
      await api('/api/me/tools/' + encodeURIComponent(tool.id) + '/cosmetics', 'PUT', {theme: draft.theme, color: draft.color || 'ink'});
      say('Saved card style for ' + tool.name + '.');
      await loadStanding();
    });
    foot.append(saveBtn);
    if ((saved.theme || 'default') !== 'default') {
      const resetBtn = el('button', 'Reset to default', 'shop-btn-unequip');
      resetBtn.type = 'button';
      resetBtn.onclick = () => attempt(async () => {
        await api('/api/me/tools/' + encodeURIComponent(tool.id) + '/cosmetics', 'PUT', {theme: 'default', color: 'ink'});
        listingStyleDrafts.set(tool.id, {theme: 'default', color: 'ink'});
        say('Reset card style for ' + tool.name + '.');
        await loadStanding();
      });
      foot.append(resetBtn);
    }
    const closeBtn = el('button', 'Done', 'quiet');
    closeBtn.type = 'button';
    closeBtn.onclick = () => { openCustomizers.delete(tool.id); renderMyListings(); };
    foot.append(closeBtn);
    controls.append(foot);

    panel.append(head, previewWrap, controls);
    return panel;
  }

  function renderMyListings() {
    const box = document.getElementById('my-submissions');
    if (!box || !current) return;
    box.replaceChildren();

    const subMap = new Map((current.submissions || []).map(r => [r.id, r]));
    const pubList = lastStanding?.publishedTools || [];
    const pubMap = new Map(pubList.map(t => [t.id, t]));
    const githubOnly = pubList.filter(t => !subMap.has(t.id));
    const totalCount = (current.submissions?.length || 0) + githubOnly.length;

    const jumpBtn = document.getElementById('jump-submissions');
    if (jumpBtn) jumpBtn.textContent = totalCount ? 'My listings (' + totalCount + ')' : 'My listings';

    if (!totalCount) {
      const empty = el('div', undefined, 'my-listings-empty');
      empty.append(el('p', 'You have no submissions or published listings yet. Start a new submission or link your GitHub account to manage repo listings here.'));
      const btn = el('button', '+ New submission', 'button');
      btn.type = 'button';
      btn.onclick = () => { resetTool(); openEditor('tool-editor'); };
      empty.append(btn);
      box.append(empty);
      return;
    }

    const renderListingRow = ({sub = null, pub = null}) => {
      const id = sub ? sub.id : pub.id;
      const name = sub ? sub.data.name : pub.name;
      const summary = sub ? sub.data.summary : (pub?.summary || '');
      const type = sub ? sub.data.type : (pub?.type || 'CLI');
      const category = sub ? sub.data.category : (pub?.category || 'Other');
      const rawImg = sub ? sub.data.imageUrl : (pub?.image?.url || '');
      const imgUrl = rawImg ? (rawImg.startsWith('assets/') ? '/' + rawImg : rawImg) : '';
      const statusVal = sub ? sub.status : 'published';
      const statusLabel = statusVal === 'needs_revision' ? 'Needs revision' : statusVal === 'submitted' ? 'Waiting for review' : statusVal.charAt(0).toUpperCase() + statusVal.slice(1);
      const isPublished = statusVal === 'published' || Boolean(pub);
      const isGithub = !sub && pub?.source === 'github';
      const activeStyle = pub?.style;
      const activeBoost = pub?.boost;

      const card = el('article', undefined, 'submission-row my-listing-card' + (openCustomizers.has(id) ? ' is-customizing' : ''));
      const head = el('div', undefined, 'my-listing-head');
      const thumb = makeThumbEl(name, imgUrl, name);
      if (thumb) thumb.classList.add('my-listing-thumb');
      const meta = el('div', undefined, 'my-listing-meta');
      const titleLine = el('div', undefined, 'my-listing-title-line');
      if (isPublished) {
        const a = el('a', name, 'my-listing-name');
        a.href = '/tools/' + encodeURIComponent(id) + '/';
        titleLine.append(a);
      } else {
        titleLine.append(el('strong', name, 'my-listing-name'));
      }
      const statusCls = statusVal === 'published' ? 'label category' : statusVal === 'needs_revision' || statusVal === 'rejected' ? 'label status-warn' : 'label';
      titleLine.append(el('span', statusLabel + (sub ? ' · rev ' + sub.revision : ''), statusCls));
      titleLine.append(el('span', isGithub ? 'GitHub PR' : 'Web', 'label'));
      if (activeStyle?.theme && activeStyle.theme !== 'default') {
        const stName = activeStyle.theme === 'blueprint' ? 'Blueprint · ' + (activeStyle.color || 'ink') : 'Dot Matrix';
        titleLine.append(el('span', 'Style: ' + stName, 'label'));
      }
      if (activeBoost) {
        titleLine.append(el('span', '⚡ Spotlight #' + activeBoost.spot, 'label category'));
      }
      meta.append(titleLine);
      if (summary) meta.append(el('p', summary, 'my-listing-summary'));
      const subline = el('p', type + ' · ' + category, 'hint my-listing-subline');
      meta.append(subline);
      if (sub?.reviewNote) {
        const rn = el('div', 'Reviewer note: ' + sub.reviewNote, 'form-notice ' + (statusVal === 'rejected' || statusVal === 'needs_revision' ? 'is-error' : 'is-info'));
        meta.append(rn);
      }
      if (thumb) head.append(thumb);
      head.append(meta);
      card.append(head);

      const actions = el('div', undefined, 'my-listing-actions');
      if (sub) {
        const editBtn = el('button', statusVal === 'published' ? 'Edit' : 'Edit draft', 'listing-act-btn is-primary');
        editBtn.type = 'button';
        editBtn.onclick = () => openSubmissionInEditor(sub, 'edit');
        const prevBtn = el('button', 'Preview', 'listing-act-btn');
        prevBtn.type = 'button';
        prevBtn.onclick = () => openSubmissionInEditor(sub, 'preview');
        actions.append(editBtn, prevBtn);
      } else if (isGithub && pub?.formData) {
        const editBtn = el('button', 'Edit', 'listing-act-btn is-primary');
        editBtn.type = 'button';
        editBtn.onclick = () => openSubmissionInEditor({id, revision: 0, data: pub.formData}, 'edit', {isGithub: true});
        const prevBtn = el('button', 'Preview', 'listing-act-btn');
        prevBtn.type = 'button';
        prevBtn.onclick = () => openSubmissionInEditor({id, revision: 0, data: pub.formData}, 'preview', {isGithub: true});
        actions.append(editBtn, prevBtn);
      }

      if (isPublished && lastStanding) {
        const toolObj = pub || {id, name, summary, type, category, open_source: sub?.data?.openSource, repository: sub?.data?.repository || '', image: rawImg ? {url: rawImg, alt: name} : null, style: {theme: 'default', color: 'ink'}, badge: null};
        const custOpen = openCustomizers.has(id);
        const custBtn = el('button', custOpen ? 'Close style' : 'Customize', 'listing-act-btn' + (custOpen ? ' is-active' : ''));
        custBtn.type = 'button';
        custBtn.setAttribute('aria-expanded', String(custOpen));
        custBtn.onclick = () => {
          if (custOpen) openCustomizers.delete(id);
          else {
            openCustomizers.add(id);
            openBadgePanels.delete(id);
            listingStyleDrafts.set(id, {theme: toolObj.style?.theme || 'default', color: toolObj.style?.color || 'ink'});
          }
          renderMyListings();
        };
        actions.append(custBtn);

        const bInfo = toolObj.badge;
        const badgeVerified = Boolean(bInfo?.emeraldsClaimed || bInfo?.active);
        const badgeOpen = openBadgePanels.has(id);
        const badgeBtn = el('button', undefined, 'listing-act-btn' + (badgeOpen ? ' is-active' : '') + (badgeVerified ? ' is-verified' : ''));
        badgeBtn.type = 'button';
        badgeBtn.setAttribute('aria-expanded', String(badgeOpen));
        if (badgeVerified) {
          badgeBtn.textContent = badgeOpen ? 'Close badge' : '✓ Badge';
        } else {
          badgeBtn.append(document.createTextNode(badgeOpen ? 'Close badge' : 'Badge +30 '), ...(badgeOpen ? [] : [emeraldBtnIcon()]));
        }
        badgeBtn.onclick = () => {
          if (badgeOpen) openBadgePanels.delete(id);
          else { openBadgePanels.add(id); openCustomizers.delete(id); }
          renderMyListings();
        };
        actions.append(badgeBtn);

        const boostBtn = el('button', activeBoost ? 'Raise boost' : 'Boost', 'listing-act-btn');
        boostBtn.type = 'button';
        boostBtn.onclick = () => {
          selectedBoostToolId = id;
          boostShopNotice = null;
          openEditor('wardrobe-panel');
          if (lastStanding) renderWardrobe(lastStanding);
          const bs = document.querySelector('#wardrobe-body .boost-target-row');
          bs?.scrollIntoView({behavior: 'smooth', block: 'center'});
        };
        actions.append(boostBtn);

        const clBtn = el('a', '+ Changelog', 'listing-act-btn');
        clBtn.href = '/tools/' + encodeURIComponent(id) + '/?changelog=new';
        actions.append(clBtn);

        if (isGithub) {
          const ghSrc = el('a', 'GitHub JSON ↗', 'listing-act-btn is-subtle');
          ghSrc.href = 'https://github.com/OpenRootdev/toolindex/edit/main/data/listings/' + encodeURIComponent(id) + '.json';
          ghSrc.target = '_blank'; ghSrc.rel = 'noopener';
          actions.append(ghSrc);
        }

        const viewA = el('a', 'View live ↗', 'listing-live-link');
        viewA.href = '/tools/' + encodeURIComponent(id) + '/';
        actions.append(viewA);
      }

      let prereqUrlInput = null;
      if (sub && ['draft', 'rejected', 'needs_revision'].includes(sub.status)) {
        const submitBtn = el('button', 'Request review', 'listing-act-btn is-accent');
        submitBtn.type = 'button';
        submitBtn.onclick = () => attempt(async () => {
          await api('/api/me/tools/' + sub.id + '/submit', 'POST', {revision: sub.revision, badgePageUrl: prereqUrlInput?.value || ''});
          say('Submitted ' + sub.data.name + ' for review.');
          await load();
        });
        actions.append(submitBtn);
      }
      if (sub && sub.status !== 'withdrawn') {
        const withdrawBtn = el('button', 'Withdraw', 'listing-act-btn is-subtle');
        withdrawBtn.type = 'button';
        withdrawBtn.onclick = () => {
          if (confirm('Withdraw "' + sub.data.name + '" and remove its public listing, if any?')) {
            attempt(async () => {
              await api('/api/me/tools/' + sub.id + '/withdraw', 'POST', {});
              await load();
              say('Tool withdrawn.');
            });
          }
        };
        actions.append(withdrawBtn);
      }
      card.append(actions);

      if (isPublished && lastStanding && openCustomizers.has(id)) {
        const toolObj = pub || {id, name, summary, type, category, open_source: sub?.data?.openSource, image: rawImg ? {url: rawImg, alt: name} : null, style: {theme: 'default', color: 'ink'}};
        card.append(buildInlineCustomizer(toolObj, lastStanding));
      }

      if (isPublished && openBadgePanels.has(id)) {
        const defaultUrl = pub?.repository || sub?.data?.repository || '';
        card.append(badgePanel({id, name, defaultUrl, initialBadge: pub?.badge || null}));
      }

      if (sub && ['draft', 'rejected', 'needs_revision'].includes(sub.status)) {
        const pr = current.submissionPrereq || {};
        const prereqBox = el('details', undefined, 'badge-claim');
        const tag = pr.enforced ? 'Prerequisite required (GitHub star or ToolIndex badge)' : 'Submission prerequisite (active Dec 16, 2026 UTC)';
        prereqBox.append(el('summary', pr.githubStarred ? tag + ' · ✓ Starred' : tag));
        if (pr.githubStarred) {
          prereqBox.append(el('p', '✓ Linked GitHub account starred OpenRootdev/toolindex — ready to submit.', 'badge-status'));
        } else {
          prereqBox.append(el('p', 'Either star OpenRootdev/toolindex on GitHub (link GitHub below), OR place the Listed in ToolIndex badge on your repository README or tool website:'));
          const code = el('pre', undefined, 'code-snippet');
          code.textContent = '[![Listed in ToolIndex](' + location.origin + '/badges/' + encodeURIComponent(sub.id) + '.svg)](' + location.origin + '/tools/' + encodeURIComponent(sub.id) + '/)\n\nGeneric option:\n[![Listed in ToolIndex](' + location.origin + '/badges/toolindex.svg)](' + location.origin + '/)';
          const pf = el('form'), inp = el('input'), st = el('p', undefined, 'badge-status');
          inp.type = 'url'; inp.placeholder = sub.data.repository || 'https://'; inp.value = sub.data.repository || ''; inp.maxLength = 2000;
          prereqUrlInput = inp;
          const lbl = el('label', 'Page carrying the badge'); lbl.append(inp);
          const chk = el('button', 'Pre-check badge', 'button'); chk.type = 'submit';
          pf.append(lbl, chk);
          pf.onsubmit = e => {
            e.preventDefault();
            attempt(async () => {
              chk.disabled = true;
              try {
                const r = await api('/api/me/tools/' + sub.id + '/badge', 'POST', {pageUrl: inp.value});
                const ok = Boolean(r.badge?.badgePresent);
                st.textContent = ok ? '✓ Badge found on page — ready to submit.' : (r.badge?.message || 'No badge found yet.');
                say(st.textContent, !ok);
              } finally { chk.disabled = false; }
            });
          };
          prereqBox.append(code, pf, st);
        }
        card.append(prereqBox);
      }

      box.append(card);
    };

    for (const row of (current.submissions || [])) {
      renderListingRow({sub: row, pub: pubMap.get(row.id) || null});
    }
    for (const tool of githubOnly) {
      renderListingRow({sub: null, pub: tool});
    }
  }

  async function load(){
    current=await api('/api/me');const p=current.profile, form=document.getElementById('profile-form');
    if(p){for(const key of ['handle','displayName','bio','website','x','githubUrl','linkedin','avatar'])if(form.elements[key])form.elements[key].value=p[key]||'';form.elements.handle.readOnly=true;form.elements.discoverable.checked=p.discoverable;
      const link=document.getElementById('profile-link');link.replaceChildren();if(p.discoverable){const a=el('a','View public profile →');a.href='/people/'+p.handle+'/';link.append(a);}}
    document.getElementById('verification-panel').hidden=current.user.verified;
    renderMyListings();
    const keyForm=document.getElementById('api-key-form');
    if(keyForm&&!keyForm.dataset.bound){keyForm.dataset.bound='1';keyForm.addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{const scopes=[...keyForm.querySelectorAll('input[name=scope]:checked')].map(i=>i.value);if(!scopes.length)throw new Error('Choose at least one kind of access.');const made=await api('/api/me/api-keys','POST',{name:keyForm.elements.name.value,scopes});keyForm.reset();const out=document.getElementById('api-key-result'),value=document.getElementById('api-key-value');value.value=made.key;out.hidden=false;value.focus();value.select();await load();say('API key created. Copy it now.');});});}
    const agents=document.getElementById('agent-connections');agents.replaceChildren();
    if(!current.connections.length)agents.append(el('p','No agents connected yet.'));
    current.connections.forEach(c=>{const row=el('div',undefined,'submission-row'),revoke=el('button','Revoke access');revoke.type='button';revoke.onclick=()=>attempt(async()=>{await api('/api/me/connections/'+encodeURIComponent(c.id),'DELETE');await load();say('Agent access revoked.');});row.append(el('strong',c.kind==='api-key'?c.clientName+' (API key)':c.clientName),el('p',c.scopes.join(', ')),revoke);agents.append(row);});
    if(!p){openEditor('profile-editor');if(location.hash==='#new-submission'){history.replaceState({},'',location.pathname);reopenToolAfterProfile=true;say('Step 1: Create your profile handle first — the submission form will open right after.','info');}}
    else if(location.hash==='#new-submission'||readLocalDraft()){if(location.hash==='#new-submission')history.replaceState({},'',location.pathname);resetTool();openEditor('tool-editor');}
    await loadStanding();
    if(current.user.admin&&!document.getElementById('review-link')){const a=el('a','Open review queue');a.id='review-link';a.href='/account/review/';host.prepend(a);}
  }

  function badgePanel({id, name, defaultUrl = '', initialBadge = null}){
    const box=el('div',undefined,'listing-customizer badge-inline-panel'),st=el('p',undefined,'badge-status'),code=el('pre',undefined,'code-snippet'),form=el('form'),input=el('input');
    const head=el('div',undefined,'listing-customizer-head');
    head.append(el('strong','ToolIndex Badge Verification for '+(name||id)));
    const closeBtn=el('button','× Close','listing-act-btn'); closeBtn.type='button';
    closeBtn.onclick=()=>{ openBadgePanels.delete(id); renderMyListings(); };
    head.append(closeBtn);
    const picker=el('div',undefined,'badge-picker');
    const mkVar=(variant,label,src)=>{
      const b=el('button',undefined,'badge-variant'); b.type='button'; b.dataset.variant=variant; b.setAttribute('aria-pressed',String(variant==='dark'));
      const img=el('img'); img.src=src; img.alt='Listed in ToolIndex ('+label.toLowerCase()+')'; img.width=218; img.height=28;
      b.append(el('span',label,'badge-variant-label'),img);
      return b;
    };
    const bDark=mkVar('dark','Dark','/badges/'+encodeURIComponent(id)+'.svg');
    const bLight=mkVar('light','Light','/badges/'+encodeURIComponent(id)+'-light.svg');
    picker.append(bDark,bLight);
    let data=null;
    const setVariant=v=>{
      bDark.setAttribute('aria-pressed',String(v==='dark'));
      bLight.setAttribute('aria-pressed',String(v==='light'));
      if(!data)return;
      code.textContent=v==='light'?(data.snippetLight+'\n\n'+data.htmlLight):(data.snippet+'\n\n'+data.html);
    };
    bDark.onclick=()=>setVariant('dark');
    bLight.onclick=()=>setVariant('light');
    input.type='url';input.name='pageUrl';input.required=true;input.placeholder=defaultUrl||'https://your-site.example/';input.value=initialBadge?.pageUrl||defaultUrl||'';input.maxLength=2000;
    const label=el('label','Page carrying the badge (repo README, tool site or profile site)');label.append(input);
    const check=el('button','Check badge now','button');check.type='submit';
    form.className='badge-check-form';
    form.append(label,check);
    const show=b=>{
      if(!b){
        st.replaceChildren(
          document.createTextNode('Not verified yet. Add the dark or light badge above to your README or site, then click Check badge now to earn +30 '),
          emeraldBtnIcon(),
          document.createTextNode(' emeralds (halfway to a 7-day listing boost).')
        );
        return;
      }
      if(b.pageUrl) input.value=b.pageUrl;
      const until=b.expiresAt?' until '+b.expiresAt.slice(0,10):'';
      if (b.active) st.textContent = 'Grandfathered 14-day boost active'+until+'. Checked daily; removing the badge stops it.';
      else if (b.emeraldsClaimed) {
        st.replaceChildren(document.createTextNode('✓ Badge verified! +'+(b.emeraldsAwarded||30)+' '), emeraldBtnIcon(), document.createTextNode(' emeralds awarded (halfway to a 7-day listing boost).'));
      } else {
        st.textContent = b.grantedAt&&Date.parse(b.expiresAt)<=Date.now()?'Your 14-day boost has ended. The badge can stay.'
          :b.status==='absent'?(b.grantedAt?'Badge missing, so the boost is paused'+until+'. Put it back and check again.':'No badge linking to this listing found on that page yet.')
          :b.status==='unreachable'?'Could not read the page: '+b.message
          :'Checking…';
      }
    };
    show(initialBadge);
    attempt(async()=>{
      data=await api('/api/me/tools/'+encodeURIComponent(id)+'/badge');
      setVariant('dark');
      show(data.badge);
    });
    form.onsubmit=e=>{
      e.preventDefault();
      attempt(async()=>{
        check.disabled=true;
        check.textContent='Checking…';
        try{
          const r=await api('/api/me/tools/'+encodeURIComponent(id)+'/badge','POST',{pageUrl:input.value});
          show(r.badge);
          if(r.emeraldsEarned>0){
            window.ToolIndexToast?.('Challenge complete: ToolIndex badge verified!', 'success', {emeralds: r.emeraldsEarned});
            await loadStanding();
          } else if(r.badge?.active) {
            say('Badge found. Your boost is on.');
          } else {
            say(r.badge?.message || 'No badge linking to this listing was found yet.', !r.badge?.badgePresent);
          }
        }finally{
          check.disabled=false;
          check.textContent='Check badge now';
        }
      });
    };
    const intro = el('p', undefined, 'hint');
    intro.append(document.createTextNode('Add the dark or light badge to your repository README or website. Verified badges earn +30 '), emeraldBtnIcon(), document.createTextNode(' emeralds once per listing.'));
    box.append(head,intro,picker,code,form,st);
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

  function renderRankBadges(s) {
    const grid = document.getElementById('rank-badges-grid'); if (!grid) return;
    grid.replaceChildren();
    const xp = s.xp || 0;
    const pill = document.getElementById('rank-xp-pill');
    if (pill) pill.textContent = xp.toLocaleString('en') + ' XP';
    for (const t of (s.tiers || [])) {
      const unlocked = xp >= t.xp;
      const isCurrent = s.tier === t.id;
      const card = el('a', undefined, 'rank-card' + (isCurrent ? ' current' : (unlocked ? ' unlocked' : ' locked')));
      card.href = '/ranks/';
      const iconBox = el('div', undefined, 'rank-card-icon');
      iconBox.append(shieldBadgeEl(t, 'emblem-xl'));
      const statusText = isCurrent ? 'Current rank' : unlocked ? 'Unlocked' : (t.xp - xp).toLocaleString('en') + ' XP to go';
      const statusCls = isCurrent ? 'label category' : unlocked ? 'label rank-got' : 'label';
      card.append(
        iconBox,
        el('strong', t.name, 'rank-card-name'),
        el('span', t.xp.toLocaleString('en') + ' XP', 'rank-card-xp'),
        el('span', statusText, statusCls),
        el('p', TIER_PERKS[t.id] || '', 'rank-card-perk')
      );
      grid.append(card);
    }
    const breakdown = document.getElementById('xp-breakdown');
    if (breakdown) {
      breakdown.replaceChildren(...XP_SOURCES.map(([label, pts]) => {
        const chip = el('div', undefined, 'xp-chip');
        chip.append(el('span', label), el('strong', pts));
        return chip;
      }));
    }
  }

  function openTrackModal(t, initialIdx = 0) {
    document.querySelector('.ach-modal-backdrop')?.remove();
    const backdrop = el('div', undefined, 'ach-modal-backdrop');
    const modal = el('div', undefined, 'ach-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'ach-modal-title');

    const close = () => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });

    const head = el('div', undefined, 'ach-modal-head');
    const titleWrap = el('div');
    const maxed = t.reached >= t.levels.length;
    titleWrap.append(
      el('p', 'Achievement track · ' + (maxed ? 'Maxed' : 'Level ' + t.reached + ' / ' + t.levels.length), 'welcome-label'),
      Object.assign(el('h2', t.name), {id: 'ach-modal-title'})
    );
    const closeBtn = el('button', '× Close', 'listing-act-btn');
    closeBtn.type = 'button';
    closeBtn.onclick = close;
    head.append(titleWrap, closeBtn);
    modal.append(head);

    const levelsWrap = el('div', undefined, 'ach-modal-levels');
    const s = lastStanding;
    t.levels.forEach((lvl, idx) => {
      const card = el('section', undefined, 'ach-modal-level' + (lvl.unlockedAt ? ' is-unlocked' : '') + (idx === initialIdx ? ' is-focused' : ''));
      const lHead = el('div', undefined, 'ach-modal-level-head');
      const nameRow = el('div', undefined, 'ach-modal-level-title');
      nameRow.append(
        el('span', 'Lvl ' + (idx + 1), 'label'),
        el('strong', lvl.name),
        el('span', lvl.name, 'user-title' + (lvl.special ? ' special' : ''))
      );
      const stLabel = lvl.unlockedAt
        ? el('span', '✓ Unlocked ' + lvl.unlockedAt.slice(0, 10), 'label category')
        : el('span', Math.min(lvl.current ?? t.current, lvl.at) + ' / ' + lvl.at, 'label');
      lHead.append(nameRow, stLabel);
      card.append(lHead, el('p', lvl.description, 'ach-modal-desc'));

      const bar = el('progress', undefined, 'track-bar');
      bar.max = Math.max(1, lvl.at);
      bar.value = lvl.unlockedAt ? bar.max : Math.min(lvl.current ?? t.current, bar.max);
      card.append(bar);

      const rewLine = el('div', undefined, 'ach-modal-rewards-row');
      const emPill = el('span', undefined, 'ach-rew-pill');
      emPill.append(document.createTextNode('+' + (lvl.emeralds || 25) + ' '), emeraldBtnIcon(), document.createTextNode(' emeralds'));
      const xpPill = el('span', '+' + (lvl.xp || 50) + ' XP', 'ach-rew-pill');
      const titlePill = el('span', 'Title: ' + lvl.name, 'ach-rew-pill');
      rewLine.append(emPill, xpPill, titlePill);
      card.append(rewLine);

      // Visual reward showcase (3D badge, profile trophy, profile border frame, special title)
      if (lvl.badgeMeta || lvl.awardMeta || lvl.frameMeta) {
        const showcase = el('div', undefined, 'ach-reward-showcase');
        showcase.append(el('p', 'Unlockable item previews', 'mirror-sublabel'));
        const grid = el('div', undefined, 'ach-reward-items');
        if (lvl.badgeMeta) {
          const b = lvl.badgeMeta;
          const item = el('div', undefined, 'ach-reward-item');
          const emb = el('span', undefined, 'emblem emblem-ach emblem-showcase emblem-' + b.id + (b.shine ? ' shine-wrap shine-' + b.shine : ''));
          const img = el('img'); Object.assign(img, {src: b.img, alt: b.name + ' 3D badge', width: 96, height: 96});
          emb.append(img);
          if (b.shine) { const mk = el('i', undefined, 'shine-mask mask-badge-' + b.id); mk.setAttribute('aria-hidden', 'true'); emb.append(mk); }
          item.append(emb, el('strong', b.name + ' (3D Name Badge)'), el('p', b.lore || 'Equip beside your name across ToolIndex.', 'hint'));
          grid.append(item);
        }
        if (lvl.awardMeta) {
          const a = lvl.awardMeta;
          const item = el('div', undefined, 'ach-reward-item');
          const awWrap = el('span', undefined, 'award-icon ach-award-big' + (a.shine ? ' shine-wrap shine-' + a.shine : ''));
          const img = el('img', undefined, 'pixelated'); Object.assign(img, {src: a.img, alt: a.name, width: 48, height: 48});
          awWrap.append(img);
          if (a.shine) { const mk = el('i', undefined, 'shine-mask mask-award-' + a.id); mk.setAttribute('aria-hidden', 'true'); awWrap.append(mk); }
          item.append(awWrap, el('strong', a.name + ' (Profile Trophy)'), el('p', a.desc || 'Displayed in your profile milestone trophy shelf.', 'hint'));
          grid.append(item);
        }
        if (lvl.frameMeta) {
          const fr = lvl.frameMeta;
          const item = el('div', undefined, 'ach-reward-item ach-reward-frame');
          const previewSt = {theme: 'default', color: 'ink', frame: fr.id};
          const mini = el('div', undefined, 'shop-mini-card ach-frame-preview ' + styleClassList(previewSt, false));
          appendStyleDecor(mini, previewSt, false);
          mini.append(el('span', (s?.profile?.displayName || 'M').slice(0, 1).toUpperCase(), 'mini-av'));
          const lines = el('div', undefined, 'mini-lines');
          lines.append(el('strong', s?.profile?.displayName || 'Creator'), el('span', '@' + (s?.profile?.handle || 'handle')));
          mini.append(lines);
          item.append(mini, el('strong', fr.name + ' (Profile Border)'), el('p', fr.desc || 'Exclusive over-the-border frame for your profile.', 'hint'));
          grid.append(item);
        }
        showcase.append(grid);
        card.append(showcase);
      }
      levelsWrap.append(card);
    });
    modal.append(levelsWrap);

    if (t.cta && !maxed) {
      const mFoot = el('div', undefined, 'ach-modal-foot');
      const a = el('a', t.cta.label + ' →', 'button');
      a.href = t.cta.href;
      if (t.cta.href.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener'; }
      else a.onclick = () => close();
      mFoot.append(a);
      modal.append(mFoot);
    }

    backdrop.append(modal);
    document.body.append(backdrop);
    closeBtn.focus();
  }

  function renderTracks(s) {
    const tracks = document.getElementById('standing-tracks'); tracks.replaceChildren();
    const list = (s.tracks || []).filter(t => {
      if (trackFilter === 'unlocked') return t.reached > 0;
      if (trackFilter === 'progress') return t.reached < t.levels.length;
      return true;
    });
    if (!list.length) { tracks.append(el('p', 'No achievements match this filter yet.', 'hint')); return; }
    list.forEach(t => {
      const maxed = t.reached >= t.levels.length;
      const defaultIdx = Math.min(t.reached, t.levels.length - 1);
      const selIdx = selectedTrackLevels.has(t.id) ? Math.min(selectedTrackLevels.get(t.id), t.levels.length - 1) : defaultIdx;
      const shown = t.levels[selIdx] || t.levels[0];
      const box = el('article', undefined, 'track' + (t.reached ? '' : ' locked') + (maxed ? ' maxed' : '') + (t.starter && !maxed ? ' starter' : ''));
      const head = el('div', undefined, 'track-head');
      const headRight = el('div', undefined, 'track-head-right');
      const badgeText = maxed ? 'Maxed' : (t.starter ? 'Starter · Bonus' : 'Level ' + t.reached + ' / ' + t.levels.length);
      const expandBtn = el('button', 'Expand', 'track-expand-btn');
      expandBtn.type = 'button';
      expandBtn.setAttribute('aria-label', 'Expand ' + t.name + ' achievement details and rewards');
      expandBtn.onclick = () => openTrackModal(t, selIdx);
      headRight.append(el('span', badgeText, 'label' + (maxed || t.starter ? ' category' : '')), expandBtn);
      head.append(el('strong', t.name), headRight);

      const progVal = shown.unlockedAt ? shown.at : Math.min(shown.current ?? t.current, shown.at);
      const progRow = el('div', undefined, 'track-prog-row');
      const descText = (maxed && !selectedTrackLevels.has(t.id)) ? 'All levels unlocked.' : shown.description;
      progRow.append(el('span', descText), el('strong', progVal + ' / ' + shown.at));
      const bar = el('progress', undefined, 'track-bar'); bar.max = Math.max(1, shown.at); bar.value = Math.min(progVal, bar.max);

      const pips = el('div', undefined, 'track-levels');
      pips.setAttribute('role', 'group');
      pips.setAttribute('aria-label', t.name + ' levels');
      t.levels.forEach((l, idx) => {
        const btn = el('button', (l.unlockedAt ? '✓ ' : '') + l.name, 'track-level-btn' + (l.unlockedAt ? ' got' : '') + (l.special ? ' special' : '') + (idx === selIdx ? ' is-selected' : ''));
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(idx === selIdx));
        btn.title = l.description + ' (+' + (l.emeralds || 25) + ' emeralds · +' + (l.xp || 50) + ' XP)';
        btn.onclick = () => {
          selectedTrackLevels.set(t.id, idx);
          renderTracks(s);
        };
        pips.append(btn);
      });
      box.append(head, progRow, bar, pips);

      const foot = el('div', undefined, 'track-foot');
      const rew = el('span', undefined, 'track-reward');
      const extras = [];
      if (shown.badgeMeta) extras.push('3D Badge');
      if (shown.frameMeta) extras.push('Border');
      if (shown.awardMeta) extras.push('Trophy');
      rew.append(
        document.createTextNode((shown.unlockedAt ? 'Earned: +' : 'Reward: +') + (shown.emeralds || 25) + ' '),
        emeraldBtnIcon(),
        document.createTextNode(' · +' + (shown.xp || 50) + ' XP' + (extras.length ? ' · ' + extras.join(' + ') : ''))
      );
      foot.append(rew);

      if (t.id === 'stargazer' && !t.reached) {
        if (!s.github) {
          const reqNote = el('p', 'Requires connected GitHub account so ToolIndex can verify your star.', 'track-req-note');
          box.append(reqNote);
          const linkBtn = el('a', undefined, 'track-cta btn-with-icon');
          linkBtn.href = '#github-section';
          linkBtn.append(svgIcon('GithubLogo', '0 0 256 256', 'btn-icon-sm'), document.createTextNode('Connect GitHub below ↓'));
          linkBtn.onclick = () => {
            const det = document.querySelector('.standing-more');
            if (det && !det.open) det.open = true;
          };
          foot.append(linkBtn);
        } else {
          foot.append(el('span', 'Checking via @' + s.github, 'track-meta-linked'));
        }
        const a = el('a', 'Star ToolIndex on GitHub ↗', 'track-cta');
        a.href = 'https://github.com/OpenRootdev/toolindex'; a.target = '_blank'; a.rel = 'noopener';
        foot.append(a);
      } else if (extras.length) {
        const prevLink = el('button', 'Preview items →', 'track-cta track-cta-btn');
        prevLink.type = 'button';
        prevLink.onclick = () => openTrackModal(t, selIdx);
        foot.append(prevLink);
      } else if (t.cta && !maxed) {
        const a = el('a', t.cta.label + ' →', 'track-cta'); a.href = t.cta.href;
        if (t.cta.href.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener'; }
        foot.append(a);
      }
      if (foot.childElementCount) box.append(foot);
      tracks.append(box);
    });
  }

  let selectedBoostToolId = '';
  let boostShopNotice = null;
  function refreshHeaderEmeralds(balance) {
    if (balance === undefined) return;
    const pill = document.querySelector('#header-stats [data-header-emeralds]') || document.querySelector('#header-stats a[aria-label^="Emeralds:"]');
    const valEl = pill?.querySelector('span, strong');
    if (valEl) valEl.textContent = String(balance);
    if (pill) {
      const label = 'Emeralds: ' + balance;
      pill.setAttribute('aria-label', label);
      pill.title = label;
    }
  }

  function renderWardrobe(s) {
    const body = document.getElementById('wardrobe-body'); if (!body) return;
    body.replaceChildren();
    const cat = s.cosmeticCatalog || {themes: [], frames: [], colors: ['ink']};
    const cur = s.cosmetics || {theme: 'default', color: 'ink', frame: 'none'};
    if (!previewStyle) previewStyle = {...cur};
    const balance = s.wallet?.balance || 0;
    refreshHeaderEmeralds(balance);
    const themeMap = new Map(cat.themes.map(t => [t.id, t]));
    const frameMap = new Map(cat.frames.map(f => [f.id, f]));

    // 1. Live Interactive Preview Stage (shows YOUR actual card/header/listing with previewed style)
    const stage = el('div', undefined, 'shop-live-stage');
    const stageTop = el('div', undefined, 'shop-stage-top');
    const tabs = el('div', undefined, 'shop-stage-tabs');
    for (const [id, label] of [['card', '/people/ Card'], ['header', 'Profile Header'], ['listing', 'Browse Listing']]) {
      const tb = el('button', label, 'shop-tab'); tb.type = 'button';
      tb.setAttribute('aria-pressed', String(previewTab === id));
      tb.onclick = () => { previewTab = id; renderWardrobe(s); };
      tabs.append(tb);
    }
    const isDiff = previewStyle.theme !== cur.theme || previewStyle.color !== cur.color || previewStyle.frame !== cur.frame;
    const hasEquippedStyle = cur.theme !== 'default' || cur.frame !== 'none';
    const statusBar = el('div', undefined, 'shop-stage-meta');
    const thName = themeMap.get(previewStyle.theme)?.name || 'Default Ink';
    const frName = frameMap.get(previewStyle.frame)?.name || 'Clean Border';
    statusBar.append(el('span', (isDiff ? 'Previewing: ' : 'Equipped: ') + thName + (previewStyle.theme === 'blueprint' ? ' (' + previewStyle.color + ')' : '') + (previewTab === 'listing' ? '' : ' + ' + frName), 'hint'));
    if (isDiff) {
      const reset = el('button', 'Reset preview', 'quiet'); reset.type = 'button';
      reset.onclick = () => { previewStyle = {...cur}; renderWardrobe(s); };
      statusBar.append(reset);
    }
    if (hasEquippedStyle) {
      const unequipAll = el('button', 'Unequip all', 'shop-btn-unequip'); unequipAll.type = 'button';
      unequipAll.onclick = () => attempt(async () => {
        const plain = {theme: 'default', color: 'ink', frame: 'none'};
        await api('/api/me/cosmetics', 'PUT', plain);
        previewStyle = plain;
        say('Unequipped profile styles.');
        await loadStanding();
      });
      statusBar.append(unequipAll);
    }
    stageTop.append(tabs, statusBar);
    const stageCanvas = el('div', undefined, 'shop-stage-canvas');
    if (previewTab === 'header') stageCanvas.append(buildProfileHeader(s, previewStyle));
    else if (previewTab === 'listing') stageCanvas.append(buildListingPreviewCard(s, previewStyle));
    else stageCanvas.append(buildPersonCard(s, previewStyle));
    stage.append(stageTop, stageCanvas);

    // 2. Color picker for Blueprint Drafting (black default)
    const colorRow = el('div', undefined, 'color-picker-row');
    colorRow.append(el('span', 'Blueprint grid color:', 'hint'));
    for (const c of cat.colors) {
      const b = el('button', undefined, 'color-chip chip-' + c); b.type = 'button';
      b.setAttribute('aria-pressed', String(previewStyle.color === c));
      b.append(el('i', undefined, 'swatch-dot dot-' + c), document.createTextNode(c));
      b.onclick = () => {
        previewStyle = {...previewStyle, color: c};
        if (cur.theme === 'blueprint') {
          attempt(async () => { await api('/api/me/cosmetics', 'PUT', {...cur, color: c}); say('Updated Blueprint color to ' + c + '.'); await loadStanding(); });
        } else {
          renderWardrobe(s);
        }
      };
      colorRow.append(b);
    }

    const makeMiniThumb = (slot, id) => {
      const wrap = el('div', undefined, 'shop-thumb-stage');
      const st = slot === 'theme'
        ? {theme: id, color: previewStyle.color || 'ink', frame: 'none'}
        : {theme: 'default', color: 'ink', frame: id};
      const mini = el('div', undefined, 'shop-mini-card ' + styleClassList(st, false));
      appendStyleDecor(mini, st, false);
      mini.append(
        el('span', (s.profile.displayName || 'M').slice(0, 1).toUpperCase(), 'mini-av'),
        el('div', undefined, 'mini-lines')
      );
      const lines = mini.lastChild;
      lines.append(el('strong', s.profile.displayName || 'Maker'), el('span', '@' + (s.profile.handle || 'handle')));
      wrap.append(mini);
      wrap.onclick = () => { previewStyle = {...previewStyle, [slot]: id}; renderWardrobe(s); };
      wrap.title = 'Click to preview on your card above';
      return wrap;
    };

    const makeShopGrid = (title, items, slot) => {
      const sec = el('div', undefined, 'wardrobe-sec');
      sec.append(el('h3', title));
      const grid = el('div', undefined, 'wardrobe-grid');
      for (const it of items) {
        const active = cur[slot] === it.id;
        const isPrev = previewStyle[slot] === it.id;
        const card = el('div', undefined, 'wardrobe-card' + (active ? ' is-equipped' : '') + (isPrev && !active ? ' is-previewing' : ''));
        card.append(makeMiniThumb(slot, it.id));
        const info = el('div', undefined, 'wardrobe-info');
        info.append(el('strong', it.name), el('p', it.desc, 'hint'));
        const foot = el('div', undefined, 'wardrobe-foot');
        const prevBtn = el('button', isPrev ? 'Previewing' : 'Preview', 'shop-btn-prev'); prevBtn.type = 'button';
        prevBtn.setAttribute('aria-pressed', String(isPrev));
        prevBtn.onclick = () => { previewStyle = {...previewStyle, [slot]: it.id}; renderWardrobe(s); };
        foot.append(prevBtn);

        const defaultVal = slot === 'theme' ? 'default' : 'none';
        if (active && it.id !== defaultVal) {
          const un = el('button', 'Unequip', 'shop-btn-unequip'); un.type = 'button';
          un.onclick = () => attempt(async () => {
            const next = {...cur, [slot]: defaultVal};
            await api('/api/me/cosmetics', 'PUT', next);
            previewStyle = next;
            say('Unequipped ' + it.name + '.');
            await loadStanding();
          });
          foot.append(un);
        } else if (active) {
          foot.append(el('span', 'Equipped', 'label category'));
        } else if (it.unlocked) {
          const eq = el('button', 'Equip', 'shop-btn-equip'); eq.type = 'button';
          eq.onclick = () => attempt(async () => {
            const next = {...cur, [slot]: it.id, color: previewStyle.color || cur.color};
            await api('/api/me/cosmetics', 'PUT', next);
            previewStyle = next;
            say('Equipped ' + it.name + '.');
            await loadStanding();
          });
          foot.append(eq);
        } else if (it.cost === null) {
          if (it.unlockAch) {
            const achObj = (s.achievements || []).find(a => a.id === it.unlockAch);
            const lk = el('a', 'Earn ' + (achObj?.name || 'Special Achievement'), 'label rank-lock-link');
            lk.href = '#track-filters';
            foot.append(lk);
          } else {
            const badgeName = it.unlockTier ? it.unlockTier.charAt(0).toUpperCase() + it.unlockTier.slice(1) : 'Rank';
            const lk = el('a', 'Earn ' + badgeName + ' Shield', 'label rank-lock-link');
            lk.href = '/ranks/';
            foot.append(lk);
          }
        } else {
          const canBuy = balance >= it.cost;
          const buy = el('button', undefined, 'shop-btn-buy' + (canBuy ? '' : ' cant-afford')); buy.type = 'button';
          buy.disabled = !canBuy;
          if (!canBuy) buy.title = 'Need ' + (it.cost - balance) + ' more emeralds';
          buy.append(document.createTextNode('Buy '), emeraldBtnIcon(), document.createTextNode(String(it.cost)));
          buy.onclick = () => attempt(async () => {
            await api('/api/me/cosmetics/buy', 'POST', {itemId: it.id});
            const next = {...cur, [slot]: it.id, color: previewStyle.color || cur.color};
            await api('/api/me/cosmetics', 'PUT', next);
            previewStyle = next;
            say('Bought and equipped ' + it.name + '!');
            await loadStanding();
          });
          foot.append(buy);
        }
        card.append(info, foot); grid.append(card);
      }
      sec.append(grid); return sec;
    };

    // Listing Boosts in Shop (directly purchasable with emeralds -> Browse Spotlight + green zap)
    const boostSec = el('div', undefined, 'wardrobe-sec');
    boostSec.append(el('h3', 'Listing Boosts (Browse Spotlight · Buy with Emeralds)'));
    const balBar = el('p', undefined, 'shop-boost-balance');
    balBar.append(document.createTextNode('Your emerald balance: '), emeraldBtnIcon(), el('strong', String(balance)));
    boostSec.append(balBar);
    if (boostShopNotice) {
      const bNotice = el('div', (boostShopNotice.kind === 'error' ? '' : '✓ ') + boostShopNotice.text, 'form-notice is-' + boostShopNotice.kind);
      bNotice.setAttribute('role', 'status');
      boostSec.append(bNotice);
    }
    const pubList = s.publishedTools || [];
    if (!pubList.length) {
      const emptyBox = el('div', undefined, 'form-notice is-info');
      emptyBox.append(el('span', 'You need at least one approved published listing to buy a Spotlight boost. '));
      const subA = el('a', 'Submit a tool →', 'notice-action'); subA.href = '/account/#new-submission';
      emptyBox.append(subA);
      boostSec.append(emptyBox);
    } else {
      if (!pubList.some(t => t.id === selectedBoostToolId)) selectedBoostToolId = pubList[0].id;
      const picked = pubList.find(t => t.id === selectedBoostToolId) || pubList[0];
      const toolRow = el('div', undefined, 'listing-style-row boost-target-row');
      const targetSel = el('select');
      for (const t of pubList) {
        targetSel.append(new Option(t.name + (t.boost ? ' (Spotlight #' + t.boost.spot + ' · ' + t.boost.bid + ' emeralds)' : ''), t.id));
      }
      targetSel.value = picked.id;
      targetSel.onchange = () => { selectedBoostToolId = targetSel.value; boostShopNotice = null; renderWardrobe(s); };
      toolRow.append(el('strong', 'Listing to boost'), targetSel);
      boostSec.append(toolRow);

      if (picked.boost) {
        const activeBanner = el('div', '✓ Active Spotlight #' + picked.boost.spot + ' · ' + picked.boost.bid + ' emeralds staked · expires ' + picked.boost.expiresAt.slice(0, 16).replace('T', ' ') + ' UTC', 'form-notice is-success');
        boostSec.append(activeBanner);
      }

      const bGrid = el('div', undefined, 'wardrobe-grid');
      const boostCards = picked.boost
        ? [
            {amount: 5, duration: '24h', title: 'Raise Bid (+5)', desc: 'Climb higher on the Browse Spotlight ladder while keeping remaining boost time.'},
            {amount: 10, duration: '24h', title: 'Raise Bid (+10)', desc: 'Add +10 emeralds to your active listing boost bid.'},
            {amount: 20, duration: '24h', title: 'Raise Bid (+20)', desc: 'Strong push toward Spotlight #1 on Browse.'}
          ]
        : [
            {amount: 15, duration: '24h', title: '24-Hour Boost', desc: 'Immediate Browse Spotlight placement + green pixel zap for 24 hours.'},
            {amount: 30, duration: '72h', title: '72-Hour Boost', desc: 'Three full days in Browse Spotlight across a launch window.'},
            {amount: 60, duration: '7d', title: '7-Day Boost', desc: 'Full 7-day Spotlight run. Verified badge earns 30 emeralds (halfway).'}
          ];

      for (const plan of boostCards) {
        const bc = el('div', undefined, 'wardrobe-card shop-boost-card');
        const headStrip = el('div', undefined, 'shop-boost-art');
        const zap = el('img', undefined, 'pixelated'); zap.src = '/assets/boost-zap.svg'; zap.alt = ''; zap.width = 22; zap.height = 24;
        const badgeLbl = el('span', picked.boost ? 'Raise Rank' : plan.duration.toUpperCase(), 'label category');
        headStrip.append(zap, badgeLbl);
        const info = el('div', undefined, 'wardrobe-info');
        info.append(el('strong', plan.title), el('p', plan.desc, 'hint'));
        const foot = el('div', undefined, 'wardrobe-foot');
        const canAfford = balance >= plan.amount;
        const buyBtn = el('button', undefined, 'shop-btn-buy' + (canAfford ? '' : ' cant-afford'));
        buyBtn.type = 'button';
        buyBtn.disabled = !canAfford;
        if (!canAfford) {
          buyBtn.title = 'Need ' + (plan.amount - balance) + ' more emeralds';
          buyBtn.append(document.createTextNode('Need '), emeraldBtnIcon(), document.createTextNode(String(plan.amount - balance) + ' more'));
        } else {
          buyBtn.append(document.createTextNode(picked.boost ? 'Add ' : 'Buy '), emeraldBtnIcon(), document.createTextNode(String(plan.amount)));
          buyBtn.onclick = async () => {
            buyBtn.disabled = true;
            try {
              const res = await api('/api/workshop/boosts/' + encodeURIComponent(picked.id) + '/bid', 'POST', {amount: plan.amount, duration: plan.duration});
              boostShopNotice = {kind: 'success', text: 'Boost active for ' + picked.name + '! Rank #' + res.spot + ' Spotlight (' + res.bid + ' emeralds staked).'};
              say(boostShopNotice.text);
              await loadStanding();
            } catch (err) {
              boostShopNotice = {kind: 'error', text: err.message || 'Could not purchase boost.'};
              say(boostShopNotice.text, true);
              renderWardrobe(s);
            }
          };
        }
        foot.append(canAfford ? el('span', 'Browse Spotlight', 'hint') : el('span', 'Cost: ' + plan.amount + ' emeralds', 'hint'), buyBtn);
        bc.append(headStrip, info, foot);
        bGrid.append(bc);
      }
      boostSec.append(bGrid);
    }

    body.append(stage, colorRow, boostSec, makeShopGrid('Card Themes (Profile + Listings · Buy with Emeralds)', cat.themes, 'theme'), makeShopGrid('Rank Shield Borders (Profile Only · Strictly Earned by Rank)', cat.frames, 'frame'));

    // Per-listing clean theme customization (never allows loud profile frames on Browse!)
    if (s.publishedTools?.length) {
      const lSec = el('div', undefined, 'wardrobe-sec');
      lSec.append(el('h3', 'Apply Theme to Your Published Listings (Clean Browse Styles)'));
      for (const t of s.publishedTools) {
        const row = el('div', undefined, 'listing-style-row');
        const themeSel = el('select'), colorSel = el('select');
        for (const th of cat.themes.filter(x => x.unlocked)) themeSel.append(new Option(th.name, th.id));
        themeSel.value = t.style?.theme || 'default';
        for (const c of cat.colors) colorSel.append(new Option(c, c));
        colorSel.value = t.style?.color || 'ink';
        const actions = el('div', undefined, 'listing-style-actions');
        const save = el('button', 'Apply', 'shop-btn-equip'); save.type = 'button';
        save.onclick = () => attempt(async () => { await api('/api/me/tools/' + encodeURIComponent(t.id) + '/cosmetics', 'PUT', {theme: themeSel.value, color: colorSel.value}); say('Updated listing style for ' + t.name + '.'); await loadStanding(); });
        actions.append(save);
        if (t.style?.theme && t.style.theme !== 'default') {
          const un = el('button', 'Unequip', 'shop-btn-unequip'); un.type = 'button';
          un.onclick = () => attempt(async () => { await api('/api/me/tools/' + encodeURIComponent(t.id) + '/cosmetics', 'PUT', {theme: 'default', color: 'ink'}); say('Reset listing style for ' + t.name + '.'); await loadStanding(); });
          actions.append(un);
        }
        row.append(el('strong', t.name), themeSel, colorSel, actions);
        lSec.append(row);
      }
      body.append(lSec);
    }
  }

  async function loadStanding(){
    syncToolProfileGate();
    const panel=document.getElementById('standing-panel');
    const progPanel=document.getElementById('standing-progression');
    if(!current.profile){panel.hidden=true;if(progPanel)progPanel.hidden=true;return;}
    const s=await api('/api/me/standing'); lastStanding = s; panel.hidden=false; if(progPanel)progPanel.hidden=false;
    previewStyle = {...(s.cosmetics || {theme: 'default', color: 'ink', frame: 'none'})};
    const tier=s.tiers.find(t=>t.id===s.tier);

    // 1. Public Profile Mirror (Exact replica of /people/:handle/ + 1:1 /people/ Creators card!)
    const mirror = document.getElementById('profile-mirror'); mirror.replaceChildren();
    const bar = el('div', undefined, 'mirror-bar');
    bar.append(el('span', 'Your Public Profile (As Visitors See It)', 'mirror-bar-title'));
    const barActions = el('div', undefined, 'mirror-bar-actions');
    if (s.profile.discoverable) { const pub = el('a', 'Open /people/' + s.profile.handle + '/ →', 'quiet-link'); pub.href = '/people/' + encodeURIComponent(s.profile.handle) + '/'; barActions.append(pub); }
    bar.append(barActions);

    const body = el('div', undefined, 'mirror-body');
    const headerStage = el('div', undefined, 'mirror-header-stage');
    headerStage.append(buildProfileHeader(s, s.cosmetics));
    body.append(headerStage);
    if (s.profile.bio) body.append(el('p', s.profile.bio, 'preserve-lines mirror-bio'));
    const mirrorLinks = [];
    if (s.profile.website) mirrorLinks.push([s.profile.website.replace(/^https?:\/\//, '') + ' ↗', s.profile.website]);
    if (s.github) mirrorLinks.push(['GitHub @' + s.github + ' ↗', 'https://github.com/' + s.github]);
    else if (s.profile.githubUrl) mirrorLinks.push(['GitHub ↗', s.profile.githubUrl]);
    if (s.profile.x) mirrorLinks.push(['X @' + s.profile.x.replace(/^https:\/\/x\.com\//i, '') + ' ↗', s.profile.x]);
    if (s.profile.linkedin) mirrorLinks.push(['LinkedIn ↗', s.profile.linkedin]);
    if (mirrorLinks.length) {
      const linkRow = el('div', undefined, 'mirror-links');
      for (const [label, href] of mirrorLinks) {
        const wa = el('a', label, 'mirror-site'); wa.href = href; wa.target = '_blank'; wa.rel = 'noopener'; linkRow.append(wa);
      }
      body.append(linkRow);
    }

    // Builder XP Rank Journey progress bar + jump link to all 7 shields
    const xpBox = el('div', undefined, 'xp-box');
    const xpHead = el('div', undefined, 'xp-head');
    xpHead.append(el('span', 'Builder XP · ' + (tier ? tier.name + ' Shield' : 'Starter')), el('strong', (s.xp || 0).toLocaleString('en') + (s.nextTier ? ' / ' + s.nextTier.xp.toLocaleString('en') + ' → ' + s.nextTier.name : ' XP (Max Rank)')));
    const xpBar = el('progress', undefined, 'track-bar');
    xpBar.max = s.nextTier ? s.nextTier.xp : Math.max(1, s.xp || 1);
    xpBar.value = s.xp || 0;
    const xpJump = el('a', 'See all 7 rank shields & how XP works ↓', 'xp-jump'); xpJump.href = '#rank-badges-section';
    xpBox.append(xpHead, xpBar, xpJump);
    body.append(xpBox);

    // Exact 1:1 preview of your Creators (/people/) card with live cosmetics!
    const cardWrap = el('div', undefined, 'mirror-card-preview');
    cardWrap.append(el('p', 'Your Card on /people/ (Creators)', 'mirror-sublabel'));
    const cardStage = el('div', undefined, 'mirror-card-stage');
    cardStage.append(buildPersonCard(s, s.cosmetics));
    cardWrap.append(cardStage);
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

    // 3. Daily Challenges Card (emerald icon beside every reward number; Star ToolIndex lives in Achievements)
    const tCard = document.getElementById('emerald-tasks-card'); tCard.replaceChildren();
    const tHead = el('div', undefined, 'daily-ch-head');
    tHead.append(el('h3', 'Daily Challenges'), el('span', 'Resets 00:00 UTC', 'hint'));
    tCard.append(tHead);

    const pubTools = s.publishedTools || [];
    const firstUnbadged = pubTools.find(pt => !(pt.badge?.emeraldsClaimed || pt.badge?.active));
    const allBadged = pubTools.length > 0 && !firstUnbadged;
    const mkEm = txt => {
      const sp = el('span', undefined, 'task-em-inline');
      sp.append(document.createTextNode(txt + ' '), emeraldBtnIcon());
      return sp;
    };
    const tasks = [
      {
        titleParts: ['Daily visit check-in (', mkEm('+2 to +15'), ')'],
        metaParts: ['Auto-claimed on your first visit each UTC day'],
        done: Boolean(w.tasks?.dailyDone),
        href: null
      },
      {
        titleParts: ['Add ToolIndex badge to a listing (', mkEm('+30'), ')'],
        metaParts: ['Halfway to a 7-day listing boost (', mkEm('60'), ') · check any listing below'],
        done: allBadged,
        href: '#submissions-section',
        onGo: () => {
          if (firstUnbadged) {
            openBadgePanels.add(firstUnbadged.id);
            openCustomizers.delete(firstUnbadged.id);
            renderMyListings();
          }
          document.getElementById('submissions-section')?.scrollIntoView({behavior: 'smooth', block: 'start'});
        }
      },
      {
        titleParts: ['Write a tool review (', mkEm('+10'), ')'],
        metaParts: ['Browse tools and share honest setup feedback (+25 XP)'],
        done: false,
        href: '/'
      },
      {
        titleParts: ['Share a useful Feed post (', mkEm('+5'), ')'],
        metaParts: ['40+ chars · ', mkEm('+2'), ' per like from other makers (+15 XP)'],
        done: (w.tasks?.feedPostEarnedToday || 0) >= 5,
        href: '/feed/'
      },
      {
        titleParts: ['Reply helpfully in Feed (', mkEm('+2'), ')'],
        metaParts: ['Up to 3 rewarded replies each day'],
        done: (w.tasks?.feedReplyEarnedToday || 0) >= 6,
        href: '/feed/'
      }
    ];
    const tList = el('ul', undefined, 'task-list');
    for (const t of tasks) {
      const li = el('li', undefined, 'task-item' + (t.done ? ' done' : ''));
      li.append(el('span', t.done ? '✓' : '', 'task-check'));
      const info = el('div');
      const strong = el('strong');
      for (const p of t.titleParts) strong.append(typeof p === 'string' ? document.createTextNode(p) : p);
      const meta = el('span', undefined, 'task-meta');
      for (const p of t.metaParts) meta.append(typeof p === 'string' ? document.createTextNode(p) : p);
      info.append(strong, meta);
      li.append(info);
      if (t.done) li.append(el('span', 'Done', 'label'));
      else if (t.onGo) {
        const b = el('button', 'Go →', 'task-go');
        b.type = 'button';
        b.onclick = t.onGo;
        li.append(b);
      } else if (t.href) {
        const a = el('a', 'Go →', 'task-go'); a.href = t.href;
        if (t.href.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener'; }
        li.append(a);
      }
      tList.append(li);
    }
    tCard.append(tList);

    // Celebrate newly unlocked achievements with reward toast
    for (const u of (s.newlyUnlocked || [])) {
      if (toastedAchievements.has(u.id)) continue;
      toastedAchievements.add(u.id);
      window.ToolIndexToast?.('Achievement unlocked: ' + u.name + '!', 'success', {emeralds: u.emeralds || 0, xp: u.xp || 0});
    }

    // 4. Ledger, Stats, Achievements, Wardrobe, Form Controls & GitHub
    const wallet = document.getElementById('emerald-wallet');
    const rows = el('ul', undefined, 'ledger');
    w.entries.forEach(e => { const li = el('li'); li.append(el('span', (e.amount > 0 ? '+' : '') + e.amount, e.amount > 0 ? 'gain' : 'spend'), el('span', e.reason), el('time', e.createdAt.slice(0, 10))); rows.append(li); });
    wallet.replaceChildren(el('p', 'Emeralds are earn-only. Spend them on awards, listing boosts in Workshop, or permanent styles right here.', 'hint'), ...(w.entries.length ? [rows] : []));

    const stats = document.getElementById('standing-stats'); stats.replaceChildren();
    for (const [k, label] of Object.entries(LABELS)) { const d = el('div'); d.append(el('dt', label), el('dd', Number(s.stats[k] || 0).toLocaleString('en'))); stats.append(d); }

    renderRankBadges(s);
    renderTracks(s);
    renderWardrobe(s);
    renderMyListings();

    const select = document.querySelector('#profile-form [name=title]');
    select.replaceChildren(new Option('No title', ''), ...s.titles.map(t => new Option(t, t)));
    select.value = s.titles.includes(s.title) ? s.title : '';
    const badgeSel = document.querySelector('#profile-form [name=equippedBadge]');
    if (badgeSel) {
      const rankLabel = tier ? (tier.name + ' Shield (Rank)') : 'Rank shield (unlocks at 150 XP)';
      const achBadges = (s.unlockedBadges || []).filter(b => b.kind === 'achievement').map(b => new Option(b.name + ' (Achievement Badge)', b.id));
      badgeSel.replaceChildren(new Option(rankLabel, 'rank'), ...achBadges, new Option('Hide name badge', 'none'));
      const curBadge = s.equippedBadge || (s.showEmblem ? 'rank' : 'none');
      badgeSel.value = [...badgeSel.options].some(o => o.value === curBadge) ? curBadge : 'rank';
    }
    const showEmbCb = document.querySelector('#profile-form [name=showEmblem]');
    if (showEmbCb) showEmbCb.checked = (badgeSel ? badgeSel.value !== 'none' : s.showEmblem);
    const gh = document.getElementById('github-link'); gh.replaceChildren();
    if (s.github) { const a = el('a', '@' + s.github); a.href = 'https://github.com/' + s.github; const p = el('p', 'Linked: '); p.append(a); const b = el('button', 'Unlink GitHub'); b.type = 'button'; b.onclick = () => attempt(async () => { await api('/api/me/github/unlink', 'POST', {}); await load(); say('GitHub unlinked.'); }); gh.append(p, b); }
    else if (s.githubAvailable) { const a = el('a', undefined, 'button btn-with-icon'); a.href = '/account/github/connect'; a.append(svgIcon('GithubLogo', '0 0 256 256', 'btn-icon-sm'), document.createTextNode('Link GitHub')); gh.append(el('p', 'Connect your GitHub account to verify Stargazer stars, show your contributor badge, and claim repo listings.'), a); }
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
      if(input.dataset.upload==='logo'&&input.form?.elements?.imageTransparent&&'transparent' in d){
        input.form.elements.imageTransparent.checked=Boolean(d.transparent);
      }
      saveLocalDraft();
      say(input.dataset.upload==='media'?'Uploaded. Add a short description after the |, then save the draft.':input.dataset.upload==='logo'&&d.transparent?'Uploaded transparent logo (box frame disabled for heading). Save to keep it.':'Uploaded. Save to use it.');}
    finally{input.disabled=false;input.value='';}});}));
  const ghResult={linked:'GitHub linked.',taken:'That GitHub account is already linked to another profile.',expired:'The GitHub link request expired. Try again.',profile:'Save your profile first, then link GitHub.',failed:'GitHub linking failed. Try again.'}[new URLSearchParams(location.search).get('github')];
  if(ghResult){history.replaceState({},'',location.pathname);setTimeout(()=>say(ghResult,!ghResult.startsWith('GitHub linked')),0);}
  const DRAFT_KEY = 'toolindex:tool-draft:v1';
  let reopenToolAfterProfile = false;
  function readLocalDraft() {
    try { const raw = localStorage.getItem(DRAFT_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }
  function collectToolFormData(f) {
    const d = fields(f);
    delete d.id; delete d.revision;
    d.openSource = Boolean(f.elements.openSource?.checked);
    d.showHeaderLogo = f.elements.showHeaderLogo ? Boolean(f.elements.showHeaderLogo.checked) : true;
    d.imageTransparent = f.elements.imageTransparent ? Boolean(f.elements.imageTransparent.checked) : false;
    d.mediaLayout = f.querySelector('input[name="mediaLayout"]:checked')?.value === 'carousel' ? 'carousel' : 'grid';
    return d;
  }
  function saveLocalDraft() {
    const f = document.getElementById('tool-form');
    if (!f || f.elements.id.value) return;
    const d = collectToolFormData(f);
    const hasText = Object.entries(d).some(([k, v]) => !['type', 'category', 'openSource', 'showHeaderLogo', 'imageTransparent', 'mediaLayout'].includes(k) && String(v || '').trim() !== '') || d.openSource;
    try {
      if (hasText) localStorage.setItem(DRAFT_KEY, JSON.stringify({ts: Date.now(), data: d}));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {}
  }
  function clearLocalDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    const dn = document.getElementById('tool-draft-notice');
    if (dn) { dn.hidden = true; dn.replaceChildren(); }
  }
  function restoreLocalDraft() {
    const f = document.getElementById('tool-form');
    const saved = readLocalDraft();
    if (!f || f.elements.id.value || !saved?.data) return false;
    for (const [k, v] of Object.entries(saved.data)) {
      if (['openSource', 'showHeaderLogo', 'imageTransparent', 'mediaLayout'].includes(k)) continue;
      if (f.elements[k]) f.elements[k].value = String(v ?? '');
    }
    f.elements.openSource.checked = saved.data.openSource === true;
    if (f.elements.showHeaderLogo) f.elements.showHeaderLogo.checked = saved.data.showHeaderLogo !== false;
    if (f.elements.imageTransparent) f.elements.imageTransparent.checked = saved.data.imageTransparent === true;
    const layoutVal = saved.data.mediaLayout === 'carousel' ? 'carousel' : 'grid';
    const rad = f.querySelector('input[name="mediaLayout"][value="' + layoutVal + '"]');
    if (rad) rad.checked = true;
    const dn = document.getElementById('tool-draft-notice');
    if (dn) {
      dn.hidden = false;
      dn.className = 'form-notice is-info';
      const msg = el('span', 'Restored your unsaved submission fields from this browser.');
      const clr = el('button', 'Discard saved fields', 'notice-action'); clr.type = 'button';
      clr.onclick = () => { clearLocalDraft(); resetTool({skipRestore: true}); };
      dn.replaceChildren(msg, clr);
    }
    return true;
  }
  function setToolStatus(text, kind = 'info', extraNode = null) {
    const box = document.getElementById('tool-form-status');
    if (!box) return;
    if (!text) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.className = 'form-notice is-' + kind;
    box.replaceChildren(el('span', text));
    if (extraNode) box.append(extraNode);
  }
  function openProfileFromGate(msg) {
    saveLocalDraft();
    reopenToolAfterProfile = true;
    openEditor('profile-editor');
    const pe = document.getElementById('profile-editor');
    const handleInput = document.querySelector('#profile-form [name=handle]');
    pe?.scrollIntoView({behavior: 'smooth', block: 'start'});
    setTimeout(() => handleInput?.focus({preventScroll: true}), 120);
    say(msg || 'Create your profile handle first — your submission fields stay saved.', true);
  }
  function syncToolProfileGate() {
    const gate = document.getElementById('tool-profile-gate');
    const btn = document.getElementById('tool-save-btn');
    const hasProfile = Boolean(current?.profile);
    if (btn) btn.textContent = hasProfile ? 'Save draft' : 'Create your profile handle first';
    if (!gate) return;
    if (hasProfile) {
      gate.hidden = true; gate.replaceChildren();
    } else {
      gate.hidden = false;
      const msg = el('span', 'Step 1: Create your profile handle first before saving a submission. Your typed fields stay saved in this browser.');
      const go = el('button', 'Create profile handle →', 'notice-action'); go.type = 'button';
      go.onclick = () => openProfileFromGate();
      gate.replaceChildren(msg, go);
    }
  }
  function safeHttps(raw) {
    try { const u = new URL(String(raw || '').trim()); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; }
  }
  function makeThumbEl(name, imageUrl, imageAlt) {
    if (!imageUrl) return null;
    const wrap = el('div', undefined, 'thumb has-logo');
    const img = el('img', undefined, 'tool-logo');
    img.src = imageUrl; img.alt = imageAlt || name || ''; img.width = 80; img.height = 80; img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => { wrap.remove(); });
    wrap.append(img);
    return wrap;
  }
  function renderToolPreview() {
    const pane = document.getElementById('tool-preview-pane');
    const f = document.getElementById('tool-form');
    if (!pane || !f) return;
    pane.replaceChildren();
    const d = collectToolFormData(f);
    const name = d.name?.trim() || 'Untitled tool';
    const summary = d.summary?.trim() || 'Write a concise 1–2 sentence description of what your tool does.';
    const logoUrl = safeHttps(d.imageUrl);
    const repoUrl = safeHttps(d.repository);
    const docUrl = safeHttps(d.imageSource) || repoUrl;
    const isSvgLogo = /\.svg(?:$|\?)/i.test(logoUrl);
    const boxless = Boolean(d.imageTransparent) || isSvgLogo;

    const banner = el('div', undefined, 'tool-preview-banner');
    banner.append(el('span', 'Listing preview · How this will look once published'));
    const controls = el('div', undefined, 'actions');
    if (mediaList(d.media).some(m => safeHttps(m.url))) {
      const gBtn = el('button', 'Grid (all at once)', d.mediaLayout === 'carousel' ? 'button-secondary' : 'button');
      gBtn.type = 'button';
      const cBtn = el('button', 'Featured + carousel', d.mediaLayout === 'carousel' ? 'button' : 'button-secondary');
      cBtn.type = 'button';
      const setLayout = mode => {
        const rad = f.querySelector('input[name="mediaLayout"][value="' + mode + '"]');
        if (rad) rad.checked = true;
        saveLocalDraft();
        renderToolPreview();
      };
      gBtn.onclick = () => setLayout('grid');
      cBtn.onclick = () => setLayout('carousel');
      controls.append(gBtn, cBtn);
    }
    const backBtn = el('button', '← Back to edit fields', 'button-secondary');
    backBtn.type = 'button';
    backBtn.onclick = () => setToolEditorTab('edit');
    controls.append(backBtn);
    banner.append(controls);
    pane.append(banner);

    const head = el('div', undefined, 'detail-head');
    const h1 = el('h1', name);
    if (logoUrl && d.showHeaderLogo !== false) {
      const titleRow = el('div', undefined, 'detail-title-row');
      const logoWrap = el('div', undefined, 'detail-title-logo ' + (boxless ? 'is-boxless' : 'is-framed'));
      const img = el('img');
      img.src = logoUrl; img.alt = d.imageAlt || name; img.width = 56; img.height = 56; img.referrerPolicy = 'no-referrer';
      if (!boxless) img.dataset.probeTransparent = '1';
      logoWrap.append(img);
      titleRow.append(logoWrap, h1);
      head.append(titleRow);
    } else {
      head.append(h1);
    }
    head.append(el('p', summary));
    const labelsRow = el('div', undefined, 'labels');
    labelsRow.append(
      el('span', d.category || 'Coding', 'label category'),
      el('span', d.type || 'Skill', 'label')
    );
    const previewLang = buildLangBadge(d.language);
    if (previewLang) labelsRow.append(previewLang);
    if (d.openSource) labelsRow.append(el('span', 'Open source', 'label'));
    labelsRow.append(el('span', 'Setup reviewed', 'label'));
    head.append(labelsRow);
    pane.append(head);

    const grid = el('div', undefined, 'detail-grid');
    const mainCol = el('div');
    const rawMedia = mediaList(d.media).filter(m => safeHttps(m.url)).map(m => ({url: safeHttps(m.url), alt: m.alt || name}));
    if (rawMedia.length && window.ToolIndexMedia?.buildMediaSection) {
      mainCol.append(window.ToolIndexMedia.buildMediaSection(rawMedia, {layout: d.mediaLayout === 'carousel' ? 'carousel' : 'grid', toolName: name}));
    } else if (rawMedia.length) {
      const mSec = el('section', undefined, 'tool-media');
      mSec.append(el('h2', 'Screenshots and demos'));
      const g = el('div', undefined, 'media-grid');
      for (const m of rawMedia) {
        const fig = el('figure');
        const img = el('img'); img.src = m.url; img.alt = m.alt; img.referrerPolicy = 'no-referrer';
        fig.append(img, el('figcaption', m.alt));
        g.append(fig);
      }
      mSec.append(g);
      mainCol.append(mSec);
    }

    mainCol.append(el('h2', 'Installation'));
    if (repoUrl) {
      const act = el('div', undefined, 'actions');
      const a = el('a', 'Source or documentation ↗', 'button'); a.href = repoUrl; a.target = '_blank'; a.rel = 'noopener';
      act.append(a); mainCol.append(act);
    }
    mainCol.append(el('p', 'Version ' + (d.version?.trim() || '1.0.0'), 'version-line'));
    const steps = el('ol', undefined, 'install-steps');
    const stepLi = el('li');
    stepLi.append(el('h3', 'Installation or connection'), el('p', d.installation?.trim() || 'Add your installation or connection steps in the form.', 'preserve-lines'));
    steps.append(stepLi);
    mainCol.append(steps);

    const manSec = el('section', undefined, 'manual');
    manSec.append(el('h3', 'Manual setup'), el('p', d.manualSetup?.trim() || 'None declared.', 'preserve-lines'));
    mainCol.append(manSec);

    const noteSec = el('section', undefined, 'notes');
    noteSec.append(el('h3', 'Pricing & terms'), el('p', d.pricing?.trim() || 'No pricing information supplied. Check the source.', 'preserve-lines'));
    mainCol.append(noteSec);

    const aside = el('aside', undefined, 'detail-aside');
    const asideHead = el('div', undefined, 'aside-head');
    const asideThumb = makeThumbEl(name, logoUrl, d.imageAlt);
    if (asideThumb) asideHead.append(asideThumb);
    asideHead.append(el('h2', 'About this tool'));
    aside.append(asideHead);

    const bySec = el('section', undefined, 'aside-section');
    const creatorLabel = current?.profile?.displayName || current?.profile?.handle || 'Your creator profile';
    bySec.append(el('h3', 'Submitted by'), el('p', 'by ' + creatorLabel, 'by'));
    aside.append(bySec);

    const revSec = el('section', undefined, 'aside-section');
    revSec.append(el('h3', 'Setup reviewed'), el('p', 'Review summary appears here after human approval.'));
    aside.append(revSec);

    const licSec = el('section', undefined, 'aside-section');
    licSec.append(el('h3', 'License & terms'), el('p', d.license?.trim() || 'Declare license or terms.', 'preserve-lines'));
    if (docUrl) { const da = el('a', 'Upstream documentation ↗'); da.href = docUrl; da.target = '_blank'; da.rel = 'noopener'; const lp = el('p'); lp.append(da); licSec.append(lp); }
    aside.append(licSec);

    const badgeSec = el('section', undefined, 'badge-offer');
    badgeSec.append(el('h3', 'Listed here? Add the badge.'));
    const bp = el('p');
    bp.append(document.createTextNode('Place the dark or light badge near the top of your README or site to earn +30 '), emeraldBtnIcon(), document.createTextNode(' emeralds once per listing (halfway to a 7-day listing boost).'));
    badgeSec.append(bp);
    aside.append(badgeSec);

    grid.append(mainCol, aside);
    pane.append(grid);
    if (window.ToolIndexMedia?.probeTransparentLogos) window.ToolIndexMedia.probeTransparentLogos(pane);
  }
  function setToolEditorTab(modeTab = 'edit') {
    const tEdit = document.getElementById('tool-tab-edit');
    const tPrev = document.getElementById('tool-tab-preview');
    const formEl = document.getElementById('tool-form');
    const prevEl = document.getElementById('tool-preview-pane');
    const isPreview = modeTab === 'preview';
    if (tEdit) tEdit.setAttribute('aria-selected', String(!isPreview));
    if (tPrev) tPrev.setAttribute('aria-selected', String(isPreview));
    if (formEl) formEl.hidden = isPreview;
    if (prevEl) {
      prevEl.hidden = !isPreview;
      if (isPreview) renderToolPreview();
    }
  }
  document.getElementById('tool-tab-edit')?.addEventListener('click', () => setToolEditorTab('edit'));
  document.getElementById('tool-tab-preview')?.addEventListener('click', () => setToolEditorTab('preview'));
  document.getElementById('tool-preview-btn')?.addEventListener('click', () => {
    setToolEditorTab('preview');
    document.getElementById('tool-preview-pane')?.scrollIntoView({behavior: 'smooth', block: 'start'});
  });

  const toolFormEl = document.getElementById('tool-form');
  if (toolFormEl) {
    toolFormEl.addEventListener('input', saveLocalDraft);
    toolFormEl.addEventListener('change', saveLocalDraft);
    toolFormEl.elements.imageUrl?.addEventListener('change', () => {
      const u = toolFormEl.elements.imageUrl.value.trim();
      if (/\.svg(?:$|\?)/i.test(u) && toolFormEl.elements.imageTransparent) {
        toolFormEl.elements.imageTransparent.checked = true;
        saveLocalDraft();
      }
    });
  }
  function setProfileStatus(text, kind = 'info') {
    const box = document.getElementById('profile-form-status');
    if (!box) return;
    if (!text) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.className = 'form-notice is-' + kind;
    box.replaceChildren(el('span', text));
  }
  document.getElementById('profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const saveBtn = document.getElementById('profile-save-btn');
    if (!form.checkValidity()) {
      const bad = [...form.elements].filter(node => node.willValidate && !node.validity.valid);
      const names = [...new Set(bad.map(node => node.closest('label')?.childNodes?.[0]?.textContent?.trim()).filter(Boolean))].slice(0, 4);
      const msg = 'Check highlighted profile fields: ' + (names.join(', ') || 'invalid value') + '.';
      setProfileStatus(msg, 'error');
      say(msg, true);
      bad[0]?.focus();
      form.reportValidity();
      return;
    }
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving profile…'; }
    setProfileStatus('Saving profile…', 'info');
    try {
      const d = fields(form);
      d.discoverable = form.elements.discoverable.checked;
      d.equippedBadge = form.elements.equippedBadge ? form.elements.equippedBadge.value : (form.elements.showEmblem.checked ? 'rank' : 'none');
      d.showEmblem = d.equippedBadge !== 'none';
      if (form.elements.showEmblem) form.elements.showEmblem.checked = d.showEmblem;
      await api('/api/me/profile', 'PUT', d);
      setProfileStatus('');
      closeEditor('profile-editor');
      await load();
      syncToolProfileGate();
      if (reopenToolAfterProfile || readLocalDraft()) {
        reopenToolAfterProfile = false;
        openEditor('tool-editor');
        restoreLocalDraft();
        setToolStatus('✓ Profile saved! Your submission fields were kept — click Save draft below to save to your account.', 'info');
        say('Profile saved. Your draft fields are ready below.');
      } else {
        say('Profile saved.');
      }
    } catch (err) {
      if (err.status === 401 && mode !== 'auth' && mode !== 'email-action') { saveLocalDraft(); signIn(); return; }
      const msg = err.message || 'Could not save profile.';
      setProfileStatus(msg, 'error');
      say(msg, true);
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save profile'; }
    }
  });
  document.getElementById('tool-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, saveBtn = document.getElementById('tool-save-btn');
    if (!current) {
      saveLocalDraft();
      setToolStatus('Sign in to save your draft — your fields are preserved in this browser.', 'pending');
      signIn();
      return;
    }
    if (!current.profile) {
      const go = el('button', 'Open profile setup ↑', 'notice-action'); go.type = 'button';
      go.onclick = () => openProfileFromGate();
      setToolStatus('Create your profile handle first — your draft fields are kept safely in this browser and will restore right after.', 'pending', go);
      openProfileFromGate('Create your profile handle first — your draft fields stay saved.');
      return;
    }
    if (!f.checkValidity()) {
      const bad = [...f.elements].filter(el => el.willValidate && !el.validity.valid);
      const names = [...new Set(bad.map(el => el.closest('label')?.childNodes?.[0]?.textContent?.trim()).filter(Boolean))].slice(0, 4);
      setToolStatus('Please fill in the required fields cleanly: ' + (names.join(', ') || 'check highlighted fields') + '.', 'error');
      bad[0]?.focus();
      f.reportValidity();
      return;
    }
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving draft…'; }
    setToolStatus('Saving draft to your account…', 'info');
    try {
      const id = f.elements.id.value, revision = Number(f.elements.revision.value || 0);
      const d = collectToolFormData(f);
      d.media = mediaList(d.media);
      const saved = await api(id ? '/api/me/tools/' + id : '/api/me/tools', id ? 'PUT' : 'POST', id ? {data: d, revision} : d);
      clearLocalDraft();
      f.elements.id.value = saved.id;
      f.elements.revision.value = saved.revision;
      await load();
      const jump = el('a', 'Go to Your submissions ↓', 'notice-action'); jump.href = '#submissions-section';
      setToolStatus('✓ Draft saved (rev ' + saved.revision + '). Click Request review under Your submissions below when ready.', 'success', jump);
      say('Draft saved. Choose Request review when it is ready.');
    } catch (err) {
      if (err.status === 401 && mode !== 'auth' && mode !== 'email-action') { saveLocalDraft(); signIn(); return; }
      if (err.status === 409 && /profile/i.test(err.message)) {
        const go = el('button', 'Create profile handle ↑', 'notice-action'); go.type = 'button';
        go.onclick = () => openProfileFromGate();
        setToolStatus(err.message + ' Your draft fields are kept safely.', 'pending', go);
      } else {
        setToolStatus(err.message || 'Could not save draft.', 'error');
      }
      say(err.message || 'Could not save draft.', true);
    } finally {
      if (saveBtn) { saveBtn.disabled = false; syncToolProfileGate(); }
    }
  });
  document.getElementById('new-draft').onclick=()=>{clearLocalDraft();resetTool({skipRestore:true});document.getElementById('tool-editor-title').textContent='New submission';setToolStatus('');setToolEditorTab('edit');};
  function resetTool({skipRestore = false} = {}){document.getElementById('tool-form').reset();document.querySelector('#tool-form [name=id]').value='';document.querySelector('#tool-form [name=revision]').value='';setToolStatus('');setToolEditorTab('edit');syncToolProfileGate();if(!skipRestore)restoreLocalDraft();}
  document.getElementById('open-profile').onclick=()=>{setProfileStatus('');const box=document.getElementById('profile-editor');box.hidden?openEditor('profile-editor'):closeEditor('profile-editor');};
  document.getElementById('open-wardrobe').onclick=()=>{const box=document.getElementById('wardrobe-panel');box.hidden?openEditor('wardrobe-panel'):closeEditor('wardrobe-panel');};
  document.getElementById('open-tool').onclick=()=>{resetTool();openEditor('tool-editor');};
  const subNewBtn=document.getElementById('submissions-new-btn');if(subNewBtn)subNewBtn.onclick=()=>{resetTool();openEditor('tool-editor');};
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeEditor(b.dataset.close));
  document.getElementById('sign-out').onclick=()=>attempt(async()=>{await api('/api/account/logout','POST',{});location.assign('/');});
  document.getElementById('send-verification').onclick=()=>location.assign('/account/sign-in/?next=%2Faccount%2F');
  attempt(load);
})();
