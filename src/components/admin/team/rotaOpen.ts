import type { RotaPerson, RotaShift, RotaWeekResponse } from '@/types/admin';

/** What the rota planner has open. */
export type Open =
  | { kind: 'shift'; person: RotaPerson; day: string; shift?: RotaShift }
  | { kind: 'types' }
  | { kind: 'settings' }
  | { kind: 'more' }
  | { kind: 'whatsapp' }
  | { kind: 'clear' }
  | { kind: 'publish' }
  | null;

/** Time off covering someone's day: approved first, else asked for. */
export const timeOffOn = (data: RotaWeekResponse, person: string, day: string) => {
  const on = data.timeOff.filter((r) => r.staff.id === person && r.from <= day && r.to >= day);
  return on.find((r) => r.status === 'approved') ?? on[0];
};
