'use client';

import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Dialog, OptionGroup } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { barChoices, navFor, PHONE_TABS, splitTabs, type AdminNavId } from '@/lib/adminNav';
import { useAdminWorkspace } from './AdminWorkspace';
import { usePhoneTabs } from './usePhoneTabs';
import styles from './MobileNav.module.css';

/**
 * Edit tabs (from the phone's More sheet): tick up to four pages for the bottom bar; the rest
 * stay in More. Kept on this phone for the signed-in person; Back to default undoes it.
 */
export function EditTabsDialog({ onClose }: { onClose: () => void }) {
  const t = useContent('common');
  const { can, isOff } = useAdminWorkspace();
  const { showToast } = useToast();
  const [chosen, setChosen] = usePhoneTabs();
  const items = navFor(can, isOff);
  const [picked, setPicked] = useState<string[]>(() =>
    splitTabs(items, chosen).tabs.map((i) => i.id),
  );
  const choices = barChoices(items);

  const done = (ids: AdminNavId[] | null) => {
    setChosen(ids);
    showToast(t('adminShell.tabs.saved'), { tone: 'success' });
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminShell.tabs.title')}
      description={t('adminShell.tabs.body', { count: PHONE_TABS })}
      footer={
        <div className={styles.tabsFooter}>
          <Button variant="secondary" onClick={() => done(null)}>
            {t('adminShell.tabs.reset')}
          </Button>
          <Button
            iconStart="check"
            disabled={picked.length === 0}
            onClick={() => done(choices.filter((i) => picked.includes(i.id)).map((i) => i.id))}
          >
            {t('adminShell.tabs.save')}
          </Button>
        </div>
      }
    >
      <OptionGroup
        type="checkbox"
        id="phone-tabs"
        title={t('adminShell.tabs.question')}
        hint={t('adminShell.tabs.hint', { picked: picked.length, count: PHONE_TABS })}
        max={PHONE_TABS}
        limitNote={t('adminShell.tabs.limit', { count: PHONE_TABS })}
        value={picked}
        onChange={setPicked}
        choices={choices.map((i) => ({ id: i.id, label: t(`adminShell.nav.${i.id}`) }))}
      />
    </Dialog>
  );
}
