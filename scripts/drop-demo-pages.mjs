#!/usr/bin/env node
/*
 * After `next build`: pages for the team only (the /styleguide design system) leave a live build,
 * one built against a server (NEXT_PUBLIC_BACKEND_URL set, as on Vercel). The demo build, and
 * `next dev`, keep them.
 */
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'out';
const DEMO_ONLY = ['styleguide'];

if (process.env.NEXT_PUBLIC_BACKEND_URL) {
  for (const page of DEMO_ONLY) await rm(join(OUT, page), { recursive: true, force: true });
  console.log(`Left out of the live build: ${DEMO_ONLY.map((p) => `/${p}/`).join(', ')}.`);
}
