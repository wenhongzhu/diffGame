const sweetSets = {
  candy:[['🍬','Wrapped candy'],['🍭','Lollipop'],['🍫','Chocolate'],['🍩','Donut'],['🍪','Cookie'],['🧁','Cupcake']],
  fruit:[['🍒','Cherries'],['🍋','Lemon'],['🍇','Grapes'],['🍉','Watermelon'],['🍊','Orange'],['🍓','Strawberry']]
};
let sweetRoundId, sweetSelected=null, sweetWild=null, sweetBusy=false;
const sweetButtons=Array.from({length:64},(_,i)=>{
  const b=document.createElement('button'); b.type='button'; b.dataset.at=i;
  $('#sweetGrid').appendChild(b); return b;
});
function sweetClock(room) {
  const s=Math.max(0,Math.ceil((room.roundEndsAt-Date.now())/1000));
  $('#sweetClock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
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
  $('#sweetRanks').innerHTML=r.players.map(p=>'<div class="relay-rank"><span>'+escapeHtml(p.name)+(p.id===state.playerId?' (you)':'')+'</span><b>'+p.score+'</b></div>').join('');
  sweetClock(r);
  if(!sweetBusy) drawSweetCells(r.sweetBoard.cells,r.theme);
}
function sweetDeselect() {
  sweetSelected=sweetWild=null;
  $('#sweetPicker').classList.add('hidden');
}
async function submitSweet(move) {
  const r=state.room;
  if(sweetBusy || r.status!=='playing' || r.roundEndsAt<=Date.now()) return;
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
