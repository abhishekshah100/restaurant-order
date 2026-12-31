import { useContent } from '@/api/hooks';
import { Button, EmptyState } from '@/components/ui';

/** In a page's place when what it shows couldn't be read: say so, and try again. */
export function LoadFailed({
  busy,
  onRetry,
  className,
  titleClassName,
}: {
  busy: boolean;
  onRetry: () => void;
  className?: string;
  titleClassName?: string;
}) {
  const t = useContent('common');
  return (
    <EmptyState
      icon="wifioff"
      tone="err"
      title={t('adminHome.error.title')}
      titleClassName={titleClassName}
      className={className}
      actions={
        <Button iconStart="refresh" loading={busy} onClick={onRetry}>
          {t('adminHome.error.retry')}
        </Button>
      }
    >
      {t('adminHome.error.body')}
    </EmptyState>
  );
}
