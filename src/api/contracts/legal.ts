/*
 * The privacy notice and terms of use (backend ADR-071): Restova's default, edited in the
 * platform console, and a restaurant's own, edited by its owner. Texts are in the simple format
 * of lib/legalText.ts (`## ` heading, `- ` bullet, blank line between paragraphs).
 */

export type LegalDoc = 'privacy' | 'terms';

/** One saved version of a text. */
export interface LegalText {
  body: string;
  /** ISO; shown as "Last updated". */
  savedAt: string;
  savedBy: string;
}

/** GET /platform/legal: Restova's default of each page (null: never saved). */
export type PlatformLegal = Record<LegalDoc, LegalText | null>;

/** PATCH /platform/legal/:doc */
export interface SavePlatformLegalRequest {
  body: string;
  /** The console's name for who saved it. */
  by: string;
}

/** GET /admin/branches/:branchId/legal: the restaurant's own text (null: Restova's) and Restova's. */
export type RestaurantLegal = Record<
  LegalDoc,
  { own: LegalText | null; platform: LegalText | null }
>;

/** GET /legal/:doc?branchId=: the text guests read and what its fill-ins stand for. */
export interface GuestLegal {
  doc: LegalDoc;
  /** Null: nothing saved on the server (the built-in text is shown). */
  body: string | null;
  updatedAt: string | null;
  own: boolean;
  values: Record<'restaurant' | 'phone' | 'company' | 'address' | 'email', string | null>;
}
