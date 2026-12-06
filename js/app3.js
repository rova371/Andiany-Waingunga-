if(bgImageFile){
  bgImageFile.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if(!file) return;
    try {
      newBgImage = await fileToCompressedDataURL(file, 1000, 0.6);
      document.getElementById('bgPreview').style.backgroundImage = `url("${newBgImage}")`;
    } catch(err){
      alert("Impossible de lire cette image, essaie une autre photo.");
    }
  });
}

document.getElementById('saveSettingsBtn').addEventListener('click', () => {
  const fontSel = document.getElementById('fontSelect');
  const bgColorEl = document.getElementById('bgColorInput');
  const payload = {
    appName: document.getElementById('setAppName').value.trim() || 'Andiany Mamikely',
    motto: document.getElementById('setMotto').value.trim() || null,
    accent: chosenAccent,
    mode: chosenMode,
    font: fontSel ? fontSel.value : '',
    bgColor: bgColorEl ? bgColorEl.value : null,
    icons: chosenIcons,
    musicUrl: document.getElementById('musicUrlInput').value.trim() || null,
    updatedBy: myName,
  };
  if(newBgImage !== undefined) payload.bgImage = newBgImage;
  db.collection('app').doc('settings').set(payload, { merge: true });
});

function listenSettings(){
  db.collection('app').doc('settings').onSnapshot((doc) => applySettings(doc.data()));
}

// ================= SUIVI LOVITAO =================
// Sous-onglets (Tableau / Évolution / Présence)
document.querySelectorAll('.subtab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.subtab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.subview').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('sub-' + btn.dataset.sub).classList.add('active');
  });
});

const LOVITAO_COLS = ['mm', 'vkm1', 'vkm2', 'mpiremby', 'talenta'];
const LOVITAO_LABELS = { mm: 'MM', vkm1: 'VKM I', vkm2: 'VKM II', mpiremby: 'Mpiremby', talenta: 'Talenta' };
let lovitaoData = {};
let lovitaoSearch = '';

function listenLovitao(){
  db.collection('lovitao').orderBy('name').onSnapshot((snap) => {
    const next = {};
    snap.forEach(d => { next[d.id] = d.data(); });
    lovitaoData = next;
    renderLovitaoList();
    renderEvolutionList();
  });
}

// Sauvegarde une seule case du tableau, sans redessiner (pour ne pas perdre
// le focus pendant que la personne tape).
function saveLovitaoCell(id, field, value){
  db.collection('lovitao').doc(id).set({ [field]: value }, { merge: true });
}

function matchesSearch(name){
  if(!lovitaoSearch) return true;
  return (name || '').toLowerCase().includes(lovitaoSearch.toLowerCase());
}

function renderLovitaoList(){
  const tbody = document.getElementById('childList');
  if(!tbody) return;
  tbody.innerHTML = '';
  const entries = Object.entries(lovitaoData).filter(([id, c]) => matchesSearch(c.name));
  if(entries.length === 0){
    const msg = lovitaoSearch ? 'Aucun nom ne correspond à ta recherche.' : 'Aucune ligne pour l’instant — clique sur "+ Ajouter une ligne".';
    tbody.innerHTML = `<tr><td colspan="7" style="padding:14px; color:var(--text-dim); font-size:0.85rem; border:none;">${msg}</td></tr>`;
    return;
  }
  entries.forEach(([id, child]) => {
    const tr = document.createElement('tr');

    const nameTd = document.createElement('td');
    nameTd.setAttribute('data-label', 'Nom');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = child.name || '';
    nameInput.placeholder = 'Nom';
    nameInput.addEventListener('change', () => saveLovitaoCell(id, 'name', nameInput.value.trim()));
    nameTd.appendChild(nameInput);
    tr.appendChild(nameTd);

    LOVITAO_COLS.forEach(field => {
      const td = document.createElement('td');
      td.setAttribute('data-label', LOVITAO_LABELS[field] || field);
      const input = document.createElement('input');
      input.type = field === 'date' ? 'date' : 'text';
      input.value = child[field] || '';
      input.addEventListener('change', () => saveLovitaoCell(id, field, input.value.trim ? input.value.trim() : input.value));
      td.appendChild(input);
      tr.appendChild(td);
    });

    const delTd = document.createElement('td');
    delTd.className = 'suivi-del';
    const delBtn = document.createElement('button');
    delBtn.textContent = '🗑';
    delBtn.title = 'Supprimer cette ligne';
    delBtn.addEventListener('click', () => {
      if(confirm(`Supprimer ${child.name || 'cette ligne'} du suivi ?`)) db.collection('lovitao').doc(id).delete();
    });
    delTd.appendChild(delBtn);
    tr.appendChild(delTd);

    tbody.appendChild(tr);
  });
}

// ---- Évolution : plusieurs entrées datées par personne (points forts /
// points faibles / à améliorer), pour suivre dans le temps ----
function renderEvolutionList(){
  const wrap = document.getElementById('evolutionList');
  if(!wrap) return;
  wrap.innerHTML = '';
  const entries = Object.entries(lovitaoData).filter(([id, c]) => matchesSearch(c.name));
  if(entries.length === 0){
    wrap.innerHTML = `<div style="color:var(--text-dim); font-size:0.85rem;">${lovitaoSearch ? 'Aucun nom ne correspond à ta recherche.' : 'Ajoute d’abord une ligne dans l’onglet Tableau.'}</div>`;
    return;
  }
  entries.forEach(([id, child]) => {
    const evols = child.evolutions || [];
    const card = document.createElement('div');
    card.className = 'child-card';
    const rowsHtml = evols.map((ev2, i) => `
      <tr>
        <td><input type="date" data-i="${i}" data-field="date" value="${ev2.date || ''}"></td>
        <td><input type="text" data-i="${i}" data-field="fort" placeholder="Points forts" value="${escapeHtml(ev2.fort || '')}"></td>
        <td><input type="text" data-i="${i}" data-field="faible" placeholder="Points faibles" value="${escapeHtml(ev2.faible || '')}"></td>
        <td><input type="text" data-i="${i}" data-field="ameliorer" placeholder="À améliorer" value="${escapeHtml(ev2.ameliorer || '')}"></td>
        <td class="suivi-del"><button data-act="del-evol" data-i="${i}">🗑</button></td>
      </tr>
    `).join('');
    card.innerHTML = `
      <div class="child-card-head">
        <h4>${escapeHtml(child.name || '(sans nom)')}</h4>
        <button class="btn ghost small" data-act="add-evol">+ Entrée</button>
      </div>
      <div class="grid-wrap" style="padding:2px;">
        <table class="suivi-table">
          <thead><tr><th>Date</th><th>Points forts</th><th>Points faibles</th><th>À améliorer</th><th></th></tr></thead>
          <tbody>${rowsHtml || `<tr><td colspan="5" style="padding:10px; color:var(--text-dim); font-size:0.82rem; border:none;">Aucune entrée pour l’instant.</td></tr>`}</tbody>
        </table>
      </div>
    `;
    card.querySelector('[data-act="add-evol"]').addEventListener('click', () => {
      const newEvols = [...evols, { date: fmtDate(new Date()), fort: '', faible: '', ameliorer: '' }];
      db.collection('lovitao').doc(id).update({ evolutions: newEvols });
    });
    card.querySelectorAll('[data-act="del-evol"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.i);
        const newEvols = evols.slice(0, i).concat(evols.slice(i + 1));
        db.collection('lovitao').doc(id).update({ evolutions: newEvols });
      });
    });
    card.querySelectorAll('input[data-field]').forEach(input => {
      input.addEventListener('change', () => {
        const i = Number(input.dataset.i);
        const field = input.dataset.field;
        const newEvols = evols.map((ev2, idx) => idx === i ? { ...ev2, [field]: input.value } : ev2);
        db.collection('lovitao').doc(id).update({ evolutions: newEvols });
      });
    });
    wrap.appendChild(card);
  });
}

const lovitaoSearchInput = document.getElementById('lovitaoSearch');
if(lovitaoSearchInput){
  lovitaoSearchInput.addEventListener('input', () => {
    lovitaoSearch = lovitaoSearchInput.value.trim();
    renderLovitaoList();
    renderEvolutionList();
  });
}

const addChildBtn = document.getElementById('addChildBtn');
if(addChildBtn){
  addChildBtn.addEventListener('click', () => {
    db.collection('lovitao').add({ name: '', createdBy: myName, createdAt: Date.now(), date: fmtDate(new Date()) });
  });
}

// ---- Présence : un dimanche par colonne, d'octobre 2026 à septembre 2027 ----
function generateSundays(startYear){
  const list = [];
  let d = new Date(startYear, 9, 1); // 1er octobre
  while(d.getDay() !== 0) d.setDate(d.getDate() + 1);
  const end = new Date(startYear + 1, 8, 30); // 30 septembre de l'année suivante
  while(d <= end){
    list.push(fmtDate(d));
    d.setDate(d.getDate() + 7);
  }
  return list;
}
const SUNDAYS = generateSundays(2026);
const PRES_MONTH_KEYS = [...new Set(SUNDAYS.map(d => d.slice(0, 7)))]; // ex: "2026-10"
let presMonthIdx = 0;
const PRES_MONTH_NAMES = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

function currentMonthSundays(){
  const key = PRES_MONTH_KEYS[presMonthIdx];
  return SUNDAYS.filter(d => d.startsWith(key));
}
function renderPresMonthLabel(){
  const key = PRES_MONTH_KEYS[presMonthIdx];
  const [y, m] = key.split('-').map(Number);
  const label = document.getElementById('presMonthLabel');
  if(label) label.textContent = `${PRES_MONTH_NAMES[m - 1]} ${y}`;
}
document.getElementById('presPrevBtn')?.addEventListener('click', () => {
  if(presMonthIdx > 0){ presMonthIdx--; renderPresMonthLabel(); renderPresenceHead(); renderPresenceBody(); }
});
document.getElementById('presNextBtn')?.addEventListener('click', () => {
  if(presMonthIdx < PRES_MONTH_KEYS.length - 1){ presMonthIdx++; renderPresMonthLabel(); renderPresenceHead(); renderPresenceBody(); }
});

function renderPresenceHead(){
  const row = document.getElementById('presenceHeadRow');
  if(!row) return;
  row.innerHTML = '<th>Nom</th>' + currentMonthSundays().map(dstr => {
    const dt = new Date(dstr + 'T00:00:00');
    return `<th>${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}</th>`;
  }).join('');
}
renderPresMonthLabel();
renderPresenceHead();

let presenceData = {};
function listenPresence(){
  db.collection('presence').orderBy('name').onSnapshot((snap) => {
    const next = {};
    snap.forEach(d => { next[d.id] = d.data(); });
    presenceData = next;
    renderPresenceBody();
  });
}

function renderPresenceBody(){
  const tbody = document.getElementById('presenceBody');
  if(!tbody) return;
  tbody.innerHTML = '';
  const monthSundays = currentMonthSundays();
  const entries = Object.entries(presenceData);
  if(entries.length === 0){
    tbody.innerHTML = `<tr><td colspan="${monthSundays.length + 1}" style="padding:14px; color:var(--text-dim); font-size:0.85rem; border:none;">Aucun nom pour l’instant — clique sur "+ Ajouter un nom".</td></tr>`;
  } else {
    entries.forEach(([id, person]) => {
      const marks = person.marks || {};
      const tr = document.createElement('tr');
      const nameTd = document.createElement('td');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.value = person.name || '';
      nameInput.placeholder = 'Nom';
      nameInput.addEventListener('change', () => db.collection('presence').doc(id).set({ name: nameInput.value.trim() }, { merge: true }));
      nameTd.appendChild(nameInput);
      tr.appendChild(nameTd);

      monthSundays.forEach(dateStr => {
        const td = document.createElement('td');
        td.className = 'presence-cell';
        const state = marks[dateStr];
        if(state === true){ td.textContent = '✅'; td.classList.add('present'); }
        else if(state === false){ td.textContent = '❌'; td.classList.add('absent'); }
        else td.textContent = '—';
        td.addEventListener('click', () => {
          let next;
          if(state === true) next = false;
          else if(state === false) next = null;
          else next = true;
          if(next === null){
            db.collection('presence').doc(id).update({ [`marks.${dateStr}`]: firebase.firestore.FieldValue.delete() });
          } else {
            db.collection('presence').doc(id).set({ marks: { [dateStr]: next } }, { merge: true });
          }
        });
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }
  // Les statistiques portent sur l'année complète, pas seulement le mois affiché
  let present = 0, absent = 0;
  entries.forEach(([, person]) => {
    const marks = person.marks || {};
    SUNDAYS.forEach(d => { if(marks[d] === true) present++; else if(marks[d] === false) absent++; });
  });
  const stats = document.getElementById('presenceStats');
  if(stats) stats.textContent = `Sur l'année : ${present} présence(s) enregistrée(s) · ${absent} absence(s) enregistrée(s)`;
}

document.getElementById('addPresenceNameBtn')?.addEventListener('click', () => {
  const name = prompt('Nom à ajouter au suivi de présence :');
  if(name && name.trim()) db.collection('presence').add({ name: name.trim(), marks: {}, createdBy: myName });
});

// ================= ESPACE CHEFTAINES =================
async function sha256Hex(str){
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

let cheftainePinHash = undefined; // undefined = pas encore chargé, null = pas de code créé
