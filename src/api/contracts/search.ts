import type { OrderMode } from '@/types/branch';
import type { OrderStatus, PaymentStatus } from '@/types/order';

/* ---------- Staff's search box (POST /admin/branches/:branchId/search, API ADR-131) ---------- */

/** An order found: by its number, its guest or its invoice. */
export interface FoundOrder {
  /** The order's code ("BLR-031"). */
  id: string;
  /** The day's token ("#12"), when it has one. */
  token?: number;
  mode: OrderMode;
  table?: number;
  customerName: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  total: number;
  /** ISO. */
  placedAt: string;
  /** The invoice or credit note it was found by. */
  invoice?: string;
}

/** A booking found: by its number or its guest. */
export interface FoundBooking {
  /** "R1004". */
  id: string;
  guestName: string;
  partySize: number;
  tables: number[];
  /** ISO. */
  at: string;
  status: 'booked' | 'seated' | 'cancelled' | 'no-show';
}

/** At most five of each, each kind only for who may open its page; never a guest's number. */
export interface StaffSearchResponse {
  orders: FoundOrder[];
  moreOrders: boolean;
  bookings: FoundBooking[];
  moreBookings: boolean;
}
