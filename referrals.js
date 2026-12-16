// Keep the private browser key out of the public invitation URL.
(()=>{
  const button=$('invite'), dialog=$('sharePanel'), field=$('inviteURL');
  const home='https://degen.voyage/';
  field.value=home;
  const title='Heads or tails?';
  const text='Predict a coin flip on DEGEN.';
  const key='degen_invites_v1';
  const read=()=>JSON.parse(localStorage.getItem(key)||'null');
  const save=state=>localStorage.setItem(key,JSON.stringify(state));
  const api=async body=>{
    const response=await fetch('/.netlify/functions/referrals',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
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
          field.value=home+'?ref='+id;
          $('shareReward').hidden=false;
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
    if(/^[a-f0-9]{32}$/.test(state.id)) field.value=home+'?ref='+state.id;
    // Prepare the URL before a click so Web Share retains user activation.
    sync(true).catch(()=>{});
    addEventListener('online',refresh);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) refresh();});
    setInterval(()=>{if(!document.hidden) refresh();},20000);
    addEventListener('degen:flip',()=>{
      locked(()=>{
        const current=read();
        if(!current?.ref) return;
        current.flips++;
        save(current);
      }).then(refresh).catch(()=>{});
    });
  }catch{ /* Sharing a plain game link still works without persistent storage. */ }

  const send=$('sendInvite');
  function position(){
    if(!dialog.open) return;
    const r=button.getBoundingClientRect();
    dialog.style.top=(r.bottom+10)+'px';
    dialog.style.right=Math.max(12,innerWidth-r.right)+'px';
  }
  addEventListener('resize',position);
  $('closeShare').onclick=()=>dialog.close();
  dialog.onclose=()=>button.setAttribute('aria-expanded','false');
  document.addEventListener('pointerdown',e=>{
    if(dialog.open && !dialog.contains(e.target) && !button.contains(e.target)) dialog.close();
  });
  document.addEventListener('keydown',e=>{
    if(dialog.open && e.key==='Escape'){
      dialog.close();
      button.focus();
    }
  });
  button.onclick=openInvite;
  $('earnShare').onclick=()=>{
    $('earnPanel').close();
    openInvite();
  };
  async function openInvite(){
    if(dialog.open){ dialog.close(); return; }
    if(field.value===home) sync(true).catch(()=>{});
    if(navigator.share){
      try{await navigator.share({title,text,url:field.value});return;}
      catch(error){if(error.name==='AbortError') return;}
    }
    $('shareReward').hidden=field.value===home;
    send.textContent='Copy link';
    dialog.show();
    position();
    button.setAttribute('aria-expanded','true');
  }
  field.onclick=()=>field.select();
  send.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(field.value);
      send.textContent='Copied!';
      setTimeout(()=>send.textContent='Copy link',1800);
    }catch{field.select();send.textContent='Select and copy above';}
  };
})();
