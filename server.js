// Brücke zwischen der Web-App (iPhone) und dem NAD C338.
// Läuft ohne Zusatzpakete, z. B. in Termux auf einem alten Android-Handy.
// Start: node server.js   (danach im Browser http://<ip-des-handys>:8338)

'use strict';
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const CONFIG_FILE = process.env.CONFIG_FILE || path.join(ROOT, 'config.json');
const PORT = Number(process.env.PORT) || 8338;

// ---------- Einstellungen ----------
const DEFAULTS = { ampHost: '', ampPort: 30001, maxVolume: -10 };
let config = { ...DEFAULTS };
try { config = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) }; } catch (_) {}
if (process.env.AMP_HOST) config.ampHost = process.env.AMP_HOST;
if (process.env.AMP_PORT) config.ampPort = Number(process.env.AMP_PORT);
function saveConfig() {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

// ---------- Zustand ----------
const state = {};            // z. B. { "Main.Power": "On", "Main.Volume": "-32.5", ... }
let ampConnected = false;
const log = [];              // letzte Zeilen für die Testseite
const clients = new Set();   // offene SSE-Verbindungen

function addLog(dir, text) {
  const entry = { t: Date.now(), dir, text };
  log.push(entry);
  if (log.length > 300) log.shift();
  broadcast('log', entry);
}

function broadcast(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

function status() {
  return { connected: ampConnected, ampHost: config.ampHost, ampPort: config.ampPort, maxVolume: config.maxVolume };
}

// ---------- Verbindung zum Verstärker ----------
let sock = null;
let rxBuf = '';
let reconnectTimer = null;
let pollTimer = null;
let changedKeys = new Set();
let flushTimer = null;

function connectAmp() {
  clearTimeout(reconnectTimer);
  if (sock) { sock.destroy(); sock = null; }
  if (!config.ampHost) { setConnected(false); return; }

  const s = net.createConnection({ host: config.ampHost, port: config.ampPort });
  sock = s;
  s.setNoDelay(true);
  s.setKeepAlive(true, 10000);
  s.setTimeout(8000, () => s.destroy(new Error('Zeitüberschreitung')));

  s.on('connect', () => {
    s.setTimeout(0);
    setConnected(true);
    addLog('info', `Verbunden mit ${config.ampHost}:${config.ampPort}`);
    send('Main?');
  });
  s.on('data', (chunk) => {
    rxBuf += chunk.toString('latin1');
    const parts = rxBuf.split(/\r\n|\r|\n/);
    rxBuf = parts.pop();
    for (const line of parts) handleLine(line.trim());
  });
  s.on('error', (err) => addLog('info', `Fehler: ${err.message}`));
  s.on('close', () => {
    if (sock !== s) return;
    sock = null;
    if (ampConnected) addLog('info', 'Verbindung getrennt');
    setConnected(false);
    reconnectTimer = setTimeout(connectAmp, 3000);
  });
}

function setConnected(v) {
  if (ampConnected === v) return;
  ampConnected = v;
  broadcast('status', status());
}

function handleLine(line) {
  if (!line) return;
  addLog('in', line);
  const m = /^([A-Za-z0-9]+(?:\.[A-Za-z0-9]+)+)=(.*)$/.exec(line);
  if (!m) return;
  const [, key, value] = m;
  if (state[key] === value) return;
  state[key] = value;
  changedKeys.add(key);
  // Antworten kommen als Block, also kurz sammeln und gemeinsam schicken
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    const diff = {};
    for (const k of changedKeys) diff[k] = state[k];
    changedKeys.clear();
    broadcast('state', diff);
  }, 30);
}

function send(cmd) {
  if (!sock || !ampConnected) return false;
  sock.write(cmd + '\r', 'latin1');
  addLog('out', cmd);
  return true;
}

// Regelmäßig abfragen, damit Änderungen am Gerät oder per Fernbedienung ankommen
function schedulePoll() {
  clearTimeout(pollTimer);
  const every = clients.size > 0 ? 2000 : 15000;
  pollTimer = setTimeout(() => { send('Main?'); schedulePoll(); }, every);
}

// ---------- Befehle prüfen ----------
const CMD_RE = /^[A-Za-z]+(\.[A-Za-z0-9]+)*(\?|\+|-|=[A-Za-z0-9.+\- ]{1,32})$/;

function prepareCommand(raw) {
  const cmd = String(raw || '').trim();
  if (!CMD_RE.test(cmd)) return { error: 'Befehl sieht nicht wie "Main.Volume=-30" aus.' };

  // Lautstärke-Grenze schützt die Boxen, auch wenn die App spinnt
  const vol = /^Main\.Volume=(-?\d+(\.\d+)?)$/.exec(cmd);
  if (vol) {
    let v = Math.round(Number(vol[1]) * 2) / 2;
    v = Math.max(-80, Math.min(config.maxVolume, v));
    return { cmd: `Main.Volume=${v}` };
  }
  if (cmd === 'Main.Volume+') {
    const cur = Number(state['Main.Volume']);
    if (!Number.isNaN(cur) && cur + 0.5 > config.maxVolume) {
      return { error: `Grenze erreicht (${config.maxVolume} dB). Du kannst sie in den Einstellungen ändern.` };
    }
  }
  return { cmd };
}

// ---------- Verstärker im Netz suchen ----------
function probe(host, port, timeout) {
  return new Promise((resolve) => {
    const s = net.createConnection({ host, port });
    let got = '';
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(timeout, () => done(false));
    s.on('connect', () => { s.setTimeout(1500, () => done(false)); s.write('Main?\r'); });
    s.on('data', (c) => { got += c.toString('latin1'); if (/Main\.\w+=/.test(got)) done(true); });
    s.on('error', () => done(false));
  });
}

async function scan(localIp) {
  const m = /^(\d+\.\d+\.\d+)\.\d+$/.exec(localIp || '');
  if (!m) return [];
  const prefix = m[1];
  const hosts = [];
  for (let i = 1; i < 255; i++) hosts.push(`${prefix}.${i}`);
  const found = [];
  let idx = 0;
  async function worker() {
    while (idx < hosts.length) {
      const h = hosts[idx++];
      if (await probe(h, config.ampPort, 700)) found.push(h);
    }
  }
  await Promise.all(Array.from({ length: 48 }, worker));
  return found;
}

// ---------- HTTP ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 4096) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch (_) { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  if (p === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`event: status\ndata: ${JSON.stringify(status())}\n\n`);
    res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
    clients.add(res);
    if (clients.size === 1) { send('Main?'); schedulePoll(); }
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); schedulePoll(); });
    return;
  }

  if (p === '/api/cmd' && req.method === 'POST') {
    const body = await readBody(req);
    const list = Array.isArray(body.cmds) ? body.cmds : [body.cmd];
    const sent = [];
    for (const raw of list) {
      const r = prepareCommand(raw);
      if (r.error) return json(res, 400, { error: r.error });
      if (!send(r.cmd)) return json(res, 503, { error: 'Verstärker nicht verbunden. Ist er an und im WLAN?' });
      sent.push(r.cmd);
    }
    // Danach den Zustand neu holen, damit die App die echten Werte zeigt
    setTimeout(() => send('Main?'), 250);
    return json(res, 200, { sent });
  }

  if (p === '/api/state') return json(res, 200, { status: status(), state });
  if (p === '/api/log') return json(res, 200, log);

  if (p === '/api/config' && req.method === 'POST') {
    const body = await readBody(req);
    let reconnect = false;
    if (typeof body.ampHost === 'string' && body.ampHost.trim() !== config.ampHost) {
      config.ampHost = body.ampHost.trim(); reconnect = true;
    }
    if (body.ampPort && Number(body.ampPort) !== config.ampPort) {
      config.ampPort = Number(body.ampPort); reconnect = true;
    }
    if (body.maxVolume !== undefined) {
      const v = Math.round(Number(body.maxVolume) * 2) / 2;
      if (!Number.isNaN(v)) config.maxVolume = Math.max(-80, Math.min(12, v));
    }
    saveConfig();
    broadcast('status', status());
    if (reconnect) { for (const k of Object.keys(state)) delete state[k]; connectAmp(); }
    return json(res, 200, status());
  }

  if (p === '/api/scan' && req.method === 'POST') {
    const local = (req.socket.localAddress || '').replace(/^::ffff:/, '');
    addLog('info', `Suche im Netz ${local.replace(/\.\d+$/, '.x')} auf Port ${config.ampPort}`);
    const found = await scan(local);
    addLog('info', found.length ? `Gefunden: ${found.join(', ')}` : 'Nichts gefunden');
    return json(res, 200, { found, local });
  }

  // Statische Dateien
  let file = p === '/' ? '/index.html' : p;
  file = path.normalize(path.join(PUBLIC, file));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`NAD-Brücke läuft auf Port ${PORT}`);
  console.log(config.ampHost ? `Verstärker: ${config.ampHost}:${config.ampPort}` : 'Noch kein Verstärker eingestellt. In der App unter Einstellungen suchen.');
  connectAmp();
  schedulePoll();
});
