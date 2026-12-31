import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { useDuration } from './useDuration';
import styles from './RotaPlanner.module.css';

/** Someone's hours in the week, with a warning over the limit. */
export function RotaTotal({ minutes, limit }: { minutes: number; limit: number | null }) {
  const t = useContent('common');
  const hours = useDuration();
  const over = limit !== null && minutes > limit * 60;
  return (
    <span
      className={cx(styles.total, over && styles.over)}
      title={over ? t('adminSettings.rota.overLimit', { limit: limit ?? 0 }) : undefined}
    >
      {minutes > 0 ? hours(minutes) : '–'}
      {over && (
        <>
          <Icon name="alert" size="xs" />
          <span className="visually-hidden">
            {t('adminSettings.rota.overLimit', { limit: limit ?? 0 })}
          </span>
        </>
      )}
    </span>
  );
}
