const tileColors = {I:'#6dd6dc', O:'#ffd469', T:'#c396dc', L:'#ffa569', J:'#87b4ff',
  S:'#a3d984', Z:'#f78e91'};

function paintTile(ctx, x, y, size, type) {
  ctx.fillStyle = tileColors[type];
  ctx.fillRect(x+1,y+1,size-2,size-2);
  ctx.fillStyle = '#ffffff69';
  ctx.fillRect(x+3,y+3,size-6,2);
}

function renderRelay(room) {
  const board = room.board;
  const me = room.players.find(p => p.id === state.playerId);
  const now = Date.now();
  const blindEnd = Math.max(0, ...room.activeBlinds.filter(b => b.targetId === me.id).map(b => b.endsAt));
  const blind = blindEnd > now;
  $('#blockRound').textContent = `Round ${room.roundNumber} / ${room.totalRounds}`;
  $('#blockClock').textContent = Math.max(0,Math.ceil((room.roundEndsAt-now)/1000)) + 's';
  $('#blockScore').textContent = me.score;
  $('#blockLines').textContent = board.lines;
  $('#nextLabel').textContent = board.incoming ? 'Next · gift' : 'Next piece';
  const ctx = $('#blockCanvas').getContext('2d');
  ctx.fillStyle = '#172b22';
  ctx.fillRect(0,0,260,520);
  if (!blind) {
    board.rows.forEach((row,y) => row.forEach((type,x) => {
      if (type) paintTile(ctx,x*26,y*26,26,type);
      else {ctx.fillStyle='#263c31';ctx.fillRect(x*26+12,y*26+12,2,2);}
    }));
    const p = board.active;
    if (p) for (const [x,y] of p.cells) paintTile(ctx,(p.x+x)*26,(p.y+y)*26,26,p.type);
  }
  const preview = $('#nextBlock').getContext('2d');
  preview.clearRect(0,0,100,55);
  if (!blind) board.preview.forEach((row,y) => [...row].forEach((v,x) => {
    if (v === '1') paintTile(preview,(100-row.length*16)/2+x*16,(55-board.preview.length*16)/2+y*16,16,board.next);
  }));
  const notice = $('#wellNotice');
  notice.hidden = !!board.active && !blind;
  notice.textContent = board.active ? `Blinded · ${Math.ceil((blindEnd-now)/1000)}s` : 'Stack full · round over for you';
  const ranks = room.players.map(p => {
    const canTarget = board.active && p.playing && p.online;
    const buttons = p.id === me.id ? '' : `<button class="blind-button" data-action="blind" data-player="${p.id}" ${canTarget && me.blindReady ? '' : 'disabled'}>Blind 5s</button><button class="blind-button" data-action="gift" data-player="${p.id}" ${canTarget && board.giftReady && !p.incoming ? '' : 'disabled'}>Gift</button>`;
    return `<div class="relay-rank"><span>${escapeHtml(p.name)}${p.id === me.id ? ' (you)' : ''}${p.playing ? '' : ' · out'}</span><b>${p.score}</b>${buttons}</div>`;
  }).join('');
  const ranksNode = $('#relayRanks');
  if (ranksNode.renderedRanks !== ranks) {ranksNode.innerHTML = ranks; ranksNode.renderedRanks = ranks;}
  const events = room.giftEvents.map(e => ({at:e.at, text:`${e.from} sent ${e.to} a ${e.type} piece.`}))
    .concat(room.blindEvents.map(e => ({at:e.at,text:`${e.actorName} blinded ${e.targetName}.`})));
  $('#relayFeed').textContent = events.length ? events.sort((a,b) => b.at-a.at).slice(0,4).map(e => e.text).join(' ') : 'No gifts or blinds yet.';
}

// Serialize key repeats so a delayed rotation cannot overtake a move.
let relayQueue = Promise.resolve();
let queuedMoves = 0;
function relayAction(action, data) {
  const room = state.room;
  if (room?.status !== 'playing' || room.gameId !== 'blocks' || !room.board.active) return;
  if (room.transport === 'websocket' && action === 'move') return localPiece.input(data.action);
  if (action === 'move' && data.action !== 'hardDrop' && queuedMoves >= 4) return;
  const serial = room.board.active.serial;
  queuedMoves++;
  relayQueue = relayQueue.then(async () => {
    if (state.room.status !== 'playing' || state.room.roundId !== room.roundId) return;
    await request(`/api/rooms/${room.id}/${action}`, {method:'POST', body:JSON.stringify({
      playerToken:state.playerToken, roundId:room.roundId, serial, ...data
    })});
  }).catch(error => toast(error.message)).finally(() => queuedMoves--);
}

const relayKeys = {a:'left', arrowleft:'left', d:'right', arrowright:'right', s:'down', arrowdown:'down',
  w:'rotate', arrowup:'rotate', ' ':'hardDrop'};
document.addEventListener('keydown', event => {
  if (state.room?.gameId !== 'blocks' || state.room.status !== 'playing' || event.ctrlKey || event.metaKey || event.altKey) return;
  const action = relayKeys[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  if (action === 'hardDrop' && event.repeat) return;
  relayAction('move', {action});
});
$('#blockControls').addEventListener('click', event => {
  const button = event.target.closest('[data-move]');
  if (button) relayAction('move', {action:button.dataset.move});
});
$('#relayRanks').addEventListener('click', event => {
  const button = event.target.closest('[data-player]');
  if (button) relayAction(button.dataset.action, {targetId:button.dataset.player});
});
