import { isBackendEnabled } from '@/api/backend';
import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { Price } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ReservationExtras.module.css';

/**
 * While booking: the guest's no-shows at the branch (useGuestNoShows) and the deposit to ask
 * for, by the branch's rules (the party's size, those no-shows). Nothing to say: nothing shown.
 */
export function GuestNote({ noShows, asked }: { noShows: number; asked: Price }) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  if (!isBackendEnabled() || (noShows === 0 && asked === 0)) return null;
  return (
    <div className={styles.block} aria-live="polite">
      {noShows > 0 && (
        <p className={cx(styles.note, styles.warn)}>
          <Icon name="flag" size="xs" />
          {t.plural('adminReservations.guest.noShows', noShows)}
        </p>
      )}
      {asked > 0 && (
        <p className={styles.note}>
          <Icon name="cash" size="xs" />
          {t('adminReservations.guest.depositAsked', { amount: money.format(asked) })}
        </p>
      )}
    </div>
  );
}
