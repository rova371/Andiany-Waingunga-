function openModal(ev){
  editingId = ev ? ev.id : null;
  document.getElementById('modalTitle').textContent = ev ? "Modifier l'événement" : 'Nouvel événement';
  document.getElementById('fTitle').value = ev ? ev.title : '';
  document.getElementById('fDate').value = ev ? ev.date : selectedDate;
  document.getElementById('fTime').value = ev ? (ev.time || '') : '';
  document.getElementById('fNote').value = ev ? (ev.note || '') : '';
  document.getElementById('remindWrap').classList.toggle('hidden', !canRemind());
  document.getElementById('fRemind').value = (ev && ev.remindMin) ? String(ev.remindMin) : '';
  selectedColor = ev ? ev.color : COLORS[0].id;
  [...colorRow.children].forEach(ch => ch.classList.toggle('active', ch.dataset.id === selectedColor));
  document.getElementById('deleteBtn').style.display = ev ? 'block' : 'none';
  overlay.classList.add('open');
}
function closeModal(){ overlay.classList.remove('open'); editingId = null; }
document.getElementById('addFab').addEventListener('click', () => openModal(null));
document.getElementById('cancelBtn').addEventListener('click', closeModal);
overlay.addEventListener('click', (e) => { if(e.target === overlay) closeModal(); });

document.getElementById('saveBtn').addEventListener('click', () => {
  const title = document.getElementById('fTitle').value.trim();
  const date = document.getElementById('fDate').value;
  if(!title || !date) return;
  const data = {
    title, date,
    time: document.getElementById('fTime').value || null,
    color: selectedColor,
    note: document.getElementById('fNote').value.trim() || null,
    createdBy: myName,
    updatedAt: Date.now(),
  };
  if(!document.getElementById('remindWrap').classList.contains('hidden')){
    const v = document.getElementById('fRemind').value;
    data.remindMin = v ? Number(v) : null;
  }
  const ref = editingId ? db.collection('events').doc(editingId) : db.collection('events').doc();
  ref.set(data, { merge: true });
  selectedDate = date;
  closeModal();
});
document.getElementById('deleteBtn').addEventListener('click', () => { if(editingId) deleteEvent(editingId); closeModal(); });
function deleteEvent(id){ db.collection('events').doc(id).delete(); }

function listenEvents(){
  db.collection('events').orderBy('date', 'asc').onSnapshot((snap) => {
    const next = {};
    snap.forEach(d => { next[d.id] = d.data(); });
    events = next;
    renderCalendar(); renderDayPanel();
    setStatus('', 'Synchronisé avec le groupe');
    if(!snap.metadata.hasPendingWrites) scheduleAllReminders();
  }, () => setStatus('off', 'Connexion perdue — mode hors-ligne'));
}

// ================= DISCUSSION =================
function formatMsgTime(ts){
  if(!ts || !ts.toDate) return '';
  const d = ts.toDate();
  const today = fmtDate(new Date()) === fmtDate(d);
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if(today) return time;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + time;
}

document.getElementById('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if(!text) return;
  db.collection('messages').add({
    text, author: myName, authorUid: myUid,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });
  input.value = '';
});

// ---- Envoi d'une photo dans le chat ----
const chatImageBtn = document.getElementById('chatImageBtn');
const chatImageFile = document.getElementById('chatImageFile');
chatImageBtn?.addEventListener('click', () => chatImageFile.click());
chatImageFile?.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if(!file) return;
  try {
    const dataUrl = await fileToCompressedDataURL(file, 500, 0.6);
    db.collection('messages').add({
      imageUrl: dataUrl, author: myName, authorUid: myUid,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  } catch(err){
    alert("Impossible d'envoyer cette photo, essaie une autre image.");
  }
  chatImageFile.value = '';
});

// ---- Message vocal ----
const chatVoiceBtn = document.getElementById('chatVoiceBtn');
const recordingBar = document.getElementById('recordingBar');
const stopRecordBtn = document.getElementById('stopRecordBtn');
let mediaRecorder = null;
let recordedChunks = [];
let recordTimeout = null;
const MAX_RECORD_MS = 60000; // 1 minute maximum, pour rester léger

chatVoiceBtn?.addEventListener('click', async () => {
  if(!navigator.mediaDevices || !window.MediaRecorder){
    alert("L'enregistrement vocal n'est pas pris en charge par ce navigateur.");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => { if(e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      recordingBar.classList.add('hidden');
      clearTimeout(recordTimeout);
      if(recordedChunks.length === 0) return;
      const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
      if(blob.size > 700000){
        alert("Ce message vocal est trop long pour être envoyé (limite technique). Essaie un message plus court.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        db.collection('messages').add({
          audioUrl: reader.result, author: myName, authorUid: myUid,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        }).catch(() => alert("L'envoi du message vocal a échoué, réessaie."));
      };
      reader.readAsDataURL(blob);
    };
    mediaRecorder.start();
    recordingBar.classList.remove('hidden');
    recordTimeout = setTimeout(() => { if(mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop(); }, MAX_RECORD_MS);
  } catch(err){
    alert("Impossible d'accéder au micro (vérifie l'autorisation dans les réglages du navigateur).");
  }
});
stopRecordBtn?.addEventListener('click', () => {
  if(mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
});

let membersCache = {};
function listenMembers(){
  db.collection('members').onSnapshot((snap) => {
    const next = {};
    snap.forEach(d => { next[d.id] = d.data(); });
    membersCache = next;
    listenChat.lastRender && listenChat.lastRender();
  });
}

function listenChat(){
  db.collection('messages').orderBy('createdAt', 'asc').limitToLast(200).onSnapshot((snap) => {
    const render = () => {
      const box = document.getElementById('chatMessages');
      box.innerHTML = '';
      snap.forEach(d => {
        const m = d.data();
        const mine = m.authorUid === myUid;
        const div = document.createElement('div');
        div.className = 'chat-msg' + (mine ? ' mine' : '');
        const initial = (m.author || '?').trim().charAt(0).toUpperCase() || '?';
        const photo = (membersCache[m.authorUid] && membersCache[m.authorUid].photoUrl) || '';
        const avatarHtml = photo
          ? `<img class="avatar" src="${escapeHtml(photo)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'avatar-fallback',textContent:'${initial}'}))">`
          : `<div class="avatar-fallback">${initial}</div>`;
        let contentHtml;
        if(m.imageUrl){
          contentHtml = `<img class="chat-img" src="${escapeHtml(m.imageUrl)}" alt="photo">`;
        } else if(m.audioUrl){
          contentHtml = `<audio class="chat-audio" controls src="${escapeHtml(m.audioUrl)}"></audio>`;
        } else {
          contentHtml = `<div class="bubble">${escapeHtml(m.text || '')}</div>`;
        }
        div.innerHTML = `${avatarHtml}<div class="bubble-col"><div class="meta"><span>${escapeHtml(m.author || '?')}</span><span class="time">${formatMsgTime(m.createdAt)}</span></div>${contentHtml}</div>`;
        box.appendChild(div);
      });
      box.scrollTop = box.scrollHeight;
    };
    listenChat.lastRender = render;
    render();
  });
}

// ================= PERSONNALISATION =================
const accentRow = document.getElementById('accentRow');
const ACCENTS = [
  '#d99a2b', '#e8663c', '#b3442f', '#c94f7c', '#8a3fa8', '#5a4fcf',
  '#3f6fa8', '#2f9bb0', '#3f9a5c', '#7a9e3f', '#8a5a30', '#5c6c7a',
  '#2b2b2b', '#e0e0e0', '#f2c14e', '#4dd0e1',
];
let chosenAccent = ACCENTS[0];
let chosenMode = 'day';
let chosenIcons = '🐘 🐻 🐺 🐆';
ACCENTS.forEach(hex => {
  const dot = document.createElement('div');
  dot.className = 'color-dot';
  dot.style.background = hex;
  dot.dataset.hex = hex;
  dot.addEventListener('click', () => {
    chosenAccent = hex;
    [...accentRow.children].forEach(ch => ch.classList.remove('active'));
    dot.classList.add('active');
  });
  accentRow.appendChild(dot);
});
document.querySelectorAll('.mode-btn[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    chosenMode = btn.dataset.mode;
    document.querySelectorAll('.mode-btn[data-mode]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

const accentColorInput = document.getElementById('accentColorInput');
if(accentColorInput){
  accentColorInput.addEventListener('input', () => {
    chosenAccent = accentColorInput.value;
    [...accentRow.children].forEach(ch => ch.classList.remove('active'));
  });
}

// Icônes animaux au choix
const ICONSETS = ['🐘 🐻 🐺 🐆', '🦁 🦓 🦒 🐘', '🦉 🦌 🦊 🐿️', '🐸 🐊 🦩 🐢'];
const iconSetRow = document.getElementById('iconSetRow');
if(iconSetRow){
  ICONSETS.forEach(combo => {
    const btn = document.createElement('button');
    btn.className = 'mode-btn';
    btn.textContent = combo;
    btn.dataset.icons = combo;
    btn.addEventListener('click', () => {
      chosenIcons = combo;
      [...iconSetRow.children].forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
    iconSetRow.appendChild(btn);
  });
}

// Éclaircit (pct > 0) ou assombrit (pct < 0) une couleur hex, pour dériver
// un joli dégradé à partir de la seule couleur choisie par l'utilisatrice.
function shadeColor(hex, pct){
  const num = parseInt(hex.replace('#',''), 16);
  let r = (num >> 16) + Math.round(255 * pct);
  let g = ((num >> 8) & 0x00FF) + Math.round(255 * pct);
  let b = (num & 0x0000FF) + Math.round(255 * pct);
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return '#' + (0x1000000 + r*0x10000 + g*0x100 + b).toString(16).slice(1);
}

function applySettings(s){
  if(!s) return;
  if(s.appName){ document.getElementById('appTitle').textContent = s.appName; document.title = s.appName; document.getElementById('setAppName').value = s.appName; }
  if(s.motto !== undefined){
    document.getElementById('appMotto').textContent = s.motto || '';
    document.getElementById('setMotto').value = s.motto || '';
  }
  if(s.accent){
    document.documentElement.style.setProperty('--accent', s.accent);
    chosenAccent = s.accent;
    [...accentRow.children].forEach(ch => ch.classList.toggle('active', ch.dataset.hex === s.accent));
    if(accentColorInput) accentColorInput.value = s.accent;
  }
  if(s.mode){
    document.body.dataset.mode = s.mode;
    chosenMode = s.mode;
    document.querySelectorAll('.mode-btn[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === s.mode));
  }
  if(s.font !== undefined){
    document.body.style.fontFamily = s.font || '';
    const sel = document.getElementById('fontSelect');
    if(sel) sel.value = s.font || '';
  }
  if(s.bgColor){
    document.documentElement.style.setProperty('--jungle-mid', s.bgColor);
    document.documentElement.style.setProperty('--jungle-deep', shadeColor(s.bgColor, -0.35));
    document.documentElement.style.setProperty('--jungle-light', shadeColor(s.bgColor, 0.35));
    const input = document.getElementById('bgColorInput');
    if(input) input.value = s.bgColor;
  }
  if(s.icons){
    chosenIcons = s.icons;
    renderLeafRow(document.getElementById('leafRow'), s.icons);
    renderLeafRow(document.getElementById('gateLeafRow'), s.icons);
    if(iconSetRow) [...iconSetRow.children].forEach(b => b.classList.toggle('active', b.dataset.icons === s.icons));
  }
  if(s.musicUrl !== undefined){
    musicUrl = s.musicUrl || '';
    bgMusic.src = musicUrl;
    musicBtn.textContent = '🎵';
    const input = document.getElementById('musicUrlInput');
    if(input) input.value = musicUrl;
  }
  if(s.bgImage){
    document.documentElement.style.setProperty('--bg-image', `url("${s.bgImage}")`);
    document.getElementById('bgPreview').style.backgroundImage = `url("${s.bgImage}")`;
  } else {
    document.documentElement.style.setProperty('--bg-image', 'none');
    document.getElementById('bgPreview').style.backgroundImage = '';
  }
}

let newBgImage; // undefined = pas changé cette session ; string = nouvelle image choisie
const bgImageFile = document.getElementById('bgImageFile');
