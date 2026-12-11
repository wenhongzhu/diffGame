const assert = require('assert');
process.env.PORT = '0';
process.env.ROUND_MS = '30000';
const { server, rooms } = require('../server');

async function run() {
  await new Promise(resolve => server.listening ? resolve() : server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (url, body) => {
    const response = await fetch(base + url, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
    return { status:response.status, data:await response.json() };
  };

  const created = await post('/api/rooms', { name:'Host' });
  assert.equal(created.status, 201);
  assert.equal(created.data.room.status, 'waiting');
  assert.equal(created.data.room.maxPlayers, 12);
  assert.equal(created.data.room.totalRounds, 10);
  for (const totalRounds of [0, 25, 1.5, '3', null]) {
    assert.equal((await post('/api/rooms', {name:'Host', totalRounds})).status, 400);
  }
  const roomId = created.data.room.id, hostToken = created.data.playerToken;

  const joined = await post('/api/join', { name:'Player Two', roomId });
  assert.equal(joined.status, 200);
  const guestSettings = await post(`/api/rooms/${roomId}/settings`, { playerToken:joined.data.playerToken, maxPlayers:3, roundSeconds:10 });
  assert.equal(guestSettings.status, 403);
  const tooSmall = await post(`/api/rooms/${roomId}/settings`, { playerToken:hostToken, maxPlayers:1, roundSeconds:10 });
  assert.equal(tooSmall.status, 400);
  const settings = await post(`/api/rooms/${roomId}/settings`, { playerToken:hostToken, maxPlayers:3, roundSeconds:10, totalRounds:2 });
  assert.equal(settings.status, 200);
  assert.equal(settings.data.room.maxPlayers, 3);
  assert.equal(settings.data.room.roundDuration, 10_000);
  const third = await post('/api/join', { name:'Player Three', roomId });
  assert.equal(third.status, 200);
  const full = await post('/api/join', { name:'Player Four', roomId });
  assert.equal(full.status, 409);

  const deniedStart = await post(`/api/rooms/${roomId}/start`, { playerToken:joined.data.playerToken });
  assert.equal(deniedStart.status, 403);
  const started = await post(`/api/rooms/${roomId}/start`, { playerToken:hostToken });
  assert.equal(started.status, 200);
  const room = rooms.get(roomId);

  const blindStartedAt = Date.now();
  const blind = await post(`/api/rooms/${roomId}/blind`, { playerToken:hostToken, roundId:room.roundId, targetId:joined.data.playerId });
  assert.equal(blind.status, 200);
  assert(blind.data.endsAt - blindStartedAt >= 4_900 && blind.data.endsAt - blindStartedAt <= 5_100);
  assert.equal(room.blindEvents[0].actorName, 'Host');
  assert.equal(room.blindEvents[0].targetName, 'Player Two');
  const repeatedBlind = await post(`/api/rooms/${roomId}/blind`, { playerToken:hostToken, roundId:room.roundId, targetId:third.data.playerId });
  assert.equal(repeatedBlind.status, 409);

  const miss = await post(`/api/rooms/${roomId}/guess`, { playerToken:hostToken, roundId:room.roundId, x:99, y:99 });
  assert.equal(miss.data.hit, false);
  const hit = await post(`/api/rooms/${roomId}/guess`, { playerToken:hostToken, roundId:room.roundId, x:17, y:24 });
  assert.equal(hit.data.hit, true);
  const duplicate = await post(`/api/rooms/${roomId}/guess`, { playerToken:hostToken, roundId:room.roundId, x:17, y:24 });
  assert.equal(duplicate.data.duplicate, true);
  const lockedSettings = await post(`/api/rooms/${roomId}/settings`, { playerToken:hostToken, maxPlayers:4, roundSeconds:30 });
  assert.equal(lockedSettings.status, 409);

  const firstRound = room.roundId;
  room.roundEndsAt = Date.now();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.notEqual(room.roundId, firstRound);
  assert.equal(room.players.get(created.data.playerId).blindUsed, false);
  assert.equal(room.activeBlinds.length, 0);
  assert.equal(room.levelIndex, 23);
  room.roundEndsAt = Date.now();
  const {data: artist} = await post('/api/rooms', {name:'Alice', gameId:'sketch', totalRounds:2});
  const url = '/api/rooms/' + artist.room.id;
  assert.equal((await post(url + '/start', {playerToken:artist.playerToken})).status, 409);
  const {data: guest} = await post('/api/join', {name:'Sam', roomId:artist.room.id});
  const {data: session} = await post(url + '/start', {playerToken:artist.playerToken});
  const {roundId, drawing} = session.room;
  assert.ok(drawing.word);
  const points = [[22, 10], [500, 60]];
  assert.equal((await post(url + '/stroke', {roundId, points, playerToken:guest.playerToken})).status, 403);
  assert.equal((await post(url + '/stroke', {roundId, points, playerToken:artist.playerToken})).status, 200);
  const guestStream = await fetch(base + '/api/events?roomId=' + artist.room.id + '&playerToken=' + guest.playerToken);
  const reader = guestStream.body.getReader();
  const packet = new TextDecoder().decode((await reader.read()).value);
  const view = JSON.parse(packet.split('\n')[0].slice(6));
  assert.equal(view.drawing.word, undefined);
  assert.deepEqual(view.drawing.strokes[0], points);
  const guess = {roundId, word:drawing.word, playerToken:guest.playerToken};
  assert.equal((await post(url + '/word', guess)).status, 200);
  assert.equal((await post(url + '/word', guess)).status, 403);
  const sketchRoom = rooms.get(artist.room.id);
  assert.equal(sketchRoom.players.get(guest.playerId).score, 1);
  sketchRoom.roundEndsAt = Date.now();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(sketchRoom.drawing.artist, guest.playerId);
  assert.equal(room.status, 'finished');
  assert.equal(room.roundNumber, 2);
  assert.equal(room.players.get(created.data.playerId).score, 1);
  sketchRoom.roundEndsAt = Date.now();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(sketchRoom.status, 'finished');
  for (const level of require('../scenes')) {
    for (const variant of ['original', 'alternate']) {
      const asset = await fetch(base + '/illustrations/' + level.id + '/' + variant + '.svg');
      assert.equal(await asset.text(), level[variant]);
    }
  }
  await reader.cancel();
  const {data: sender} = await post('/api/rooms', {name:'Taylor',gameId:'blocks'});
  assert.equal(sender.room.totalRounds,1);
  assert.equal(sender.room.roundDuration,300_000);
  const relayUrl = '/api/rooms/' + sender.room.id;
  const relaySettings = await post(relayUrl + '/settings', {playerToken:sender.playerToken, maxPlayers:12, roundSeconds:300, totalRounds:2});
  assert.equal(relaySettings.status,200);
  const {data: receiver} = await post('/api/join',{name:'Sam',roomId:sender.room.id});
  const relay = rooms.get(sender.room.id);
  const action = (who, route, extra = {}) => post(relayUrl + '/' + route, {
    playerToken:who.playerToken, roundId:relay.roundId,
    serial:relay.players.get(who.playerId).board?.active?.serial, ...extra
  });
  const start = await action(sender,'start');
  const from = relay.players.get(sender.playerId), to = relay.players.get(receiver.playerId);
  assert.deepEqual(start.data.room.board.active,to.board.active);
  const first = to.board.active.type, initialX = to.board.active.x;
  await action(sender,'move',{action:'right'});
  assert.equal(from.board.active.x,initialX+1);
  assert.equal(to.board.active.x,initialX);
  assert.equal((await action(sender,'gift',{targetId:sender.playerId})).status,409);
  assert.equal((await action(sender,'gift',{targetId:receiver.playerId})).status,200);
  assert.equal(from.board.active.serial,2);
  assert.equal(to.board.pending,first);
  assert.equal((await action(sender,'blind',{targetId:receiver.playerId})).status,200);
  assert.equal((await action(receiver,'move',{action:'hardDrop'})).status,200);
  assert.equal(to.board.active.serial,2);
  await action(receiver,'move',{action:'hardDrop',serial:1});
  assert.equal(to.board.active.serial,2);
  assert.equal(to.board.active.type,first);
  assert.equal(to.board.cursor,1);
  while(to.board.active.serial === 2) await action(receiver,'move',{action:'down'});
  assert.equal(to.board.active.type,from.board.active.type);
  assert.equal((await action(sender,'gift',{targetId:receiver.playerId})).status,409);
  relay.roundEndsAt = Date.now();
  await new Promise(resolve => setTimeout(resolve,200));
  assert.equal(relay.roundNumber,2);
  assert.equal((await action(sender,'gift',{targetId:receiver.playerId})).status,409);
  relay.roundEndsAt = Date.now();
  await new Promise(resolve => setTimeout(resolve,200));
  assert.equal(relay.status,'finished');
  assert.equal((await action(sender,'move',{action:'left'})).status,409);
  console.log('✓ Block Relay inputs, blind, next-piece gift, match limit and time limit');
  for (const entry of ['/?game=diff', '/?game=sketch', '/?room=ABCDEF']) {
    assert.equal((await fetch(base + entry)).status, 200);
  }
  assert.equal((await (await fetch(base + '/games.json')).json()).length >= 2, true);
  console.log('✓ Game selection, private prompts, drawing, guessing and artist rotation pass');
  console.log('✓ Rooms, settings, scoring, blinds, and round rotation all pass');
}

run().then(() => { server.close(); server.closeAllConnections?.(); }).catch(error => {
  console.error(error); server.close(); server.closeAllConnections?.(); process.exitCode = 1;
});
