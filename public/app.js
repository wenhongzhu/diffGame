const $ = selector => document.querySelector(selector);
const state = { mode: 'create', playerId: null, playerToken: null, room: null, source: null, markers: [], renderedRound: null, completedRound: null, toastTimer: null };
const palette = ['#ffc843', '#55c6a9', '#ff826b', '#83b4ff', '#c895e8'];

function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[c])); }
function show(id) { ['library','landing','lobby','game','sketch','blocks','sweets','memory','results'].forEach(name => $('#' + name).classList.toggle('hidden', name !== id)); }
function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('show'), 1800); }
async function request(url, options = {}) {
  if (state.room?.transport === 'websocket' && url.startsWith('/api/rooms/')) {
    return roomSocket.send(url.split('/').pop(),JSON.parse(options.body));
  }
  const response = await fetch(url, { ...options, headers: { 'Content-Type':'application/json', ...(options.headers || {}) } });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Request failed'); return data;
}

document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  state.mode = tab.dataset.tab; document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
  $('#createRoundsField').classList.toggle('hidden', state.mode !== 'create');
  $('#createRounds').disabled = state.mode !== 'create';
  $('#roomField').classList.toggle('hidden', state.mode !== 'join'); $('#submitText').textContent = state.mode === 'join' ? 'Join this room' : 'Create a new room'; $('#formError').textContent = '';
}));

$('#entryForm').addEventListener('submit', async event => {
  event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true; $('#formError').textContent = '';
  try {
    const name = $('#nameInput').value;
    const data = state.mode === 'create'
      ? await request('/api/rooms', { method:'POST', body:JSON.stringify({ name, gameId:selectedGame.id, totalRounds:$('#createRounds').valueAsNumber }) })
      : await request('/api/join', { method:'POST', body:JSON.stringify({ name, roomId:$('#roomInput').value }) });
    state.playerId = data.playerId; state.playerToken = data.playerToken; state.room = data.room; history.replaceState(null, '', `?room=${data.room.id}`); connect(); render(data.room);
  } catch (error) { $('#formError').textContent = error.message; } finally { button.disabled = false; }
});

function connect() {
  if (state.room.transport === 'websocket') return roomSocket.open();
  state.source?.close();
  state.source = new EventSource(`/api/events?roomId=${state.room.id}&playerToken=${state.playerToken}`);
  state.source.onmessage = event => render(JSON.parse(event.data));
  state.source.onerror = () => toast('Reconnecting…');
}

function render(room) {
  state.room = room; $('#roomPill').classList.remove('hidden'); $('#roomCode').textContent = room.id; $('#bigCode').textContent = room.id;
  const game = catalog.find(game => game.id === (room.gameId || 'diff'));
  $('#lobbyTitle').textContent = game.name;
  document.title = game.name + ' · SocialGames';
  if (room.status === 'finished') {
    show('results');
    $('#matchSummary').textContent = game.name + ' · ' + room.totalRounds + (room.totalRounds === 1 ? ' round' : ' rounds');
    $('#finalScores').innerHTML = room.players.map(p => `<li>${escapeHtml(p.name)} <strong>${p.score} pts</strong></li>`).join('');
  } else if (room.status === 'waiting') renderLobby(room);
  else if (room.gameId === 'sketch') { show('sketch'); renderDrawing(room); }
  else if (room.gameId === 'blocks') { show('blocks'); renderRelay(room); }
  else if (room.gameId === 'sweets') { show('sweets'); renderSweets(room); }
  else if (room.gameId === 'memory') { show('memory'); renderMemory(room); }
  else renderGame(room);
}

function renderLobby(room) {
  show('lobby'); const isHost = room.hostId === state.playerId;
  document.querySelectorAll('.host-only').forEach(element => element.classList.toggle('hidden', !isHost));
  document.querySelectorAll('.guest-only').forEach(element => element.classList.toggle('hidden', isHost));
  $('#lobbyPlayers').innerHTML = room.players.map(p => `<span class="player-chip ${p.id === state.playerId ? 'me':''}">${escapeHtml(p.name)}${p.id === room.hostId ? ' · Host':''}</span>`).join('');
  $('#maxPlayersInput').value = room.maxPlayers; $('#maxPlayersValue').textContent = room.maxPlayers;
  const timeInput = $('#roundTimeInput');
  const duration = catalog.find(game => game.id === room.gameId)?.defaultRoundSeconds;
  if (duration && !timeInput.querySelector(`option[value="${duration}"]`)) {
    timeInput.add(new Option(`${duration / 60} minutes`, duration));
  }
  timeInput.value = String(room.roundDuration / 1000);
  $('#maxPlayersInput').disabled = !isHost; $('#roundTimeInput').disabled = !isHost;
  $('#roomRounds').value = room.totalRounds;
  $('#roomRounds').disabled = !isHost;
  $('#sweetThemeField').classList.toggle('hidden', room.gameId!=='sweets');
  if (room.gameId==='sweets') { $('#sweetTheme').value=room.theme; $('#sweetTheme').disabled=!isHost; }
  $('#memorySettings').classList.toggle('hidden',room.gameId!=='memory');
  if (room.gameId==='memory') {
    $('#memorySettings').disabled=!isHost;
    $('#memoryTheme').value=room.theme;
    $('#memorySize').value=room.size;
  }
}

$('#maxPlayersInput').addEventListener('input', event => { $('#maxPlayersValue').textContent = event.target.value; });
$('#settingsForm').addEventListener('submit', async event => {
  event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true;
  try {
    await request(`/api/rooms/${state.room.id}/settings`, { method:'POST', body:JSON.stringify({
      playerToken:state.playerToken, maxPlayers:Number($('#maxPlayersInput').value), roundSeconds:Number($('#roundTimeInput').value), totalRounds:$('#roomRounds').valueAsNumber,
      ...(state.room.gameId==='sweets' && {theme:$('#sweetTheme').value}),
      ...(state.room.gameId==='memory' && {theme:$('#memoryTheme').value,size:Number($('#memorySize').value)})
    }) });
    toast('Room settings saved');
  } catch (e) { toast(e.message); } finally { button.disabled = false; }
});

$('#startButton').addEventListener('click', async () => {
  $('#startButton').disabled = true; try { await request(`/api/rooms/${state.room.id}/start`, { method:'POST', body:JSON.stringify({ playerToken:state.playerToken }) }); } catch (e) { toast(e.message); $('#startButton').disabled = false; }
});

function renderGame(room) {
  show('game'); $('#roundNumber').textContent = `${room.roundNumber} / ${room.totalRounds} · ${room.level.difficulty}`; $('#levelTitle').textContent = room.level.title;
  if (state.renderedRound !== room.roundId) {
    state.renderedRound = room.roundId; state.completedRound = null; state.markers = []; $('#markers').innerHTML = '';
    $('#leftArt').innerHTML = artwork(room.level.id, false); $('#rightArt').innerHTML = artwork(room.level.id, true); toast(`Round ${room.roundNumber} · ${room.level.title}`);
  }
  const me = room.players.find(p => p.id === state.playerId); $('#onlineCount').textContent = room.players.filter(p => p.online).length;
  $('#scores').innerHTML = room.players.map((p, index) => `<div class="score-row"><span class="rank">${String(index+1).padStart(2,'0')}</span><div class="player-name"><span class="avatar" style="float:left;margin-right:8px;background:${palette[index%palette.length]}">${escapeHtml(p.name.slice(0,1))}</span>${escapeHtml(p.name)}${p.id === state.playerId ? ' (you)':''}<small>This round ${p.roundScore}/${room.level.total}</small></div><div class="score-actions"><span class="points">${p.score}</span>${p.id !== state.playerId ? `<button class="blind-button" data-target="${p.id}" ${me?.blindReady === false ? 'disabled':''}>Blind 5s</button>`:''}</div></div>`).join('');
  $('#blindEvents').innerHTML = room.blindEvents.length ? room.blindEvents.map(event => `<p class="event"><b>${escapeHtml(event.actorName)}</b> blinded <strong>${escapeHtml(event.targetName)}</strong></p>`).join('') : '<p>No blinds yet. Stay alert.</p>';
  if (me && me.roundScore === room.level.total && state.completedRound !== room.roundId) { state.completedRound = room.roundId; toast('Brilliant—all differences found!'); }
  renderDiffClock(room);
}

function renderDiffClock(room) {
  const remaining = Math.max(0, room.roundEndsAt - Date.now()); const seconds = Math.ceil(remaining / 1000);
  const minutes = Math.floor(seconds / 60), secs = seconds % 60;
  $('#timerText').textContent = `${String(minutes).padStart(2,'0')}:${String(secs).padStart(2,'0')}`; $('#timerBar').style.width = `${remaining / room.roundDuration * 100}%`; $('#timer').classList.toggle('danger', seconds <= 10);
  const myBlinds = room.activeBlinds.filter(blind => blind.targetId === state.playerId);
  const blindEndsAt = myBlinds.reduce((latest, blind) => Math.max(latest, blind.endsAt), 0);
  const isBlinded = blindEndsAt > Date.now();
  $('#boards').classList.toggle('blinded', isBlinded); $('#blindOverlay').classList.toggle('hidden', !isBlinded);
  if (isBlinded) $('#blindCountdown').textContent = Math.max(1, Math.ceil((blindEndsAt - Date.now()) / 1000));
}

$('#scores').addEventListener('click', async event => {
  const button = event.target.closest('.blind-button'); if (!button) return; button.disabled = true;
  try {
    await request(`/api/rooms/${state.room.id}/blind`, { method:'POST', body:JSON.stringify({ playerToken:state.playerToken, roundId:state.room.roundId, targetId:button.dataset.target }) });
    const target = state.room.players.find(player => player.id === button.dataset.target); toast(`${target?.name || 'Player'} is blinded for 5 seconds!`);
  } catch (e) { toast(e.message); }
});

$('#rightArt').addEventListener('click', async event => {
  if (!state.room?.level) return; const box = event.currentTarget.getBoundingClientRect(); const x = (event.clientX-box.left)/box.width*100, y=(event.clientY-box.top)/box.height*100;
  try {
    const result = await request(`/api/rooms/${state.room.id}/guess`, { method:'POST', body:JSON.stringify({ playerToken:state.playerToken, roundId:state.room.roundId, x, y }) });
    if (result.hit) { addMarker(result.x, result.y); toast('+1 Difference found!'); }
    else { $('.interactive').classList.remove('shake'); void $('.interactive').offsetWidth; $('.interactive').classList.add('shake'); }
  } catch (e) { toast(e.message); }
});

function addMarker(x,y) { state.markers.push([x,y]); const marker=document.createElement('i'); marker.className='marker'; marker.style.left=x+'%'; marker.style.top=y+'%'; $('#markers').appendChild(marker); }
function copy(text) { navigator.clipboard?.writeText(text).then(()=>toast('Copied!')).catch(()=>toast('Copy failed—please copy it manually')); }
$('#copyRoom').addEventListener('click',()=>copy(state.room?.id||''));
$('#copyInvite').addEventListener('click',()=>copy(`Play ${$('#lobbyTitle').textContent} with me on SocialGames!\n${location.origin}/?room=${state.room.id}`));

const common = (sky,ground) => `<rect width="400" height="300" fill="${sky}"/><rect y="190" width="400" height="110" fill="${ground}"/><path d="M0 205 Q70 180 145 207T290 202T400 205V300H0Z" fill="#76c987"/>`;
function artwork(level, changed) {
  if (level.startsWith('story-')) return `<img draggable="false" alt="${changed ? 'Comparison illustration' : 'Original illustration'}" src="/illustrations/${level}/${changed ? 'alternate' : 'original'}.svg">`;
  const frame = body => `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg">${body}<rect x="4" y="4" width="392" height="292" rx="12" fill="none" stroke="#20201d" stroke-width="4"/></svg>`;
  if(level==='park') return frame(`${common('#9ad8ef','#e6c77a')}<circle cx="68" cy="72" r="25" fill="${changed?'#ff826b':'#ffc843'}"/><g stroke="#fff7cd" stroke-width="5"><path d="M68 34V17"/><path d="M31 72H14"/><path d="M105 72h17"/></g><path d="M182 58q20-22 40 0q27-12 37 13h-97q3-10 20-13" fill="${changed?'#dedede':'white'}"/><rect x="302" y="77" width="7" height="118" fill="#6e4b36"/><circle cx="306" cy="70" r="${changed?33:42}" fill="#55b36e"/><path d="M92 234h125" stroke="#694939" stroke-width="10"/><path d="M108 234v38m92-38v38" stroke="#694939" stroke-width="7"/><circle cx="108" cy="198" r="18" fill="#ff7355"/><circle cx="108" cy="198" r="${changed?6:10}" fill="#ffe398"/><path d="M108 216v18" stroke="#4d7a45" stroke-width="5"/><path d="M280 226q23-25 46 0q-7 25-23 25q-17 0-23-25" fill="#f4ca4f"/><circle cx="291" cy="222" r="3"/><path d="M326 226l13 6-13 5" fill="#f68a55"/>${changed?'':'<path d="M303 251v13" stroke="#d77b33" stroke-width="4"/>'}<path d="M68 160q28-48 56 0v45H68Z" fill="#799bd8"/><circle cx="96" cy="130" r="16" fill="#d99a72"/>`);
  if(level==='ocean') return frame(`<rect width="400" height="300" fill="#8bd5ee"/><circle cx="60" cy="65" r="28" fill="#ffd14d"/>${changed?'':'<g stroke="#fff2aa" stroke-width="5"><path d="M60 26V10"/><path d="M21 65H6"/></g>'}<path d="M0 170q50-30 100 0t100 0t100 0t100 0v130H0Z" fill="#39aaca"/><path d="M0 211q50-25 100 0t100 0t100 0t100 0" fill="none" stroke="white" stroke-width="7"/><path d="M145 200h102l-20 35h-65Z" fill="${changed?'#b66a4f':'#fff5df'}"/><path d="M195 95v106" stroke="#654536" stroke-width="6"/><path d="M198 105l64 63h-64Z" fill="${changed?'#ff7355':'#fff8df'}"/><path d="M198 107l-50 59h50Z" fill="#ffc843"/>${changed?'<circle cx="324" cy="65" r="13" fill="#fff"/>':'<path d="M302 60q16-18 32 0q20-10 28 10h-74q3-8 14-10" fill="#fff"/>'}<path d="M84 229q20-23 41 0q-6 23-21 23q-14 0-20-23" fill="#f4ca4f"/>${changed?'':'<circle cx="95" cy="224" r="3"/>'}<path d="M125 229l12 6-12 5" fill="#f1744f"/><circle cx="112" cy="97" r="12" fill="#ff7355"/><path d="M112 109q-3 24-15 38" fill="none" stroke="#555" stroke-width="2"/>`);
  if(level==='space') return frame(`<rect width="400" height="300" fill="#1b2348"/><g fill="#fff4ba"><circle cx="68" cy="68" r="${changed?3:7}"/><circle cx="193" cy="43" r="4"/><circle cx="323" cy="76" r="5"/><circle cx="352" cy="132" r="3"/><circle cx="112" cy="130" r="3"/></g><circle cx="315" cy="225" r="56" fill="#7a8de0"/><path d="M266 213q45-24 99 1" fill="none" stroke="${changed?'#ff826b':'#a8b6ff'}" stroke-width="12"/><ellipse cx="191" cy="128" rx="48" ry="22" fill="#55c6a9"/><ellipse cx="191" cy="128" rx="70" ry="10" fill="none" stroke="#ffc843" stroke-width="6"/>${changed?'':'<circle cx="178" cy="120" r="5" fill="#182044"/>'}<path d="M76 226l45-83 45 83Z" fill="#f2f0e8"/><path d="M121 143l-10 83h20Z" fill="#ff7355"/><circle cx="121" cy="178" r="13" fill="#83b4ff"/>${changed?'<path d="M76 226l-20 23 30-9" fill="#ffc843"/>':''}<path d="M268 91q23-35 46 0q-8 23-23 23q-15 0-23-23" fill="${changed?'#ff826b':'#c895e8'}"/><path d="M291 114v30" stroke="#fff" stroke-width="3"/>`);
  return frame(`${common('#b5ddcc','#74624a')}<path d="M20 197L70 72l50 125M280 197l54-137 46 137" fill="#3d7959"/><circle cx="66" cy="75" r="${changed?18:27}" fill="#4f9368"/><circle cx="330" cy="67" r="31" fill="${changed?'#79a64f':'#4f9368'}"/><path d="M125 260l58-91 65 91Z" fill="${changed?'#ff826b':'#ffc843'}"/><path d="M183 169v91" stroke="#624738" stroke-width="5"/>${changed?'':'<circle cx="75" cy="145" r="9" fill="#fff"/>'}<path d="M62 232h44" stroke="#533b2d" stroke-width="7"/><path d="M75 232l-18 34m36-34 18 34" stroke="#533b2d" stroke-width="5"/><path d="M280 246q18-30 36 0Z" fill="#ff7355"/>${changed?'<path d="M280 246h36" stroke="#ffc843" stroke-width="5"/>':''}<circle cx="190" cy="68" r="24" fill="#fff4cf"/><path d="M190 44v48M166 68h48" stroke="#8b6c50" stroke-width="4"/>`);
}

let catalog, selectedGame;
async function openLibrary() {
  catalog = await request('/games.json');
  const params = new URLSearchParams(location.search);
  selectedGame = catalog.find(game => game.id === params.get('game'));
  const joining = params.has('join') || params.has('room');
  if (joining || selectedGame) {
    $('#createRounds').value = selectedGame?.defaultRounds ?? 10;
    show('landing');
    $('#entryTitle').textContent = selectedGame?.name || 'Join a room';
    $('#entryDescription').textContent = selectedGame?.description || 'Enter your nickname and the room code from your host.';
    if (joining) {
      $('.tabs').classList.add('hidden');
      document.querySelector('[data-tab="join"]').click();
      $('#roomInput').value = (params.get('room') || '').toUpperCase();
      $('#roomInput').required = true;
    }
    return;
  }
  $('#gameList').innerHTML = catalog.map(game => `<a class="game-tile" href="?game=${game.id}"><span class="cover ${game.id}" aria-hidden="true">${game.icon}</span><div><small>${game.category}</small><h3>${game.name}</h3><p>${game.description}</p><small>${game.players}</small></div><span aria-hidden="true">↗</span></a>`).join('');
}
openLibrary().catch(() => { $('#gameList').textContent = 'The game library could not load. Refresh to try again.'; });
