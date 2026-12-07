import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import common from '../../public/api/content/common.json';
import { guestCommon, isStaffCopy } from '@/api/staffCopy';

/** Code only the staff screens run: it may read the staff copy (their layouts give it). */
const STAFF_CODE =
  /^src\/(components\/(admin|platform|kitchen|devSetup)|app\/(admin|platform|dev-setup)|api\/mock)\/|^src\/lib\/adminLogin\.ts$/;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.tsx?$/.test(file) ? [file] : [];
  });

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
    const offenders = sourceFiles('src')
      .map((file) => file.split(path.sep).join('/'))
      .filter((file) => !STAFF_CODE.test(file) && mention.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('reads the kitchen copy only under the kitchen board, whose layout adds it', () => {
    const kitchenCode = /^src\/(components\/kitchen|app\/admin\/kitchen-dashboard)\//;
    const offenders = sourceFiles('src')
      .map((file) => file.split(path.sep).join('/'))
      .filter(
        (file) =>
          !kitchenCode.test(file) && readFileSync(file, 'utf8').includes("useContent('kitchen')"),
      );
    expect(offenders).toEqual([]);
  });
});
