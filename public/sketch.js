const drawingCanvas = document.querySelector('#canvas');
const pen = drawingCanvas.getContext('2d');
let pencilStroke = null;
let pencilRound = null;

function ink(points) {
  const x = p => p[0] * drawingCanvas.width / 1000;
  const y = p => p[1] * drawingCanvas.height / 1000;
  pen.strokeStyle = pen.fillStyle = '#243d30';
  pen.lineWidth = 5;
  pen.lineCap = pen.lineJoin = 'round';
  pen.beginPath();
  if (points.length === 1) {
    pen.arc(x(points[0]), y(points[0]), 2.5, 0, Math.PI * 2);
    pen.fill();
    return;
  }
  pen.moveTo(x(points[0]), y(points[0]));
  for (const point of points.slice(1)) pen.lineTo(x(point), y(point));
  pen.stroke();
}

function paintDrawing() {
  pen.clearRect(0, 0, drawingCanvas.width, drawingCanvas.height);
  state.room.drawing.strokes.forEach(ink);
  if (pencilStroke) ink(pencilStroke);
}

function renderDrawing(room) {
  const drawing = room.drawing;
  const artist = room.players.find(p => p.id === drawing.artist);
  const isArtist = state.playerId === drawing.artist;
  const solved = room.players.find(p => p.id === state.playerId)?.roundScore > 0;
  if (pencilRound !== room.roundId) {
    pencilStroke = null;
    pencilRound = room.roundId;
    $('#wordInput').value = '';
  }
  $('#sketchRound').textContent = `Round ${room.roundNumber} / ${room.totalRounds}`;
  $('#sketchTimer').textContent = Math.max(0, Math.ceil((room.roundEndsAt - Date.now()) / 1000)) + 's';
  $('#artistHint').textContent = isArtist ? 'Draw a ' + drawing.word : solved ? 'You guessed it!' : (artist?.name || 'Your teammate') + ' is drawing';
  $('#guessWord').classList.toggle('hidden', isArtist || solved);
  $('#sketchScores').innerHTML = room.players.map(p => `<p>${escapeHtml(p.name)}<strong>${p.score}</strong></p>`).join('');
  $('#guesses').innerHTML = drawing.guesses.map(g => `<p><b>${escapeHtml(g.name)}</b> · ${escapeHtml(g.text)}</p>`).join('');
  paintDrawing();
}

function pencilPoint(event) {
  const rect = drawingCanvas.getBoundingClientRect();
  const normalize = value => Math.round(Math.min(1, Math.max(0, value)) * 1000);
  return [normalize((event.clientX - rect.left) / rect.width), normalize((event.clientY - rect.top) / rect.height)];
}

function sendSketch(action, data) {
  return request('/api/rooms/' + state.room.id + '/' + action, {
    method: 'POST',
    body: JSON.stringify({playerToken: state.playerToken, roundId: state.room.roundId, ...data})
  });
}

drawingCanvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || state.room?.drawing?.artist !== state.playerId) return;
  drawingCanvas.setPointerCapture(event.pointerId);
  pencilStroke = [pencilPoint(event)];
  ink(pencilStroke);
});
drawingCanvas.addEventListener('pointermove', event => {
  if (!pencilStroke || !event.isPrimary) return;
  const point = pencilPoint(event);
  ink([pencilStroke[pencilStroke.length - 1], point]);
  pencilStroke.push(point);
  if (pencilStroke.length === 256) {
    sendSketch('stroke', {points: pencilStroke}).catch(error => toast(error.message));
    pencilStroke = [point];
  }
});
drawingCanvas.addEventListener('lostpointercapture', event => {
  if (!pencilStroke || !event.isPrimary) return;
  sendSketch('stroke', {points: pencilStroke}).catch(error => toast(error.message));
  pencilStroke = null;
});
document.querySelector('#guessWord').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await sendSketch('word', {word: $('#wordInput').value});
    $('#wordInput').value = '';
  } catch (error) { toast(error.message); }
});
