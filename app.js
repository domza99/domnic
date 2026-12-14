(() => {
  const socket = io();
  const $ = id => document.getElementById(id);
  let roomCode = null, isHost = false, latestState = null, toastTimer = null, localDeadline = null;
  const screens = ['home','lobby','game','finished'];
  function show(screen) { screens.forEach(id => $(id).classList.toggle('hidden', id !== screen)); }
  function toast(message) { const el=$('toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2600); }
  function name() { return $('playerName').value.trim(); }
  function emitAck(event, payload) { return new Promise(resolve => socket.timeout(9000).emit(event,payload,(err,result)=>resolve(err?{ok:false,error:'Connection timed out. Check your internet and try again.'}:result))); }
  function playersMarkup(players) { return players.map((p,i)=>`<div class="player ${p.active?'':'eliminated'}"><div class="avatar">${escapeHtml(p.name.slice(0,1).toUpperCase())}</div><div class="player-info"><b>${escapeHtml(p.name)} ${p.id===latestState?.hostId?'':''}</b><small>${p.score} accepted word${p.score===1?'':'s'}${p.connected?'':' • disconnected'}</small></div><span class="player-status">${!p.active?'OUT':p.id===latestState?.currentPlayerId?'TURN':'READY'}</span></div>`).join(''); }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function render(s) {
    latestState=s; isHost = s.hostId === socket.id;
    if (s.status==='lobby') {
      show('lobby'); $('roomCode').textContent=s.code; $('playerCount').textContent=`${s.players.length} / 4`;
      $('lobbyPlayers').innerHTML=playersMarkup(s.players); $('lobbyMessage').textContent=s.message;
      $('startBtn').disabled=!isHost || s.players.length!==4;
      $('startBtn').textContent=s.players.length===4?'START GAME':'WAITING FOR 4 PLAYERS';
    } else if (s.status==='playing') {
      show('game'); $('gameRoomCode').textContent=`ROOM ${s.code}`; $('currentWord').textContent=s.currentWord;
      $('requiredLetter').textContent=s.requiredLetter; $('gamePlayers').innerHTML=playersMarkup(s.players);
      $('activeCount').textContent=`${s.players.filter(p=>p.active&&p.connected).length} ACTIVE`;
      $('gameMessage').textContent=s.message; $('turnBanner').textContent=s.currentPlayerId===socket.id?'YOUR TURN — enter a word now!':`${(s.players.find(p=>p.id===s.currentPlayerId)||{}).name||'A player'} is playing...`;
      const mine=s.currentPlayerId===socket.id; $('wordInput').disabled=!mine; $('submitBtn').disabled=!mine;
      if (!mine) $('wordInput').value=''; localDeadline=s.deadline; updateTimer();
    } else if (s.status==='finished') {
      show('finished'); $('winnerTitle').textContent=s.winner==='No winner'?'No winner':`${s.winner} wins!`;
      $('winnerMessage').textContent=s.message; $('finalPlayers').innerHTML=playersMarkup(s.players);
    }
  }
  function updateTimer() { if (!localDeadline || !latestState || latestState.status!=='playing') return; const seconds=Math.max(0,Math.ceil((localDeadline-Date.now())/1000)); $('timer').textContent=seconds; $('timer').classList.toggle('danger',seconds<=8); }
  setInterval(updateTimer,200);
  async function createOrJoin(kind) {
    if (!socket.connected) return toast('Connecting to game server. Please try again in a moment.');
    if (!name()) { $('playerName').focus(); return toast('Enter your player name first.'); }
    $('createBtn').disabled=$('joinBtn').disabled=true;
    const result=kind==='create'?await emitAck('createRoom',{name:name()}):await emitAck('joinRoom',{name:name(),code:$('roomCodeInput').value});
    $('createBtn').disabled=$('joinBtn').disabled=false;
    if (!result.ok) return toast(result.error);
    roomCode=result.code; isHost=!!result.host; history.replaceState({},'',`/?room=${roomCode}`);
    toast(isHost?'Room created! Share the link with 3 friends.':'You joined the room!');
  }
  $('createBtn').addEventListener('click',()=>createOrJoin('create'));
  $('joinBtn').addEventListener('click',()=>createOrJoin('join'));
  $('roomCodeInput').addEventListener('input',e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6));
  $('startBtn').addEventListener('click',async()=>{const r=await emitAck('startGame',{});if(!r.ok)toast(r.error);});
  $('wordForm').addEventListener('submit',async e=>{e.preventDefault();const word=$('wordInput').value.trim();if(!word)return;$('submitBtn').disabled=true;$('wordFeedback').className='feedback';$('wordFeedback').textContent='Checking the English dictionary...';const r=await emitAck('submitWord',{word});if(r.ok){$('wordInput').value='';$('wordFeedback').className='feedback';$('wordFeedback').textContent=`✓ ${r.word}: ${r.meaning}`;}else{$('wordFeedback').className='feedback error';$('wordFeedback').textContent=r.error;}if(latestState?.currentPlayerId===socket.id && latestState.status==='playing')$('submitBtn').disabled=false;});
  function share() { const url=`${location.origin}/?room=${roomCode}`;const msg=`Join my Word Chain Reaction game!\nRoom code: ${roomCode}\nTap to join: ${url}`;location.href=`https://wa.me/?text=${encodeURIComponent(msg)}`; }
  $('shareBtn').addEventListener('click',share);$('shareGameBtn').addEventListener('click',share);
  $('copyCodeBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(roomCode);toast('Room code copied!');}catch(_){toast(`Room code: ${roomCode}`);}});
  $('leaveLobbyBtn').addEventListener('click',()=>{location.href='/';});$('homeBtn').addEventListener('click',()=>{location.href='/';});
  socket.on('state',render);socket.on('connect',()=>{const q=new URLSearchParams(location.search).get('room');if(q){$('roomCodeInput').value=q.toUpperCase();toast('Enter your name, then tap JOIN.');}});
  socket.on('disconnect',()=>toast('Connection lost. Reconnecting...'));socket.on('connect_error',()=>toast('Cannot reach the game server. Check your connection.'));
})();
