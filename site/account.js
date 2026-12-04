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
          try{
            await connect(providerId,async idToken=>{await api('/api/account/session','POST',{idToken});});
            location.assign(safeNext(new URLSearchParams(location.search).get('next')));
          }catch(error){say(error.status?error.message:social.socialError(error),true);}
          finally{socialBusy=false;}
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
      // Tokens stay in this function only. The persistent browser session is an HttpOnly cookie.
      const account=await firebase('lookup',{idToken:d.idToken});
      if(!account.users?.[0]?.emailVerified)await firebase('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:d.idToken});
      await api('/api/account/session','POST',{idToken:d.idToken});
      form.reset();location.assign(safeNext(new URLSearchParams(location.search).get('next')));
    });});
    return;
  }
  if(mode==='email-action'){
    const params=new URLSearchParams(location.search), code=params.get('oobCode'), action=params.get('mode');
    // Remove the one-time code from browser history and any later referrers.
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
      // Member text held by the automatic check, or hidden after three reports.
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

  let current;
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
  // Badge boost: show the badge code, take the page that carries it, and show the latest check.
  function badgePanel(row){
    const box=el('details',undefined,'badge-claim'),status=el('p',undefined,'badge-status'),code=el('pre',undefined,'code-snippet'),form=el('form'),input=el('input');
    box.append(el('summary','Badge boost: 14 days free'));
    input.type='url';input.name='pageUrl';input.required=true;input.placeholder='https://your-site.example/';input.maxLength=2000;
    const label=el('label','Page with the badge');label.append(input);const check=el('button','Check badge','button');check.type='submit';form.append(label,check);
    const show=b=>{
      if(!b){status.textContent='Not claimed yet. Add the badge to your tool’s site, your profile website or the repository README, then check it here.';return;}
      input.value=b.pageUrl;
      const until=b.expiresAt?' until '+b.expiresAt.slice(0,10):'';
      status.textContent=b.active?'Boost active'+until+'. Checked daily; removing the badge stops it.'
        :b.grantedAt&&Date.parse(b.expiresAt)<=Date.now()?'Your 14-day boost has ended. The badge can stay.'
        :b.status==='absent'?(b.grantedAt?'Badge missing, so the boost is paused'+until+'. Put it back and check again.':'No badge found on that page yet.')
        :b.status==='unreachable'?'Could not read the page: '+b.message
        :'Checking…';
    };
    box.addEventListener('toggle',()=>{if(!box.open||box.dataset.loaded)return;box.dataset.loaded='1';attempt(async()=>{const r=await api('/api/me/tools/'+row.id+'/badge');code.textContent=r.snippet+'\n\n'+r.html;show(r.badge);});});
    form.onsubmit=e=>{e.preventDefault();attempt(async()=>{check.disabled=true;try{const r=await api('/api/me/tools/'+row.id+'/badge','POST',{pageUrl:input.value});show(r.badge);say(r.badge.active?'Badge found. Your boost is on.':'Checked.');}finally{check.disabled=false;}});};
    box.append(el('p','Add this to the page (Markdown or HTML). The badge must link to your listing. Pages built only by JavaScript are not read.'),code,form,status);
    return box;
  }
  // The profile and submission forms stay folded until asked for, so standing and achievements show first.
  function openEditor(id,title){
    const box=document.getElementById(id);box.hidden=false;
    if(id==='tool-editor')document.getElementById('tool-editor-title').textContent=title||'New submission';
    document.querySelector('[aria-controls="'+id+'"]')?.setAttribute('aria-expanded','true');
    box.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function closeEditor(id){document.getElementById(id).hidden=true;document.querySelector('[aria-controls="'+id+'"]')?.setAttribute('aria-expanded','false');}
  const LABELS={toolsPublished:'Tools published',toolVisits:'Visits to your tools',contributions:'Contributions to ToolIndex',reviews:'Reviews written',helpfulVotes:'Helpful votes received',awardsReceived:'Awards received',awardsGiven:'Awards given',competitionsEntered:'Workshop weeks entered',podiums:'Podium finishes',wins:'Workshop wins'};
  async function loadStanding(){
    const panel=document.getElementById('standing-panel');if(!current.profile){panel.hidden=true;return;}
    const s=await api('/api/me/standing');panel.hidden=false;
    const tier=s.tiers.find(t=>t.id===s.tier),special=new Set(s.special||[]);
    // Identity card: name, then title, then the builder jewel, the same order used everywhere else.
    const card=document.getElementById('identity-card'),who=el('div',undefined,'identity-name'),name=el('h2',s.profile.displayName);
    if(s.profile.avatar){const img=el('img',undefined,'identity-avatar');Object.assign(img,{src:s.profile.avatar,alt:'',width:64,height:64,referrerPolicy:'no-referrer'});card.replaceChildren(img);}else card.replaceChildren();
    if(s.title)name.append(el('span',s.title,'user-title'+(special.has(s.title)?' special':'')));
    if(s.emblemSvg){const jewel=el('span',undefined,'identity-jewel'+(s.showEmblem?'':' hidden-jewel'));jewel.innerHTML=s.emblemSvg;name.append(jewel);}
    who.append(name,el('p',(tier?tier.name+' builder jewel'+(s.showEmblem?'':' (hidden on your profile)'):'No builder jewel yet. Publish a tool or contribute on GitHub to earn Copper.')+(s.contributor?' · ToolIndex contributor':''),'hint'));
    if(s.profile.discoverable){const a=el('a','@'+s.profile.handle+' · view public profile →');a.href='/people/'+encodeURIComponent(s.profile.handle)+'/';who.append(a);}
    const w=s.wallet||{balance:0,entries:[]},chip=el('p',undefined,'emerald-balance');chip.append(el('img'),el('strong',String(w.balance)),el('span',' emeralds'));Object.assign(chip.firstChild,{src:'/assets/emerald.svg',alt:'',width:13,height:21});
    card.append(who,chip);
    const wallet=document.getElementById('emerald-wallet');
    const rows=el('ul',undefined,'ledger');w.entries.forEach(e=>{const li=el('li');li.append(el('span',(e.amount>0?'+':'')+e.amount,e.amount>0?'gain':'spend'),el('span',e.reason),el('time',e.createdAt.slice(0,10)));rows.append(li);});
    const past=el('details');past.append(el('summary','Recent emeralds ('+w.entries.length+')'),rows);
    wallet.replaceChildren(el('p','Earn emeralds by visiting daily, getting tools approved, unlocking achievements and writing reviews. Spend them on awards for other people’s tools. They cannot be bought, sold or sent to others.','hint'),...(w.entries.length?[past]:[]));
    const stats=document.getElementById('standing-stats');stats.replaceChildren();
    for(const [k,label] of Object.entries(LABELS)){const d=el('div');d.append(el('dt',label),el('dd',String(s.stats[k]||0)));stats.append(d);}
    // Achievement tracks: each shows how many levels it has, which are reached, and what comes next.
    const tracks=document.getElementById('standing-tracks');tracks.replaceChildren();
    (s.tracks||[]).forEach(t=>{
      const box=el('article',undefined,'track'+(t.reached?'':' locked')),head=el('p',undefined,'track-head'),top=t.levels[t.reached-1],next=t.levels[t.reached];
      head.append(el('strong',top?top.name:t.name),el('small',t.name+' · level '+t.reached+' of '+t.levels.length));
      const pips=el('ol',undefined,'track-levels');t.levels.forEach(l=>{const li=el('li',l.name,(l.unlockedAt?'got':'')+(l.special?' special':''));li.title=l.description;pips.append(li);});
      box.append(head,pips,el('p',next?'Next: '+next.description:'All levels reached.','hint'));
      // The Stargazer track: a direct link to the repository, and what to do first if GitHub is not linked.
      if(t.id==='stargazer'&&!t.reached){const a=el('a','Star ToolIndex on GitHub ↗','button star-link');a.href='https://github.com/OpenRootdev/toolindex';a.target='_blank';a.rel='noopener';
        box.append(a,el('p',s.github?'Starred it? Reload this page in a few minutes; ToolIndex also checks once a day.':'Link your GitHub account below first, so ToolIndex can see your star.','hint'));}
      tracks.append(box);
    });
    const select=document.querySelector('#profile-form [name=title]');select.replaceChildren(new Option('No title',''),...s.titles.map(t=>new Option(t,t)));select.value=s.titles.includes(s.title)?s.title:'';
    document.querySelector('#profile-form [name=showEmblem]').checked=s.showEmblem;
    const gh=document.getElementById('github-link');gh.replaceChildren();
    if(s.github){const a=el('a','@'+s.github);a.href='https://github.com/'+s.github;const p=el('p','Linked: ');p.append(a);const b=el('button','Unlink GitHub');b.type='button';b.onclick=()=>attempt(async()=>{await api('/api/me/github/unlink','POST',{});await load();say('GitHub unlinked.');});gh.append(p,b);}
    else if(s.githubAvailable){const a=el('a','Link GitHub','button');a.href='/account/github/connect';gh.append(el('p','Link your GitHub account to show your contributor badge and claim tools hosted under your GitHub account.'),a);}
    else gh.append(el('p','GitHub linking is coming soon.'));
  }
  // Uploads send the raw file; the server checks it, strips metadata and answers with its public URL.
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
  document.getElementById('profile-form').addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{const d=fields(e.currentTarget);d.discoverable=e.currentTarget.elements.discoverable.checked;d.showEmblem=e.currentTarget.elements.showEmblem.checked;await api('/api/me/profile','PUT',d);await load();say('Profile saved.');});});
  document.getElementById('tool-form').addEventListener('submit',e=>{e.preventDefault();attempt(async()=>{const f=e.currentTarget,d=fields(f),id=d.id,revision=Number(d.revision);delete d.id;delete d.revision;d.media=mediaList(d.media);const saved=await api(id?'/api/me/tools/'+id:'/api/me/tools',id?'PUT':'POST',id?{data:d,revision}:d);f.elements.id.value=saved.id;f.elements.revision.value=saved.revision;await load();say('Draft saved. Choose Request review when it is ready.');});});
  document.getElementById('new-draft').onclick=()=>{resetTool();document.getElementById('tool-editor-title').textContent='New submission';};
  function resetTool(){document.getElementById('tool-form').reset();document.querySelector('#tool-form [name=id]').value='';document.querySelector('#tool-form [name=revision]').value='';}
  document.getElementById('open-profile').onclick=()=>{const box=document.getElementById('profile-editor');box.hidden?openEditor('profile-editor'):closeEditor('profile-editor');};
  document.getElementById('open-tool').onclick=()=>{resetTool();openEditor('tool-editor');};
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeEditor(b.dataset.close));
  document.getElementById('sign-out').onclick=()=>attempt(async()=>{await api('/api/account/logout','POST',{});location.assign('/');});
  document.getElementById('send-verification').onclick=()=>location.assign('/account/sign-in/?next=%2Faccount%2F');
  attempt(load);
})();
