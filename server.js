'use strict';
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true }, pingInterval: 25000, pingTimeout: 20000 });
const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const TURN_MS = 30000;
const rooms = new Map();
const dictionaryCache = new Map();
app.use(express.static('public'));
app.get('/health', (_req, res) => res.json({ ok: true, game: 'Word Chain Reaction' }));

function code() { return crypto.randomBytes(3).toString('hex').toUpperCase(); }
function cleanName(v) { return String(v || '').trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 18); }
function publicRoom(r) {
  return { code: r.code, hostId: r.hostId, status: r.status, players: r.players.map(p => ({ id: p.id, name: p.name, active: p.active, score: p.score, connected: p.connected })),
    currentWord: r.currentWord, requiredLetter: r.currentWord.slice(-1).toUpperCase(), currentPlayerId: r.currentPlayerId,
    deadline: r.deadline, usedWords: r.usedWords, winner: r.winner, message: r.message, turnMs: TURN_MS };
}
function emitRoom(r) { io.to(r.code).emit('state', publicRoom(r)); }
function stopTimer(r) { if (r.timer) clearTimeout(r.timer); r.timer = null; }
function activePlayers(r) { return r.players.filter(p => p.active && p.connected); }
function nextPlayer(r, afterId) {
  const active = activePlayers(r);
  if (active.length <= 1) { finish(r); return; }
  let index = r.players.findIndex(p => p.id === afterId);
  for (let step = 1; step <= r.players.length; step++) {
    const candidate = r.players[(index + step + r.players.length) % r.players.length];
    if (candidate && candidate.active && candidate.connected) { startTurn(r, candidate.id); return; }
  }
  finish(r);
}
function finish(r) {
  stopTimer(r); r.status = 'finished'; r.currentPlayerId = null;
  const winners = activePlayers(r);
  r.winner = winners.length === 1 ? winners[0].name : (winners.length ? winners.map(p => p.name).join(', ') : 'No winner');
  r.message = winners.length === 1 ? `${winners[0].name} wins Word Chain Reaction!` : 'Game finished.';
  emitRoom(r);
}
function startTurn(r, playerId) {
  stopTimer(r);
  r.currentPlayerId = playerId; r.deadline = Date.now() + TURN_MS;
  const p = r.players.find(x => x.id === playerId);
  r.message = `${p ? p.name : 'Player'}'s turn. Start with ${r.currentWord.slice(-1).toUpperCase()}.`;
  emitRoom(r);
  r.timer = setTimeout(() => {
    if (r.status !== 'playing' || r.currentPlayerId !== playerId) return;
    const timedOut = r.players.find(x => x.id === playerId);
    if (timedOut && timedOut.active) { timedOut.active = false; r.message = `${timedOut.name} was eliminated for not responding in 30 seconds.`; }
    emitRoom(r);
    if (activePlayers(r).length <= 1) finish(r); else nextPlayer(r, playerId);
  }, TURN_MS);
}
async function lookupWord(word) {
  if (dictionaryCache.has(word)) return dictionaryCache.get(word);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal: controller.signal, headers: { 'Accept': 'application/json' } });
    if (!response.ok) { dictionaryCache.set(word, null); return null; }
    const data = await response.json();
    const definitions = [];
    for (const entry of data) for (const meaning of (entry.meanings || [])) for (const def of (meaning.definitions || [])) {
      if (def.definition && definitions.length < 3) definitions.push({ partOfSpeech: meaning.partOfSpeech || '', definition: def.definition });
    }
    const result = definitions.length ? definitions : null;
    dictionaryCache.set(word, result);
    return result;
  } catch (_e) { return { unavailable: true }; }
  finally { clearTimeout(timeout); }
}

io.on('connection', socket => {
  socket.on('createRoom', ({ name } = {}, cb = () => {}) => {
    name = cleanName(name);
    if (!name) return cb({ ok: false, error: 'Enter your player name.' });
    let roomCode; do { roomCode = code(); } while (rooms.has(roomCode));
    const player = { id: socket.id, name, active: true, score: 0, connected: true };
    const room = { code: roomCode, hostId: socket.id, players: [player], status: 'lobby', currentWord: 'APPLE', currentPlayerId: null, deadline: null, usedWords: ['APPLE'], winner: null, message: 'Waiting for 3 more players to join.', timer: null, busy: false };
    rooms.set(roomCode, room); socket.join(roomCode); socket.data.roomCode = roomCode;
    cb({ ok: true, code: roomCode, host: true }); emitRoom(room);
  });
  socket.on('joinRoom', ({ name, code: rawCode } = {}, cb = () => {}) => {
    name = cleanName(name); const roomCode = String(rawCode || '').trim().toUpperCase(); const r = rooms.get(roomCode);
    if (!name) return cb({ ok: false, error: 'Enter your player name.' });
    if (!r) return cb({ ok: false, error: 'Room not found. Check the room code.' });
    if (r.status !== 'lobby') return cb({ ok: false, error: 'This game has already started.' });
    if (r.players.length >= MAX_PLAYERS) return cb({ ok: false, error: 'This room already has 4 players.' });
    if (r.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return cb({ ok: false, error: 'That name is already being used in this room.' });
    r.players.push({ id: socket.id, name, active: true, score: 0, connected: true }); socket.join(roomCode); socket.data.roomCode = roomCode;
    cb({ ok: true, code: roomCode, host: false }); r.message = r.players.length === 4 ? 'Four players are ready. The host can start!' : `Waiting for ${4-r.players.length} more player(s).`;
    emitRoom(r);
  });
  socket.on('startGame', (_payload, cb = () => {}) => {
    const r = rooms.get(socket.data.roomCode);
    if (!r) return cb({ ok: false, error: 'Room no longer exists.' });
    if (r.hostId !== socket.id) return cb({ ok: false, error: 'Only the host can start the game.' });
    if (r.status !== 'lobby' || r.players.length !== 4) return cb({ ok: false, error: 'Exactly 4 players must join before starting.' });
    r.status = 'playing'; r.currentWord = 'APPLE'; r.usedWords = ['APPLE']; r.message = 'Game started! The first player must use a word beginning with E.';
    cb({ ok: true }); startTurn(r, r.players[0].id);
  });
  socket.on('submitWord', async ({ word } = {}, cb = () => {}) => {
    const r = rooms.get(socket.data.roomCode);
    if (!r || r.status !== 'playing') return cb({ ok: false, error: 'There is no active game.' });
    if (r.currentPlayerId !== socket.id) return cb({ ok: false, error: 'It is not your turn.' });
    if (r.busy) return cb({ ok: false, error: 'Checking the previous submission. Please wait.' });
    const cleaned = String(word || '').trim().toLowerCase();
    if (!/^[a-z]{2,24}$/.test(cleaned)) return cb({ ok: false, error: 'Enter one English word using letters only (2–24 letters).' });
    if (cleaned[0] !== r.currentWord.slice(-1).toLowerCase()) return cb({ ok: false, error: `Your word must begin with ${r.currentWord.slice(-1).toUpperCase()}.` });
    if (r.usedWords.includes(cleaned.toUpperCase())) return cb({ ok: false, error: 'That word has already been used.' });
    if (Date.now() >= r.deadline) return cb({ ok: false, error: 'Your 30 seconds have expired.' });
    r.busy = true;
    const definitions = await lookupWord(cleaned);
    r.busy = false;
    if (r.status !== 'playing' || r.currentPlayerId !== socket.id) return cb({ ok: false, error: 'Your turn has ended.' });
    if (definitions && definitions.unavailable) return cb({ ok: false, error: 'Dictionary connection is temporarily unavailable. Please try again before your timer ends.' });
    if (!definitions) return cb({ ok: false, error: 'That word was not found in the English dictionary. Try a real English word.' });
    if (Date.now() >= r.deadline) return cb({ ok: false, error: 'Your 30 seconds expired while the word was being checked.' });
    stopTimer(r);
    const p = r.players.find(x => x.id === socket.id); p.score++;
    r.currentWord = cleaned.toUpperCase(); r.usedWords.push(r.currentWord);
    const meaning = definitions[0].definition;
    r.message = `${p.name} played ${r.currentWord}: ${meaning}`;
    cb({ ok: true, word: r.currentWord, meaning, definitions });
    emitRoom(r); nextPlayer(r, socket.id);
  });
  socket.on('disconnect', () => {
    const r = rooms.get(socket.data.roomCode); if (!r) return;
    const p = r.players.find(x => x.id === socket.id); if (!p) return;
    p.connected = false;
    if (r.status === 'lobby') {
      r.players = r.players.filter(x => x.id !== socket.id);
      if (r.hostId === socket.id && r.players.length) r.hostId = r.players[0].id;
      if (!r.players.length) rooms.delete(r.code); else { r.message = 'A player left. Waiting for players.'; emitRoom(r); }
    } else if (r.status === 'playing') {
      const wasTurn = r.currentPlayerId === socket.id;
      p.active = false;
      if (wasTurn) { stopTimer(r); if (activePlayers(r).length <= 1) finish(r); else nextPlayer(r, socket.id); }
      else { if (activePlayers(r).length <= 1) finish(r); else emitRoom(r); }
    }
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`Word Chain Reaction running on port ${PORT}`));
