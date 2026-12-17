'use client';

import { useState } from 'react';
import type { ExpenseCategory } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useExpenseCategories } from '@/api/hooks';
import { useAddExpenseCategory, useEditExpenseCategory } from '@/api/mutations';
import { Button, Dialog, Input } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './Expenses.module.css';

/**
 * The restaurant's expense categories, shared by its branches: add one, rename, and hide one no
 * longer used (its expenses keep it; it can be shown again).
 */
export function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const query = useExpenseCategories(branch.id);
  const add = useAddExpenseCategory();
  const edit = useEditExpenseCategory();
  const [name, setName] = useState('');
  const [addError, setAddError] = useState<string>();
  // The one being renamed, as typed.
  const [renaming, setRenaming] = useState<{ id: string; name: string; error?: string } | null>(
    null,
  );

  /** Why it wasn't saved: a name already used is said under its box, the rest in a toast. */
  const refused = (error: unknown, under: (message: string) => void) => {
    if (isApiError(error, 'name_taken')) under(t('adminExpenses.errors.nameTaken'));
    else {
      showToast(failedMessage(t, error, t('adminExpenses.errors.category_failed')), {
        tone: 'error',
      });
    }
  };
  const saved = () => showToast(t('adminExpenses.manage.saved'), { tone: 'success' });

  const submitNew = () => {
    const clean = name.trim();
    if (!clean) return setAddError(t('adminExpenses.errors.name'));
    add.mutate(
      { branchId: branch.id, name: clean },
      {
        onSuccess: () => {
          showToast(t('adminExpenses.manage.added', { name: clean }), { tone: 'success' });
          setName('');
        },
        onError: (error) => refused(error, setAddError),
      },
    );
  };
  const submitName = () => {
    if (!renaming) return;
    const clean = renaming.name.trim();
    const under = (error: string) => setRenaming({ ...renaming, error });
    if (!clean) return under(t('adminExpenses.errors.name'));
    edit.mutate(
      { branchId: branch.id, id: renaming.id, body: { name: clean } },
      {
        onSuccess: () => {
          saved();
          setRenaming(null);
        },
        onError: (error) => refused(error, under),
      },
    );
  };
  const toggle = (c: ExpenseCategory) =>
    edit.mutate(
      { branchId: branch.id, id: c.id, body: { hidden: !c.hidden } },
      { onSuccess: saved, onError: (error) => refused(error, () => undefined) },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminExpenses.manage.title')}
      description={t('adminExpenses.manage.body')}
    >
      <div className={styles.form}>
        <form
          className={styles.addRow}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submitNew();
          }}
        >
          <Input
            id="expense-category-new"
            label={t('adminExpenses.manage.new')}
            maxLength={40}
            placeholder={t('adminExpenses.manage.newPlaceholder')}
            value={name}
            error={addError}
            onChange={(event) => {
              setName(event.target.value);
              setAddError(undefined);
            }}
          />
          <Button type="submit" iconStart="plus" loading={add.isPending}>
            {t('adminExpenses.manage.add')}
          </Button>
        </form>
        <ul className={styles.categories}>
          {(query.data?.categories ?? []).map((c) =>
            renaming?.id === c.id ? (
              <li key={c.id}>
                <form
                  className={styles.addRow}
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitName();
                  }}
                >
                  <Input
                    id="expense-category-name"
                    label={t('adminExpenses.manage.name')}
                    autoFocus
                    maxLength={40}
                    value={renaming.name}
                    error={renaming.error}
                    onChange={(event) => setRenaming({ id: c.id, name: event.target.value })}
                  />
                  <span className={styles.rowButtons}>
                    <Button type="button" variant="secondary" onClick={() => setRenaming(null)}>
                      {t('adminExpenses.manage.cancel')}
                    </Button>
                    <Button type="submit" loading={edit.isPending}>
                      {t('adminExpenses.manage.save')}
                    </Button>
                  </span>
                </form>
              </li>
            ) : (
              <li key={c.id} className={styles.categoryRow}>
                <span className={styles.categoryName} data-hidden={c.hidden || undefined}>
                  {c.name}
                  {c.hidden && (
                    <span className={styles.tag}>{t('adminExpenses.manage.hidden')}</span>
                  )}
                </span>
                <span className={styles.rowButtons}>
                  <button
                    type="button"
                    className={styles.link}
                    aria-label={t('adminExpenses.manage.renameLabel', { name: c.name })}
                    onClick={() => setRenaming({ id: c.id, name: c.name })}
                  >
                    {t('adminExpenses.manage.rename')}
                  </button>
                  <button
                    type="button"
                    className={styles.link}
                    disabled={edit.isPending}
                    aria-label={t(
                      c.hidden
                        ? 'adminExpenses.manage.showLabel'
                        : 'adminExpenses.manage.hideLabel',
                      { name: c.name },
                    )}
                    onClick={() => toggle(c)}
                  >
                    {t(c.hidden ? 'adminExpenses.manage.show' : 'adminExpenses.manage.hide')}
                  </button>
                </span>
              </li>
            ),
          )}
        </ul>
      </div>
    </Dialog>
  );
}
