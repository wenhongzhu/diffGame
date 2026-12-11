const assert = require('node:assert/strict');
const blocks = require('../blocks');

const deck = [];
const a = blocks.newBoard(deck), b = blocks.newBoard(deck);
const seen = [a.active.type];
for (let i=1; i<32; i++) {
  blocks.spawn(a,deck);
  seen.push(a.active.type);
}
for (const expected of seen.slice(1)) {
  blocks.spawn(b,deck);
  assert.equal(b.active.type,expected);
}
for (let start=0; start+7<=seen.length; start+=7) {
  assert.equal(seen.slice(start,start+7).sort().join(''),'IJLOSTZ');
}

for (const [count, points] of [[1,100],[2,300],[3,700],[4,1000]]) {
  const pieces = ['I','L'];
  const board = blocks.newBoard(pieces);
  blocks.move(board,pieces,'rotate');
  for(let i=0;i<10;i++) blocks.move(board,pieces,'left');
  assert.equal(board.active.x,0);
  for (const row of board.rows.slice(-count)) row.fill('S',1);
  let earned = 0;
  while (board.active.serial === 1) earned += blocks.move(board,pieces,'down');
  assert.equal(earned,points);
  assert.equal(board.lines,count);
  assert.equal(board.rows.length,20);
  assert.ok(board.rows.every(row => row.includes('')));
}
const topped = blocks.newBoard(['O','T']);
// An overhang has an empty pocket beneath it. A hard drop must stop on top.
const pieces = ['O','T'];
const stack = blocks.newBoard(pieces);
stack.rows[12][4] = 'J';
assert.equal(blocks.move(stack,pieces,'down'),0);
assert.equal(stack.active.y,1);
assert.equal(blocks.move(stack,pieces,'hardDrop'),0);
assert.equal(stack.active.serial,2);
assert.equal(stack.rows[10][4],'O');
assert.equal(stack.rows[11][5],'O');
assert.equal(stack.rows[12][4],'J');
const four = blocks.newBoard(['I','T']);
blocks.move(four,['I','T'],'rotate');
for (const row of four.rows.slice(-4)) {
  row.fill('S');
  row[four.active.x] = '';
}
assert.equal(blocks.move(four,['I','T'],'hardDrop'),1000);
assert.equal(four.lines,4);
topped.rows[0].fill('Z');
blocks.spawn(topped,['O','T']);
assert.equal(topped.active,null);
console.log('✓ Seven-piece bags, shared sequence, collision, rotation, top-out and four clear awards');
