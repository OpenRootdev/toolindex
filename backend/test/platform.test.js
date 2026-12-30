import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { MemoryStore } from '../store.js';
import { domain, digest } from '../domain.js';
import { oauthProvider } from '../oauth.js';
import { createApp } from '../server.js';
import { card } from '../render.js';

const origin='https://toolindex.org';
const alice={uid:'alice',email:'alice@example.test',email_verified:true};
const bob={uid:'bob',email:'bob@example.test',email_verified:true};
const admin={uid:'admin',email:'reviewer@example.test',email_verified:true,admin:true};
const profile={handle:'alice-tools',displayName:'Alice <script> $&',bio:'Useful tools',website:'https://example.org/',avatar:'',discoverable:true};
const tool={name:'Example tool $1',summary:'A focused example for agents.',type:'CLI',category:'Coding',repository:'https://example.org/docs',version:'1.0',license:'MIT',installation:'Install the complete package.',manualSetup:'None',pricing:'Free',imageUrl:'',imageAlt:'',imageSource:''};
async function fixture() {const store=new MemoryStore(),api=domain(store,{listings:[]},origin,{fetchPage:async()=>'[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'});await api.saveProfile(alice,profile);return {store,api};}

test('pending tools and revisions do not enter public catalog until reviewer approval',async()=>{
  const {api}=await fixture();const d=await api.saveTool(alice,tool);await api.submit(alice,d.id,d.revision);
  assert.equal((await api.catalog()).listings.length,0);
  await assert.rejects(api.review(bob,d.id,d.revision,'publish','Reviewed package scope'),{status:403});
  await api.review(admin,d.id,d.revision,'publish','Reviewed package scope');
  assert.equal((await api.catalog()).listings[0].name,tool.name);
  const edited=await api.saveTool(alice,{...tool,name:'Updated name'},d.id,d.revision);
  assert.equal((await api.catalog()).listings[0].name,tool.name);
  await assert.rejects(api.saveTool(alice,tool,d.id,d.revision),{status:409});
  await api.submit(alice,d.id,edited.revision);
  await assert.rejects(api.review(admin,d.id,d.revision,'publish','Outdated review'),{status:409});
  await api.review(admin,d.id,edited.revision,'reject','Explain the installation first');
  assert.equal((await api.catalog()).listings[0].name,tool.name);
  await api.withdraw(alice,d.id);assert.equal((await api.catalog()).listings.length,0);
});
test('owner boundaries, verified email, handles and public projection',async()=>{
  const {api,store}=await fixture();const d=await api.saveTool(alice,tool);
  await assert.rejects(api.saveTool(bob,tool,d.id,d.revision));
  await assert.rejects(api.submit(bob,d.id,d.revision),{status:404});
  await assert.rejects(api.withdraw(bob,d.id),{status:404});
  assert.equal((await api.mine(bob)).length,0);
  await assert.rejects(api.saveProfile({...bob,email_verified:false},{...profile,handle:'bob-tools'}),{status:403});
  await assert.rejects(api.saveProfile(bob,profile),{status:409});
  await assert.rejects(api.saveProfile(alice,{...profile,handle:'new-handle'}),{status:409});
  const p=await api.publishedProfile(profile.handle);assert.ok(!JSON.stringify(p).includes(alice.email));assert.ok(!p.uid);
  await api.saveProfile(alice,{...profile,discoverable:false});assert.equal((await api.publishedProfiles()).length,0);
  assert.equal((await store.list('submissions')).length,1);
});
test('the open-source answer is published as a tag, kept by older clients and filterable',async()=>{
  const {api}=await fixture();
  await assert.rejects(api.saveTool(alice,{...tool,openSource:'yes'}));
  const d=await api.saveTool(alice,{...tool,openSource:false});
  // An edit from a client that predates the field keeps the saved answer.
  const kept=await api.saveTool(alice,tool,d.id,d.revision);assert.equal(kept.data.openSource,false);
  await api.submit(alice,d.id,kept.revision);await api.review(admin,d.id,kept.revision,'publish','Reviewed hosted scope');
  const e=(await api.catalog()).listings.find(x=>x.id===d.id);assert.equal(e.open_source,false);
  const html=card(e,new Map());assert.match(html,/data-open-source="no"/);assert.doesNotMatch(html,/Not open source/);
  // Coding language is optional, normalized, preserved on older edits, and renders a clickable pixel tag.
  const rustTool=await api.saveTool(alice,{...tool,name:'Rust Tool',language:'rs'});
  assert.equal(rustTool.data.language,'Rust');
  const legacyEdit=await api.saveTool(alice,tool,rustTool.id,rustTool.revision);
  assert.equal(legacyEdit.data.language,'Rust');
  await api.submit(alice,rustTool.id,legacyEdit.revision);await api.review(admin,rustTool.id,legacyEdit.revision,'publish','Reviewed Rust tool');
  const rt=(await api.catalog()).listings.find(x=>x.id===rustTool.id);assert.equal(rt.language,'Rust');
  const rtHtml=card(rt,new Map());
  assert.match(rtHtml,/data-language="rust"/);
  assert.match(rtHtml,/href="\/\?language=rust"/);
  assert.match(rtHtml,/src="\/assets\/languages\/rust\.png"/);
  // Listings that never answered show no tag and stay out of both filter choices.
  const old=await api.saveTool(alice,{...tool,name:'Older tool'});await api.submit(alice,old.id,old.revision);await api.review(admin,old.id,old.revision,'publish','Reviewed');
  const o=(await api.catalog()).listings.find(x=>x.id===old.id);assert.equal('open_source' in o,false);
  assert.doesNotMatch(card(o,new Map()),/open-source|open source/i);
});

test('screenshots and demo GIFs are validated and published with the listing',async()=>{
  const {api,store}=await fixture();
  await assert.rejects(api.saveTool(alice,{...tool,media:[{url:'http://example.org/demo.gif',alt:'Demo'}]}));
  await assert.rejects(api.saveTool(alice,{...tool,media:[{url:'https://example.org/demo.gif',alt:''}]}));
  const media=[{url:'https://example.org/demo.gif',alt:'Demo of the tool'}];
  const d=await api.saveTool(alice,{...tool,media});await api.submit(alice,d.id,d.revision);await api.review(admin,d.id,d.revision,'publish','Reviewed package scope');
  assert.deepEqual((await api.catalog()).listings.find(e=>e.id===d.id).media,media);
  const [mail]=await store.list('mailOutbox');assert.equal(mail.kind,'tool-approved');assert.equal(mail.ownerUid,alice.uid);assert.equal(mail.status,'pending');assert.ok(!JSON.stringify(mail).includes('@'));
});
test('unsafe URLs, HTML strings, optional image provenance and bounded daily creation',async()=>{
  const {api}=await fixture();
  for(const repository of ['javascript:alert(1)','http://example.com','https://user:secret@example.org'])await assert.rejects(api.saveTool(alice,{...tool,repository}));
  await assert.rejects(api.saveTool(alice,{...tool,imageUrl:'https://example.org/logo.png'}));
  for(let i=0;i<10;i++)await api.saveTool(alice,{...tool,name:'Example '+i});
  await assert.rejects(api.saveTool(alice,tool),{status:429});
});

async function oauthFixture(){
  const store=new MemoryStore(),p=oauthProvider(store,origin,async uid=>({uid,disabled:false}));
  const client=await p.clientsStore.registerClient({client_id:'client-one',client_name:'Test agent',token_endpoint_auth_method:'none',redirect_uris:['http://localhost:9876/callback']});
  const verifier='v'.repeat(64),challenge=createHash('sha256').update(verifier).digest('base64url');
  let request;await p.authorize(client,{redirectUri:client.redirect_uris[0],codeChallenge:challenge,scopes:['tools:read','tools:write'],state:'test-state',resource:new URL(origin+'/mcp')},{redirect:(_,url)=>request=new URL(url,origin).searchParams.get('request')});
  return {store,p,client,request,verifier,challenge};
}
test('OAuth code is bound to client, exact redirect, resource, user consent and one exchange',async()=>{
  const {p,client,request,challenge}=await oauthFixture();
  const redirect=new URL(await p.consent(alice,request,true)),code=redirect.searchParams.get('code');
  assert.equal(redirect.searchParams.get('state'),'test-state');assert.equal(redirect.searchParams.get('iss'),origin+'/');
  await assert.rejects(p.consent(alice,request,true),{status:400});
  assert.equal(await p.challengeForAuthorizationCode(client,code),challenge);
  await assert.rejects(p.challengeForAuthorizationCode({...client,client_id:'other'},code));
  await assert.rejects(p.exchangeAuthorizationCode(client,code,undefined,'http://localhost:9876/other'));
  await assert.rejects(p.exchangeAuthorizationCode(client,code,undefined,client.redirect_uris[0],new URL('https://other.example/mcp')));
  const tokens=await p.exchangeAuthorizationCode(client,code,undefined,client.redirect_uris[0]);
  await assert.rejects(p.exchangeAuthorizationCode(client,code,undefined,client.redirect_uris[0]));
  assert.equal((await p.verifyAccessToken(tokens.access_token)).extra.uid,alice.uid);
  await assert.rejects(p.verifyAccessToken('some-firebase-token'));
});
test('refresh tokens rotate, scope expansion fails, reuse revokes the entire grant',async()=>{
  const {p,client,request}=await oauthFixture();const code=new URL(await p.consent(alice,request,true)).searchParams.get('code');
  const t=await p.exchangeAuthorizationCode(client,code,undefined,client.redirect_uris[0]);
  await assert.rejects(p.exchangeRefreshToken(client,t.refresh_token,['profile:write']));
  const next=await p.exchangeRefreshToken(client,t.refresh_token,['tools:read']);assert.notEqual(next.refresh_token,t.refresh_token);
  await assert.rejects(p.exchangeRefreshToken(client,t.refresh_token));
  await assert.rejects(p.verifyAccessToken(next.access_token));
});
test('OAuth grants belong to their user, revoke access and reject unsafe redirects',async()=>{
  const {p,client,request}=await oauthFixture();
  for(const uri of ['http://evil.example/cb','https://example.org/cb#fragment','https://user:pass@example.org/cb'])await assert.rejects(p.clientsStore.registerClient({...client,redirect_uris:[uri]}));
  const code=new URL(await p.consent(alice,request,true)).searchParams.get('code'),t=await p.exchangeAuthorizationCode(client,code,undefined,client.redirect_uris[0]);
  const [grant]=await p.grants(alice);assert.equal((await p.grants(bob)).length,0);
  await assert.rejects(p.revokeGrant(bob,grant.id),{status:404});
  await p.revokeToken(client,{token:t.access_token});await assert.rejects(p.verifyAccessToken(t.access_token));
});

async function httpFixture(t,options={}){
  const users={alice,bob,admin};
  const auth={getUser:async uid=>({...users[uid],emailVerified:users[uid]?.email_verified}),verifySessionCookie:async token=>{if(!users[token])throw Error('bad');return users[token];},verifyIdToken:async()=>({...alice,auth_time:Math.floor(Date.now()/1000)}),createSessionCookie:async()=>'alice'};
  const store=new MemoryStore();
  const f=await createApp({store,auth,admins:admin.email,origin,contributors:async()=>new Map(),fetchPage:async()=>'[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)',...options});
  const server=f.app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(url,{method='GET',body,user='alice',headers={}}={})=>fetch(base+url,{method,redirect:'manual',headers:{Origin:origin,Cookie:'__session='+user,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
  return {...f,store,call,base};
}
test('HTTP: CSRF, unauthorized review, escaped crawlable profiles and pending privacy',async t=>{
  const {call,api}=await httpFixture(t);
  assert.equal((await call('/api/me',{user:'none'})).status,401);
  assert.equal((await call('/api/me/profile',{method:'PUT',body:profile,headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await call('/api/me/profile',{method:'PUT',body:profile})).status,200);
  const p=await call('/people/alice-tools/');assert.equal(p.status,200);const html=await p.text();assert.ok(html.includes('Alice &lt;script&gt; $&amp;'));assert.ok(!html.includes('Alice <script>'));assert.ok(html.includes('ProfilePage'));
  const d=await api.saveTool(alice,tool);await api.submit(alice,d.id,d.revision);
  assert.equal((await call('/api/review',{user:'bob'})).status,403);
  assert.equal((await call('/tools/'+d.id+'/')).status,404);
  assert.ok(!(await(await call('/catalog.json')).text()).includes(d.id));
  assert.ok(!(await(await call('/sitemap.xml')).text()).includes(d.id));
  assert.equal((await call('/api/review/'+d.id,{method:'POST',user:'admin',body:{revision:d.revision,decision:'publish',evidence:'Checked installation and license scope'}})).status,200);
  assert.equal((await call('/tools/'+d.id+'/')).status,200);assert.equal((await call('/tools/'+d.id+'/index.md')).status,200);
  const pub=await(await call('/api/public/tools/'+d.id)).json();assert.ok(!pub.ownerUid&&!pub.email&&!pub.reviewNote);
  const home=await(await call('/')).text();assert.ok(home.includes('/tools/'+d.id+'/'));assert.ok(home.includes('Example tool $1'));
});
test('HTTP: complete OAuth PKCE, MCP tools and persisted provider restart',async t=>{
  const {call,store,base}=await httpFixture(t);
  let r=await call('/mcp',{method:'POST',body:{}});assert.equal(r.status,401);assert.ok(r.headers.get('www-authenticate').includes('/.well-known/oauth-protected-resource/mcp'));
  assert.equal((await call('/.well-known/oauth-protected-resource/mcp')).status,200);
  const md=await(await call('/.well-known/oauth-authorization-server')).json();assert.equal(md.issuer,origin+'/');assert.deepEqual(md.token_endpoint_auth_methods_supported,['none']);
  r=await call('/register',{method:'POST',body:{client_name:'Integration agent',redirect_uris:['http://localhost:7777/cb'],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']}});
  assert.equal(r.status,201);const c=await r.json(),verifier='a'.repeat(64),challenge=createHash('sha256').update(verifier).digest('base64url');
  const params=new URLSearchParams({client_id:c.client_id,redirect_uri:c.redirect_uris[0],response_type:'code',code_challenge:challenge,code_challenge_method:'S256',scope:'tools:read tools:write',resource:origin+'/mcp',state:'keep-state'});
  r=await call('/authorize?'+params);assert.equal(r.status,302);const request=new URL(r.headers.get('location'),base).searchParams.get('request');
  r=await call('/api/account/consent/'+request,{method:'POST',body:{allow:true}});assert.equal(r.status,200);const redir=new URL((await r.json()).redirect),code=redir.searchParams.get('code');
  async function token(codeVerifier){return fetch(base+'/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.client_id,grant_type:'authorization_code',code,code_verifier:codeVerifier,redirect_uri:c.redirect_uris[0],resource:origin+'/mcp'})});}
  assert.equal((await token('b'.repeat(64))).status,400);
  const tokenResponse=await token(verifier);assert.equal(tokenResponse.status,200);const tokens=await tokenResponse.json();
  assert.equal((await token(verifier)).status,400);
  const restarted=oauthProvider(store,origin,async uid=>({uid}));assert.equal((await restarted.verifyAccessToken(tokens.access_token)).extra.uid,'alice');
  r=await call('/mcp',{method:'POST',headers:{Authorization:'Bearer '+tokens.access_token,Accept:'application/json, text/event-stream'},body:{jsonrpc:'2.0',id:1,method:'tools/list',params:{}}});assert.equal(r.status,200);const rpc=await r.json();assert.ok(rpc.result.tools.some(x=>x.name==='submit_tool_for_review'));assert.ok(!rpc.result.tools.some(x=>/approve|publish_tool/.test(x.name)));
});
test('HTTP: bounded request rates apply before account authorization or file access',async t=>{
  const {call}=await httpFixture(t,{httpLimit:3});
  assert.equal((await call('/llms.txt')).status,200);
  assert.equal((await call('/api/me',{user:'none'})).status,401);
  assert.equal((await call('/account/sign-in/')).status,200);
  const limited=await call('/api/me',{user:'none'});assert.equal(limited.status,429);
  assert.ok(limited.headers.get('ratelimit'));
});

test('HTTP: only configured social providers are public and private auth returns stay off search engines',async t=>{
  const {call}=await httpFixture(t,{signInProviders:'google.com,unconfigured.example,github.com'});
  const config=await call('/api/config');assert.equal(config.headers.get('cache-control'),'no-store');
  const data=await config.json();assert.deepEqual(data.signInProviders,['google.com','github.com']);assert.ok(!data.clientSecret);
  const page=await call('/account/sign-in/?next=%2Fauthorize%2Fconsent%2F%3Frequest%3Dexample');
  assert.equal(page.headers.get('cache-control'),'private, no-store');
  assert.equal(page.headers.get('x-robots-tag'),'noindex, nofollow');
  assert.ok((await page.text()).includes('id="social-sign-in"'));
  assert.ok(page.headers.get('content-security-policy').includes('https://www.gstatic.com/firebasejs/13.1.0/'));
});

test('visit counts accept only public tools, increment atomically and contain no visitor identities',async()=>{
  const {api,store}=await fixture();const d=await api.saveTool(alice,tool);
  await assert.rejects(api.recordVisit(d.id),{status:404});
  await api.submit(alice,d.id,d.revision);await api.review(admin,d.id,d.revision,'publish','Reviewed install scope');
  const first=(await api.catalog()).listings[0].publishedAt;
  await Promise.all(Array.from({length:5},()=>api.recordVisit(d.id)));
  assert.equal((await api.visitCounts())[d.id],5);
  assert.deepEqual(await store.get('toolVisits',d.id),{count:5});
  const edit=await api.saveTool(alice,{...tool,summary:'Updated focused tool description.'},d.id,d.revision);
  await api.submit(alice,d.id,edit.revision);await api.review(admin,d.id,edit.revision,'publish','Reviewed updated scope');
  assert.equal((await api.catalog()).listings[0].publishedAt,first);
  await api.withdraw(alice,d.id);await assert.rejects(api.recordVisit(d.id),{status:404});
});

test('home includes visit and recency metadata; visit endpoint rejects cross-origin and private IDs',async()=>{
  const store=new MemoryStore(),catalog={listings:[{id:'paper-unfold-mesh',name:'Tool',review:{reviewed_at:'2026-10-01'}}]};
  const {app,api}=await createApp({store,catalog,auth:{},origin,contributors:async()=>new Map()});
  const server=app.listen(0);await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  try {
    const url=base+'/api/public/tools/paper-unfold-mesh/visit';
    assert.equal((await fetch(url,{method:'POST',headers:{Origin:'https://other.test'}})).status,403);
    assert.equal((await fetch(base+'/api/public/tools/private-tool/visit',{method:'POST',headers:{Origin:origin}})).status,404);
    assert.equal((await fetch(url,{method:'POST',headers:{Origin:origin,'User-Agent':'ExampleBot'}})).status,204);
    assert.equal((await api.visitCounts())['paper-unfold-mesh'],undefined);
    assert.equal((await fetch(url,{method:'POST',headers:{Origin:origin,'User-Agent':'Mozilla/5.0'}})).status,204);
    assert.equal((await api.visitCounts())['paper-unfold-mesh'],1);
    const html=await (await fetch(base+'/')).text();
    assert.match(html, /data-tool-id="paper-unfold-mesh"[^>]*data-visits="1" data-published="2026-10-01"/);
    assert.ok(html.includes('id="sort-order"'));
    assert.ok(html.includes('value="random">Random'));
    assert.ok(!html.includes('ownerUid'));
  } finally {server.closeAllConnections();server.close();}
});

test('HTTP: production config has no emulator route; emulator mode needs a demo- project and proxies only sign-in calls',async t=>{
  const prod=await httpFixture(t);
  const config=await (await prod.call('/api/config')).json();
  assert.equal(config.projectId,'toolindex-org');assert.equal(config.authBase,undefined);
  assert.equal((await prod.call('/__emulator/auth/v1/accounts:signInWithPassword',{method:'POST',body:{}})).status,404);
  await assert.rejects(createApp({store:new MemoryStore(),auth:{},origin,emulator:{auth:'emulators:9099',projectId:'toolindex-org'}}),/demo-/);
  const seen=[];
  const fetchImpl=async(url,init)=>{seen.push({url,body:init.body});return new Response('{"idToken":"x"}',{status:200});};
  const dev=await httpFixture(t,{emulator:{auth:'emulators:9099',projectId:'demo-toolindex'},fetchImpl});
  const devConfig=await (await dev.call('/api/config')).json();
  assert.equal(devConfig.authBase,'/__emulator/auth');assert.equal(devConfig.projectId,'demo-toolindex');
  const r=await dev.call('/__emulator/auth/v1/accounts:signInWithPassword',{method:'POST',body:{email:'ada@toolindex.test'}});
  assert.equal(r.status,200);assert.equal(seen.length,1);
  assert.equal(seen[0].url,'http://emulators:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key');
  assert.equal((await dev.call('/__emulator/auth/v1/..%2Fadmin',{method:'POST',body:{}})).status,400);
  assert.equal((await dev.call('/')).headers.get('content-security-policy'),(await prod.call('/')).headers.get('content-security-policy'));
});

test('HTTP: personal API keys authenticate MCP as Bearer tokens, keep their scopes and stop on revoke',async t=>{
  const {call,store}=await httpFixture(t);
  const mcp=(key,body)=>call('/mcp',{method:'POST',user:'none',headers:{Authorization:'Bearer '+key,Accept:'application/json, text/event-stream'},body});
  assert.equal((await call('/api/me/api-keys',{method:'POST',body:{name:'Health check'},headers:{Origin:'https://evil.example'}})).status,403);
  let r=await call('/api/me/api-keys',{method:'POST',body:{name:'Health check'}});assert.equal(r.status,201);
  const made=await r.json();assert.ok(made.key.startsWith('ti_'));assert.deepEqual(made.scopes,['tools:read']);
  assert.ok(!JSON.stringify(await store.list('apiKeys',{limit:10})).includes(made.key),'only the digest is stored');
  r=await mcp(made.key,{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'health',version:'1'}}});assert.equal(r.status,200);
  r=await mcp(made.key,{jsonrpc:'2.0',id:2,method:'tools/list',params:{}});assert.equal(r.status,200);assert.ok((await r.json()).result.tools.length>0);
  r=await mcp(made.key,{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'save_tool_draft',arguments:tool}});const denied=await r.json();
  assert.ok(denied.result.isError&&denied.result.content[0].text.includes('tools:write'));
  assert.equal((await mcp('ti_'+'x'.repeat(43),{jsonrpc:'2.0',id:4,method:'tools/list',params:{}})).status,401);
  const me=await(await call('/api/me')).json();const listed=me.connections.find(c=>c.id===made.id);assert.equal(listed.kind,'api-key');
  assert.equal((await call('/api/me/connections/'+made.id,{method:'DELETE'})).status,200);
  assert.equal((await mcp(made.key,{jsonrpc:'2.0',id:5,method:'tools/list',params:{}})).status,401);
  assert.equal((await call('/api/me/api-keys',{method:'POST',body:{name:'x',scopes:['admin']}})).status,400);
});

test('HTTP: pending draft/in-review tool pages return friendly in-review 404 HTML for browsers without leaking draft text',async t=>{
  const {call}=await httpFixture(t,{starred:async()=>true});
  assert.equal((await call('/api/me/profile',{method:'PUT',body:{handle:'maker',displayName:'Maker'}})).status,200);
  const created=await(await call('/api/me/tools',{method:'POST',body:{...tool,name:'SecretDraftNameXYZ',summary:'Private unapproved summary string'}})).json();
  const url='/tools/'+created.id+'/';

  // API / JSON clients keep concise 404 JSON error
  const apiRes=await call(url,{user:'none'});
  assert.equal(apiRes.status,404);
  assert.deepEqual(await apiRes.json(),{error:'Tool not found'});

  // Browsers clicking a README badge early get a clean ToolIndex "in review" page without draft leakage
  const browserDraft=await call(url,{user:'none',headers:{Accept:'text/html,application/xhtml+xml'}});
  assert.equal(browserDraft.status,404);
  assert.match(browserDraft.headers.get('content-type')||'',/text\/html/);
  assert.match(browserDraft.headers.get('x-robots-tag')||'',/noindex/);
  const draftHtml=await browserDraft.text();
  assert.ok(draftHtml.includes('This listing is in review'));
  assert.ok(draftHtml.includes('Browse ToolIndex'));
  assert.ok(!draftHtml.includes('SecretDraftNameXYZ'));
  assert.ok(!draftHtml.includes('Private unapproved summary'));

  // Submitted (awaiting review) keeps the same friendly in-review HTML page
  assert.equal((await call('/api/me/tools/'+created.id+'/submit',{method:'POST',body:{revision:created.revision}})).status,200);
  const browserSubmitted=await call(url,{user:'none',headers:{Accept:'text/html'}});
  assert.equal(browserSubmitted.status,404);
  assert.ok((await browserSubmitted.text()).includes('This listing is in review'));

  // Withdrawn or nonexistent tools show "Listing not found" in browser HTML
  assert.equal((await call('/api/me/tools/'+created.id+'/withdraw',{method:'POST'})).status,200);
  const withdrawnHtml=await(await call(url,{user:'none',headers:{Accept:'text/html'}})).text();
  assert.ok(withdrawnHtml.includes('Listing not found'));
  assert.ok(!withdrawnHtml.includes('This listing is in review'));

  const submitHtml=await(await call('/submit/',{user:'none'})).text();
  assert.ok(submitHtml.includes('100% free to submit'));
  assert.ok(submitHtml.includes('OpenRootdev/toolindex'));

  const accHtml=await(await call('/account/',{user:'none'})).text();
  assert.ok(accHtml.includes('id="tool-profile-gate"'));
  assert.ok(accHtml.includes('id="tool-form-status"'));
  assert.ok(accHtml.includes('id="tool-save-btn"'));
});
