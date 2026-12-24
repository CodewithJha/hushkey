/**
 * Call for Help on a caregiver's phone: a small page served on the local
 * network, only while a caregiver has turned it on. The page asks one thing,
 * "is help wanted?", behind an unguessable path. No cloud, no personal data.
 */
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import os from 'node:os';

export interface PhoneAlert {
  url: string;
  close(): Promise<void>;
}

export function lanAddress(interfaces = os.networkInterfaces()): string | null {
  const found = Object.values(interfaces)
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'));
  return found[0]?.address ?? null;
}

export async function startPhoneAlert(helpSince: () => number | null, host = lanAddress()): Promise<PhoneAlert | null> {
  if (!host) return null;
  const root = '/' + randomBytes(9).toString('base64url') + '/';
  const server = http.createServer((req, res) => {
    const headers = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };
    if (req.method === 'GET' && req.url === root) {
      res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
    } else if (req.method === 'GET' && req.url === root + 'state') {
      res.writeHead(200, { ...headers, 'content-type': 'application/json' }).end(JSON.stringify({ helpSince: helpSince() }));
    } else {
      res.writeHead(404, headers).end();
    }
  });
  return new Promise((resolve) => {
    server.once('error', () => resolve(null));
    server.listen(0, host, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        url: 'http://' + host + ':' + port + root,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

// Phones only play sound after a tap, hence the button. A lost connection is shown loudly:
// a caregiver must never believe the phone is listening when it is not.
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hushkey caregiver alert</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;text-align:center;background:#000;color:#f5f5f5;font:20px/1.4 system-ui,sans-serif;padding:24px}
body.help{background:#b91c1c}body.lost{background:#854d0e}
h1{font-size:56px;margin:0}button{font:700 20px system-ui;padding:16px 24px;border-radius:12px;border:0;background:#f5f5f5;color:#000}
</style>
<h1 id="title">Hushkey</h1><p id="text">Tap below, then keep this page open with the screen on.</p><button id="on">Turn on alerts</button>
<script>
let audio, timer, lastOk = Date.now();
const $ = (id) => document.getElementById(id);
function beep() {
  if (!audio) return;
  [988, 740, 988, 740].forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.25;
    o.type = 'square'; o.frequency.value = f; g.gain.value = 0.5; o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.22);
  });
  navigator.vibrate?.([400, 200, 400]);
}
function show(cls, title, text) { document.body.className = cls; $('title').textContent = title; $('text').textContent = text; }
async function poll() {
  try {
    const { helpSince } = await (await fetch('state', { signal: AbortSignal.timeout(3000) })).json();
    lastOk = Date.now();
    if (helpSince) { show('help', 'HELP', 'Help requested at ' + new Date(helpSince).toLocaleTimeString() + '. Please go now.'); beep(); }
    else show('', 'Hushkey', audio ? 'Listening. Keep this page open with the screen on.' : 'Tap below, then keep this page open with the screen on.');
  } catch {
    if (Date.now() - lastOk > 6000) { show('lost', 'Not connected', 'This phone will NOT get alerts. Check Wi-Fi and that Hushkey is open.'); beep(); }
  }
  setTimeout(poll, 1500);
}
$('on').onclick = () => { audio = new AudioContext(); $('on').hidden = true; beep(); };
poll();
</script>`;
