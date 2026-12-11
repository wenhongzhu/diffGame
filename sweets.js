// Server-side rules. A private copy of the same PRNG state gives each player
// the same nth refill, independent of everyone else's moves and timing.
const SIZE = 8, COUNT = SIZE * SIZE, TYPES = 6, BOMB = 6, WILD = 7;
const inside = i => Number.isInteger(i) && i >= 0 && i < COUNT;
const adjacent = (a,b) => inside(a) && inside(b) &&
  Math.abs(a % SIZE - b % SIZE) + Math.abs((a >> 3) - (b >> 3)) === 1;
function roll(board, limit) {
  let s = board.rng;
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
  board.rng = s >>> 0;
  return Math.floor(board.rng / 4294967296 * limit);
}
function refill(board) {
  const n = roll(board, 50);
  return n < 48 ? n % TYPES : n === 48 ? BOMB : WILD;
}
function newBoard(seed) {
  const b = {cells:[], rng:seed >>> 0 || 1, revision:0};
  for (let i=0; i<COUNT; i++) {
    let v;
    do { v=roll(b,TYPES); } while (
      (i%SIZE>=2 && b.cells[i-1]===v && b.cells[i-2]===v) ||
      (i>=2*SIZE && b.cells[i-SIZE]===v && b.cells[i-2*SIZE]===v));
    b.cells.push(v);
  }
  const bomb=roll(b,COUNT), wild=(bomb+1+roll(b,COUNT-1))%COUNT;
  b.cells[bomb]=BOMB; b.cells[wild]=WILD;
  return b;
}
function runs(cells) {
  const found=[];
  for (const step of [1,SIZE]) for (let line=0;line<SIZE;line++) {
    const base=step===1 ? line*SIZE : line;
    for (let start=0,end;start<SIZE;start=end) {
      const type=cells[base+start*step];
      end=start+1;
      while (end<SIZE && cells[base+end*step]===type) end++;
      if (type<TYPES && end-start>=3)
        found.push(Array.from({length:end-start},(_,k)=>base+(start+k)*step));
    }
  }
  return found;
}
function drop(b, cleared) {
  for (let x=0;x<SIZE;x++) {
    let dest=SIZE-1;
    for (let y=SIZE-1;y>=0;y--) {
      const i=y*SIZE+x;
      if (!cleared.has(i)) b.cells[dest--*SIZE+x]=b.cells[i];
    }
    while (dest>=0) b.cells[dest--*SIZE+x]=refill(b);
  }
}
function hasMove(cells) {
  if (cells.some(t=>t>=TYPES)) return true;
  for (let a=0;a<COUNT;a++) for (const b of [a+1,a+SIZE]) {
    if (!adjacent(a,b) || cells[a]===cells[b]) continue;
    [cells[a],cells[b]]=[cells[b],cells[a]];
    const hit=runs(cells).length;
    [cells[a],cells[b]]=[cells[b],cells[a]];
    if (hit) return true;
  }
  return false;
}
function turn(board, move) {
  if (move.revision!==board.revision) return {error:'Your board changed. Try again.'};
  const {at,to,choice,kind}=move;
  if (!inside(at)) return {error:'Choose a tile on your board.'};
  const b={...board,cells:board.cells.slice()}, cells=b.cells;
  const waves=[];
  let points=0;
  function clear(indices, award) {
    waves.push({cells:cells.slice(), cleared:[...indices], award});
    points+=award; drop(b,indices);
  }
  if (kind==='swap') {
    if (!adjacent(at,to) || cells[at]>=TYPES || cells[to]>=TYPES)
      return {error:'Choose two neighboring ordinary tiles.'};
    [cells[at],cells[to]]=[cells[to],cells[at]];
    if (!runs(cells).length) return {error:'No match. Try a different swap.'};
  } else if (kind==='bomb' && cells[at]===BOMB) {
    const blast=new Set();
    for(let i=0;i<COUNT;i++) if(Math.abs((i>>3)-(at>>3))<=1 && Math.abs(i%SIZE-at%SIZE)<=1) blast.add(i);
    clear(blast,blast.size-1);
  } else if (kind==='wild' && cells[at]===WILD && Number.isInteger(choice) && choice>=0 && choice<TYPES) {
    cells[at]=choice;
  } else return {error:'That tile cannot perform this action.'};
  for (let matches=runs(cells);matches.length;matches=runs(cells)) {
    clear(new Set(matches.flat()),matches.reduce((n,line)=>n+3*(line.length-2),0));
  }
  const rescued=!hasMove(cells);
  if (rescued) cells[0]=BOMB; // Rescue dead boards without consuming the shared refill stream.
  b.revision++;
  return {board:b, points, waves, rescued};
}
module.exports={newBoard,turn,runs,refill,drop,hasMove,adjacent,BOMB,WILD};
