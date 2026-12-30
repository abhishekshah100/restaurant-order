#!/usr/bin/env node
/*
 * After `next build`: the page people go to next downloads while they're still on the first one.
 * A scanned QR code opens `/`, which moves on to the menu by itself, and signing in leads to
 * Home, so the scripts and styles that page needs are named in the first one's <head> as
 * <link rel="prefetch">: the browser fetches those last, when nothing else is waiting.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'out';
/** Page → the page that follows it. */
const NEXT = { '': 'menu', 'admin/login': 'admin/dashboard' };

const pageFile = (page) => join(OUT, page, 'index.html');
const filesOf = (html) => [
  ...new Set([...html.matchAll(/="(\/_next\/static\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])),
];

for (const [page, next] of Object.entries(NEXT)) {
  const html = await readFile(pageFile(page), 'utf8');
  const own = filesOf(html);
  const ahead = filesOf(await readFile(pageFile(next), 'utf8')).filter((f) => !own.includes(f));
  const links = ahead.map(
    (f) => `<link rel="prefetch" href="${f}" as="${f.endsWith('.css') ? 'style' : 'script'}"/>`,
  );
  await writeFile(pageFile(page), html.replace('</head>', `${links.join('')}</head>`));
  console.log(`/${page} fetches ${ahead.length} files of /${next}/ ahead.`);
}
