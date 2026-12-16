'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// ---------- Icons ----------
const I = {
  power: '<svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><rect x="13" y="4.5" width="4" height="5" rx="1"/><rect x="7" y="14.5" width="4" height="5" rx="1"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M6 12h12M12 6v12"/></svg>',
  speaker: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  vinyl: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 12h.01"/></svg>',
  line: '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="12" r="3.5"/><circle cx="16.5" cy="12" r="3.5"/><path d="M7.5 12h.01M16.5 12h.01"/></svg>',
  coax: '<svg viewBox="0 0 24 24"><circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="2"/><path d="M12 16v5"/></svg>',
  optical: '<svg viewBox="0 0 24 24"><path d="M5 6h14v8l-3 4H8l-3-4z"/><circle cx="12" cy="11" r="1.5"/></svg>',
  bt: '<svg viewBox="0 0 24 24"><path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9"/></svg>',
  cast: '<svg viewBox="0 0 24 24"><path d="M3 9V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-6"/><path d="M3 13a6 6 0 0 1 6 6M3 16.5A2.5 2.5 0 0 1 5.5 19M3 19h.01"/></svg>',
  tv: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M8 20h8"/></svg>',
};

// Eingänge des C338. Die Namen links sind das, was der Verstärker erwartet.
const SOURCES = [
  { id: 'Phono', name: 'Phono', sub: 'Plattenspieler', icon: 'vinyl', group: 'main' },
  { id: 'Stream', name: 'Chromecast', sub: 'Streaming', icon: 'cast', group: 'main' },
  { id: 'Wireless', name: 'Bluetooth', sub: 'Handy', icon: 'bt', group: 'main' },
  { id: 'TV', name: 'TV', sub: 'Digital', icon: 'tv', group: 'main' },
  { id: 'Line1', name: 'Line 1', sub: 'Cinch', icon: 'line', group: 'line' },
  { id: 'Line2', name: 'Line 2', sub: 'Cinch', icon: 'line', group: 'line' },
  { id: 'Opt1', name: 'Optisch 1', sub: 'Digital', icon: 'optical', group: 'opt' },
  { id: 'Opt2', name: 'Optisch 2', sub: 'Digital', icon: 'optical', group: 'opt' },
  { id: 'Coax1', name: 'Coax 1', sub: 'Digital', icon: 'coax', group: 'coax' },
  { id: 'Coax2', name: 'Coax 2', sub: 'Digital', icon: 'coax', group: 'coax' },
];
const GROUPS = ['main', 'line', 'opt', 'coax', 'other'];
const VOL_MIN = -80;

let S = {};                       // Zustand vom Verstärker
let st = { connected: false, maxVolume: -10, ampHost: '' };
let bridgeOk = false;
let localVolUntil = 0;            // solange der Nutzer schiebt, keine fremden Werte übernehmen
let hidden = JSON.parse(localStorage.getItem('nad.hidden') || '["TV"]');

// ---------- Hilfen ----------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3200);
}

async function cmd(...cmds) {
  try {
    const r = await fetch('/api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmds }) });
    const j = await r.json();
    if (!r.ok) { toast(j.error || 'Hat nicht geklappt.'); return false; }
    return true;
  } catch (_) {
    toast('Brücke nicht erreichbar. Läuft sie noch auf dem Android-Handy?');
    return false;
  }
}

async function setConfig(data) {
  const r = await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  return r.json();
}

const isOn = (k) => S[k] === 'On';
const fmtDb = (v) => (v > 0 ? '+' : '') + (Number.isInteger(v) ? String(v) : v.toFixed(1));
const maxVol = () => Math.min(12, st.maxVolume);

// ---------- Darstellung ----------
function renderStatus() {
  const b = document.body;
  b.classList.remove('loading');
  const power = isOn('Main.Power');
  const src = SOURCES.find((s) => s.id === S['Main.Source']);
  let text, notice = null;

  if (!bridgeOk) {
    text = 'Brücke nicht erreichbar';
    notice = { text: 'Die App erreicht die Brücke nicht. Prüf, ob das Android-Handy im WLAN ist und Termux läuft.', btn: 'Neu verbinden', fn: connectEvents };
  } else if (!st.ampHost) {
    text = 'Kein Verstärker eingestellt';
    notice = { text: 'Such deinen C338 einmal im Netz. Danach verbindet sich die App von selbst.', btn: 'Verstärker suchen', fn: () => { openSheet(); scan(); } };
  } else if (!st.connected) {
    text = 'Verstärker nicht erreichbar';
    notice = { text: `Keine Antwort von ${st.ampHost}. Ist der C338 am Strom, im WLAN und Netzwerk-Standby an?`, btn: 'Einstellungen', fn: openSheet };
  } else if (!('Main.Power' in S)) {
    text = 'Verbunden, warte auf Antwort';
  } else if (!power) {
    text = 'Standby';
    notice = { text: 'Der Verstärker ist im Standby.', btn: 'Einschalten', fn: () => { S['Main.Power'] = 'On'; render(); cmd('Main.Power=On'); } };
  } else {
    text = 'An' + (src ? ` · ${src.name}` : S['Main.Source'] ? ` · ${S['Main.Source']}` : '');
  }

  $('#status').textContent = text;
  // App heißt wie die Anlage, die sich meldet
  const name = 'NAD ' + (S['Main.Model'] || 'C338');
  $('h1').textContent = name;
  document.title = name;
  b.classList.toggle('live', bridgeOk && st.connected && power);
  b.classList.toggle('problem', !bridgeOk || (st.ampHost && !st.connected));
  b.classList.toggle('nolink', !bridgeOk || !st.connected);
  b.classList.toggle('off', !power);
  $('#btnPower').classList.toggle('is-on', power);

  const n = $('#notice');
  n.hidden = !notice;
  if (notice) {
    $('#noticeText').textContent = notice.text;
    $('#noticeBtn').textContent = notice.btn;
    $('#noticeBtn').onclick = notice.fn;
  }
}

function volPct(v) { return ((v - VOL_MIN) / (maxVol() - VOL_MIN)) * 100; }

function renderVolume(v) {
  if (v === undefined) v = Number(S['Main.Volume']);
  if (Number.isNaN(v)) { $('#volVal').textContent = '--'; $('.slider .fill').style.width = '0'; return; }
  $('#volVal').textContent = fmtDb(v);
  $('.slider .fill').style.width = Math.max(0, Math.min(100, volPct(v))) + '%';
  $('#slider').setAttribute('aria-valuenow', v);
}

function renderSources() {
  const cur = S['Main.Source'];
  const list = SOURCES.filter((s) => !hidden.includes(s.id) || s.id === cur);
  if (cur && !SOURCES.some((s) => s.id === cur)) list.push({ id: cur, name: cur, sub: 'Vom Gerät gemeldet', icon: 'line', group: 'other' });
  const box = $('#sources');
  box.innerHTML = '';
  // Jede Gruppe bekommt ihre eigene Reihe, damit 1 und 2 immer nebeneinander stehen
  for (const g of GROUPS) {
    const items = list.filter((s) => s.group === g);
    if (!items.length) continue;
    const row = document.createElement('div');
    const cols = g === 'main' ? (items.length === 4 ? 2 : Math.min(items.length, 3)) : 2;
    row.className = 'src-row' + (g === 'main' && cols === 3 ? ' tall' : '');
    row.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    for (const s of items) {
      const b = document.createElement('button');
      b.className = 'src' + (s.id === cur ? ' active' : '');
      b.innerHTML = `${I[s.icon]}<span>${s.name}<small>${s.sub}</small></span>`;
      b.onclick = () => { S['Main.Source'] = s.id; render(); cmd(`Main.Source=${s.id}`); };
      row.appendChild(b);
    }
    box.appendChild(row);
  }
}

function renderSettings() {
  $$('input[type=checkbox][data-key]').forEach((el) => { el.checked = isOn(el.dataset.key); });
  $$('#segBright button').forEach((b) => b.classList.toggle('active', b.dataset.v === S['Main.Brightness']));
  $('#limit').value = st.maxVolume;
  $('#limitVal').textContent = fmtDb(st.maxVolume) + ' dB';
  $('#volLimit').textContent = `Grenze ${fmtDb(st.maxVolume)} dB`;
  if (document.activeElement !== $('#ampHost')) $('#ampHost').value = st.ampHost || '';

  const info = $('#info');
  info.innerHTML = '';
  const keys = Object.keys(S).sort();
  if (!keys.length) info.innerHTML = '<dt>Noch keine Daten</dt><dd></dd>';
  for (const k of keys) {
    const dt = document.createElement('dt'); dt.textContent = k.replace(/^Main\./, '');
    const dd = document.createElement('dd'); dd.textContent = S[k];
    info.append(dt, dd);
  }
}

function renderSourceToggles() {
  const box = $('#sourceToggles');
  box.innerHTML = '';
  for (const s of SOURCES) {
    const l = document.createElement('label');
    l.className = 'switch-row';
    l.innerHTML = `<span><b>${s.name}</b><small>${s.sub}</small></span><input type="checkbox"><i class="sw"></i>`;
    const input = l.querySelector('input');
    input.checked = !hidden.includes(s.id);
    input.onchange = () => {
      hidden = input.checked ? hidden.filter((h) => h !== s.id) : [...hidden, s.id];
      localStorage.setItem('nad.hidden', JSON.stringify(hidden));
      renderSources();
    };
    box.appendChild(l);
  }
}

function render() {
  renderStatus();
  if (Date.now() > localVolUntil) renderVolume();
  const mute = isOn('Main.Mute');
  document.body.classList.toggle('muted-on', mute);
  $('#btnMute').classList.toggle('active', mute);
  $('#btnMute .ico').innerHTML = mute ? I.muted : I.speaker;
  $('#btnMute .lbl').textContent = mute ? 'Stumm an' : 'Stumm';
  renderSources();
  renderSettings();
}

// ---------- Lautstärke ----------
let sendTimer = null, lastSent = 0, pendingVol = null;
function queueVolume(v) {
  pendingVol = v;
  localVolUntil = Date.now() + 1500;
  const wait = Math.max(0, 120 - (Date.now() - lastSent));
  clearTimeout(sendTimer);
  sendTimer = setTimeout(() => {
    lastSent = Date.now();
    S['Main.Volume'] = String(pendingVol);
    cmd(`Main.Volume=${pendingVol}`);
  }, wait);
}

function volFromX(x) {
  const r = $('#slider').getBoundingClientRect();
  const p = Math.max(0, Math.min(1, (x - r.left) / r.width));
  return Math.round((VOL_MIN + p * (maxVol() - VOL_MIN)) * 2) / 2;
}

function stepVolume(d) {
  const cur = Number(S['Main.Volume']);
  if (Number.isNaN(cur)) return cmd(d > 0 ? 'Main.Volume+' : 'Main.Volume-');
  const v = Math.max(VOL_MIN, Math.min(maxVol(), cur + d));
  if (d > 0 && cur >= maxVol()) return toast(`Grenze erreicht (${fmtDb(maxVol())} dB). Ändern kannst du sie in den Einstellungen.`);
  S['Main.Volume'] = String(v);
  renderVolume(v);
  queueVolume(v);
}

function setupSlider() {
  const el = $('#slider');
  let drag = false;
  el.addEventListener('pointerdown', (e) => {
    drag = true; el.setPointerCapture(e.pointerId);
    const v = volFromX(e.clientX); renderVolume(v); queueVolume(v);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const v = volFromX(e.clientX); renderVolume(v); queueVolume(v);
  });
  const end = () => { drag = false; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); stepVolume(0.5); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); stepVolume(-0.5); }
  });
}

// Gedrückt halten: weiter regeln
function holdRepeat(btn, fn) {
  let t1, t2;
  const stop = () => { clearTimeout(t1); clearInterval(t2); };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); fn();
    t1 = setTimeout(() => { t2 = setInterval(fn, 90); }, 400);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
}

// ---------- Live-Verbindung ----------
let es = null;
function connectEvents() {
  if (es) es.close();
  es = new EventSource('/api/events');
  es.addEventListener('open', () => { bridgeOk = true; render(); });
  es.addEventListener('error', () => { bridgeOk = false; render(); });
  es.addEventListener('status', (e) => { st = JSON.parse(e.data); bridgeOk = true; render(); });
  es.addEventListener('state', (e) => {
    const diff = JSON.parse(e.data);
    if (Date.now() < localVolUntil) delete diff['Main.Volume'];
    Object.assign(S, diff);
    render();
    autoStart();
  });
  es.addEventListener('log', (e) => addLogLine(JSON.parse(e.data)));
}

// ---------- Beim Öffnen direkt loslegen ----------
// Ist der Verstärker aus, wenn du die App öffnest: einschalten und auf deine Quelle wechseln.
// Läuft er schon, bleibt alles, wie es ist.
let autoArmed = true;
const autoOn = () => localStorage.getItem('nad.autoOn') !== '0';
const autoSource = () => localStorage.getItem('nad.autoSource') ?? 'Wireless';

function autoStart() {
  if (!autoArmed || !st.connected || !('Main.Power' in S)) return;
  autoArmed = false;
  if (!autoOn() || isOn('Main.Power')) return;
  const src = autoSource();
  const name = SOURCES.find((s) => s.id === src)?.name;
  toast(name ? `Schalte ein und wechsle auf ${name}` : 'Schalte ein');
  S['Main.Power'] = 'On'; render();
  cmd('Main.Power=On');
  if (!src) return;
  // Der C338 braucht nach dem Einschalten einen Moment, bevor er Befehle annimmt
  const trySource = (n) => setTimeout(() => {
    if (S['Main.Source'] === src || n > 3) return;
    cmd(`Main.Source=${src}`);
    trySource(n + 1);
  }, n === 0 ? 1500 : 2000);
  trySource(0);
}

// iOS friert Seiten im Hintergrund ein, beim Zurückkommen neu verbinden
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  // Nach mehr als 5 Minuten weg zählt es wie neu geöffnet
  if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) { autoArmed = true; autoStart(); }
  if (!es || es.readyState === 2) connectEvents();
});

// ---------- Einstellungen ----------
function openSheet() { $('#sheet').hidden = false; loadLog(); }
function closeSheet() { $('#sheet').hidden = true; }

function addLogLine(entry) {
  const log = $('#log');
  const line = document.createElement('div');
  line.className = entry.dir;
  const sign = entry.dir === 'out' ? '> ' : entry.dir === 'in' ? '< ' : '  ';
  line.textContent = sign + entry.text;
  log.appendChild(line);
  while (log.childElementCount > 300) log.firstChild.remove();
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  if (nearBottom) log.scrollTop = log.scrollHeight;
}

async function loadLog() {
  try {
    const entries = await (await fetch('/api/log')).json();
    $('#log').innerHTML = '';
    entries.forEach(addLogLine);
    $('#log').scrollTop = $('#log').scrollHeight;
  } catch (_) {}
}

async function scan() {
  const btn = $('#btnScan'), info = $('#scanInfo');
  btn.disabled = true; btn.textContent = 'Suche läuft';
  info.textContent = 'Dauert etwa 10 Sekunden.';
  try {
    const r = await (await fetch('/api/scan', { method: 'POST' })).json();
    if (!r.found.length) {
      info.textContent = 'Nichts gefunden. Ist der C338 an und im selben WLAN? Sonst die IP aus deinem Router eintragen.';
    } else {
      info.textContent = r.found.length === 1 ? `Gefunden: ${r.found[0]}` : `Mehrere gefunden: ${r.found.join(', ')}. Die erste ist eingetragen.`;
      $('#ampHost').value = r.found[0];
      st = await setConfig({ ampHost: r.found[0] });
      render();
    }
  } catch (_) {
    info.textContent = 'Suche hat nicht geklappt. Brücke erreichbar?';
  }
  btn.disabled = false; btn.textContent = 'Im Netz suchen';
}

function setup() {
  $('#btnPower').innerHTML = I.power;
  $('#btnSettings').innerHTML = I.gear;
  $('#volDown').innerHTML = I.minus;
  $('#volUp').innerHTML = I.plus;

  $('#btnPower').onclick = () => {
    if (!st.connected) return toast('Verstärker nicht verbunden.');
    const on = !isOn('Main.Power');
    S['Main.Power'] = on ? 'On' : 'Off'; render();
    cmd(`Main.Power=${on ? 'On' : 'Off'}`);
  };
  $('#btnMute').onclick = () => {
    const on = !isOn('Main.Mute');
    S['Main.Mute'] = on ? 'On' : 'Off'; render();
    cmd(`Main.Mute=${on ? 'On' : 'Off'}`);
  };
  holdRepeat($('#volUp'), () => stepVolume(0.5));
  holdRepeat($('#volDown'), () => stepVolume(-0.5));
  setupSlider();

  $$('input[type=checkbox][data-key]').forEach((el) => {
    el.onchange = () => {
      if (!el.checked && el.dataset.confirm && !confirm(el.dataset.confirm)) { el.checked = true; return; }
      const v = el.checked ? 'On' : 'Off';
      S[el.dataset.key] = v;
      cmd(`${el.dataset.key}=${v}`);
    };
  });
  $$('#segBright button').forEach((b) => {
    b.onclick = () => { S['Main.Brightness'] = b.dataset.v; render(); cmd(`Main.Brightness=${b.dataset.v}`); };
  });

  $('#limit').oninput = () => { $('#limitVal').textContent = fmtDb(Number($('#limit').value)) + ' dB'; };
  $('#limit').onchange = async () => { st = await setConfig({ maxVolume: Number($('#limit').value) }); render(); };

  $('#btnSettings').onclick = openSheet;
  $('#btnClose').onclick = closeSheet;
  $('#btnScan').onclick = scan;
  $('#btnSaveHost').onclick = async () => {
    const host = $('#ampHost').value.trim();
    if (host && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return toast('Das sieht nicht wie eine IP aus. Beispiel: 192.168.178.40');
    st = await setConfig({ ampHost: host });
    $('#ampHost').blur();
    toast(host ? 'Gespeichert. Verbinde neu.' : 'Verstärker entfernt.');
    render();
  };
  const sendRaw = async () => {
    const c = $('#rawCmd').value.trim();
    if (!c) return;
    if (await cmd(c)) $('#rawCmd').value = '';
  };
  $('#btnRaw').onclick = sendRaw;
  $('#rawCmd').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendRaw(); });

  // Beim Öffnen
  const sel = $('#selAutoSource');
  sel.innerHTML = '<option value="">Nicht wechseln</option>' +
    SOURCES.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  sel.value = autoSource();
  sel.onchange = () => localStorage.setItem('nad.autoSource', sel.value);
  $('#swAutoOn').checked = autoOn();
  $('#swAutoOn').onchange = () => {
    localStorage.setItem('nad.autoOn', $('#swAutoOn').checked ? '1' : '0');
    sel.disabled = !$('#swAutoOn').checked;
  };
  sel.disabled = !autoOn();

  renderSourceToggles();
  render();
  connectEvents();

  // Startbildschirm kurz zeigen, dann ausblenden
  const t0 = Date.now();
  const hideSplash = () => {
    const sp = $('#splash');
    if (!sp || sp.classList.contains('gone')) return;
    setTimeout(() => { sp.classList.add('gone'); setTimeout(() => sp.remove(), 400); }, Math.max(0, 900 - (Date.now() - t0)));
  };
  es.addEventListener('state', hideSplash, { once: true });
  setTimeout(hideSplash, 2500);
}

setup();
