const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_ROUND_MS = Number(process.env.ROUND_MS || 30_000);
const publicDir = path.join(__dirname, 'public');
const rooms = new Map();
const blocks = require('./blocks');
const {games, LEVELS, cleanName, validRounds, maxRounds, id, createRoom, joinRoom, play, publicRoom, broadcast, nextRound} = require('./game-core');

function sendJson(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(json) });
  res.end(json);
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20_000) throw new Error('Request is too large');
  }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw new Error('Invalid request format'); }
}

function getContext(roomId, playerToken) {
  const room = rooms.get(String(roomId || '').toUpperCase());
  const player = room ? [...room.players.values()].find(candidate => candidate.token === playerToken) : null;
  return { room, player };
}

function serveStatic(req, res) {
  const pathname = new URL(req.url, 'http://local').pathname;
  const urlPath = pathname === '/' ? '/index.html' : pathname;
  const file = path.resolve(publicDir, '.' + urlPath);
  if (!file.startsWith(publicDir + path.sep)) return sendJson(res, 403, { error: 'Access denied' });
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'Page not found' });
    const ext = path.extname(file);
    const types = { '.json':'application/json', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}

async function api(req, res, url) {
  try {
    if (req.method === 'POST' && url.pathname === '/api/rooms') {
      const body = await readJson(req); const name = cleanName(body.name);
      if (!name) return sendJson(res, 400, { error: 'Please enter a nickname' });
      const gameId = body.gameId ?? 'diff';
      const game = games.find(entry => entry.id === gameId);
      if (!game) return sendJson(res, 400, {error: 'Unknown game'});
      const totalRounds = body.totalRounds === undefined ? (game.defaultRounds ?? 10) : body.totalRounds;
      if (!validRounds(totalRounds)) return sendJson(res, 400, {error: `Choose 1–${maxRounds} rounds`});
      let roomId;
      do roomId = id(6); while (rooms.has(roomId));
      const {room, playerId, playerToken} = createRoom(name, game, totalRounds, roomId, DEFAULT_ROUND_MS);
      rooms.set(roomId, room);
      return sendJson(res, 201, { room: publicRoom(room), playerId, playerToken });
    }

    if (req.method === 'POST' && url.pathname === '/api/join') {
      const body = await readJson(req); const name = cleanName(body.name); const room = rooms.get(String(body.roomId || '').trim().toUpperCase());
      if (!name) return sendJson(res, 400, { error: 'Please enter a nickname' });
      if (!room) return sendJson(res, 404, { error: 'Room not found' });
      const result = joinRoom(room, name);
      return sendJson(res, result.status, result.body);
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/(start|settings|guess|blind|stroke|word|move|gift|tiles|flip|power)$/);
    if (req.method === 'POST' && match) {
      const body = await readJson(req); const { room, player } = getContext(match[1], body.playerToken);
      if (!room || !player) return sendJson(res, 404, { error: 'Room or player not found' });
      const result = play(room, player, match[2], body);
      return sendJson(res, result.status, result.body);
    }

    if (req.method === 'GET' && url.pathname === '/api/events') {
      const { room, player } = getContext(url.searchParams.get('roomId'), url.searchParams.get('playerToken'));
      if (!room || !player) return sendJson(res, 404, { error: 'Room or player not found' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      const push = snapshot => res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
      room.clients.set(push, player.id); player.online = true; broadcast(room);
      res.on('close', () => { room.clients.delete(push); player.online = [...room.clients.values()].includes(player.id); broadcast(room); });
      return;
    }
    sendJson(res, 404, { error: 'Endpoint not found' });
  } catch (error) { sendJson(res, 400, { error: error.message || 'Request failed' }); }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const image = /^\/illustrations\/(story-\d+)\/(original|alternate)\.svg$/.exec(url.pathname);
  if (image) {
    const level = LEVELS.find(entry => entry.id === image[1]);
    if (!level) return sendJson(res, 404, {error:'Scene not found'});
    res.writeHead(200, {'Content-Type':'image/svg+xml'});
    return res.end(level[image[2]]);
  }
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  serveStatic(req, res);
});

const ticker = setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms) {
    room.activeBlinds = room.activeBlinds.filter(blind => blind.endsAt > now);
    if (room.status === 'playing' && now >= room.roundEndsAt) nextRound(room);
    else if (room.status === 'playing' && room.gameId === 'blocks') {
      if (now >= room.nextFall) {
        room.nextFall += 650;
        for (const p of room.players.values()) p.score += blocks.move(p.board, room.deck, 'down');
        broadcast(room);
      }
    } else if (room.status === 'playing' && now >= (room.nextUpdate || 0)) {
      room.nextUpdate = now + 1000;
      broadcast(room);
    }
    if (room.clients.size === 0 && [...room.players.values()].every(p => !p.online) && room.createdAt && now - room.createdAt > 3_600_000) rooms.delete(roomId);
  }
}, 100);
ticker.unref();

server.listen(PORT, () => console.log(`SocialGames is running at http://localhost:${server.address().port}`));

module.exports = { server, rooms, LEVELS };
