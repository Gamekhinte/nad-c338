// Simulierter NAD C338 zum Testen ohne echtes Gerät.
// Start: node mock-amp.js   (lauscht auf Port 30001)
'use strict';
const net = require('net');

const st = {
  'Main.AutoSense': 'Off', 'Main.AutoStandby': 'On', 'Main.Bass': 'Off',
  'Main.Brightness': '2', 'Main.ControlStandby': 'On', 'Main.Model': 'C338',
  'Main.Mute': 'Off', 'Main.Power': 'On', 'Main.Source': 'Phono',
  'Main.Version': 'V1.83', 'Main.Volume': '-38.5',
};
const sockets = new Set();
const out = (s, k) => s.write(`${k}=${st[k]}\r\n`);
const all = (k) => { for (const s of sockets) out(s, k); };

net.createServer((s) => {
  sockets.add(s);
  let buf = '';
  s.on('data', (c) => {
    buf += c.toString();
    const parts = buf.split(/\r|\n/); buf = parts.pop();
    for (const line of parts.map((l) => l.trim()).filter(Boolean)) {
      console.log('<', line);
      if (line === 'Main?') { Object.keys(st).sort().forEach((k) => out(s, k)); continue; }
      let m;
      if ((m = /^(Main\.\w+)\?$/.exec(line))) { if (m[1] in st) out(s, m[1]); continue; }
      if ((m = /^(Main\.Volume)([+-])$/.exec(line))) {
        const v = Math.max(-80, Math.min(12, Number(st['Main.Volume']) + (m[2] === '+' ? 0.5 : -0.5)));
        st['Main.Volume'] = String(v); all('Main.Volume'); continue;
      }
      if ((m = /^(Main\.\w+)=(.+)$/.exec(line))) { st[m[1]] = m[2]; all(m[1]); }
    }
  });
  s.on('close', () => sockets.delete(s));
  s.on('error', () => {});
}).listen(Number(process.env.MOCK_PORT) || 30001, () => console.log('Test-Verstärker läuft'));
