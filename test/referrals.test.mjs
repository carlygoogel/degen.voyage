import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {getStore} from '@netlify/blobs';
import {BlobsServer} from '@netlify/blobs/server';
import {handle,draw,weights} from '../netlify/functions/referrals.mjs';

test('all 100 prizes are reachable with strictly decreasing odds',()=>{
  let start=0;
  weights.forEach((w,i)=>{
    if(i) assert.ok(w<weights[i-1]);
    assert.equal(draw(start),i+1);
    start+=w;
    assert.equal(draw(start-1),i+1);
  });
});
test('referral attribution and retry safety',async t=>{
  const server=new BlobsServer({directory:await mkdtemp(tmpdir()+'/degen-')});
  const {port}=await server.start();
  t.after(()=>server.stop());
  const store=getStore({name:'referrals-v1',siteID:'local',token:'test',apiURL:'http://127.0.0.1:'+port,consistency:'strong'});
  const sender=randomUUID(), friend=randomUUID();
  const status=async secret=>(await handle({secret,action:'status'},store)).json();
  const {id:ref}=await status(sender);
  const flip=(sequence,secret=friend,target=ref)=>handle({secret,ref:target,action:'flip',sequence},store);
  assert.equal((await flip(1,sender)).status,400);
  assert.equal((await flip(1)).status,200);
  const first=(await status(sender)).total;
  assert.ok(first>=1 && first<=100);
  await flip(1);
  assert.equal((await status(sender)).total,first);
  assert.equal((await flip(2,friend,(await status(randomUUID())).id)).status,409);
  await flip(2);
  assert.ok((await status(sender)).total>first);
});
