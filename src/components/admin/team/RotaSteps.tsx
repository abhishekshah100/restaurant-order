import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import styles from './RotaPlanner.module.css';

/** A new week's three steps: shift types, fill it in, publish. */
export function RotaSteps({ hasTypes, onTypes }: { hasTypes: boolean; onTypes: () => void }) {
  const t = useContent('common');
  return (
    <ol className={styles.steps} aria-label={t('adminTeam.rota.steps.label')}>
      {(['types', 'fill', 'publish'] as const).map((step, i) => (
        <li key={step} className={styles.step}>
          <span className={styles.stepNumber}>{i + 1}</span>
          <span className={styles.stepText}>
            <strong>{t(`adminTeam.rota.steps.${step}.title`)}</strong>
            <span>{t(`adminTeam.rota.steps.${step}.body`)}</span>
          </span>
          {step === 'types' && (
            <Button
              size="sm"
              variant={!hasTypes ? 'primary' : 'secondary'}
              iconStart="clock"
              onClick={onTypes}
            >
              {!hasTypes
                ? t('adminTeam.rota.steps.types.action')
                : t('adminTeam.rota.steps.types.edit')}
            </Button>
          )}
        </li>
      ))}
    </ol>
  );
}
