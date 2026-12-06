// ===================== Andiany Mamikely — app.js =====================
// Toute personne qui ouvre l'app et entre un prénom peut lire ET modifier
// le calendrier, la discussion et les réglages : il n'y a pas de rôle
// "admin" à part. Les règles Firestore (firestore.rules) reflètent ça.

const db = firebase.firestore();
const auth = firebase.auth();

const COLORS = [
  { id: 'gold', name: 'Important', hex: '#d99a2b' },
  { id: 'green', name: 'Travail', hex: '#3f7a4a' },
  { id: 'brown', name: 'Perso', hex: '#8a5a30' },
  { id: 'blue', name: 'Famille', hex: '#3f6fa8' },
  { id: 'red', name: 'Urgent', hex: '#b3442f' },
  { id: 'purple', name: 'Scoutisme', hex: '#7a4fa8' },
  { id: 'pink', name: 'Fête', hex: '#c9548a' },
  { id: 'teal', name: 'Santé', hex: '#2f9b8f' },
  { id: 'orange', name: 'Loisir', hex: '#e07b30' },
  { id: 'olive', name: 'Nature', hex: '#7a8a3f' },
  { id: 'navy', name: 'École', hex: '#2b3f6b' },
  { id: 'gray', name: 'Autre', hex: '#6b6b6b' },
];
const WEEKDAYS = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

// Prend un fichier choisi dans la galerie, le redimensionne et le compresse
// en JPEG, puis renvoie une chaîne "data:image/jpeg;base64,...." qu'on peut
// stocker directement dans Firestore (pas besoin de service de stockage en plus).
function fileToCompressedDataURL(file, maxDim, quality){
  return new Promise((resolve, reject) => {
    if(!file) { resolve(''); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('lecture impossible'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('image invalide'));
      img.onload = () => {
        let { width, height } = img;
        if(width > height && width > maxDim){ height = Math.round(height * maxDim / width); width = maxDim; }
        else if(height > maxDim){ width = Math.round(width * maxDim / height); height = maxDim; }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

let myName = localStorage.getItem('am_name') || '';
let myPhoto = localStorage.getItem('am_photo') || '';
let ntfyTopic = ''; // canal ntfy des cheftaines (chargé depuis Firestore)
let myUid = null;
let current = new Date(); current.setDate(1);
let selectedDate = fmtDate(new Date());
let events = {};
let editingId = null;

function fmtDate(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function escapeHtml(s){
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}
function setStatus(state, text){
  document.getElementById('statusDot').className = 'dot ' + state;
  document.getElementById('statusText').textContent = text;
}
// Affiche les icônes animaux comme des éléments séparés (pas un seul bloc de texte)
function renderLeafRow(el, iconsStr){
  if(!el) return;
  el.innerHTML = '';
  (iconsStr || '').split(' ').filter(Boolean).forEach(ic => {
    const span = document.createElement('span');
    span.textContent = ic;
    el.appendChild(span);
  });
}

// ---------------- Connexion (prénom, pas de mot de passe) ----------------
const nameGate = document.getElementById('nameGate');
const appRoot = document.getElementById('appRoot');

function showApp(){
  nameGate.classList.add('hidden');
  appRoot.classList.remove('hidden');
  document.getElementById('whoAmI').textContent = myName;
  const welcome = document.getElementById('welcomeMsg');
  if(welcome){
    welcome.textContent = `Bienvenue, ${myName} !`;
    welcome.classList.remove('hidden');
    // relance l'animation de disparition à chaque connexion
    welcome.style.animation = 'none';
    void welcome.offsetWidth;
    welcome.style.animation = '';
    setTimeout(() => welcome.classList.add('hidden'), 4000);
  }
  startAppData();
}

document.getElementById('gateBtn').addEventListener('click', enterApp);
document.getElementById('gateName').addEventListener('keydown', (e) => { if(e.key === 'Enter') enterApp(); });
if(myName) document.getElementById('gateName').value = myName;
if(myPhoto){
  document.getElementById('gatePhotoPreview').src = myPhoto;
  document.getElementById('gatePhotoPreviewWrap').style.display = 'block';
}
document.getElementById('gatePhotoFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if(!file) return;
  try {
    myPhoto = await fileToCompressedDataURL(file, 200, 0.7);
    document.getElementById('gatePhotoPreview').src = myPhoto;
    document.getElementById('gatePhotoPreviewWrap').style.display = 'block';
  } catch(err){
    alert("Impossible de lire cette photo, essaie une autre image.");
  }
});
function enterApp(){
  const val = document.getElementById('gateName').value.trim();
  if(!val) return;
  myName = val;
  localStorage.setItem('am_name', myName);
  localStorage.setItem('am_photo', myPhoto || '');
  goAuth();
}

// ---------------- Musique de fond ----------------
const bgMusic = document.getElementById('bgMusic');
const musicBtn = document.getElementById('musicBtn');
let musicUrl = '';
musicBtn.addEventListener('click', () => {
  if(!musicUrl){ alert("Aucune musique de fond n'est définie pour l'instant (réglable dans Personnaliser)."); return; }
  if(bgMusic.paused){ bgMusic.play().catch(() => {}); musicBtn.textContent = '🔇'; }
  else { bgMusic.pause(); musicBtn.textContent = '🎵'; }
});
document.getElementById('changeNameBtn').addEventListener('click', () => {
  localStorage.removeItem('am_name');
  location.reload();
});

function goAuth(){
  auth.signInAnonymously().then((cred) => {
    myUid = cred.user.uid;
    db.collection('members').doc(myUid).set({
      name: myName,
      photoUrl: myPhoto || null,
      lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    showApp();
  }).catch(() => {
    // Pas de réseau au premier lancement : on ne peut pas encore créer de
    // session anonyme. On informe et on laisse réessayer.
    alert("Impossible de te connecter pour le moment (pas de réseau ?). Réessaie une fois connecté au moins une première fois.");
  });
}

if(myName){
  // Reprend automatiquement la session si le prénom est déjà connu
  if(auth.currentUser){ myUid = auth.currentUser.uid; showApp(); }
  else {
    auth.onAuthStateChanged((u) => {
      if(u){ myUid = u.uid; showApp(); }
    });
    goAuth();
  }
}

renderLeafRow(document.getElementById('leafRow'), '🐘 🐻 🐺 🐆');
renderLeafRow(document.getElementById('gateLeafRow'), '🐘 🐻 🐺 🐆');

// ---------------- Menu (remplace la barre d'onglets) ----------------
const menuOverlay = document.getElementById('menuOverlay');
document.getElementById('menuBtn').addEventListener('click', () => menuOverlay.classList.add('open'));
menuOverlay.addEventListener('click', (e) => { if(e.target === menuOverlay) menuOverlay.classList.remove('open'); });
document.querySelectorAll('.menu-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.menu-item').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('view-' + btn.dataset.tab).classList.add('active');
    menuOverlay.classList.remove('open');
  });
});

// ---------------- Hors-ligne / en ligne ----------------
window.addEventListener('offline', () => document.getElementById('offlineBanner')?.classList.add('show'));
window.addEventListener('online', () => document.getElementById('offlineBanner')?.classList.remove('show'));

// ================= CALENDRIER =================
const colorRow = document.getElementById('colorRow');
let selectedColor = COLORS[0].id;
COLORS.forEach(c => {
  const dot = document.createElement('div');
  dot.className = 'color-dot';
  dot.style.background = c.hex;
  dot.title = c.name;
  dot.dataset.id = c.id;
  dot.addEventListener('click', () => {
    selectedColor = c.id;
    [...colorRow.children].forEach(ch => ch.classList.remove('active'));
    dot.classList.add('active');
  });
  colorRow.appendChild(dot);
});
function colorHex(id){ const c = COLORS.find(c => c.id === id); return c ? c.hex : COLORS[0].hex; }

const weekdayRow = document.getElementById('weekdayRow');
WEEKDAYS.forEach(w => { const th = document.createElement('th'); th.textContent = w; weekdayRow.appendChild(th); });

function eventsForDate(dateStr){
  return Object.entries(events)
    .filter(([id, e]) => e.date === dateStr)
    .map(([id, e]) => ({ id, ...e }))
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

function renderCalendar(){
  document.getElementById('monthLabel').textContent = `${MONTHS[current.getMonth()]} ${current.getFullYear()}`;
  const body = document.getElementById('calBody');
  body.innerHTML = '';
  const year = current.getFullYear(), month = current.getMonth();
  const firstDay = new Date(year, month, 1);
  let startOffset = firstDay.getDay() - 1; if(startOffset < 0) startOffset = 6;
  const daysInMonth = new Date(year, month+1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const todayStr = fmtDate(new Date());

  let cells = [];
  for(let i = startOffset; i > 0; i--) cells.push({ day: daysInPrevMonth - i + 1, other: true, month: month-1 });
  for(let d = 1; d <= daysInMonth; d++) cells.push({ day: d, other: false, month });
  while(cells.length % 7 !== 0) cells.push({ day: cells.length - startOffset - daysInMonth + 1, other: true, month: month+1 });

  let row;
  cells.forEach((cell, idx) => {
    if(idx % 7 === 0){ row = document.createElement('tr'); body.appendChild(row); }
    const td = document.createElement('td');
    const cellDate = new Date(year, cell.month, cell.day);
    const dateStr = fmtDate(cellDate);
    if(cell.other) td.classList.add('other-month');
    if(dateStr === todayStr) td.classList.add('today');
    if(dateStr === selectedDate) td.classList.add('selected');

    const num = document.createElement('span');
    num.className = 'daynum';
    num.textContent = cell.day;
    td.appendChild(num);

    eventsForDate(dateStr).slice(0, 3).forEach(e => {
      const chip = document.createElement('span');
      chip.className = 'ev-chip';
      chip.style.background = colorHex(e.color);
      chip.textContent = e.title;
      td.appendChild(chip);
    });

    td.addEventListener('click', () => {
      selectedDate = dateStr;
      if(cell.other) current = new Date(year, cell.month, 1);
      renderCalendar(); renderDayPanel();
    });
    row.appendChild(td);
  });
}

function renderDayPanel(){
  const d = new Date(selectedDate + 'T00:00:00');
  document.getElementById('dayPanelTitle').textContent = d.toLocaleDateString('fr-FR', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  const list = document.getElementById('dayEventList');
  list.innerHTML = '';
  const evs = eventsForDate(selectedDate);
  if(evs.length === 0){
    list.innerHTML = '<div style="color:var(--text-dim); font-size:0.85rem;">Aucun événement ce jour-là.</div>';
    return;
  }
  evs.forEach(e => {
    const item = document.createElement('div');
    item.className = 'event-item';
    item.innerHTML = `
      <div class="swatch" style="background:${colorHex(e.color)}"></div>
      <div style="flex:1;">
        <div class="event-title">${escapeHtml(e.title)}${(e.remindMin && canRemind()) ? ' 🔔' : ''}</div>
        <div class="event-meta">${e.time || 'Toute la journée'}${e.createdBy ? ' · ajouté par ' + escapeHtml(e.createdBy) : ''}</div>
        ${e.note ? `<div class="event-note">${escapeHtml(e.note)}</div>` : ''}
      </div>
      <div class="event-actions">
        <button data-act="edit">✎</button>
        <button data-act="del">🗑</button>
      </div>`;
    item.querySelector('[data-act="edit"]').addEventListener('click', () => openModal(e));
    item.querySelector('[data-act="del"]').addEventListener('click', () => deleteEvent(e.id));
    list.appendChild(item);
  });
}

document.getElementById('prevBtn').addEventListener('click', () => { current = new Date(current.getFullYear(), current.getMonth()-1, 1); renderCalendar(); });
document.getElementById('nextBtn').addEventListener('click', () => { current = new Date(current.getFullYear(), current.getMonth()+1, 1); renderCalendar(); });
document.getElementById('todayBtn').addEventListener('click', () => { current = new Date(); current.setDate(1); selectedDate = fmtDate(new Date()); renderCalendar(); renderDayPanel(); });

const overlay = document.getElementById('overlay');
