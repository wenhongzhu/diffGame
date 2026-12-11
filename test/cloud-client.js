// Exercise the actual browser input adapter without a network or wall-clock timer.
const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const engine = require('../blocks');
const deck = ['T','I'];
const room = {id:'ABCDEF', status:'playing',gameId:'blocks',roundId:'one',
  roundEndsAt:Date.now()+300000,serverAt:0,board:{...engine.view({board:engine.newBoard(deck)},deck),startedAt:0}};
const messages = [];
class WS {
  static OPEN=1;
  readyState=1;
  send(raw){messages.push(JSON.parse(raw));}
}
const ctx = vm.createContext({BlockEngine:engine, state:{room},location:new URL('https://example.test'),
  URL, URLSearchParams,WebSocket:WS,structuredClone,performance:{now:()=>0},setInterval(){},renderRelay(){},$:()=>({})});
vm.runInContext(fs.readFileSync(require.resolve('../public/cloud-client.js'),'utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
run("roomSocket.open(); localPiece.sync(state.room); localPiece.input('left'); localPiece.input('rotate'); localPiece.paint()");
assert.equal(messages.length,0);
run("localPiece.input('hardDrop'); localPiece.paint()");
assert.equal(messages.length,1);
assert.deepEqual(messages[0].body.moves,[[0,'left'],[0,'rotate'],[0,'hardDrop']]);
console.log('Browser movement stays local until the piece locks.');
