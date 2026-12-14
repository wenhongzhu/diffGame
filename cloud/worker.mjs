import { DurableObject } from 'cloudflare:workers';
import core from '../game-core.js';
import engine from '../blocks.js';

const codePattern = /^[A-F0-9]{6}$/;
const error = (message, status) => Response.json({error:message}, {status});
const actions = new Set(['start','settings','guess','blind','gift','word','stroke','piece','tiles','flip','power']);
const inputs = new Set(['left','right','rotate','down','hardDrop']);
const hour = 3600000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const image = /^\/illustrations\/(story-\d+)\/(original|alternate)\.svg$/.exec(url.pathname);
    if (image) {
      const level = core.LEVELS.find(l => l.id === image[1]);
      return level ? new Response(level[image[2]], {headers:{'Content-Type':'image/svg+xml'}}) : error('Scene not found',404);
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const stub = code => env.ROOMS.get(env.ROOMS.idFromName(code));
    if (url.pathname === '/api/socket' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const code = url.searchParams.get('roomId');
      if (!codePattern.test(code)) return error('Invalid room',400);
      return stub(code).fetch(req);
    }
    if (req.method !== 'POST' || !['/api/rooms','/api/join'].includes(url.pathname)) return error('Unknown endpoint',404);
    let body;
    try { body = await req.json(); } catch { return error('Invalid JSON',400); }
    if (!body || typeof body !== 'object') return error('Invalid request',400);
    const name = core.cleanName(body.name);
    if (!name) return error('Enter a nickname',400);
    if (url.pathname === '/api/join') {
      const code = String(body.roomId || '').trim().toUpperCase();
      if (!codePattern.test(code)) return error('Room not found',404);
      return stub(code).fetch('https://room/join', {method:'POST', body:JSON.stringify({name})});
    }
    const game = core.games.find(g => g.id === (body.gameId ?? 'diff'));
    const rounds = body.totalRounds === undefined ? (game?.defaultRounds ?? 10) : body.totalRounds;
    if (!game || !core.validRounds(rounds)) return error('Invalid game or round count',400);
    for (let attempt=0; attempt<8; attempt++) {
      const code = core.id(6);
      const response = await stub(code).fetch('https://room/create', {method:'POST',
        body:JSON.stringify({name,gameId:game.id,rounds,code})});
      if (response.status !== 409) return response;
    }
    return error('Try creating the room again',503);
  }
};

export class GameRoom extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql = ctx.storage.sql;
    // Read on wake, without creating storage for lookups of unknown room codes.
    if (!this.sql.exec("SELECT name FROM sqlite_master WHERE name='snapshot'").toArray().length) return;
    const row = this.sql.exec('SELECT data FROM snapshot WHERE id=1').toArray()[0];
    if (!row) return;
    this.room = JSON.parse(row.data);
    this.room.players = new Map(this.room.players.map(p => [p.id,{...p,found:new Set(p.found)}]));
    this.room.clients = new Map();
  }
  save() {
    const r = this.room;
    const data = JSON.stringify({...r,clients:undefined, players:[...r.players.values()].map(p=>({...p,found:[...p.found]}))});
    this.sql.exec('INSERT OR REPLACE INTO snapshot (id,data) VALUES (1,?)',data);
  }
  schedule() {
    const r = this.room;
    return this.ctx.storage.setAlarm(r.status === 'playing' ? r.roundEndsAt : Date.now()+hour);
  }
  snapshot(playerId) {
    const room = core.publicRoom(this.room,playerId);
    room.transport = 'websocket';
    room.serverAt = Date.now();
    if (room.board) room.board.startedAt = this.room.players.get(playerId).pieceAt;
    return room;
  }
  sendState(only) {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== 1) continue;
      const playerId = ws.deserializeAttachment().playerId;
      if (!only || playerId === only) ws.send(JSON.stringify({state:this.snapshot(playerId)}));
    }
  }
  startClocks() {
    for (const p of this.room.players.values()) p.pieceAt = this.room.roundEndsAt-this.room.roundDuration;
  }
  // Resolve gravity for a player who stopped sending inputs (background tab or disconnect).
  catchUp(p, now) {
    while (p.board?.active && now-p.pieceAt >= 650) {
      const simulation = structuredClone(p.board);
      const serial = simulation.serial;
      let ticks=0, points=0;
      while ((ticks+1)*650 <= now-p.pieceAt && simulation.serial===serial) {
        points += engine.move(simulation,this.room.deck,'down');
        ticks++;
      }
      if (simulation.serial===serial) break;
      p.board=simulation;
      p.score+=points;
      p.pieceAt+=ticks*650;
    }
  }
  async advance() {
    const r=this.room;
    if (r?.status !== 'playing' || Date.now()<r.roundEndsAt) return;
    for (const p of r.players.values()) this.catchUp(p,r.roundEndsAt);
    core.nextRound(r);
    if (r.status==='playing') this.startClocks();
    this.save();
    await this.schedule();
    this.sendState();
  }
  async alarm() {
    if (!this.room) return;
    if (this.room.status==='playing') return this.advance();
    if (this.room.status==='waiting' && this.ctx.getWebSockets().length) return this.schedule();
    for (const ws of this.ctx.getWebSockets()) ws.close(1000,'Room expired');
    this.room=null;
    await this.ctx.storage.deleteAll();
  }
  async fetch(req) {
    const url=new URL(req.url);
    if (url.pathname==='/create') {
      const {name,gameId,rounds,code}=await req.json();
      if (this.room) return error('Code in use',409);
      const result=core.createRoom(name,core.games.find(g=>g.id===gameId),rounds,code);
      this.room=result.room;
      this.sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY,data TEXT NOT NULL)');
      this.save();
      await this.schedule();
      return Response.json({...result,room:this.snapshot(result.playerId)}, {status:201});
    }
    if (!this.room) return error('Room not found',404);
    if (url.pathname==='/join') {
      const {name}=await req.json();
      const result=core.joinRoom(this.room,name);
      if (result.status===200) {
        this.save(); this.sendState();
        result.body.room=this.snapshot(result.body.playerId);
      }
      return Response.json(result.body,{status:result.status});
    }
    const p=[...this.room.players.values()].find(p=>p.token===url.searchParams.get('playerToken'));
    if (!p) return error('Unknown player',403);
    await this.advance();
    if (this.room.status === 'playing' && !this.ctx.getWebSockets(p.id).some(s=>s.readyState===1)) this.catchUp(p,Date.now());
    const [client,server]=Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server,[p.id]);
    server.serializeAttachment({playerId:p.id});
    p.online=true;
    this.save(); this.sendState();
    return new Response(null,{status:101,webSocket:client});
  }
  async webSocketClose(ws) {
    ws.close(1000);
    if (!this.room) return;
    const p=this.room.players.get(ws.deserializeAttachment().playerId);
    p.online=this.ctx.getWebSockets(p.id).some(s=>s!==ws && s.readyState===1);
    this.save(); this.sendState();
  }
  async webSocketMessage(ws,raw) {
    let msg;
    try {
      if (typeof raw!=='string' || raw.length>20000) throw Error();
      msg=JSON.parse(raw);
      if (!actions.has(msg.action) || !Number.isSafeInteger(msg.id) || !msg.body || typeof msg.body!=='object') throw Error();
    } catch { ws.close(1008,'Invalid action'); return; }
    await this.advance();
    const r=this.room, p=r.players.get(ws.deserializeAttachment().playerId);
    let result;
    const now=Date.now();
    if (msg.action==='piece') result=this.commit(p,msg.body,now);
    else {
      result=core.play(r,p,msg.action,msg.body);
      if (result.status===200 && msg.action==='gift') p.pieceAt=now;
      if (result.status===200 && msg.action==='start') this.startClocks();
    }
    if (result.status===200) {
      this.save();
      if (msg.action==='start') await this.schedule();
    }
    const only=result.private || (msg.action==='piece' && !result.changed) ? p.id : undefined;
    this.sendState(result.status===200 ? only : p.id);
    ws.send(JSON.stringify({id:msg.id,status:result.status,body:result.body}));
  }
  commit(p,body,now) {
    const r=this.room, b=p.board, elapsed=now-p.pieceAt;
    const fail=message=>({status:409,body:{error:message}});
    if (r.status!=='playing' || now>=r.roundEndsAt || body.roundId!==r.roundId || !b?.active || body.serial!==b.serial) return fail('Piece changed');
    if (!Array.isArray(body.moves) || body.moves.length>512) return fail('Invalid input batch');
    let last=0;
    for (const entry of body.moves) {
      if (!Array.isArray(entry) || entry.length!==2) return fail('Invalid input');
      const [time,action]=entry;
      if (!inputs.has(action) || !Number.isInteger(time) || time<last || time>elapsed+120) return fail('Input timing changed');
      last=time;
    }
    const copy=structuredClone(b);
    const points=engine.replay(copy,r.deck,body.moves,Math.max(last,elapsed));
    if (copy.serial===b.serial) return fail('Piece is still falling');
    p.board=copy; p.score+=points; p.pieceAt=now;
    return {status:200,body:{ok:true},changed:!!points || !!b.pending || !copy.active};
  }
}
