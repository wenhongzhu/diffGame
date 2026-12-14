// Defaults to wrangler dev. Pass a deployed origin to check public multiplayer.
import assert from 'node:assert/strict';
const base=new URL(process.argv[2] || 'http://127.0.0.1:8787').origin;
async function post(path,body) {
  const res=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  assert.ok(res.ok,await res.clone().text()); return res.json();
}
async function connect(session) {
  const socket=new WebSocket(base.replace(/^http/,'ws')+'/api/socket?'+new URLSearchParams({
    roomId:session.room.id,playerToken:session.playerToken
  }));
  const tasks=new Map();
  let seq=0,ready;
  const first=new Promise(resolve=>ready=resolve);
  const client={socket,send(action,body={}) {
    const id=++seq;
    return new Promise(resolve=>{
      tasks.set(id,resolve);
      socket.send(JSON.stringify({id,action,body:{roundId:client.state.roundId,...body}}));
    });
  }};
  socket.onmessage=({data})=>{
    const packet=JSON.parse(data);
    if(packet.state){client.state=packet.state; ready();}
    else {tasks.get(packet.id)(packet);tasks.delete(packet.id);}
  };
  await first;
  return client;
}
const timeout=setTimeout(()=>{console.error('Timed out waiting for room');process.exit(1);},60000);
for(const gameId of ['memory','diff','sketch','sweets','blocks']){
  const host=await post('/api/rooms',{name:'Host',gameId,totalRounds:1});
  const guest=await post('/api/join',{name:'Guest',roomId:host.room.id});
  const a=await connect(host), b=await connect(guest);
  if(gameId==='memory') {
    assert.equal(host.room.roundDuration,120000);
    assert.equal(host.room.size,6);
  }
  if(gameId==='sweets') {
    assert.equal(host.room.roundDuration,300000);
    assert.equal(host.room.theme,'candy');
  }
  assert.equal((await a.send('settings',{maxPlayers:4,roundSeconds:10,...(gameId==='sweets' && {theme:'fruit',roundSeconds:30}),...(gameId==='memory' && {theme:'flags',size:4,roundSeconds:30})})).status,200);
  assert.equal((await a.send('start')).status,200);
  const roundId=a.state.roundId;
  if(gameId==='memory'){
    assert.equal(a.state.size,4);
    assert.ok(a.state.memory.cards.every(v=>v===null));
    assert.equal((await a.send('power',{kind:'peek'})).status,200);
    const faces=a.state.memory.cards;
    assert.ok(faces.every(Number.isInteger));
    assert.equal((await b.send('power',{roundId,kind:'peek'})).status,200);
    assert.deepEqual(b.state.memory.cards,faces);
    assert.equal((await a.send('power',{kind:'double'})).status,200);
    assert.equal((await a.send('flip',{at:0,revision:0})).status,200);
    assert.equal((await a.send('flip',{at:faces.lastIndexOf(faces[0]),revision:1})).body.points,200);
    for(const kind of ['shuffle','freeze','blind']) {
      const body={targetId:guest.playerId,kind};
      assert.equal((await a.send('power',body)).status,200);
      assert.equal((await a.send('power',body)).status,409);
    }
    assert.equal((await b.send('flip',{at:0,revision:1})).status,409);
    assert.equal(b.state.memoryEvents.length,6);
    assert.equal(b.state.players[0].score,200);
  }else if(gameId==='diff'){
    assert.equal((await a.send('guess',{x:17,y:24})).body.hit,true);
  }else if(gameId==='sketch'){
    assert.ok(a.state.drawing.word);
    assert.equal((await a.send('stroke',{points:[[0,0],[50,50]]})).status,200);
    assert.equal((await b.send('word',{roundId,word:a.state.drawing.word})).status,200);
    assert.ok(!b.state.drawing.word);
  }else if(gameId==='sweets'){
    // Synchronize the guest via a reply on its own socket before reading its board.
    assert.equal((await b.send('tiles',{roundId,kind:'bomb',revision:-1,at:0})).status,409);
    assert.equal(b.state.theme,'fruit');
    assert.deepEqual(a.state.sweetBoard,b.state.sweetBoard);
    const move={roundId,revision:0,kind:'bomb',at:a.state.sweetBoard.cells.indexOf(6)};
    const target={targetId:guest.playerId};
    const effect=await a.send('blind',target);
    assert.equal(effect.status,200);
    assert.equal((await a.send('blind',target)).status,409);
    assert.equal((await b.send('tiles',move)).status,409);
    assert.deepEqual(b.state.blindEvents,a.state.blindEvents);
    const [event]=b.state.blindEvents;
    assert.equal(event.actorName,'Host');assert.equal(event.targetName,'Guest');
    assert.equal(effect.body.endsAt-event.at,5000);
    assert.equal(b.state.sweetBoard.revision,0);
    assert.equal((await a.send('tiles',move)).status,200);
    assert.equal((await a.send('tiles',move)).status,409);
    await new Promise(resolve=>setTimeout(resolve,5100));
    assert.equal((await b.send('tiles',move)).status,200);
    assert.equal(b.state.activeBlinds.length,0);
    assert.deepEqual(a.state.sweetBoard,b.state.sweetBoard);
    assert.equal(b.state.players[0].score,b.state.players[1].score);
    assert.ok(b.state.players[0].score>0);
  }else{
    const piece={serial:1,moves:[[0,'left'],[0,'rotate'],[0,'hardDrop']]};
    assert.equal((await a.send('piece',piece)).status,200);
    assert.equal(a.state.board.active.serial,2);
    assert.equal((await a.send('piece',piece)).status,409);
    assert.equal((await a.send('gift',{serial:2,targetId:guest.playerId})).status,200);
    assert.equal((await a.send('blind',{targetId:guest.playerId})).status,200);
    assert.equal((await b.send('piece',{roundId,serial:1,moves:[[0,'hardDrop']]})).status,200);
    assert.equal(b.state.board.active.type,b.state.giftEvents[0].type);
    for(let n=0;n<80 && a.state.status!=='finished';n++) await new Promise(resolve=>setTimeout(resolve,250));
    assert.equal(a.state.status,'finished');
  }
  a.socket.close();b.socket.close();
  console.log('Passed Worker + Durable Object room:',gameId);
}
clearTimeout(timeout);
