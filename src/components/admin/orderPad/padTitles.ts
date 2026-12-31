import type { useContent } from '@/api/hooks';
import type { PadTarget } from './padTarget';

type Translate = ReturnType<typeof useContent<'common'>>;

/** The pad's heading, and under it whose order it is or the step. */
export function padTitles(t: Translate, target: PadTarget, step: 'menu' | 'review') {
  const title =
    target.kind === 'phone'
      ? t(`adminOrderPad.phone.title.${target.mode}`)
      : target.kind === 'counter'
        ? t('adminOrderPad.counter.button')
        : target.kind === 'add'
          ? t('adminOrderPad.titleAdd', { order: target.order.id })
          : target.kind === 'edit'
            ? t('adminOrderPad.titleEdit', { order: target.order.id })
            : t('adminOrderPad.titleNew', { table: target.table });
  let subtitle = t(`adminOrderPad.steps.${step}`);
  if (target.kind === 'add') {
    subtitle = t('adminOrderPad.subtitleAdd', {
      name: target.order.customerName,
      table: target.table,
    });
  }
  if (target.kind === 'edit') {
    subtitle =
      target.table !== undefined
        ? t('adminOrderPad.subtitleEdit', {
            name: target.order.customerName,
            table: target.table,
            round: target.round.number,
          })
        : target.order.counter
          ? t('adminOrderPad.counter.subtitleEdit', { name: target.order.customerName })
          : t('adminOrderPad.subtitleEditPhone', {
              name: target.order.customerName,
              mode: t(`adminOrderPad.phone.modes.${target.mode ?? 'takeaway'}`),
            });
  }
  return { title, subtitle };
}
