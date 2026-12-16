import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {getStore} from '@netlify/blobs';
import {BlobsServer} from '@netlify/blobs/server';
import {handle,draw} from '../netlify/functions/referrals.mjs';

test('95 of 100 rolls pay one coin and the other five enter the bonus draw',()=>{
  for(let roll=0;roll<100;roll++){
    const values=[roll,2,0];
    assert.equal(draw((min,max)=>{
      if(values.length===3) assert.deepEqual([min,max],[100,undefined]);
      return values.shift();
    }),roll<95?1:2);
  }
});

test('each uniform bonus candidate i is accepted on exactly two of i rolls',()=>{
  for(let i=2;i<=100;i++){
    for(let roll=0;roll<i;roll++){
      // After a rejection the next candidate is a guaranteed two.
      const steps=[[[100],95],[[2,101],i],[[i],roll],[[2,101],2],[[2],0]];
      const result=draw((...args)=>{
        const [expected,value]=steps.shift();
        assert.deepEqual(args,expected);
        return value;
      });
      assert.equal(result,roll<2?i:2);
      assert.equal(steps.length,roll<2?2:0);
    }
  }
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
