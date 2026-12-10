import { useBranch } from '@/api/hooks';

/**
 * Whether guests see their order's steps (status, stepper, "Track order"): the restaurant's
 * package has order tracking (restaurant-backend › ADR-068). Absent (the demo): on.
 */
export function useOrderTracking(): boolean {
  return useBranch().orderTracking !== false;
}
