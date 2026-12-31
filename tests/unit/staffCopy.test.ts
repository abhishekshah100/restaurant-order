import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import common from '../../public/api/content/common.json';
import {
  STAFF_COPY,
  guestCommon,
  isStaffCopy,
  joinCopy,
  pickStaffCopy,
  type StaffCopyPart,
} from '@/api/staffCopy';

/** Code only the staff screens run: it may read the staff copy (their layouts and pages give it). */
const STAFF_CODE =
  /^src\/(components\/(admin|platform|kitchen|devSetup)|app\/(admin|platform|dev-setup)|api\/mock)\/|^src\/(lib\/adminLogin|api\/staffCopy)\.ts$/;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.posix.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.tsx?$/.test(file) ? [file] : [];
  });

const remembered = <T>(read: (file: string) => T) => {
  const known = new Map<string, T>();
  return (file: string): T => {
    if (!known.has(file)) known.set(file, read(file));
    return known.get(file) as T;
  };
};

const textOf = remembered((file) => readFileSync(file, 'utf8'));

describe('staff copy split', () => {
  const staffKeys = Object.keys(common).filter(isStaffCopy);

  it('leaves the staff screens’ keys out of the copy every page embeds', () => {
    const embedded = guestCommon(common);
    expect(staffKeys.length).toBeGreaterThan(20);
    for (const key of staffKeys) expect(embedded).not.toHaveProperty(key);
    expect(embedded).toHaveProperty('error');
    expect(embedded).toHaveProperty('meta');
    // Most of the file is staff copy: that is what the guest pages no longer carry.
    expect(JSON.stringify(embedded).length).toBeLessThan(JSON.stringify(common).length / 5);
  });

  it('keeps guest code off the staff screens’ keys', () => {
    const mention = new RegExp(`['"\`](${staffKeys.join('|')})\\.\\w`);
    const offenders = sourceFiles('src').filter(
      (file) => !STAFF_CODE.test(file) && mention.test(textOf(file)),
    );
    expect(offenders).toEqual([]);
  });

  it('reads the kitchen copy only under the kitchen board, whose layout adds it', () => {
    const kitchenCode = /^src\/(components\/kitchen|app\/admin\/kitchen-dashboard)\//;
    const offenders = sourceFiles('src').filter(
      (file) => !kitchenCode.test(file) && textOf(file).includes("useContent('kitchen')"),
    );
    expect(offenders).toEqual([]);
  });

  it('gives a part its words in the file’s shape, joined to what’s above', () => {
    const picked = pickStaffCopy(common, 'purchasing');
    expect(Object.keys(picked)).toEqual(['adminPurchasing', 'adminInventory', 'adminExpenses']);
    expect(picked.adminPurchasing).toEqual(common.adminPurchasing);
    expect(Object.keys(picked.adminExpenses!)).toEqual(['details', 'errors', 'methods']);

    const above = { a: { one: '1', list: ['x'] }, b: 'b' };
    const joined = joinCopy(above, { a: { two: '2', list: ['y'] } });
    expect(joined).toEqual({ a: { one: '1', two: '2', list: ['y'] }, b: 'b' });
    // What's above stays as it is: other pages are given it too.
    expect(above).toEqual({ a: { one: '1', list: ['x'] }, b: 'b' });
  });
});

/*
 * Every staff page carries only the words given to it (STAFF_COPY). A page's code is what its
 * imports reach, windows loaded when they open included; the words it names are the keys written
 * in that code ('adminCash.open.title', or the group before a `${…}`).
 */

/** `{ type A, type B }`: nothing is loaded for types. */
const onlyTypes = (names: string) => {
  const inner = /^\s*\{([^}]*)\}\s*$/.exec(names)?.[1];
  const parts = inner?.split(',').filter((name) => name.trim());
  return !!parts && parts.length > 0 && parts.every((name) => name.trim().startsWith('type '));
};

const fileOf = (from: string, spec: string): string | undefined => {
  const base = spec.startsWith('@/')
    ? path.posix.join('src', spec.slice(2))
    : spec.startsWith('.')
      ? path.posix.join(path.posix.dirname(from), spec)
      : undefined;
  if (!base) return undefined;
  return ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => base + end).find(existsSync);
};

const importsOf = remembered((file) => {
  const text = textOf(file);
  const now = [...text.matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)\bfrom\s+'([^']+)'/gm)]
    .filter(([, names]) => !onlyTypes(names!))
    .map(([, , spec]) => spec);
  const later = [...text.matchAll(/\bimport\(\s*'([^']+)'/g)].map(([, spec]) => spec);
  // The mock server answers with data, not with screens.
  return [...now, ...later]
    .map((spec) => fileOf(file, spec!))
    .filter((found) => found !== undefined && !found.startsWith('src/api/mock/')) as string[];
});

const wordsAt = (key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], common);

/** The staff words a file names; not the lists themselves, nor page titles (written at build time). */
const namedIn = remembered((file) => {
  const text = textOf(file);
  if (file === 'src/api/staffCopy.ts' || text.includes("from '@/api/server'")) return [];
  const keys = [...text.matchAll(/(['"`])((?:admin|platform|devSetup)[\w.]*)(\1|\$\{)/g)].map(
    ([, , key, end]) => (end === '${' ? key!.replace(/\.?[^.]*$/, '') : key),
  );
  // 'platform' alone is a word like any other; a whole section is only ever read by its name.
  return keys.filter((key) => (key!.includes('.') || /^admin/.test(key!)) && wordsAt(key!));
});

const reachedFrom = (root: string): Set<string> => {
  const reached = new Set<string>();
  const next = [root];
  while (next.length > 0) {
    const file = next.pop()!;
    if (reached.has(file)) continue;
    reached.add(file);
    next.push(...importsOf(file));
  }
  return reached;
};

const namedFrom = remembered((root) => [...new Set([...reachedFrom(root)].flatMap(namedIn))]);

const partsIn = (file: string): StaffCopyPart[] =>
  [...textOf(file).matchAll(/<WithStaffCopy part="(\w+)"/g)].map(
    ([, part]) => part as StaffCopyPart,
  );

/** A page's layouts (and what they show while a page loads), outermost first, then the page. */
const framesOf = (page: string): string[] => {
  const dirs = page.split('/').slice(1, -1);
  return dirs
    .flatMap((_, i) =>
      ['layout.tsx', 'loading.tsx'].map((name) => ['src', ...dirs.slice(0, i + 1), name].join('/')),
    )
    .filter(existsSync)
    .concat(page);
};

const covers = (entry: string, key: string) => key === entry || key.startsWith(`${entry}.`);

describe('the words each staff page carries', () => {
  const pages = sourceFiles('src/app').filter((file) =>
    /^src\/app\/(admin|platform|dev-setup)\/(.*\/)?page\.tsx$/.test(file),
  );

  it('finds every staff page', () => {
    expect(pages.length).toBeGreaterThan(55);
  });

  it.each(pages)('%s: every word it can show', (page) => {
    const given: string[] = [];
    const missing: string[] = [];
    for (const frame of framesOf(page)) {
      given.push(...partsIn(frame).flatMap((part) => [...STAFF_COPY[part]]));
      for (const key of namedFrom(frame)) {
        if (!given.some((entry) => covers(entry, key!))) missing.push(`${key} (${frame})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('nothing a part’s pages never show, nor what is already given above', () => {
    const used = new Set<string>();
    const repeated = new Set<string>();
    for (const page of pages) {
      const frames = framesOf(page);
      const above: string[] = [];
      frames.forEach((frame, i) => {
        const named = frames.slice(i).flatMap(namedFrom);
        for (const part of partsIn(frame)) {
          for (const entry of STAFF_COPY[part]) {
            if (named.some((key) => covers(entry, key!))) used.add(`${part}: ${entry}`);
            if (above.some((given) => covers(given, entry))) repeated.add(`${part}: ${entry}`);
          }
          above.push(...STAFF_COPY[part]);
        }
      });
    }
    const unused = Object.entries(STAFF_COPY).flatMap(([part, entries]) =>
      entries.map((entry) => `${part}: ${entry}`).filter((line) => !used.has(line)),
    );
    expect(unused).toEqual([]);
    expect([...repeated]).toEqual([]);
  });
});
