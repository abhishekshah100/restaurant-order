import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { QueryClient } from '@tanstack/react-query';
import { toBranchConfig, toBranchSummary } from '@/lib/branchParts';
import { createMenuCatalog, type MenuCatalog } from '@/lib/menu';
import { resolveBranch } from '@/lib/scan';
import type { Branch } from '@/types/branch';
import type { HelpTopics } from '@/types/help';
import type { Category, MenuData } from '@/types/menu';
import type { Restaurant } from '@/types/restaurant';
import {
  CONTENT_NAMESPACES,
  branchConfigQuery,
  branchesQuery,
  contentQuery,
  helpQuery,
  restaurantQuery,
  type ContentMap,
  type ContentNamespace,
} from './queries';
import { guestCommon, pickStaffCopy, type StaffCopyPart } from './staffCopy';
import { createTranslator, type Translator } from './translator';

/*
 * Build-time data access. The static export has no server at runtime, so server components
 * (layouts, generateStaticParams, generateMetadata) read the same dummy JSON the browser
 * fetches. With a real backend, swap readApiFile for apiGet.
 */

/** Reads public/api/<endpoint>.json. */
async function readApiFile<T>(endpoint: string): Promise<T> {
  const file = path.join(process.cwd(), 'public', 'api', `${endpoint}.json`);
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

const readBranches = () => readApiFile<Branch[]>('branches');
const readMenu = (branchId: string) => readApiFile<MenuData>(`branches/${branchId}/menu`);

/**
 * Fills the query cache with what every page needs, for the root layout to dehydrate: the copy,
 * the brand, every branch in brief and the default branch's rules (guests and staff both start
 * there). It's built into every page, so it stays small: `common` without the staff screens' keys
 * (each staff area adds its own), and another branch's rules are read in the
 * browser when they're needed. No branch's menu or offers are built in: a guest's outlet is
 * known only in the browser, and the guest pages wait for its own (GuestSessionProvider).
 */
export async function prefetchAppData(client: QueryClient): Promise<void> {
  const [branches, restaurant] = await Promise.all([
    readBranches(),
    readApiFile<Restaurant>('restaurant'),
  ]);
  client.setQueryData(restaurantQuery().queryKey, restaurant);
  // Already out of date in the page, like the menu: the browser reads the live status once.
  client.setQueryData(branchesQuery().queryKey, branches.map(toBranchSummary), { updatedAt: 0 });
  const first = resolveBranch(branches, restaurant.defaultBranchId);
  client.setQueryData(branchConfigQuery(first.id).queryKey, toBranchConfig(first), {
    updatedAt: 0,
  });
  await Promise.all(
    // The kitchen board's and the legal pages' copy are added by their own layouts.
    CONTENT_NAMESPACES.filter((ns) => ns !== 'kitchen' && ns !== 'legal').map((ns) =>
      client.prefetchQuery({
        ...contentQuery(ns),
        queryFn: async () => {
          const dict = await readApiFile<ContentMap[typeof ns]>(`content/${ns}`);
          // The staff screens' copy is added by their own layouts and pages (getStaffCopy).
          return ns === 'common' ? guestCommon(dict) : dict;
        },
      }),
    ),
  );
}

/** Fills the query cache with the kitchen board's copy, for its layout to dehydrate. */
export async function prefetchKitchenCopy(client: QueryClient): Promise<void> {
  await client.prefetchQuery({
    ...contentQuery('kitchen'),
    queryFn: () => readApiFile<ContentMap['kitchen']>('content/kitchen'),
  });
}

/** Fills the query cache with the privacy notice and terms, for their layout to dehydrate. */
export async function prefetchLegalCopy(client: QueryClient): Promise<void> {
  await client.prefetchQuery({
    ...contentQuery('legal'),
    queryFn: () => readApiFile<ContentMap['legal']>('content/legal'),
  });
}

/** The staff words of one part of the staff app (STAFF_COPY), for its layout or page to add. */
export const getStaffCopy = async (part: StaffCopyPart) =>
  pickStaffCopy(await readApiFile<ContentMap['common']>('content/common'), part);

/** Fills the query cache with the Help topics, for the help pages' layout to dehydrate. */
export async function prefetchHelp(client: QueryClient): Promise<void> {
  await client.prefetchQuery({ ...helpQuery(), queryFn: () => readApiFile<HelpTopics>('help') });
}

/** Copy for server code (metadata): `const t = await getContent('orders')`. */
export async function getContent<N extends ContentNamespace>(
  ns: N,
): Promise<Translator<ContentMap[N]>> {
  const dict: ContentMap[N] = await readApiFile(`content/${ns}`);
  return createTranslator(dict);
}

/** Every branch's menu, the default branch's first. */
async function getMenusServer(): Promise<MenuCatalog[]> {
  const [branches, { defaultBranchId }] = await Promise.all([
    readBranches(),
    readApiFile<Restaurant>('restaurant'),
  ]);
  const first = resolveBranch(branches, defaultBranchId);
  const ordered = [first, ...branches.filter((b) => b !== first)];
  return Promise.all(ordered.map(async (b) => createMenuCatalog(await readMenu(b.id))));
}

/** Every category on any branch's menu (generateStaticParams for /menu/[category]). */
export async function getCategoryIdsServer(): Promise<string[]> {
  const menus = await getMenusServer();
  return [...new Set(menus.flatMap((m) => m.categories.map((c) => c.id)))];
}

/** A category for page metadata: as the default branch has it, else the first branch that does. */
export async function getCategoryServer(id: string): Promise<Category | undefined> {
  return (await getMenusServer()).map((m) => m.getCategory(id)).find(Boolean);
}
