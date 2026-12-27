'use strict';
const $ = id => document.getElementById(id);
const FIELDS = ['name','code','brand','year','case','series','seriesNo','number','color','price','date'];
let items = [], catalog = [], draft = null, tab = 'add', dupTouched = false, syncing = false, job = 0;

// ---------- storage (IndexedDB) ----------
const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('mywheels', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function tx(store, mode, fn) {
  const db = await dbp;
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => ok(req && req.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
const putItem = it => tx('items', 'readwrite', s => s.put(it));
const getMeta = k => tx('meta', 'readonly', s => s.get(k));
const setMeta = (k, v) => tx('meta', 'readwrite', s => s.put(v, k));

// ---------- backend ----------
const cfg = () => { try { return JSON.parse(localStorage.getItem('cfg')) || {}; } catch (e) { return {}; } };
async function api(action, body) {
  const c = cfg();
  if (!c.url) throw new Error('Add your script URL in Settings first');
  const res = await fetch(c.url, { method: 'POST', body: JSON.stringify({ action, secret: c.secret, ...body }) });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error);
  return out.data;
}
const say = t => { $('msg').textContent = t || ''; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------- matching ----------
function findDuplicate(car, skipId) {
  const code = norm(car.code), name = norm(car.name), color = norm(car.color);
  return items.find(it => {
    if (it.id === skipId) return false;
    if (code && it.code) return norm(it.code) === code;
    if (!name || norm(it.name) !== name) return false;
    return !color || !it.color || norm(it.color) === color;
  });
}
function candidates(name, color) {
  const words = String(name || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1);
  if (!words.length) return [];
  return catalog.map(c => {
    const n = c.name.toLowerCase();
    let score = words.filter(w => n.includes(w)).length / words.length;
    if (norm(c.name) === norm(name)) score += 1;
    if (color && norm(c.color).includes(norm(color))) score += 0.2;
    return { c, score };
  }).filter(x => x.score >= 0.6).sort((a, b) => b.score - a.score || b.c.year - a.c.year).slice(0, 6).map(x => x.c);
}
// The front of a card shows year and collector number but no code.
function byNumber(year, number, color) {
  if (!year || !number) return [];
  const list = catalog.filter(c => String(c.year) === String(year) && parseInt(c.number, 10) === parseInt(number, 10));
  const same = list.filter(c => color && norm(c.color).includes(norm(color)));
  return same.length ? same : list;
}
const byCode = code => catalog.find(c => norm(c.code) === norm(code));

// ---------- add a car ----------
function loadImage(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Could not read that photo')); };
    img.src = url;
  });
}
function shrink(img, max, q) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', q);
}
const setFields = car => FIELDS.forEach(f => { if (car[f] !== undefined && car[f] !== '') $('f_' + f).value = car[f]; });
const readFields = () => Object.fromEntries(FIELDS.map(f => [f, $('f_' + f).value.trim()]));

function refreshBanner() {
  const car = readFields(), hit = findDuplicate(car, draft && draft.id);
  if (!dupTouched) $('f_dup').checked = !!hit;
  const b = $('banner');
  b.hidden = !car.name && !car.code;
  b.className = 'banner' + (hit ? ' dup' : '');
  const same = !hit && items.find(i => i.id !== (draft && draft.id) && norm(i.name) === norm(car.name));
  b.textContent = hit ? 'Duplicate: you already have ' + hit.name
    : same ? 'New: you have this model in another version' : 'New car for your collection';
}
function showMatches(list) {
  $('matches').innerHTML = list.length ? '<label>Tap the matching car</label>' + list.map((c, i) =>
    `<button type="button" class="pick" data-i="${i}">${esc(c.name)} · ${esc(c.color)} · ${esc(c.year)} · case ${esc(c.case)} · ${esc(c.code)}</button>`).join('') : '';
  $('matches').onclick = e => {
    const b = e.target.closest('.pick');
    if (!b) return;
    setFields(list[b.dataset.i]); $('matches').innerHTML = ''; refreshBanner();
  };
}
function openForm(d) {
  draft = d; dupTouched = false;
  $('form').reset(); $('matches').innerHTML = '';
  $('preview').src = d.photo || d.thumb;
  $('start').hidden = true; $('form').hidden = false;
}
function closeForm() {
  job++; draft = null;
  $('form').hidden = true; $('start').hidden = false;
}
async function onPhoto(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const img = await loadImage(file);
    openForm({ id: crypto.randomUUID(), photo: shrink(img, 1600, 0.82), thumb: shrink(img, 320, 0.7), isNew: true });
    $('f_date').value = new Date().toLocaleDateString('en-CA');
    refreshBanner();
    if (!cfg().url || !navigator.onLine) return say('Type the details below.');
    const mine = ++job;
    say('Reading the photo…');
    const found = await api('identify', { image: draft.photo.split(',')[1] });
    if (mine !== job) return;
    ['number', 'seriesNo'].forEach(k => { if (found[k]) found[k] = String(found[k]).split('/')[0].trim(); });
    const numbered = byNumber(found.year, found.number, found.color);
    const sure = numbered.length === 1 && norm(numbered[0].color).includes(norm(found.color));
    const exact = (found.code && byCode(found.code)) || (sure ? numbered[0] : null);
    // Keep anything already typed while waiting.
    const merged = { ...found, ...(exact || {}) };
    FIELDS.forEach(f => { if (f !== 'date' && !$('f_' + f).value && merged[f]) $('f_' + f).value = merged[f]; });
    showMatches(exact ? [] : numbered.length ? numbered : candidates(found.name, found.color));
    refreshBanner();
    say(exact ? 'Found in the case list. Check and save.' : 'Check the details before saving.');
  } catch (err) { say(err.message); }
}
async function rotate() {
  if (!draft || !draft.photo) return say('This photo is already in Drive.');
  const img = new Image();
  img.src = draft.photo;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.height; cv.height = img.width;
  const g = cv.getContext('2d');
  g.translate(cv.width, 0); g.rotate(Math.PI / 2); g.drawImage(img, 0, 0);
  draft.photo = cv.toDataURL('image/jpeg', 0.85);
  draft.thumb = shrink(cv, 320, 0.7);
  $('preview').src = draft.photo;
}
async function onSave(e) {
  e.preventDefault();
  if (!draft) return;
  job++;
  const { isNew, ...base } = draft;
  const it = { ...base, ...readFields(), dup: $('f_dup').checked, added: base.added || Date.now() };
  try {
    await putItem(it);
  } catch (err) { return say('Could not save: ' + err.message); }
  items = items.filter(x => x.id !== it.id).concat(it);
  await setMeta('dirty', true);
  closeForm();
  say(it.name + (it.dup ? ' saved to Duplicates.' : ' saved to Collection.'));
  sync();
}

// ---------- upload + backup ----------
async function sync(manual) {
  if (syncing || !cfg().url || !navigator.onLine) { if (manual) say('Not ready: check Settings and internet.'); return; }
  syncing = true;
  try {
    for (const it of items.filter(x => x.photo && !x.fileId)) {
      const { fileId } = await api('upload', { id: it.id, name: it.name, dup: it.dup, image: it.photo.split(',')[1] });
      const live = items.find(x => x.id === it.id);
      if (!live) { await api('trash', { id: it.id, fileId }); continue; }
      live.fileId = fileId; delete live.photo;
      await putItem(live);
      await setMeta('dirty', true);
    }
    if (await getMeta('dirty')) {
      if (items.length) {
        await setMeta('dirty', false);
        try { await api('backup', { items: items.map(({ photo, ...rest }) => rest) }); }
        catch (err) { await setMeta('dirty', true); throw err; }
      }
    }
    if (manual) say('Drive is up to date.');
  } catch (err) { say('Saved on phone. Drive upload will retry. ' + err.message); }
  finally { syncing = false; }
}

// ---------- lists ----------
function render() {
  const q = $('q').value.toLowerCase();
  const shown = items.filter(i => i.dup === (tab === 'dups'))
    .filter(i => FIELDS.map(f => i[f]).join(' ').toLowerCase().includes(q))
    .sort((a, b) => b.added - a.added);
  const total = items.filter(i => i.dup === (tab === 'dups')).length;
  $('rows').innerHTML = `<p>${total} car${total === 1 ? '' : 's'}</p>` + shown.map(i =>
    `<button class="row" data-id="${esc(i.id)}"><img src="${esc(i.thumb)}" alt=""><span><b>${esc(i.name)}</b>
     <small>${esc([i.year, i.case && 'Case ' + i.case, i.color].filter(Boolean).join(' · '))}</small>
     <small>${esc([i.series, i.code].filter(Boolean).join(' · '))}</small>
     <small>${i.fileId ? 'In Drive' : 'Waiting to upload'}</small></span></button>`).join('');
}
function show(name) {
  tab = name; say('');
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  $('add').hidden = name !== 'add';
  $('list').hidden = !(name === 'mine' || name === 'dups');
  $('settings').hidden = name !== 'settings';
  if (!$('list').hidden) render();
}
function openItem(id) {
  const it = items.find(x => x.id === id);
  show('add');
  openForm({ ...it });
  setFields(it);
  dupTouched = true; $('f_dup').checked = it.dup;
  refreshBanner();
  const del = document.createElement('button');
  del.type = 'button'; del.className = 'btn del'; del.textContent = 'Delete this car';
  del.onclick = async () => {
    if (!confirm('Delete ' + it.name + '? Its Drive photo goes to the bin.')) return;
    await tx('items', 'readwrite', s => s.delete(id));
    items = items.filter(x => x.id !== id);
    await setMeta('dirty', true);
    closeForm(); del.remove(); show('mine');
    if (it.fileId) api('trash', { id, fileId: it.fileId }).catch(e => say('Photo not removed from Drive: ' + e.message));
    sync();
  };
  $('matches').after(del);
  const oldClose = $('cancel').onclick;
  $('cancel').onclick = () => { del.remove(); $('cancel').onclick = oldClose; oldClose(); };
  $('form').addEventListener('submit', () => { del.remove(); $('cancel').onclick = oldClose; }, { once: true });
}

// ---------- settings ----------
function info() {
  $('info').innerHTML = `<p>${items.length} cars on this phone · ${catalog.length} cars in the case lists</p>`;
}
async function updateCatalog() {
  try {
    say('Updating case lists. This can take a minute…');
    catalog = await api('catalog', { refresh: true });
    await setMeta('catalog', catalog);
    say('Case lists updated.'); info();
  } catch (err) { say(err.message); }
}
async function restore() {
  try {
    say('Restoring…');
    const saved = await api('restore', {});
    const have = new Set(items.map(i => i.id));
    for (const it of saved.filter(i => !have.has(i.id))) { await putItem(it); items.push(it); }
    await setMeta('dirty', true);
    say(items.length + ' cars on this phone.'); info(); sync();
  } catch (err) { say(err.message); }
}

async function init() {
  items = await tx('items', 'readonly', s => s.getAll());
  catalog = (await getMeta('catalog')) || [];
  $('s_url').value = cfg().url || ''; $('s_secret').value = cfg().secret || '';
  $('cam').onchange = $('lib').onchange = onPhoto;
  $('form').onsubmit = onSave;
  $('rotate').onclick = rotate;
  $('cancel').onclick = () => { closeForm(); say(''); };
  $('form').addEventListener('input', e => {
    if (e.target.id === 'f_dup') { dupTouched = true; return; }
    if (e.target.id === 'f_code') { const c = byCode(e.target.value); if (c) setFields({ ...c, code: c.code }); }
    refreshBanner();
  });
  $('f_name').onchange = () => { if (!byCode($('f_code').value)) showMatches(candidates($('f_name').value, $('f_color').value)); };
  $('q').oninput = render;
  $('rows').onclick = e => { const r = e.target.closest('.row'); if (r) openItem(r.dataset.id); };
  document.querySelector('nav').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (draft && b.dataset.tab !== 'add') $('cancel').click();
    show(b.dataset.tab); info();
  };
  $('s_save').onclick = async () => {
    localStorage.setItem('cfg', JSON.stringify({ url: $('s_url').value.trim(), secret: $('s_secret').value }));
    say('Settings saved.');
    if (!catalog.length && navigator.onLine) await updateCatalog();
    sync();
  };
  $('s_catalog').onclick = updateCatalog;
  $('s_sync').onclick = () => sync(true);
  $('s_restore').onclick = restore;
  window.addEventListener('online', () => sync());
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  info(); sync();
}
init().catch(e => say('Could not start: ' + e.message));
