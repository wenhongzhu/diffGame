const {randomInt} = require('node:crypto');

const themes = ['animals','fruit','flags','food','faces'];
const sizes = [4,6,8];
const durations = {blind:5000, freeze:3000, peek:2000, double:10000, shuffle:0};
const fail = error => ({status:409, body:{error}});

function shuffled(list) {
  for (let i=list.length-1;i>0;i--) {
    const j=randomInt(i+1);
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}

// Deal once per board number, never once per player. Only the server holds the decks.
function deal(room, index) {
  if (!room.deals[index]) {
    const faces=shuffled(Array.from({length:32},(_,i)=>i)).slice(0,room.size**2/2);
    room.deals[index]=shuffled([...faces,...faces]);
  }
  return room.deals[index].slice();
}

function startRound(room) {
  room.deals=[];
  room.memoryEvents=[];
  for (const p of room.players.values()) {
    p.memory={cards:deal(room,0), index:0, pairs:0, revision:0, open:[], closeAt:0,
      used:[], blind:0, freeze:0, peek:0, double:0};
  }
}

function view(room, player, now=Date.now()) {
  const m=player.memory;
  const open=m.closeAt && m.closeAt<=now ? [] : m.open;
  return {
    index:m.index, revision:m.revision, open, closeAt:m.closeAt, used:m.used,
    blind:m.blind, freeze:m.freeze, peek:m.peek, double:m.double,
    // null: card back; -1: a cleared slot. Peek is private to its owner.
    cards:m.cards.map((face,i)=>face===-1 || open.includes(i) || m.peek>now ? face : null)
  };
}

function flip(room, p, {at,revision}, now) {
  const m=p.memory;
  if (revision!==m.revision) return fail('The board changed. Pick again.');
  if (now<m.blind || now<m.freeze || now<m.closeAt) return fail('Wait for your cards to unlock.');
  if (!Number.isInteger(at) || at<0 || at>=m.cards.length || m.cards[at]===-1) return fail('Pick a face-down card.');
  if (m.closeAt) {m.open=[]; m.closeAt=0;}
  if (m.open.includes(at)) return fail('Pick a different card.');
  m.open.push(at);
  m.revision++;
  let points=0;
  if (m.open.length===2) {
    const [a,b]=m.open;
    if (m.cards[a]===m.cards[b]) {
      points=now<m.double ? 200 : 100;
      p.score+=points;
      m.pairs++;
      m.cards[a]=m.cards[b]=-1;
      m.open=[];
      if (m.cards.every(v=>v===-1)) m.cards=deal(room,++m.index);
    } else m.closeAt=now+850;
  }
  return {status:200, body:{points}, private:!points};
}

// Pair unlike faces so all four positions actually change, even with two pairs left.
function shuffleFour(m) {
  const slots=shuffled(m.cards.flatMap((v,i)=>v===-1 ? [] : [i]));
  if (slots.length<4) return false;
  const [a,b,c,d]=slots;
  const swap=(i,j)=>{ [m.cards[i],m.cards[j]]=[m.cards[j],m.cards[i]]; };
  if (m.cards[a]!==m.cards[b] && m.cards[c]!==m.cards[d]) {
    swap(a,b); swap(c,d);
  } else {swap(a,c); swap(b,d);}
  m.open=[]; m.closeAt=0; m.revision++;
  return true;
}

function power(room, p, {kind,targetId}, now) {
  const m=p.memory;
  if (typeof kind!=='string' || !Object.hasOwn(durations,kind)) return fail('Unknown power.');
  if (m.used.includes(kind)) return fail('You already used this power this round.');
  const self=kind==='peek' || kind==='double';
  const target=self ? p : room.players.get(targetId);
  if (!self && (!target?.online || target===p)) return fail('Select an online opponent.');
  if (self && (m.blind>now || m.freeze>now)) return fail('Wait for your board to unlock.');
  if (kind==='shuffle') {
    if (!shuffleFour(target.memory)) return fail('Shuffle needs four remaining cards.');
  } else {
    target.memory[kind]=now+durations[kind];
  }
  m.used.push(kind);
  room.memoryEvents.unshift({kind,actor:p.name,target:target.name,at:now});
  room.memoryEvents.length=Math.min(8,room.memoryEvents.length);
  return {status:200,body:{ok:true}};
}

function play(room, player, action, body, now=Date.now()) {
  if (action==='flip') return flip(room,player,body,now);
  if (action==='power') return power(room,player,body,now);
  return fail('Choose a Memory Rush action.');
}

module.exports={themes,sizes,startRound,view,play};
