const BlockEngine = (() => {
const WIDTH = 10, HEIGHT = 20;
const shapes = {
  I: ['1111'], O: ['11','11'], T: ['010','111'], L: ['001','111'],
  J: ['100','111'], S: ['011','110'], Z: ['110','011']
};
const awards = [0, 100, 300, 700, 1000];
const emptyRow = () => Array(WIDTH).fill('');

// Each player reads the same shuffled bags at their own pace.
function pieceAt(deck, index) {
  while (index >= deck.length) {
    const bag = Object.keys(shapes);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    deck.push(...bag);
  }
  return deck[index];
}

function fits(board, piece) {
  return piece.cells.every(([dx, dy]) => {
    const x = piece.x + dx, y = piece.y + dy;
    return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && !board.rows[y][x];
  });
}

function spawn(board, deck) {
  const type = board.pending || pieceAt(deck, board.cursor++);
  board.pending = null;
  const pattern = shapes[type];
  const cells = pattern.flatMap((row,y) => [...row].flatMap((v,x) => v === '1' ? [[x,y]] : []));
  const piece = {type, cells, x: Math.floor((WIDTH-pattern[0].length)/2), y: 0, serial: ++board.serial};
  board.active = fits(board, piece) ? piece : null;
}

function newBoard(deck, pending) {
  const board = {rows: Array.from({length:HEIGHT}, emptyRow), cursor:0, serial:0, pending, lines:0};
  spawn(board, deck);
  return board;
}

function move(board, deck, action) {
  const p = board.active;
  if (!p) return 0;
  if (action === 'rotate') {
    const bottom = Math.max(...p.cells.map(cell => cell[1]));
    const cells = p.cells.map(([x,y]) => [bottom-y,x]);
    for (const offset of [0,-1,1,-2,2,-3,3,-4,4]) {
      const rotated = {...p, cells, x:p.x+offset};
      if (fits(board, rotated)) { board.active = rotated; break; }
    }
    return 0;
  }
  if (action === 'hardDrop') {
    while (fits(board, {...p, y:p.y+1})) p.y++;
  } else {
    const shifted = {...p};
    if (action === 'down') shifted.y++;
    else shifted.x += action === 'left' ? -1 : 1;
    if (fits(board, shifted)) { board.active = shifted; return 0; }
    if (action !== 'down') return 0;
  }
  for (const [dx,dy] of p.cells) board.rows[p.y+dy][p.x+dx] = p.type;
  const remaining = board.rows.filter(row => row.some(cell => !cell));
  const cleared = HEIGHT - remaining.length;
  board.rows = Array.from({length:cleared}, emptyRow).concat(remaining);
  board.lines += cleared;
  spawn(board, deck);
  return awards[cleared];
}

function view(player, deck) {
  const b = player.board;
  const next = b.pending || pieceAt(deck,b.cursor);
  return {rows:b.rows, active:b.active, lines:b.lines, next, preview:shapes[next],
    incoming:!!b.pending, giftReady:!player.giftUsed};
}

// Replay one piece. Gravity is implied by elapsed time rather than network messages.
function replay(board, deck, moves, elapsed) {
  const serial = board.active?.serial;
  let gravity = 650, points = 0;
  const dropUntil = time => {
    while (board.active?.serial === serial && gravity <= time) {
      points += move(board, deck, 'down');
      gravity += 650;
    }
  };
  for (const [time, action] of moves) {
    dropUntil(time);
    if (board.active?.serial !== serial) break;
    points += move(board, deck, action);
  }
  if (board.active?.serial === serial) dropUntil(elapsed);
  return points;
}

return {newBoard, spawn, move, view, replay};
})();
if (typeof module !== 'undefined') module.exports = BlockEngine;
