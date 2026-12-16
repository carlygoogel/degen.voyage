import { createHash, randomInt } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const weights = Array.from({length:100}, (_, i) => Math.round(1_000_000 * .94 ** i));
const sum = weights.reduce((a,b)=>a+b,0);
export function draw(ticket=randomInt(sum)){
  for (const [index, weight] of weights.entries()){
    if(ticket < weight) return index+1;
    ticket -= weight;
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const reply = (data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function handle(body, store){
  const {secret, action, ref, sequence} = body || {};
  if(typeof secret!=='string' || !uuid.test(secret)) return reply({},400);
  const id=createHash('sha256').update(secret).digest('hex').slice(0,32);
  if(action==='status'){
    const key='wallet/'+id;
    let wallet=await store.get(key,{type:'json'});
    if(!wallet){
      await store.setJSON(key,{total:0,last:{}},{onlyIfNew:true});
      wallet=await store.get(key,{type:'json'});
    }
    return reply({id,total:wallet.total});
  }
  if(action!=='flip' || typeof ref!=='string' || !/^[a-f0-9]{32}$/.test(ref) ||
     ref===id || !Number.isSafeInteger(sequence) || sequence<1) return reply({},400);

  // Each browser gets one inviter. A retry of the same flip cannot pay twice.
  const key='wallet/'+ref;
  const owner=await store.get('invited/'+id);
  if(owner && owner!==ref) return reply({},409);
  const bonus=draw();
  for(let attempt=0;attempt<6;attempt++){
    const wallet=await store.getWithMetadata(key,{type:'json'});
    if(!wallet) return reply({},404);
    if(!owner && !attempt){
      const result=await store.set('invited/'+id,ref,{onlyIfNew:true});
      if(!result.modified && await store.get('invited/'+id)!==ref) return reply({},409);
    }
    const {data,etag}=wallet;
    const last=data.last[id] || 0;
    if(sequence<=last) return reply({accepted:true});
    if(sequence!==last+1) return reply({},422);
    data.last[id]=sequence;
    data.total+=bonus;
    const result=await store.setJSON(key,data,{onlyIfMatch:etag});
    if(result.modified) return reply({accepted:true});
  }
  return reply({},503);
}

export default async function handler(request){
  if(request.method!=='POST' || request.headers.get('content-type')!=='application/json') return reply({},400);
  const body=await request.json().catch(()=>null);
  return handle(body,getStore({name:'referrals-v1',consistency:'strong'}));
}
