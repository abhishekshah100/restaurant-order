/** Highest quantity a single cart line or stepper allows. */
export const MAX_QUANTITY = 20;

/** Debounce for search-as-you-type. */
export const SEARCH_DEBOUNCE_MS = 250;

/** How long toasts stay up: a note, one with an action to take (Undo), an error to read. */
export const TOAST_MS = 2500;
export const ACTION_TOAST_MS = 3000;
/** One with two things to choose from (Undo or Until…): time to read both. */
export const CHOICE_TOAST_MS = 6000;
export const ERROR_TOAST_MS = 4000;
/** How long a table being freed waits for Undo before it's sent (and its toast stays up). */
export const FREE_UNDO_MS = 5000;
/** Two taps closer together than this are one, where the second would do something else. */
export const DOUBLE_TAP_MS = 700;
/** How long a floor alert (food ready, a call, the bill) stays up, with its Open. */
export const SERVICE_ALERT_MS = 8000;
/** A dismissed toast fades out over this long before it's gone. */
export const TOAST_EXIT_MS = 180;

/** Longest free-text note on a single dish. */
export const ITEM_NOTE_MAX = 140;

/** Longest kitchen note for the whole order. */
export const KITCHEN_NOTE_MAX = 120;
