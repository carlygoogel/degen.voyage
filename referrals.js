// Keep the private browser key out of the public invitation URL.
(()=>{
  const button=$('invite'), dialog=$('sharePanel'), field=$('inviteURL'), note=$('shareNote');
  const title='Heads or tails?';
  const text='Predict a coin flip on DEGEN.';
  const key='degen_invites_v1';
  const read=()=>JSON.parse(localStorage.getItem(key)||'null');
  const save=state=>localStorage.setItem(key,JSON.stringify(state));
  const api=async body=>{
    const response=await fetch('/.netlify/functions/referrals',{
      method:'POST',keepalive:true,signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    if(!response.ok) throw new Error('Rewards unavailable');
    return response.json();
  };
  const locked=fn=>navigator.locks ? navigator.locks.request(key,fn) : fn();
  let running=false;
  async function sync(register=false){
    if(running && !register) return;
    running=true;
    try{
      await locked(async()=>{
        const state=read();
        if(!state) throw new Error('Storage unavailable');
        if(state.id || register){
          const {id,total}=await api({action:'status',secret:state.secret});
          if(!/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(total)) throw new Error();
          state.id=id;
          if(state.ref===id) state.ref=null;
          const earned=total-state.paid;
          if(earned>0 && !flipping){
            state.paid=total;
            save(state);
            setBalance(loadBal()+earned);
            toast.textContent='Friend flips +'+earned+' coins';
            toast.classList.add('go');
            setTimeout(()=>toast.classList.remove('go'),3000);
          }
          save(state);
          field.value='https://degen.voyage/?ref='+id;
        }
        while(state.ref && state.sent<state.flips){
          const result=await api({action:'flip',secret:state.secret,ref:state.ref,sequence:state.sent+1});
          if(!result.accepted) break;
          state.sent++;
          save(state);
        }
      });
    }finally{running=false;}
  }
  const refresh=()=>sync().catch(()=>{});
  try{
    const state=read() || {secret:crypto.randomUUID(),paid:0,flips:0,sent:0};
    const ref=new URLSearchParams(location.search).get('ref');
    if(!state.ref && ref!==state.id && /^[a-f0-9]{32}$/.test(ref)) state.ref=ref;
    save(state);
    refresh();
    addEventListener('online',refresh);
    addEventListener('focus',refresh);
    addEventListener('storage',event=>{
      if(event.key==='degen_bal' && !flipping && balance!==loadBal()) setBalance(loadBal());
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh();});
    setInterval(()=>{if(!document.hidden) refresh();},5000);
    addEventListener('degen:flip',()=>{
      locked(()=>{
        const current=read();
        if(!current?.ref) return;
        current.flips++;
        save(current);
      }).then(refresh).catch(()=>{});
    });
  }catch{ /* The invite panel will offer a retry. */ }

  $('closeShare').onclick=()=>dialog.close();
  button.onclick=openInvite;
  $('earnShare').onclick=()=>{
    // Keep Work underneath so every dismissal restores its focus and state.
    history.pushState({...history.state,workInvite:true},'');
    openInvite();
  };
  addEventListener('popstate',()=>{
    if(dialog.open && $('earnPanel').open) dialog.close();
  });
  dialog.addEventListener('close',()=>{
    if($('earnPanel').open && history.state?.workInvite) history.back();
  });
  async function openInvite(){
    note.hidden=false;
    $('shareReward').hidden=true;
    if(!dialog.open) dialog.showModal();
    note.textContent='Preparing your link…';
    field.value='';
    clearTimeout(resetCopy);
    copy.textContent='Copy';
    send.disabled=copy.disabled=true;
    send.parentElement.style.display='none';
    try{
      await sync(true);
      note.textContent='Share your personal link with friends.';
    }catch{
      if(!field.value){
        note.textContent='Couldn’t create your invite link. Try again.';
        copy.textContent='Retry';
        copy.disabled=false;
        return;
      }else note.textContent='Your personal link is ready.';
    }
    $('shareReward').hidden=!field.value.includes('?ref=');
    send.parentElement.style.display=navigator.share?'':'none';
    send.disabled=copy.disabled=false;
  };
  field.onclick=()=>field.select();
  const send=$('sendInvite'), copy=$('copyInvite');
  let resetCopy;
  copy.onclick=async()=>{
    if(!field.value) return openInvite();
    try{
      await navigator.clipboard.writeText(field.value);
      clearTimeout(resetCopy);
      copy.textContent='Copied!';
      resetCopy=setTimeout(()=>copy.textContent='Copy',1800);
    }catch{
      field.focus();
      field.select();
      note.hidden=false;
      note.textContent='Copy the selected link manually.';
    }
  };
  send.onclick=async()=>{
    try{await navigator.share({title,text,url:field.value});}
    catch(error){if(error.name!=='AbortError') copy.click();}
  };
})();
