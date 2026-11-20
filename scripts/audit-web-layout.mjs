#!/usr/bin/env node
/**
 * Reports layout overflow in the exported web build.
 *
 * A screenshot shows that something is wrong; this says what. It connects to a
 * headless Chrome over the DevTools protocol, walks the DOM and prints every
 * element whose right edge is past the viewport, so a visual check turns into a
 * named cause instead of a guess.
 *
 *   node scripts/audit-web-layout.mjs <url> [viewportWidth]
 */

const url = process.argv[2];
const viewport = Number(process.argv[3] ?? 430);
const debugPort = Number(process.env.CHROME_DEBUG_PORT ?? 9222);

if (!url) {
  console.error('usage: node scripts/audit-web-layout.mjs <url> [viewportWidth]');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function target() {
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

const socketUrl = await target();
const socket = new WebSocket(socketUrl);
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

async function evaluate(expression) {
  const reply = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (reply.result?.exceptionDetails) {
    throw new Error(JSON.stringify(reply.result.exceptionDetails));
  }
  return reply.result?.result?.value;
}

// Chrome's --window-size includes browser chrome, so pin the layout viewport
// explicitly and reload: the measurement must be against the width a phone
// actually reports, or the audit measures the wrong page.
await send('Emulation.setDeviceMetricsOverride', {
  width: viewport,
  height: 932,
  deviceScaleFactor: 2,
  mobile: true,
});
await send('Page.enable');
await send('Page.reload', { ignoreCache: true });

// Let the client bundle mount and the Supabase query settle.
await sleep(7000);

const report = await evaluate(`(() => {
  const vw = document.documentElement.clientWidth;
  const offenders = [];
  for (const node of document.querySelectorAll('*')) {
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (rect.right <= vw + 0.5) continue;
    const style = getComputedStyle(node);
    offenders.push({
      tag: node.tagName.toLowerCase(),
      text: (node.textContent || '').trim().slice(0, 48),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      width: Math.round(rect.width),
      display: style.display,
      flex: style.flex,
      flexWrap: style.flexWrap,
      padding: style.padding,
      boxSizing: style.boxSizing,
      whiteSpace: style.whiteSpace,
      overflowX: style.overflowX,
    });
  }
  return {
    viewport: vw,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    overflow: document.documentElement.scrollWidth - vw,
    offenders: offenders.slice(0, 25),
  };
})()`);

console.log(JSON.stringify(report, null, 2));
socket.close();
process.exit(report.overflow > 0 ? 1 : 0);
