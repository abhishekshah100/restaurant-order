import type { SetupIssue } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import styles from './DevSetup.module.css';

/** What's wrong in a pasted JSON, each with its place in it. */
export function IssueList({ issues }: { issues: SetupIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className={styles.issues}>
      {issues.map((issue) => (
        <li key={`${issue.path} ${issue.message}`}>
          <code>{issue.path}</code> {issue.message}
        </li>
      ))}
    </ul>
  );
}

/** What's worth a look, though it can go in. */
export function Warnings({ warnings }: { warnings: string[] }) {
  const t = useContent('common');
  if (warnings.length === 0) return null;
  return (
    <>
      <p className={styles.muted}>{t('devSetup.check.warnings')}</p>
      <ul className={styles.warnings}>
        {warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </>
  );
}
