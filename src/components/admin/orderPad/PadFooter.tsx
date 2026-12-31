import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './OrderPad.module.css';

/** The menu step's buttons: review the order, or (all but a phone order) send it from here. */
export function PadMenuFooter({
  phone,
  items,
  total,
  sendLabel,
  sending,
  onReview,
  onSend,
}: {
  phone: boolean;
  items: number;
  total: number;
  sendLabel: string;
  sending: boolean;
  onReview: () => void;
  onSend: () => void;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const count = items > 0 ? t.plural('adminOrderPad.items', items) : undefined;
  // A phone order needs the customer's details first; the rest send from here.
  if (phone) {
    return (
      <Button
        block
        iconEnd="arrow"
        disabled={items === 0}
        meta={count && [count, money.format(total)].join(' · ')}
        onClick={onReview}
      >
        {t('adminOrderPad.review')}
      </Button>
    );
  }
  return (
    <div className={styles.footerRow}>
      <Button block variant="secondary" disabled={items === 0} meta={count} onClick={onReview}>
        {t('adminOrderPad.review')}
      </Button>
      <Button
        block
        iconStart="check"
        loading={sending}
        disabled={items === 0}
        meta={items > 0 ? money.format(total) : undefined}
        onClick={onSend}
      >
        {sendLabel}
      </Button>
    </div>
  );
}

/** Closing after a change: the dishes would be lost, so it asks. */
export function PadLeave({ onKeep, onClose }: { onKeep: () => void; onClose: () => void }) {
  const t = useContent('common');
  return (
    <div className={styles.leave} role="alert">
      <p>{t('adminOrderPad.leave.question')}</p>
      <div className={styles.footerRow}>
        <Button variant="secondary" block onClick={onKeep}>
          {t('adminOrderPad.leave.keep')}
        </Button>
        <Button variant="ghost" block onClick={onClose}>
          {t('adminOrderPad.leave.close')}
        </Button>
      </div>
    </div>
  );
}
