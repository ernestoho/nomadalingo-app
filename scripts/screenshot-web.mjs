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
 *   --click=<text>           press the first element whose text matches
 *   --wait=<ms>              extra settle time after the click
 *   --then=<path>            navigate to a path after storage is seeded, so a
 *                            deep link is opened by an already signed-in app
 *                            (on a cold load the router resolves "/" first)
 */

import { writeFile } from 'node:fs/promises';

const [url, out] = process.argv.slice(2);
const width = Number(process.argv[4] ?? 430);
const height = Number(process.argv[5] ?? 932);
const full = process.argv.includes('--full');
const scrollArg = process.argv.find((arg) => arg.startsWith('--scroll='));
const scrollTop = scrollArg ? Number(scrollArg.split('=')[1]) : 0;
const clickTexts = process.argv
  .filter((arg) => arg.startsWith('--click='))
  .map((arg) => arg.slice('--click='.length));
const waitArg = process.argv.find((arg) => arg.startsWith('--wait='));
const extraWait = waitArg ? Number(waitArg.split('=')[1]) : 0;
const thenArg = process.argv.find((arg) => arg.startsWith('--then='));
const thenPath = thenArg ? thenArg.slice('--then='.length) : null;
const storageArgs = process.argv
  .filter((arg) => arg.startsWith('--local-storage='))
  .map((arg) => {
    const raw = arg.slice('--local-storage='.length);
    const split = raw.indexOf('=');
    return [raw.slice(0, split), raw.slice(split + 1)];
  });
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

if (thenPath) {
  // Storage is in place, so the router can resolve a private route as a member
  // instead of bouncing through the unauthenticated redirect on first paint.
  await send('Page.navigate', { url: new URL(thenPath, url).toString() });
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

if (clickTexts.length) {
  // React Native Web implements press through pointer events, so a bare
  // element.click() is ignored. Dispatch the sequence a finger produces.
  for (const clickText of clickTexts) {
    const clicked = await send('Runtime.evaluate', {
      expression: `(() => {
        const wanted = ${JSON.stringify(clickText)}.trim().toLowerCase();
        const nodes = [...document.querySelectorAll('div,button,span,a')].filter((node) => {
          const text = (node.textContent || '').trim().toLowerCase();
          if (text !== wanted) return false;
          const rect = node.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        // The innermost match is the label; its pressable ancestor owns the handler.
        const label = nodes.at(-1);
        if (!label) return 'not-found';
        let target = label;
        for (let depth = 0; depth < 6 && target.parentElement; depth += 1) {
          const style = getComputedStyle(target);
          if (target.getAttribute('role') === 'button' || style.cursor === 'pointer') break;
          target = target.parentElement;
        }
        const rect = target.getBoundingClientRect();
        const init = {
          bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1,
          pointerId: 1, pointerType: 'touch', isPrimary: true,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
        };
        target.dispatchEvent(new PointerEvent('pointerdown', init));
        target.dispatchEvent(new MouseEvent('mousedown', init));
        target.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }));
        target.dispatchEvent(new MouseEvent('mouseup', { ...init, buttons: 0 }));
        target.dispatchEvent(new MouseEvent('click', { ...init, buttons: 0 }));
        return 'clicked:' + target.tagName.toLowerCase();
      })()`,
      returnByValue: true,
    });
    const outcome = clicked.result?.result?.value;
    if (!String(outcome ?? '').startsWith('clicked')) {
      console.error(`click "${clickText}" outcome:`, outcome);
    }
    await sleep(2200);
  }
}

if (extraWait) await sleep(extraWait);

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
