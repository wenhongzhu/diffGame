const sweetSets = {
  candy:[['🍬','Wrapped candy'],['🍭','Lollipop'],['🍫','Chocolate'],['🍩','Donut'],['🍪','Cookie'],['🧁','Cupcake']],
  fruit:[['🍒','Cherries'],['🍋','Lemon'],['🍇','Grapes'],['🍉','Watermelon'],['🍊','Orange'],['🍓','Strawberry']]
};
let sweetRoundId, sweetSelected=null, sweetWild=null, sweetBusy=false;
let sweetBlindPending=null;
const sweetButtons=Array.from({length:64},(_,i)=>{
  const b=document.createElement('button'); b.type='button'; b.dataset.at=i;
  $('#sweetGrid').appendChild(b); return b;
});
function sweetClock(room) {
  const s=Math.max(0,Math.ceil((room.roundEndsAt-Date.now())/1000));
  $('#sweetClock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  const end=Math.max(0,...room.activeBlinds.filter(b=>b.targetId===state.playerId).map(b=>b.endsAt));
  const remaining=Math.ceil((end-Date.now())/1000);
  const grid=$('#sweetGrid');
  if (remaining>0) {
    if (!grid.inert) sweetDeselect();
    const seconds=$('#sweetBlindTime');
    if (seconds.textContent!==String(remaining)) seconds.textContent=remaining;
    const effect=room.activeBlinds.find(b=>b.targetId===state.playerId && b.endsAt===end);
    const actor=room.players.find(p=>p.id===effect.actorId);
    const message=actor ? actor.name+' blinded you.' : 'Your board will return shortly.';
    if ($('#sweetBlindBy').textContent!==message) $('#sweetBlindBy').textContent=message;
  }
  grid.inert=remaining>0;
  $('#sweetBlind').classList.toggle('hidden',remaining<=0);
}
function sweetStandings(r) {
  const me=r.players.find(p=>p.id===state.playerId);
  const ranks=r.players.map(p=>{
    const self=p.id===me.id;
    const enabled=p.online && me.blindReady && sweetBlindPending!==r.roundId;
    const action=self?'':`<button type="button" class="blind-button" data-player="${p.id}" ${enabled?'':'disabled'}>Blind 5s</button>`;
    return `<div class="relay-rank"><span>${escapeHtml(p.name)}${self?' (you)':p.online?'':' · offline'}</span><b>${p.score}</b>${action}</div>`;
  }).join('');
  const list=$('#sweetRanks');
  if (list.renderedRanks!==ranks) { list.innerHTML=ranks; list.renderedRanks=ranks; }
  const feed=$('#sweetBlinds');
  const latest=r.blindEvents[0]?.id || 'empty';
  if (feed.dataset.latest!==latest) {
    feed.dataset.latest=latest;
    feed.innerHTML=r.blindEvents.map(e=>`<p class="event"><b>${escapeHtml(e.actorName)}</b> blinded <strong>${escapeHtml(e.targetName)}</strong>.</p>`).join('') || '<p>No blinds yet.</p>';
    feed.scrollTop=0;
  }
}
$('#sweetRanks').addEventListener('click',async e=>{
  const button=e.target.closest('button[data-player]'), r=state.room;
  if (!button || button.disabled || r.status!=='playing' || r.roundEndsAt<=Date.now()) return;
  sweetBlindPending=r.roundId;
  sweetStandings(r);
  try {
    await request('/api/rooms/'+r.id+'/blind',{method:'POST',body:JSON.stringify({
      playerToken:state.playerToken,roundId:r.roundId,targetId:button.dataset.player
    })});
  } catch(error) {
    if (state.room.roundId!==r.roundId) return;
    sweetBlindPending=null;
    sweetStandings(state.room);
    toast(error.message);
  }
});
function drawSweetCells(cells, theme, cleared=[]) {
  const tiles=[...sweetSets[theme],['💣','Bomb'],['?','Wildcard']];
  cells.forEach((v,i)=>{
    const b=sweetButtons[i], [icon,label]=tiles[v];
    b.textContent=icon; b.dataset.tile=v;
    b.setAttribute('aria-label',label+', row '+(1+(i>>3))+', column '+(1+i%8));
    b.setAttribute('aria-pressed',String(i===sweetSelected || i===sweetWild));
    b.classList.toggle('popping',cleared.includes(i));
  });
}
function renderSweets(r) {
  const reset=sweetRoundId!==r.roundId;
  if(reset) {
    sweetRoundId=r.roundId; sweetSelected=sweetWild=null; sweetBusy=false;
    $('#sweetPicker').classList.add('hidden');
    $('#sweetNote').textContent='Select two neighboring tiles to make a match.';
    $('#sweetChoices').replaceChildren(...sweetSets[r.theme].map(([icon,name],i)=>{
      const b=document.createElement('button'); b.textContent=icon; b.title=name;
      b.setAttribute('aria-label',name); b.dataset.choice=i; return b;
    }));
  }
  $('#sweets').dataset.theme=r.theme;
  $('#sweetCollection').textContent=r.theme==='fruit'?'Fruit stand':'Candy counter';
  $('#sweetRound').textContent='Round '+r.roundNumber+' / '+r.totalRounds;
  $('#sweetScore').textContent=r.players.find(p=>p.id===state.playerId).score;
  sweetStandings(r);
  sweetClock(r);
  if(!sweetBusy) drawSweetCells(r.sweetBoard.cells,r.theme);
}
function sweetDeselect() {
  sweetSelected=sweetWild=null;
  $('#sweetPicker').classList.add('hidden');
}
async function submitSweet(move) {
  const r=state.room;
  if(sweetBusy || $('#sweetGrid').inert || r.status!=='playing' || r.roundEndsAt<=Date.now()) return;
  sweetBusy=true; sweetDeselect();
  const current=()=>state.room?.status==='playing' && state.room.roundId===r.roundId;
  try {
    const res=await request('/api/rooms/'+r.id+'/tiles',{method:'POST', body:JSON.stringify({
      playerToken:state.playerToken,roundId:r.roundId,revision:r.sweetBoard.revision,...move
    })});
    if(!current()) return;
    // HTTP replies and SSE snapshots can arrive in either order.
    if(state.room.sweetBoard.revision<res.sweetBoard.revision) state.room.sweetBoard=res.sweetBoard;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const [i,wave] of res.waves.entries()) {
      if(!current()) return;
      drawSweetCells(wave.cells,r.theme,wave.cleared);
      $('#sweetNote').textContent=(i?'Cascade '+(i+1):'Clear')+' · +'+wave.award+' pts';
      if(!reduced) {
        await new Promise(resolve=>setTimeout(resolve,180));
        if(!current()) return;
        drawSweetCells(res.waves[i+1]?.cells || res.sweetBoard.cells,r.theme);
        for(let col=0;col<8;col++) {
          const survivors=Array.from({length:8},(_,row)=>row).filter(row=>!wave.cleared.includes(row*8+col));
          const count=8-survivors.length;
          for(let dest=0;dest<8;dest++) {
            const distance=dest<count?count:dest-survivors[dest-count];
            if(distance) sweetButtons[dest*8+col].animate([
              {transform:'translateY(-'+distance*100+'%)',opacity:.6},{transform:'translateY(0)',opacity:1}
            ],{duration:190,easing:'ease-out'});
          }
        }
        await new Promise(resolve=>setTimeout(resolve,200));
      }
    }
    if(current()) $('#sweetNote').textContent=(res.points?'+'+res.points+' pts':'Wildcard set')+
      (res.waves.length>1?' · '+res.waves.length+' clears':'')+(res.rescued?' · No swaps left! A bonus bomb appeared.':'');
  } catch(e) { if(current()) $('#sweetNote').textContent=e.message; }
  finally { if(current()) { sweetBusy=false; renderSweets(state.room); } }
}
$('#sweetGrid').addEventListener('click',e=>{
  const b=e.target.closest('button'),r=state.room;
  if(!b || sweetBusy || r?.status!=='playing' || r.roundEndsAt<=Date.now()) return;
  const at=Number(b.dataset.at), tile=r.sweetBoard.cells[at], prev=sweetSelected;
  sweetDeselect();
  if(tile===6) return submitSweet({kind:'bomb',at});
  if(tile===7) {
    sweetWild=at; $('#sweetPicker').classList.remove('hidden'); $('#sweetChoices button').focus();
  } else if(prev!==null && Math.abs(at%8-prev%8)+Math.abs((at>>3)-(prev>>3))===1)
    return submitSweet({kind:'swap',at:prev,to:at});
  else if(prev!==at) sweetSelected=at;
  drawSweetCells(r.sweetBoard.cells,r.theme);
});
$('#sweetChoices').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(b && sweetWild!==null) submitSweet({kind:'wild',at:sweetWild,choice:Number(b.dataset.choice)});
});
$('#sweetCancel').addEventListener('click',()=>{sweetDeselect();renderSweets(state.room);});
