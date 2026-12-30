'use client';

import { STORAGE_KEYS } from '@/lib/storage';
import { useDeviceSwitch } from './useDeviceSwitch';

/**
 * Whether the order pad prints the station tickets (KOT, BOT…) on this device as soon as an
 * order, a round or a change is sent: a counter with its own printer. Off by default (the
 * kitchen screens or a print desk print them); kept on the device.
 */
export const usePadPrint = () => useDeviceSwitch(STORAGE_KEYS.padPrint);

/**
 * Whether a counter sale is given to the customer at once (a cake, a bottle of water) instead of
 * made by the kitchen. The kitchen makes it to start with; kept on the device.
 */
export const useCounterGive = () => useDeviceSwitch(STORAGE_KEYS.counterGive);
