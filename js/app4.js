const cheftaineGate = document.getElementById('cheftaineGate');
const cheftaineContent = document.getElementById('cheftaineContent');

function updateCheftaineGateUI(){
  if(cheftainePinHash === undefined) return; // en attente des données
  const unlocked = localStorage.getItem('am_cheftaine_ok') === '1';
  if(unlocked){
    cheftaineGate.classList.add('hidden');
    cheftaineContent.classList.remove('hidden');
    return;
  }
  cheftaineGate.classList.remove('hidden');
  cheftaineContent.classList.add('hidden');
  const confirmWrap = document.getElementById('cheftainePinConfirmWrap');
  if(cheftainePinHash === null){
    document.getElementById('cheftaineGateTitle').textContent = "Créer le code d'accès cheftaines";
    document.getElementById('cheftaineGateHint').textContent = "Personne n'a encore créé de code. Choisis-en un (garde-le pour les autres cheftaines).";
    confirmWrap.classList.remove('hidden');
  } else {
    document.getElementById('cheftaineGateTitle').textContent = "Espace réservé aux cheftaines";
    document.getElementById('cheftaineGateHint').textContent = "Entre le code partagé entre cheftaines pour continuer.";
    confirmWrap.classList.add('hidden');
  }
}

function listenCheftaineGate(){
  db.collection('app').doc('cheftaine').onSnapshot((doc) => {
    cheftainePinHash = doc.exists ? (doc.data().pinHash || null) : null;
    ntfyTopic = doc.exists ? (doc.data().ntfyTopic || '') : '';
    const topicInput = document.getElementById('ntfyTopicInput');
    if(topicInput && document.activeElement !== topicInput) topicInput.value = ntfyTopic;
    updateCheftaineGateUI();
    scheduleAllReminders();
  });
}

document.getElementById('cheftaineSubmitBtn').addEventListener('click', async () => {
  const pin = document.getElementById('cheftainePinInput').value.trim();
  if(!pin){ return; }
  if(cheftainePinHash === null){
    const confirm2 = document.getElementById('cheftainePinConfirm').value.trim();
    if(pin.length < 4){ alert('Choisis un code d’au moins 4 caractères.'); return; }
    if(pin !== confirm2){ alert('Les deux codes ne correspondent pas.'); return; }
    const hash = await sha256Hex(pin);
    await db.collection('app').doc('cheftaine').set({ pinHash: hash, createdBy: myName }, { merge: true });
    localStorage.setItem('am_cheftaine_ok', '1');
    updateCheftaineGateUI();
  } else {
    const hash = await sha256Hex(pin);
    if(hash === cheftainePinHash){
      localStorage.setItem('am_cheftaine_ok', '1');
      updateCheftaineGateUI();
    } else {
      alert('Code incorrect.');
    }
  }
  document.getElementById('cheftainePinInput').value = '';
  document.getElementById('cheftainePinConfirm').value = '';
});

// ---- Rubrique Argent ----
let argentData = {};

function listenArgent(){
  db.collection('cheftaine_argent').orderBy('date', 'asc').onSnapshot((snap) => {
    const next = {};
    snap.forEach(d => { next[d.id] = d.data(); });
    argentData = next;
    renderArgent();
  });
}

function renderArgent(){
  const body = document.getElementById('argentBody');
  if(!body) return;
  body.innerHTML = '';
  const entries = Object.entries(argentData);
  let running = 0;
  entries.forEach(([id, row]) => {
    running += Number(row.somme) || 0;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="date" value="${row.date || ''}" data-field="date"></td>
      <td><input type="text" value="${escapeHtml(row.raison || '')}" data-field="raison" placeholder="Raison"></td>
      <td><input type="number" step="0.01" value="${row.somme != null ? row.somme : ''}" data-field="somme"></td>
      <td style="font-weight:600; white-space:nowrap;">${running.toLocaleString('fr-FR')} Ar</td>
      <td class="suivi-del"><button data-act="del">🗑</button></td>
    `;
    tr.querySelectorAll('input').forEach(input => {
      input.addEventListener('change', () => {
        const field = input.dataset.field;
        const value = field === 'somme' ? Number(input.value) || 0 : input.value;
        db.collection('cheftaine_argent').doc(id).update({ [field]: value });
      });
    });
    tr.querySelector('[data-act="del"]').addEventListener('click', () => {
      if(confirm('Supprimer cette ligne ?')) db.collection('cheftaine_argent').doc(id).delete();
    });
    body.appendChild(tr);
  });
  const stats = document.getElementById('argentStats');
  if(stats) stats.textContent = `Total actuel : ${running.toLocaleString('fr-FR')} Ar`;
}

document.getElementById('addArgentBtn').addEventListener('click', () => {
  db.collection('cheftaine_argent').add({
    date: fmtDate(new Date()), raison: '', somme: 0, createdBy: myName,
  });
});

// ---- Rubriques personnalisées ----
let rubriquesData = {};

function listenRubriques(){
  db.collection('cheftaine_rubriques').orderBy('createdAt', 'asc').onSnapshot((snap) => {
    const next = {};
    snap.forEach(d => { next[d.id] = d.data(); });
    rubriquesData = next;
    renderRubriques();
  });
}

function renderRubriques(){
  const list = document.getElementById('rubriquesList');
  if(!list) return;
  list.innerHTML = '';
  const entries = Object.entries(rubriquesData);
  if(entries.length === 0){
    list.innerHTML = '<div style="color:var(--text-dim); font-size:0.85rem;">Aucune rubrique créée pour l’instant.</div>';
    return;
  }
  entries.forEach(([id, rub]) => {
    const cols = rub.columns || [];
    const rows = rub.rows || [];
    const card = document.createElement('div');
    card.className = 'child-card';
    const theadHtml = `<tr>${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}<th></th></tr>`;
    const rowsHtml = rows.map((row, ri) => `
      <tr>
        ${cols.map(c => `<td><input type="text" data-ri="${ri}" data-col="${escapeHtml(c)}" value="${escapeHtml(row[c] || '')}"></td>`).join('')}
        <td class="suivi-del"><button data-act="del-row" data-ri="${ri}">🗑</button></td>
      </tr>
    `).join('');
    card.innerHTML = `
      <div class="child-card-head">
        <h4>${escapeHtml(rub.name || '(sans nom)')}</h4>
        <button data-act="delete-rubrique" title="Supprimer la rubrique">🗑</button>
      </div>
      <div class="grid-wrap" style="padding:2px; margin-bottom:10px;">
        <table class="suivi-table">
          <thead>${theadHtml}</thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <button class="btn ghost small" data-act="add-row">+ Ligne</button>
    `;
    card.querySelector('[data-act="delete-rubrique"]').addEventListener('click', () => {
      if(confirm(`Supprimer la rubrique "${rub.name}" ?`)) db.collection('cheftaine_rubriques').doc(id).delete();
    });
    card.querySelector('[data-act="add-row"]').addEventListener('click', () => {
      const newRow = {};
      cols.forEach(c => { newRow[c] = ''; });
      db.collection('cheftaine_rubriques').doc(id).update({ rows: [...rows, newRow] });
    });
    card.querySelectorAll('[data-act="del-row"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ri = Number(btn.dataset.ri);
        const newRows = rows.slice(0, ri).concat(rows.slice(ri + 1));
        db.collection('cheftaine_rubriques').doc(id).update({ rows: newRows });
      });
    });
    card.querySelectorAll('input[data-col]').forEach(input => {
      input.addEventListener('change', () => {
        const ri = Number(input.dataset.ri);
        const col = input.dataset.col;
        const newRows = rows.map((r, i) => i === ri ? { ...r, [col]: input.value } : r);
        db.collection('cheftaine_rubriques').doc(id).update({ rows: newRows });
      });
    });
    list.appendChild(card);
  });
}

document.getElementById('addRubriqueBtn').addEventListener('click', () => {
  const name = prompt('Nom de la rubrique :');
  if(!name || !name.trim()) return;
  const colsRaw = prompt('Colonnes, séparées par une virgule (ex : Lieu, Participants, Note) :');
  if(!colsRaw) return;
  const columns = colsRaw.split(',').map(c => c.trim()).filter(Boolean);
  if(columns.length === 0) return;
  db.collection('cheftaine_rubriques').add({ name: name.trim(), columns, rows: [], createdBy: myName, createdAt: Date.now() });
});


// ---- Rappels par notification ntfy (réservés aux cheftaines) ----
// ntfy.sh livre lui-même la notification à l'heure prévue, même si l'app est
// fermée. Limite de ntfy : 3 jours maximum à l'avance, d'où la programmation
// à chaque ouverture de l'app.
const NTFY_SERVER = 'https://ntfy.sh';
const NTFY_MAX_AHEAD = 3 * 24 * 3600 * 1000;

function isCheftaineUnlocked(){ return localStorage.getItem('am_cheftaine_ok') === '1'; }
function canRemind(){ return isCheftaineUnlocked() && !!ntfyTopic; }

function reminderFireAt(e){
  if(!e || !e.remindMin || !e.date) return null;
  const t = new Date(`${e.date}T${e.time || '08:00'}:00`).getTime();
  if(isNaN(t)) return null;
  return t - e.remindMin * 60000;
}

async function ntfyPublish(payload){
  // Pas d'en-têtes personnalisés : requête "simple", sans pré-vérification CORS.
  const res = await fetch(NTFY_SERVER, {
    method: 'POST',
    body: JSON.stringify({ topic: ntfyTopic, ...payload }),
  });
  if(!res.ok) throw new Error('ntfy ' + res.status);
}

function reminderText(e){
  const d = new Date(e.date + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `${e.title} — ${d}${e.time ? ' à ' + e.time : ''}`;
}

async function scheduleOne(id, fireAt, e){
  const ref = db.collection('events').doc(id);
  let won = false;
  try{
    // La transaction évite que deux cheftaines programment le même rappel.
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const d = snap.data();
      if(!d || d.ntfyFireAt === fireAt || reminderFireAt(d) !== fireAt) return;
      tx.update(ref, { ntfyFireAt: fireAt });
      won = true;
    });
  }catch(err){ return; } // hors connexion : on réessaiera plus tard
  if(!won) return;
  try{
    await ntfyPublish({
      title: '🔔 Rappel cheftaines',
      message: reminderText(e),
      priority: 4,
      tags: ['bell'],
      delay: String(Math.floor(fireAt / 1000)),
    });
  }catch(err){
    ref.update({ ntfyFireAt: firebase.firestore.FieldValue.delete() }).catch(() => {});
  }
}

let schedulingBusy = false;
async function scheduleAllReminders(){
  if(!canRemind() || schedulingBusy) return;
  schedulingBusy = true;
  try{
    const now = Date.now();
    for(const [id, e] of Object.entries(events)){
      const fireAt = reminderFireAt(e);
      if(!fireAt) continue;
      if(fireAt < now + 15000) continue;                   // déjà passé
      if(fireAt > now + NTFY_MAX_AHEAD - 60000) continue;  // trop loin : plus tard
      if(e.ntfyFireAt === fireAt) continue;                // déjà programmé
      await scheduleOne(id, fireAt, e);
    }
  } finally { schedulingBusy = false; }
}
setInterval(scheduleAllReminders, 5 * 60 * 1000);

document.getElementById('ntfyGenBtn').addEventListener('click', () => {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const rand = [...bytes].map(b => (b % 36).toString(36)).join('');
  document.getElementById('ntfyTopicInput').value = 'andiany-' + rand;
});
document.getElementById('ntfySaveBtn').addEventListener('click', async () => {
  const raw = document.getElementById('ntfyTopicInput').value.trim();
  const clean = raw.replace(/[^A-Za-z0-9_-]/g, '');
  if(clean.length < 10){ alert('Choisis un nom d’au moins 10 caractères (lettres, chiffres, - ou _). Le bouton 🎲 en génère un.'); return; }
  document.getElementById('ntfyTopicInput').value = clean;
  await db.collection('app').doc('cheftaine').set({ ntfyTopic: clean }, { merge: true });
  alert('Canal enregistré. Abonne-toi dans l’appli ntfy avec exactement ce nom.');
});
document.getElementById('ntfyTestBtn').addEventListener('click', async () => {
  if(!ntfyTopic){ alert('Enregistre d’abord un nom de canal.'); return; }
  try{
    await ntfyPublish({ title: '🔔 Test Andiany Mamikely', message: 'Les rappels fonctionnent 🎉', tags: ['tada'] });
    alert('Test envoyé : tu devrais recevoir la notification dans ntfy dans quelques secondes.');
  }catch(err){
    alert('L’envoi a échoué (pas de connexion ?). Réessaie.');
  }
});

// ================= Démarrage des données =================
function startAppData(){
  listenEvents();
  listenChat();
  listenMembers();
  listenSettings();
  listenLovitao();
  listenPresence();
  listenCheftaineGate();
  listenArgent();
  listenRubriques();
}

// Enregistre le service worker (support hors-ligne pour la coquille de l'app)
if('serviceWorker' in navigator){
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
