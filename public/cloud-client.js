// Only Worker-hosted rooms opt in. The local Node server keeps its SSE adapter.
const roomSocket = (() => {
  let socket, sequence=0, retry=500;
  const pending=new Map();
  function open() {
    const url=new URL('/api/socket',location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    url.search=new URLSearchParams({roomId:state.room.id,playerToken:state.playerToken});
    socket=new WebSocket(url);
    socket.onmessage=event=>{
      const packet=JSON.parse(event.data);
      if (packet.state) {
        retry=500;
        localPiece.sync(packet.state);
        render(packet.state);
        localPiece.paint();
      } else {
        const job=pending.get(packet.id);
        if (!job) return;
        pending.delete(packet.id);
        if (packet.status>=400) job.reject(Error(packet.body.error));
        else job.resolve(packet.body);
      }
    };
    socket.onclose=()=>{
      for (const job of pending.values()) job.reject(Error('Connection interrupted'));
      pending.clear();
      localPiece.reset();
      if (state.room.status==='finished') return;
      toast('Reconnecting…');
      setTimeout(open,retry);
      retry=Math.min(10000,retry*2);
    };
  }
  function send(action,body) {
    if (socket?.readyState!==WebSocket.OPEN) return Promise.reject(Error('Reconnecting…'));
    const id=++sequence;
    delete body.playerToken;
    socket.send(JSON.stringify({id,action,body}));
    return new Promise((resolve,reject)=>pending.set(id,{resolve,reject}));
  }
  return {open,send};
})();

const localPiece = (() => {
  let key, moves=[], started=0, submitting=false, inputTime=0;
  function reset() { key=null; moves=[]; submitting=false; inputTime=0; }
  function sync(room) {
    const board=room.board;
    if (!board?.active || room.status!=='playing') return reset();
    const nextKey=room.roundId+'/'+board.active.serial;
    if (key!==nextKey) {
      reset(); key=nextKey;
      started=performance.now()-Math.max(0,room.serverAt-board.startedAt);
    }
  }
  function simulate(action) {
    const r=state.room;
    if (!key || submitting || r?.status!=='playing' || r.gameId!=='blocks' || r.roundEndsAt <= Date.now()) return;
    const b=r.board;
    const elapsed=Math.max(inputTime,Math.floor(performance.now()-started));
    if (action && moves.length < 512) {
      moves.push([elapsed,action]); inputTime=elapsed;
    }
    const trial={...structuredClone(b),cursor:0,serial:b.active.serial,pending:null};
    BlockEngine.replay(trial,[b.next],moves,elapsed);
    // The authoritative next piece arrives in the commit response, including gifts.
    const locked=trial.serial!==b.active.serial;
    renderRelay({...r,board:{...b,rows:trial.rows,active:locked?null:trial.active}});
    if (!locked) return;
    $('#wellNotice').hidden=true;
    submitting=true;
    const sentKey=key;
    roomSocket.send('piece',{roundId:r.roundId,serial:b.active.serial,moves}).catch(e=>{
      if (key===sentKey) {moves=[]; submitting=false;}
      toast(e.message);
    });
  }
  return {sync,reset,input:simulate,paint:()=>simulate()};
})();

setInterval(()=>{
  const r=state.room;
  if (r?.transport!=='websocket' || r.status!=='playing') return;
  if (r.gameId==='blocks') {
    $('#blockClock').textContent=Math.max(0,Math.ceil((r.roundEndsAt-Date.now())/1000))+'s';
    localPiece.paint();
  }
  else if (r.gameId==='sketch') $('#sketchTimer').textContent=Math.max(0,Math.ceil((r.roundEndsAt-Date.now())/1000))+'s';
  else if (r.gameId==='sweets') sweetClock(r);
  else if (r.gameId==='memory') return; // Memory also ticks locally for the Node adapter.
  else renderDiffClock(r);
},150);
