#!/usr/bin/env node
/**
 * Screenshots a route of the exported web build at a pinned device size.
 *
 * `chrome --screenshot` captures whatever the layout happens to be at that
 * instant, which produced a false "overflow" during Gate 2. This pins the
 * viewport through the DevTools protocol, waits for fonts and the Supabase
 * query to settle, and only then captures — so the image is evidence rather
 * than an approximation.
 *
 *   node scripts/screenshot-web.mjs <url> <out.png> [width] [height] [--full]
 *
 * Extra flags:
 *   --scroll=<px>            scroll the app's inner scroller before capturing
 *   --local-storage=<k>=<v>  seed a storage key, then reload (e.g. language)
 */

import { writeFile } from 'node:fs/promises';

const [url, out] = process.argv.slice(2);
const width = Number(process.argv[4] ?? 430);
const height = Number(process.argv[5] ?? 932);
const full = process.argv.includes('--full');
const scrollArg = process.argv.find((arg) => arg.startsWith('--scroll='));
const scrollTop = scrollArg ? Number(scrollArg.split('=')[1]) : 0;
const storageArgs = process.argv
  .filter((arg) => arg.startsWith('--local-storage='))
  .map((arg) => arg.slice('--local-storage='.length).split('='));
const debugPort = Number(process.env.CHROME_DEBUG_PORT ?? 9222);

if (!url || !out) {
  console.error('usage: node scripts/screenshot-web.mjs <url> <out.png> [w] [h] [--full]');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function socketUrl() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = list.find((entry) => entry.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {
      // Chrome is still starting.
    }
    await sleep(250);
  }
  throw new Error('no debuggable page appeared on port ' + debugPort);
}

const socket = new WebSocket(await socketUrl());
let nextId = 1;
const pending = new Map();

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  entry(message);
});

await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve);
  socket.addEventListener('error', reject);
});

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
}

await send('Emulation.setDeviceMetricsOverride', {
  width,
  height,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.enable');
await send('Page.navigate', { url });

// Fonts and the first Supabase round trip both land inside this window.
await sleep(8000);

if (storageArgs.length) {
  const assignments = storageArgs
    .map(([key, value]) => `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`)
    .join(';');
  await send('Runtime.evaluate', { expression: assignments });
  await send('Page.reload', { ignoreCache: false });
  await sleep(7000);
}

if (scrollTop > 0) {
  // React Native Web renders ScrollView as a plain div, so the document does
  // not scroll — the deepest overflowing element does.
  await send('Runtime.evaluate', {
    expression: `(() => {
      let best = null;
      for (const node of document.querySelectorAll('*')) {
        if (node.scrollHeight - node.clientHeight > 40 && node.clientHeight > 200) {
          if (!best || node.scrollHeight > best.scrollHeight) best = node;
        }
      }
      if (best) best.scrollTop = ${scrollTop};
    })()`,
  });
  await sleep(900);
}

await send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });
await sleep(600);

const shot = await send('Page.captureScreenshot', {
  format: 'png',
  captureBeyondViewport: full,
});

if (!shot.result?.data) {
  console.error(JSON.stringify(shot).slice(0, 400));
  process.exit(1);
}

await writeFile(out, Buffer.from(shot.result.data, 'base64'));
console.log(`${out}  ${width}x${height}${full ? ' (full page)' : ''}`);
socket.close();
process.exit(0);
