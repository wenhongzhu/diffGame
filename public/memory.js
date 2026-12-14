const renderMemory = (() => {
  const faces={
    animals:Array.from('🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🐤🦆🦉🐝🐛🦋🐌🐞🐢🐙🦀🐬🐳🦒'),
    fruit:Array.from('🍎🍐🍊🍋🍌🍉🍇🍓🫐🍈🍒🍑🥭🍍🥥🥝🍅🥑🍆🥒🌶🥕🌽🥦🫑🥬🍄🥔🧄🧅🥜🌰'),
    food:Array.from('🍔🍟🍕🌭🥪🌮🌯🥙🍳🥞🧇🍞🥐🥨🧀🍗🍜🍣🍙🍤🥟🍦🍩🍪🎂🍫🍬🍭🍿🍯🥗🥓'),
    faces:Array.from('😀😂😍😎😴😡😭😱🤔😇🥳🤩😈🤡🤖👻💀👽🤠🥶🥵🤢🤯🤑😷🤓🤫😜🥺😵🥸😬'),
    flags:'🇺🇸 🇨🇦 🇬🇧 🇫🇷 🇯🇵 🇧🇷 🇨🇳 🇮🇳 🇦🇺 🇩🇪 🇲🇽 🇮🇹 🇰🇷 🇸🇪 🇿🇦 🇪🇸 🇳🇿 🇦🇷 🇵🇹 🇬🇷 🇨🇭 🇩🇰 🇹🇷 🇪🇬 🇰🇪 🇵🇭 🇸🇬 🇹🇭 🇫🇮 🇯🇲 🇵🇪 🇻🇳'.split(' ')
  };
  const grid=$('#memoryGrid'), cover=$('#memoryCover'), target=$('#memoryTarget');
  const tools=[...document.querySelectorAll('#memory [data-power]')];
  const captions={blind:'blinded',freeze:'froze',shuffle:'shuffled four cards for',peek:'used Peek',double:'activated Double Score'};
  let round, board, cards=[], offset=0, busy=false, queued=null, lastPaint, hint='', hintUntil=0;
  const now=()=>Date.now()+offset;
  const remaining=end=>Math.max(0,Math.ceil((end-now())/1000));
  const own=kind=>kind==='peek' || kind==='double';

  function buildGrid(r) {
    grid.style.setProperty('--cols',r.size);
    cards=Array.from({length:r.size*r.size},(_,i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.dataset.at=i;
      return b;
    });
    grid.replaceChildren(...cards);
    lastPaint=null;
  }
  function tick() {
    const r=state.room;
    if (r?.gameId!=='memory' || r.status!=='playing' || round!==r.roundId) return;
    const m=r.memory, time=remaining(r.roundEndsAt);
    const peek=remaining(m.peek), double=remaining(m.double), blind=remaining(m.blind), freeze=remaining(m.freeze);
    const locked=blind || freeze || !time;
    const closing=remaining(m.closeAt);
    const clock=Math.floor(time/60)+':'+String(time%60).padStart(2,'0');
    if ($('#memoryClock').textContent!==clock) $('#memoryClock').textContent=clock;
    grid.inert=!!(locked || closing);
    grid.classList.toggle('covered',!!blind);
    cover.classList.toggle('hidden',!locked);
    cover.classList.toggle('frozen',!blind && !!freeze);
    const notice=!time?'Time’s up!':blind?'🙈 Blinded · '+blind+'s':freeze?'❄ Frozen · '+freeze+'s':'';
    if (cover.textContent!==notice) cover.textContent=notice;
    const key=[m.revision,!!peek,!!closing,!!blind].join('/');
    if (key!==lastPaint) {
      lastPaint=key;
      cards.forEach((b,i)=>{
        const cleared=m.cards[i]===-1;
        const open=m.open.includes(i) && (!m.closeAt || closing);
        const shown=!blind && !cleared && (peek || open) && m.cards[i]!==null;
        const value=cleared?'✓':shown?faces[r.theme][m.cards[i]]:'✦';
        b.className=cleared?'paired':shown?'up':'';
        b.textContent=value;
        b.disabled=!!(cleared || open);
        b.setAttribute('aria-label','Card '+(i+1)+', '+(cleared?'matched':shown?value:'face down'));
        b.setAttribute('aria-pressed',String(!!open));
      });
    }
    const notes=[];
    if(peek) notes.push('Peek · '+peek+'s');
    if(double) notes.push('2× score · '+double+'s');
    if(now()<hintUntil) notes.push(hint);
    if(!notes.length) notes.push(closing?'Not a pair. Try again!':m.open.length===1?'Find its match.':'Flip two cards to find a pair · 100 pts');
    const line=notes.join('  ·  ');
    if ($('#memoryHint').textContent!==line) $('#memoryHint').textContent=line;
    for(const button of tools) {
      const kind=button.dataset.power, used=m.used.includes(kind);
      button.disabled=used || busy || !time || (own(kind)?!!locked:!target.value);
      button.classList.toggle('spent',used);
    }
  }
  function render(r) {
    offset=r.serverAt-Date.now();
    const m=r.memory, me=r.players.find(p=>p.id===state.playerId);
    if (round!==r.roundId) {
      round=r.roundId; busy=false; queued=null; hintUntil=0; board=-1;
      buildGrid(r);
    }
    if (board!==m.index) {
      board=m.index;
      if(board>0) {hint='Board cleared! Fresh deal.'; hintUntil=now()+1600;}
    }
    $('#memoryRound').textContent='Round '+r.roundNumber+' / '+r.totalRounds+' · '+r.theme;
    $('#memoryDeck').textContent='Board '+(m.index+1);
    $('#memoryPoints').textContent=me.score+' pts';
    $('#memoryPairs').textContent=m.pairs+' '+(m.pairs===1?'pair':'pairs');
    $('#memoryRanks').innerHTML=r.players.map(p=>`<div class="relay-rank"><span>${escapeHtml(p.name)}${p===me?' (you)':p.online?'':' · offline'}</span><b>${p.score}</b></div>`).join('');
    const rivals=r.players.filter(p=>p!==me && p.online).sort((a,b)=>a.id.localeCompare(b.id));
    const ids=rivals.map(p=>p.id).join(',');
    if (target.dataset.ids!==ids) {
      const previous=target.value;
      target.replaceChildren(...rivals.map(p=>new Option(p.name,p.id)));
      if (rivals.some(p=>p.id===previous)) target.value=previous;
      target.dataset.ids=ids;
    }
    $('#memoryRivals').hidden=!rivals.length;
    const feed=r.memoryEvents.map(e=>e.actor+' '+captions[e.kind]+(own(e.kind)?'':' '+e.target)+'.').join('\n') || 'No powers used yet.';
    if ($('#memoryFeed').textContent!==feed) $('#memoryFeed').textContent=feed;
    tick();
  }
  async function send(action,body) {
    const r=state.room;
    if (r?.status!=='playing' || r.gameId!=='memory' || busy) return;
    busy=true; tick();
    try {
      const result=await request('/api/rooms/'+r.id+'/'+action,{method:'POST',body:JSON.stringify({
        playerToken:state.playerToken,roundId:r.roundId,...body
      })});
      if (round===r.roundId && result.points) {
        hint='+'+result.points+' pts'+(r.memory.index!==board?' · New board!':'');
        hintUntil=now()+1000;
      }
    } catch(e) { if(round===r.roundId) {queued=null; toast(e.message);} }
    finally {
      if(round===r.roundId) {
        busy=false; tick();
        const next=queued;
        queued=null;
        if(next!==null && !grid.inert && state.room.memory?.open.length===1) flip(next);
      }
    }
  }
  function flip(at) {
    if(grid.inert || cards[at].disabled) return;
    if(busy) {queued=at;return;}
    send('flip',{at,revision:state.room.memory.revision});
  }
  grid.addEventListener('click',e=>{
    const b=e.target.closest('[data-at]');
    if(b) flip(Number(b.dataset.at));
  });
  for(const b of tools) b.addEventListener('click',()=>send('power',{kind:b.dataset.power,targetId:target.value}));
  setInterval(tick,100);
  return render;
})();
