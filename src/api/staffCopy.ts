/**
 * The staff screens' part of the `common` copy: every top-level key for the admin, platform and
 * developer-setup screens (about 95% of common.json). The root layout builds every page, guest
 * pages included, so it embeds `common` without these (guestCommon); the staff layouts add the
 * whole of it (StaffCopyProvider).
 */
export const isStaffCopy = (key: string): boolean => /^(admin|platform|devSetup)/.test(key);

/** `common` without the staff screens' keys: what every page embeds. */
export const guestCommon = <T extends object>(common: T): T =>
  Object.fromEntries(Object.entries(common).filter(([key]) => !isStaffCopy(key))) as T;
