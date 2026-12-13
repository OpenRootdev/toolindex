// Shared fixture for the CLI tests: the real app in memory, a private config file and a fake browser.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryStore } from '../store.js';
import { createApp } from '../server.js';
import { fileURLToPath } from 'node:url';
import { run } from '../../cli/lib/commands.js';

// Test folders live next to the tests, not in the system temp folder: on some Windows machines that folder
// carries explicit entries for other accounts that cannot be removed, and the CLI rightly refuses such a place.
const scratch = path.join(path.dirname(fileURLToPath(import.meta.url)), '.tmp');

export const origin='https://toolindex.org';
const alice={uid:'alice',email:'alice@example.test',email_verified:true};
const bob={uid:'bob',email:'bob@example.test',email_verified:true};
export const listing={name:'CLI example tool',summary:'A focused example tool for agents.',type:'CLI',category:'Coding',repository:'https://example.org/repo',version:'1.0.0',license:'MIT',openSource:true,installation:'npm install -g cli-example-tool',manualSetup:'None',pricing:'Free'};

export async function fixture(t){
  const users={alice,bob};
  const auth={getUser:async uid=>({...users[uid],emailVerified:users[uid]?.email_verified}),verifySessionCookie:async token=>{if(!users[token])throw Error('bad');return users[token];}};
  const store=new MemoryStore();
  const {app,api}=await createApp({store,auth,origin,contributors:async()=>new Map(),media:null,fetchPage:async()=>'[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)'});
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>{server.closeAllConnections?.();server.close(r);}));
  const base='http://127.0.0.1:'+server.address().port;
  fs.mkdirSync(scratch,{recursive:true});const dir=fs.mkdtempSync(path.join(scratch,'cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const env={TOOLINDEX_CONFIG:path.join(dir,'cli','config.json'),TOOLINDEX_URL:base};
  // Plays the person in the browser: signed in as `user`, they allow (or deny) access on the consent page.
  const browserAs=(user,allow=true)=>async url=>{
    const u=new URL(url);assert.equal(u.origin,base);assert.equal(u.pathname,'/authorize/consent/');
    const r=await fetch(base+'/api/account/consent/'+u.searchParams.get('request'),{method:'POST',headers:{Origin:origin,Cookie:'__session='+user,'Content-Type':'application/json'},body:JSON.stringify({allow})});
    assert.equal(r.status,200);const redirect=new URL((await r.json()).redirect);
    assert.equal(redirect.hostname,'127.0.0.1');
    await fetch(redirect);
  };
  const cli=async(args,io={})=>{let stdout='',stderr='';const code=await run(args,{env,isTTY:false,browser:browserAs('alice'),stdout:{write:s=>stdout+=s},stderr:{write:s=>stderr+=s},...io});return {code,stdout,stderr,json:()=>JSON.parse(stdout)};};
  return {store,api,base,env,dir,cli,browserAs};
}

