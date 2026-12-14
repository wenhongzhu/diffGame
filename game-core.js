const crypto = require('node:crypto');
const DEFAULT_MAX_PLAYERS = 12;
const MIN_MAX_PLAYERS = 2;
const MAX_MAX_PLAYERS = 20;
const MIN_ROUND_SECONDS = 10;
const MAX_ROUND_SECONDS = 120;
const BLIND_MS = 5_000;
const blocks = require('./blocks');
const sweets = require('./sweets');
const memory = require('./memory');
const games = require('./public/games.json');
const prompts = ['rainbow', 'bicycle', 'cactus', 'penguin', 'guitar', 'umbrella', 'rocket', 'volcano', 'jellyfish', 'teapot', 'lighthouse', 'snowman'];

// Coordinates are server-only. The browser receives artwork, never the answer regions.
const LEVELS = [
  { id: 'park', title: 'Afternoon Park', spots: [[17, 24, 5], [52, 22, 6], [77, 23, 6], [27, 66, 5], [76, 84, 5]] },
  { id: 'ocean', title: 'Seaside Escape', spots: [[15, 22, 6], [57, 48, 7], [81, 22, 7], [24, 75, 5], [49, 72, 6]] },
  { id: 'space', title: 'Space Voyage', spots: [[17, 23, 5], [45, 40, 6], [79, 72, 7], [18, 80, 6], [73, 31, 6]] },
  { id: 'camp', title: 'Forest Camp', spots: [[16, 25, 7], [19, 48, 5], [82, 23, 7], [48, 72, 8], [75, 82, 6]] }
].concat(require('./scenes'));
const maxRounds = LEVELS.length;
const validRounds = value => Number.isInteger(value) && value >= 1 && value <= maxRounds;
const difficultyNames = ['Easy', 'Casual', 'Tricky', 'Hard', 'Expert'];
function levelAtRound(round, total) {
  return total === 1 ? 0 : Math.round((round - 1) * (LEVELS.length - 1) / (total - 1));
}

const id = (len = 8) => crypto.randomBytes(len).toString('hex').slice(0, len).toUpperCase();
const cleanName = value => String(value || '').trim().slice(0, 16);

function publicRoom(room, viewerId) {
  const current = room.gameId === 'diff' && room.status === 'playing' ? LEVELS[room.levelIndex] : null;
  return {
    id: room.id,
    gameId: room.gameId,
    ...(room.gameId==='memory' && {theme:room.theme,size:room.size,serverAt:Date.now()}),
    ...(room.gameId==='memory' && room.status==='playing' && room.players.has(viewerId) && {
      memory:memory.view(room,room.players.get(viewerId)), memoryEvents:room.memoryEvents
    }),
    ...(room.gameId === 'sweets' && {theme:room.theme}),
    ...(room.gameId === 'sweets' && room.status === 'playing' && room.players.has(viewerId) && {
      sweetBoard: {cells:room.players.get(viewerId).sweets.cells, revision:room.players.get(viewerId).sweets.revision}
    }),
    ...(room.gameId === 'blocks' && room.status === 'playing' && room.players.has(viewerId) && {
      board: blocks.view(room.players.get(viewerId), room.deck), giftEvents:room.giftEvents
    }),
    ...(room.drawing && {drawing: {
      artist: room.drawing.artist, strokes: room.drawing.strokes,
      guesses: room.drawing.guesses,
      ...(viewerId === room.drawing.artist && {word: room.drawing.word})
    }}),
    status: room.status,
    hostId: room.hostId,
    roundId: room.roundId,
    roundNumber: room.roundNumber,
    totalRounds: room.totalRounds,
    roundEndsAt: room.roundEndsAt,
    level: current ? { id: current.id, title: current.title, total: current.spots.length,
      difficulty: difficultyNames[Math.floor(room.levelIndex * difficultyNames.length / LEVELS.length)] } : null,
    roundDuration: room.roundDuration,
    maxPlayers: room.maxPlayers,
    activeBlinds: room.activeBlinds.filter(blind => blind.endsAt > Date.now()),
    blindEvents: room.blindEvents,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, score: p.score, roundScore: p.found.size,
      online: p.online, blindReady: !p.blindUsed,
      ...(p.memory && {pairs:p.memory.pairs}),
      ...(p.board && {playing: !!p.board.active, incoming: !!p.board.pending})
    })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  };
}

function broadcast(room, onlyPlayer) {
  for (const [client, viewerId] of room.clients) {
    if (onlyPlayer && onlyPlayer !== viewerId) continue;
    client(publicRoom(room, viewerId));
  }
}

function nextRound(room) {
  if (room.roundNumber === room.totalRounds) {
    room.status = 'finished';
    room.roundId = room.roundEndsAt = room.drawing = null;
    room.activeBlinds = [];
    broadcast(room);
    return;
  }
  room.roundNumber += 1;
  if (room.gameId==='memory') memory.startRound(room);
  if (room.gameId === 'sweets') {
    const seed=crypto.randomBytes(4).readUInt32LE();
    for (const player of room.players.values()) player.sweets=sweets.newBoard(seed);
  }
  if (room.gameId === 'blocks') {
    room.deck = [];
    room.giftEvents ??= [];
    for (const p of room.players.values()) p.board = blocks.newBoard(room.deck, p.board?.pending);
    room.nextFall = Date.now() + 650;
  }
  room.levelIndex = levelAtRound(room.roundNumber, room.totalRounds);
  if (room.gameId === 'sketch') {
    const artists = [...room.players.values()].filter(p => p.online);
    const previous = artists.findIndex(p => p.id === room.drawing?.artist);
    const choices = prompts.filter(word => word !== room.drawing?.word);
    room.drawing = {artist: artists[(previous + 1) % artists.length]?.id,
      word: choices[crypto.randomInt(choices.length)], strokes: [], guesses: []};
  }
  room.roundId = id(12);
  room.roundEndsAt = Date.now() + room.roundDuration;
  room.activeBlinds = [];
  for (const player of room.players.values()) {
    player.found.clear();
    player.blindUsed = false;
  }
  broadcast(room);
}

function createRoom(name, game, totalRounds, roomId, defaultDuration = 30000) {
  const playerId = id(10), playerToken = id(24);
  const room = {
    id: roomId, gameId:game.id, hostId: playerId, status: 'waiting', players: new Map(), clients: new Map(),
    ...(game.id === 'sweets' && {theme:'candy'}),
    ...(game.id === 'memory' && {theme:'animals',size:6}),
    totalRounds, levelIndex: -1, roundNumber: 0, roundId: null, roundEndsAt: null, createdAt: Date.now(),
    maxPlayers: DEFAULT_MAX_PLAYERS, roundDuration: game.defaultRoundSeconds ? game.defaultRoundSeconds * 1000 : defaultDuration, activeBlinds: [], blindEvents: []
  };
  room.players.set(playerId, { id: playerId, token: playerToken, name, score: 0, found: new Set(), online: true, blindUsed: false });
  return { room, playerId, playerToken };
}


const reply = (status, body) => ({status, body});
function joinRoom(room, name) {
  if (room.status !== 'waiting') return reply(409, { error: 'This game has already started' });
  if (room.players.size >= room.maxPlayers) return reply(409, { error: 'This room is full' });
  const playerId = id(10), playerToken = id(24);
  room.players.set(playerId, { id: playerId, token: playerToken, name, score: 0, found: new Set(), online: true, blindUsed: false });
  broadcast(room);
  return reply(200, { room: publicRoom(room), playerId, playerToken });
}

function useBlind(room, player, body) {
  if (player.blindUsed) return reply(409, { error: 'You have already used Blind this round' });
  const target = room.players.get(String(body.targetId || ''));
  if (!target) return reply(404, { error: 'Target player not found' });
  if (target.id === player.id) return reply(400, { error: 'You cannot blind yourself' });
  if (room.gameId==='sweets' && !target.online) return reply(409, {error:'Choose an online opponent.'});
  const now = Date.now();
  const blind = { id: id(12), actorId: player.id, targetId: target.id, endsAt: now + BLIND_MS };
  player.blindUsed = true; room.activeBlinds.push(blind);
  room.blindEvents.unshift({ id: blind.id, actorId: player.id, actorName: player.name, targetId: target.id, targetName: target.name, at: now });
  room.blindEvents = room.blindEvents.slice(0, 8); broadcast(room);
  return reply(200, { ok: true, endsAt: blind.endsAt });
}

function play(room, player, action, body) {
  if (action === 'start') {
    if (room.hostId !== player.id) return reply(403, { error: 'Only the host can start the game' });
    if (room.status !== 'waiting') return reply(409, { error: 'The game has already started' });
    if (room.gameId === 'sketch' && [...room.players.values()].filter(p => p.online).length < 2)
      return reply(409, {error: 'Sketch Club needs at least two players'});
    room.status = 'playing';
    nextRound(room);
    return reply(200, { ok: true, room: publicRoom(room, player.id) });
  }
  if (action === 'settings') {
    if (room.hostId !== player.id) return reply(403, { error: 'Only the host can change room settings' });
    if (room.status !== 'waiting') return reply(409, { error: 'Settings are locked after the game starts' });
    const maxPlayers = Number(body.maxPlayers), roundSeconds = Number(body.roundSeconds);
    if (!Number.isInteger(maxPlayers) || maxPlayers < MIN_MAX_PLAYERS || maxPlayers > MAX_MAX_PLAYERS) {
      return reply(400, { error: `Max players must be between ${MIN_MAX_PLAYERS} and ${MAX_MAX_PLAYERS}` });
    }
    if (maxPlayers < room.players.size) return reply(400, { error: 'Max players cannot be lower than the current player count' });
    const maxSeconds = Math.max(MAX_ROUND_SECONDS, games.find(game => game.id === room.gameId).defaultRoundSeconds || 0);
    if (!Number.isInteger(roundSeconds) || roundSeconds < MIN_ROUND_SECONDS || roundSeconds > maxSeconds) {
      return reply(400, { error: `Round time must be between ${MIN_ROUND_SECONDS} and ${maxSeconds} seconds` });
    }
    const totalRounds = body.totalRounds === undefined ? room.totalRounds : body.totalRounds;
    if (!validRounds(totalRounds)) return reply(400, {error: `Choose 1–${maxRounds} rounds`});
    if (room.gameId==='memory') {
      const {theme=room.theme,size=room.size}=body;
      if (!memory.themes.includes(theme) || !memory.sizes.includes(size)) return reply(400,{error:'Choose a valid theme and board size.'});
      room.theme=theme; room.size=size;
    }
    if (room.gameId==='sweets' && body.theme!==undefined) {
      if (!['candy','fruit'].includes(body.theme)) return reply(400,{error:'Choose Candy or Fruit.'});
      room.theme=body.theme;
    }
    room.totalRounds = totalRounds;
    room.maxPlayers = maxPlayers; room.roundDuration = roundSeconds * 1000; broadcast(room);
    return reply(200, { ok: true, room: publicRoom(room) });
  }
  if (room.status !== 'playing' || body.roundId !== room.roundId || Date.now() >= room.roundEndsAt) return reply(409, { error: 'This round has already ended' });
  if (room.gameId==='memory') {
    const result=memory.play(room,player,action,body);
    if (result.status===200) broadcast(room,result.private ? player.id : undefined);
    return result;
  }
  if (room.gameId==='sweets') {
    if (action==='blind') return useBlind(room,player,body);
    if (action!=='tiles') return reply(400,{error:'Choose a Sweet Swap action.'});
    if (room.activeBlinds.some(b=>b.targetId===player.id && b.endsAt>Date.now()))
      return reply(409,{error:'Your board is blinded. Try again when it clears.'});
    const result=sweets.turn(player.sweets,body);
    if (result.error) return reply(409,{error:result.error});
    player.sweets=result.board;
    player.score+=result.points;
    broadcast(room);
    return reply(200,{points:result.points,waves:result.waves,rescued:result.rescued,
      sweetBoard:{cells:result.board.cells,revision:result.board.revision}});
  }
  if (room.gameId === 'blocks') {
    const board = player.board;
    if (!board.active) return reply(409, {error:'Your stack is full. Wait for the next round.'});
    if (action === 'move') {
      if (!['left','right','down','rotate','hardDrop'].includes(body.action)) return reply(400, {error:'Unknown move'});
      if (body.serial === board.active.serial) {
        const pending = board.pending;
        const points = blocks.move(board, room.deck, body.action);
        player.score += points;
        broadcast(room, points || !board.active || pending !== board.pending ? null : player.id);
      }
      return reply(200, {ok:true});
    }
    if (action === 'gift') {
      const target = room.players.get(body.targetId);
      if (!target || target === player || !target.online || !target.board.active || target.board.pending)
        return reply(409, {error:'Choose an active opponent with an open next slot'});
      if (player.giftUsed || body.serial !== board.active.serial)
        return reply(409, {error:'The gift or selected piece is no longer available'});
      target.board.pending = board.active.type;
      player.giftUsed = true;
      room.giftEvents.unshift({from:player.name, to:target.name, type:board.active.type, at:Date.now()});
      blocks.spawn(board, room.deck);
      broadcast(room);
      return reply(200, {ok:true});
    }
    if (action !== 'blind') return reply(400, {error:'Choose a Block Relay action'});
  }
  if (room.gameId === 'sketch') {
    const drawing = room.drawing;
    if (action === 'stroke') {
      if (drawing.artist !== player.id) return reply(403, {error: 'Only the artist can draw'});
      const points = body.points;
      if (!Array.isArray(points) || points.length < 1 || points.length > 256 ||
          !points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isInteger(n) && n >= 0 && n <= 1000)))
        return reply(400, {error: 'Invalid stroke'});
      if (drawing.strokes.length >= 200) return reply(409, {error: 'The sketchbook is full for this round'});
      drawing.strokes.push(points);
    } else if (action === 'word') {
      if (drawing.artist === player.id || player.found.size) return reply(403, {error: 'Wait for the next round'});
      const guess = String(body.word || '').trim().slice(0, 40);
      if (!guess) return reply(400, {error: 'Enter a guess'});
      const solved = guess.toLowerCase() === drawing.word;
      if (solved) { player.score++; player.found.add('word'); }
      drawing.guesses.unshift({name: player.name, text: solved ? 'guessed the word!' : guess});
      drawing.guesses = drawing.guesses.slice(0, 8);
    } else return reply(400, {error: 'Choose a Sketch Club action'});
    broadcast(room);
    return reply(200, {ok: true});
  }
  if (!['guess', 'blind'].includes(action)) return reply(400, {error: 'Choose a Diff Party action'});
  if (action==='blind') return useBlind(room,player,body);
  const x = Number(body.x), y = Number(body.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return reply(400, { error: 'Invalid click position' });
  const level = LEVELS[room.levelIndex];
  const spotIndex = level.spots.findIndex(([sx, sy, radius]) => Math.hypot(x - sx, y - sy) <= radius);
  if (spotIndex < 0) return reply(200, { hit: false });
  if (player.found.has(spotIndex)) return reply(200, { hit: false, duplicate: true });
  player.found.add(spotIndex); player.score += 1; broadcast(room);
  return reply(200, { hit: true, x: level.spots[spotIndex][0], y: level.spots[spotIndex][1] });
}
module.exports = {games, LEVELS, cleanName, validRounds, maxRounds, id, createRoom, joinRoom, play, publicRoom, broadcast, nextRound};
