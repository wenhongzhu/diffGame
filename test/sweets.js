const assert=require('node:assert/strict');
const {newBoard,turn,runs,drop,refill,hasMove,BOMB,WILD}=require('../sweets');
const core=require('../game-core');
const pattern=()=>Array.from({length:64},(_,i)=>(i%8+2*(i>>3))%6);
const fixture=()=>({...newBoard(92),cells:pattern()});
const play=(board,move)=>turn(board,{revision:board.revision,...move});
for(let seed=1;seed<=60;seed++) {
  const b=newBoard(seed);
  assert.deepEqual(b,newBoard(seed));
  assert.equal(runs(b.cells).length,0);
  assert.ok(b.cells.includes(BOMB) && b.cells.includes(WILD));
}
for(const len of [3,4,5,6,7,8]) {
  const b=fixture();
  b.cells.fill(4,0,len); if(len<8)b.cells[len]=0;
  b.cells[1]=WILD;
  const result=play(b,{kind:'wild',at:1,choice:4});
  assert.equal(result.waves[0].award,3*(len-2));
  assert.equal(result.waves[0].cleared.length,len);
  assert.equal(runs(result.board.cells).length,0);
}
const cross=fixture();
for(const i of [19,26,28,35]) cross.cells[i]=0;
cross.cells[27]=WILD;
const both=play(cross,{kind:'wild',at:27,choice:0});
assert.equal(both.waves[0].award,6);assert.equal(both.waves[0].cleared.length,5);
const falling=fixture(),before=falling.cells.slice(), stream={rng:falling.rng};
drop(falling,new Set([24,16]));
assert.equal(falling.cells[24],before[8]);assert.equal(falling.cells[16],before[0]);
assert.equal(falling.cells[8],refill(stream));assert.equal(falling.cells[0],refill(stream));
for(const [at,n] of [[0,4],[4,6],[18,9]]) {
  const b=fixture();b.cells[at]=BOMB;
  const res=play(b,{kind:'bomb',at});assert.equal(res.waves[0].award,n-1);
  assert.equal(res.waves[0].cleared.length,n);
}
const invalid=fixture(),copy=structuredClone(invalid);
for(const move of [{at:7,to:8},{at:0,to:9},{at:0,to:1},{at:-1,to:0}])
  assert.ok(play(invalid,{kind:'swap',...move}).error);
assert.deepEqual(invalid,copy);
assert.equal(hasMove(pattern()),false);
const stuck=fixture();stuck.cells[0]=WILD;
assert.equal(play(stuck,{kind:'wild',at:0,choice:0}).board.cells[0],BOMB);
const swap=fixture();swap.cells[0]=swap.cells[2]=swap.cells[9]=4;
const legal=play(swap,{kind:'swap',at:1,to:9});
assert.ok(legal.points>=3);assert.equal(legal.board.revision,1);
let cascade=false;
for(let seed=1;seed<200 && !cascade;seed++){
  const b=newBoard(seed),res=play(b,{kind:'bomb',at:b.cells.indexOf(BOMB)});
  if(res.waves.length>1){cascade=true;assert.equal(res.points,res.waves.reduce((n,w)=>n+w.award,0));}
}
assert.ok(cascade);
const {room,playerId}=core.createRoom('Host',core.games.find(g=>g.id==='sweets'),2,'ABC123');
const host=room.players.get(playerId), guest=room.players.get(core.joinRoom(room,'Guest').body.playerId);
const observer=room.players.get(core.joinRoom(room,'Observer').body.playerId);
assert.equal(room.roundDuration,300000);
const settings={theme:'fruit',roundSeconds:300,maxPlayers:12};
assert.equal(core.play(room,guest,'settings',settings).status,403);
assert.equal(core.play(room,host,'settings',settings).status,200);
core.play(room,host,'start',{});
assert.deepEqual(host.sweets,guest.sweets);
const view=core.publicRoom(room,host.id);
assert.equal(view.theme,'fruit');assert.equal(view.sweetBoard.rng,undefined);
const move={kind:'bomb',at:host.sweets.cells.indexOf(BOMB),revision:0,roundId:room.roundId};
const blind=(actor,target)=>core.play(room,actor,'blind',{roundId:room.roundId,targetId:target.id});
assert.equal(blind(host,host).status,400);
guest.online=false;
assert.equal(blind(host,guest).status,409);
guest.online=true;
assert.equal(blind(host,guest).status,200);
assert.equal(blind(host,observer).status,409);
for (const p of [host,guest,observer]) {
  const snapshot=core.publicRoom(room,p.id);
  const [event]=snapshot.blindEvents;
  assert.equal(event.actorName,'Host');assert.equal(event.targetName,'Guest');
  assert.equal(snapshot.activeBlinds[0].endsAt-event.at,5000);
  assert.equal(snapshot.players.find(p=>p.id===host.id).blindReady,false);
}
assert.equal(core.play(room,guest,'tiles',move).status,409);
assert.equal(core.play(room,observer,'tiles',move).status,200);
room.activeBlinds[0].endsAt=Date.now()-1;
assert.equal(core.publicRoom(room,guest.id).activeBlinds.length,0);
assert.equal(core.play(room,host,'tiles',move).status,200);
assert.equal(guest.score,0);assert.equal(guest.sweets.revision,0);
assert.equal(core.play(room,host,'tiles',move).status,409);
assert.equal(core.play(room,guest,'tiles',move).status,200);
assert.deepEqual(host.sweets,guest.sweets);assert.equal(host.score,guest.score);
assert.equal(blind(guest,host).status,200);
core.nextRound(room);
assert.equal(room.activeBlinds.length,0);
assert.equal(core.play(room,host,'blind',{roundId:move.roundId,targetId:guest.id}).status,409);
assert.equal(blind(host,guest).status,200);
console.log('Sweet Swap: public blind feed, target-only blocking, expiry and round reset pass.');
room.roundEndsAt=0;assert.equal(core.play(room,guest,'tiles',{...move,revision:1}).status,409);
console.log('Sweet Swap: fair stream, swaps, cascades, wildcards, blasts, gravity, scoring and private boards pass.');
