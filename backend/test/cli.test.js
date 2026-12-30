// End-to-end test of the ToolIndex CLI (../cli) against the real app: browser sign-in through the
// loopback redirect, every command over the MCP endpoint, token refresh, and sign-out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '../../cli/lib/client.js';
import { fixture, origin, listing } from './cli-fixture.js';

test('CLI: sign in through the browser, manage a listing end to end, never approve it',async t=>{
  const {store,env,dir,cli}=await fixture(t);
  let r=await cli(['whoami']);assert.equal(r.code,3);assert.match(r.stderr,/toolindex login/);
  r=await cli(['login','--json']);assert.equal(r.code,0,r.stderr+r.stdout);
  assert.equal(r.json().signedIn,true);assert.ok(!/access_token|refresh/i.test(r.stdout+r.stderr));
  const saved=JSON.parse(fs.readFileSync(env.TOOLINDEX_CONFIG,'utf8')).servers[env.TOOLINDEX_URL];
  assert.ok(saved.accessToken&&saved.refreshToken&&saved.clientId);assert.equal(saved.resource,origin+'/mcp');
  if(process.platform!=='win32')assert.equal(fs.statSync(env.TOOLINDEX_CONFIG).mode&0o777,0o600);
  // A second login reuses the registered client instead of registering again.
  r=await cli(['login']);assert.equal(r.code,0,r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(env.TOOLINDEX_CONFIG,'utf8')).servers[env.TOOLINDEX_URL].clientId,saved.clientId);
  assert.equal((await store.list('oauthClients',{limit:10})).length,1);

  r=await cli(['whoami']);assert.equal(r.code,0,r.stderr+r.stdout);assert.match(r.stdout,/no creator profile yet/);
  r=await cli(['new','--file',path.join(dir,'missing.json')]);assert.equal(r.code,2);
  r=await cli(['profile','set','--handle','alice-cli','--name','Alice','--bio','Builds tools','--json']);assert.equal(r.code,0,r.stderr);assert.equal(r.json().handle,'alice-cli');
  r=await cli(['profile','set','--private']);assert.equal(r.code,0,r.stderr);
  r=await cli(['profile','--json']);assert.equal(r.json().discoverable,false);assert.equal(r.json().bio,'Builds tools');

  // Listing JSON from a file, with one flag overriding it; the type is matched case-insensitively.
  const file=path.join(dir,'listing.json');fs.writeFileSync(file,JSON.stringify({...listing,type:'cli'}));
  r=await cli(['new','--file',file,'--version','1.0.1','--json']);assert.equal(r.code,0,r.stderr+r.stdout);
  const draft=r.json();assert.equal(draft.status,'draft');assert.equal(draft.data.version,'1.0.1');assert.equal(draft.data.type,'CLI');
  // Bad input is refused with a readable message: locally, and by the server's own checks.
  fs.writeFileSync(path.join(dir,'pr.json'),JSON.stringify({schema_version:1,id:'x'}));
  r=await cli(['new','--file',path.join(dir,'pr.json')]);assert.equal(r.code,2);assert.match(r.stderr,/toolindex template/);
  // The open-source answer is required for a new listing, and a flag overrides the file.
  const {openSource,...unstated}=listing;fs.writeFileSync(path.join(dir,'unstated.json'),JSON.stringify(unstated));
  r=await cli(['new','--file',path.join(dir,'unstated.json')]);assert.equal(r.code,2);assert.match(r.stderr,/--open-source or --closed-source/);
  r=await cli(['new','--file',file,'--open-source','--closed-source']);assert.equal(r.code,2);
  r=await cli(['new','--file',file,'--type','Spaceship']);assert.equal(r.code,2);assert.match(r.stderr,/Unknown type/);
  r=await cli(['new','--file',file,'--repository','http://insecure.example/']);assert.equal(r.code,2);assert.match(r.stderr,/^toolindex: Invalid fields: .*HTTPS.* repository/);
  r=await cli(['new','--file',file,'--repository','http://insecure.example/','--json']);assert.notEqual(r.code,0);assert.ok(r.json().error);

  r=await cli(['edit',draft.id,'--summary','A sharper summary for agents.','--language','Rust','--json']);assert.equal(r.code,0,r.stderr);
  const edited=r.json();assert.equal(edited.revision,2);assert.equal(edited.data.summary,'A sharper summary for agents.');assert.equal(edited.data.language,'Rust');assert.equal(edited.data.version,'1.0.1');
  r=await cli(['edit',draft.id]);assert.equal(r.code,2);
  r=await cli(['submit',draft.id,'--json']);assert.equal(r.code,0,r.stderr);assert.equal(r.json().status,'submitted');
  r=await cli(['status',draft.id]);assert.match(r.stdout,/waiting for review/);
  r=await cli(['list','--json']);assert.equal(r.json().length,1);
  // Submitting never publishes: the listing stays private until a human reviewer approves it.
  assert.equal(await store.get('publicTools',draft.id),undefined);
  assert.equal((await store.get('submissions',draft.id)).status,'submitted');

  r=await cli(['withdraw',draft.id]);assert.equal(r.code,2);assert.match(r.stderr,/--yes/);
  r=await cli(['withdraw',draft.id,'--yes','--json']);assert.equal(r.code,0,r.stderr);assert.equal(r.json().status,'withdrawn');
  r=await cli(['status','nope-123']);assert.equal(r.code,4);

  r=await cli(['logout','--json']);assert.equal(r.code,0,r.stderr+r.stdout);assert.equal(r.json().serverConfirmed,true);
  assert.ok(!JSON.parse(fs.readFileSync(env.TOOLINDEX_CONFIG,'utf8')).servers[env.TOOLINDEX_URL].refreshToken);
  assert.equal((await store.list('oauthGrants',{limit:10})).filter(g=>!g.revoked).length,0);
  r=await cli(['list']);assert.equal(r.code,3);
});

test('CLI: an expired access token is refreshed once, even by commands running at the same time',async t=>{
  const {store,env,cli}=await fixture(t);
  assert.equal((await cli(['login'])).code,0);
  const config=JSON.parse(fs.readFileSync(env.TOOLINDEX_CONFIG,'utf8'));config.servers[env.TOOLINDEX_URL].expiresAt=Date.now()-1000;
  fs.writeFileSync(env.TOOLINDEX_CONFIG,JSON.stringify(config));
  const results=await Promise.all([1,2,3,4].map(()=>cli(['list','--json'])));
  for(const r of results)assert.equal(r.code,0,r.stdout+r.stderr);
  // A reused refresh token would have revoked the grant; it is still live.
  assert.equal((await store.list('oauthGrants',{limit:10})).filter(g=>!g.revoked).length,1);
  assert.equal((await cli(['whoami'])).code,0);
});

test('CLI: denied consent, a revoked connection and a mismatched callback all fail safely',async t=>{
  const {base,env,cli,browserAs}=await fixture(t);
  let r=await cli(['login'],{browser:browserAs('alice',false)});assert.equal(r.code,1);assert.match(r.stderr,/cancelled/);
  // A callback with the wrong state is ignored; the real one still completes the sign-in.
  r=await cli(['login'],{browser:async url=>{
    const consent=new URL(url),res=await fetch(base+'/api/account/consent/'+consent.searchParams.get('request'),{method:'POST',headers:{Origin:origin,Cookie:'__session=alice','Content-Type':'application/json'},body:JSON.stringify({allow:true})});
    const redirect=new URL((await res.json()).redirect),forged=new URL(redirect);forged.searchParams.set('state','forged');forged.searchParams.set('code','forged');
    assert.match(await(await fetch(forged)).text(),/does not match/);await fetch(redirect);
  }});
  assert.equal(r.code,0,r.stderr);
  // The person revokes the connection from their account: the CLI asks them to sign in again.
  const grants=await(await fetch(base+'/api/me',{headers:{Cookie:'__session=alice'}})).json();
  const id=grants.connections.find(c=>c.clientName==='ToolIndex CLI').id;
  assert.equal((await fetch(base+'/api/me/connections/'+id,{method:'DELETE',headers:{Origin:origin,Cookie:'__session=alice'}})).status,200);
  r=await cli(['list']);assert.equal(r.code,3);assert.match(r.stderr,/toolindex login/);
  // Tokens are kept per server, so --server never sends one to another host.
  const other=createClient({server:'https://other.example',env:{TOOLINDEX_CONFIG:env.TOOLINDEX_CONFIG}});
  await assert.rejects(other.call('list_my_submissions'),{code:3});
});

test('CLI: help, version, unknown commands and the template',async t=>{
  const {cli}=await fixture(t);
  let r=await cli(['--help']);assert.equal(r.code,0,r.stderr+r.stdout);assert.match(r.stdout,/Sign in through your browser/);
  r=await cli(['-V']);assert.match(r.stdout,/^\d+\.\d+\.\d+/);r=await cli(['--version']);assert.equal(r.code,0);assert.match(r.stdout,/^\d+\.\d+\.\d+/);
  r=await cli(['frobnicate']);assert.equal(r.code,2);
  r=await cli(['new','--bogus']);assert.equal(r.code,2);
  r=await cli(['template']);const tpl=JSON.parse(r.stdout);assert.ok(tpl.name&&tpl.installation);
  r=await cli(['login','--server','http://evil.example']);assert.equal(r.code,2);
});

test('docs: the developer guide, Markdown guide, submit page and llms.txt describe the CLI',async t=>{
  const {base}=await fixture(t);
  const text=async p=>(await fetch(base+p)).text();
  assert.match(await text('/developers/'),/<h2 id="cli">Submit with the CLI<\/h2>[\s\S]*npx toolindex login/);
  const md=await text('/developers/index.md');assert.match(md,/## Submit with the CLI/);assert.ok(md.includes('%APPDATA%'+String.fromCharCode(92)+'toolindex'+String.fromCharCode(92)+'config.json'));
  assert.match(await text('/submit/'),/href="\/developers\/#cli"/);
  assert.match(await text('/llms.txt'),/npx toolindex/);
});
