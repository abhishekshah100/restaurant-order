'use client';

import { useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useAssignStations, useCategoryChange, useUpdateCategories } from '@/api/mutations';
import { Button, Dialog, Icon, Input, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { moveItem } from '@/lib/adminMenu';
import type { MenuCatalog } from '@/lib/menu';
import type { Category } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { RowButtons } from './editor/parts';
import { useMenuStations } from './useMenuStations';
import styles from './CategoriesDialog.module.css';

type Row = Pick<Category, 'id' | 'name' | 'description'> & { shortName: string; drinks: boolean };

const rowOf = (c: Category): Row => ({
  id: c.id,
  name: c.name,
  shortName: c.shortName ?? '',
  description: c.description,
  drinks: c.unit === 'drinks',
});

/**
 * Categories, the sections guests see (one category is a simple menu: guests see one list). Each
 * one's name, order and how many dishes it holds; Details (short name for phone tabs,
 * description); Delete (its dishes moved to another first; the last one stays, so it has none). Add and Delete are saved at once; names and order
 * with Save. Edits not saved yet are kept while categories come and go. With preparation
 * stations, each one's station too (saved with Save).
 */
export function CategoriesDialog({ menu, onClose }: { menu: MenuCatalog; onClose: () => void }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const update = useUpdateCategories();
  const change = useCategoryChange();
  const assign = useAssignStations();
  const stations = useMenuStations();
  // Stations picked here, not saved yet (category id → station id).
  const [stationEdits, setStationEdits] = useState<Record<string, string>>({});
  const categories = menu.categories;
  const [edits, setEdits] = useState<Row[]>(() => categories.map(rowOf));
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; moveTo: string } | null>(null);
  const [newName, setNewName] = useState('');
  const [drinks, setDrinks] = useState(false);
  const [tried, setTried] = useState(false);

  // The categories as they are now, in the order being edited (new ones last, gone ones out).
  const rows: Row[] = [
    ...edits.filter((r) => categories.some((c) => c.id === r.id)),
    ...categories.filter((c) => !edits.some((r) => r.id === c.id)).map(rowOf),
  ];
  const simple = rows.length === 1;
  const names = rows.map((r) => r.name.trim().toLowerCase());
  const invalid = names.some((n) => !n) || new Set(names).size !== names.length;
  const stationOf = (id: string) =>
    stationEdits[id] ?? stations?.categories[id] ?? stations?.mainId ?? '';
  const moves = stations
    ? rows.filter((r) => stationOf(r.id) !== (stations.categories[r.id] ?? stations.mainId))
    : [];
  const fieldsChanged = rows.some((r, i) => {
    const c = categories[i];
    return (
      !c ||
      c.id !== r.id ||
      c.name !== r.name ||
      (c.shortName ?? '') !== r.shortName ||
      c.description !== r.description ||
      (c.unit === 'drinks') !== r.drinks
    );
  });
  const changed = fieldsChanged || moves.length > 0;
  const setRow = (id: string, fields: Partial<Row>) =>
    setEdits(rows.map((r) => (r.id === id ? { ...r, ...fields } : r)));
  const count = (id: string) => menu.dishesIn(id).length;
  const taken = names.includes(newName.trim().toLowerCase());
  const failed = (error: unknown) =>
    showToast(failedMessage(t, error, t('adminMenu.failed')), { tone: 'error' });
  // Add was tapped with no name: the box says so.
  const [addTried, setAddTried] = useState(false);

  const save = async () => {
    setTried(true);
    if (invalid) return;
    try {
      if (fieldsChanged) {
        await update.mutateAsync({
          branchId: branch.id,
          body: {
            categories: rows.map((r) => ({
              id: r.id,
              name: r.name.trim(),
              description: r.description.trim(),
              drinks: r.drinks,
              ...(r.shortName.trim() ? { shortName: r.shortName.trim() } : {}),
            })),
          },
        });
      }
      if (stations && moves.length > 0) {
        await assign.mutateAsync({
          branchId: branch.id,
          body: {
            categories: Object.fromEntries(
              moves.map((r) => {
                const station = stationOf(r.id);
                return [r.id, station === stations.mainId ? null : station];
              }),
            ),
          },
        });
      }
      showToast(t('adminMenu.categoriesDialog.saved'), { tone: 'success' });
      onClose();
    } catch (error) {
      failed(error);
    }
  };

  const add = () => {
    const name = newName.trim();
    setAddTried(true);
    if (!name || taken) return;
    change.mutate(
      { branchId: branch.id, add: { name, ...(drinks ? { drinks: true } : {}) } },
      {
        onSuccess: () => {
          setNewName('');
          setDrinks(false);
          setAddTried(false);
          showToast(t('adminMenu.categoriesDialog.added', { name }), { tone: 'success' });
        },
        onError: (error) => failed(error),
      },
    );
  };

  const remove = (row: Row) => {
    const dishes = count(row.id);
    const moveTo = removing?.moveTo;
    if (dishes > 0 && !moveTo) return;
    change.mutate(
      { branchId: branch.id, remove: row.id, ...(dishes > 0 && moveTo ? { moveTo } : {}) },
      {
        onSuccess: () => {
          setRemoving(null);
          showToast(t('adminMenu.categoriesDialog.removed', { name: row.name }), {
            tone: 'success',
          });
        },
        onError: (error) => failed(error),
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="panel"
      className={styles.dialog}
      title={t('adminMenu.categoriesDialog.title')}
      description={
        simple
          ? t('adminMenu.categoriesDialog.subtitleSimple')
          : t('adminMenu.categoriesDialog.subtitle')
      }
      footer={
        changed ? (
          <Button
            block
            iconStart="check"
            loading={update.isPending || assign.isPending}
            onClick={() => void save()}
          >
            {t('adminMenu.categoriesDialog.save')}
          </Button>
        ) : undefined
      }
    >
      <div className={styles.body}>
        <ol className={styles.list}>
          {rows.map((row, index) => {
            const dishes = count(row.id);
            const deleting = removing?.id === row.id;
            const others = rows.filter((r) => r.id !== row.id);
            return (
              <li key={row.id} className={styles.row} data-removing={deleting || undefined}>
                <div className={styles.head}>
                  <span className={styles.position}>{index + 1}</span>
                  <Input
                    id={`category-${row.id}-name`}
                    label={t('adminMenu.categoriesDialog.name')}
                    hideLabel
                    value={row.name}
                    maxLength={40}
                    error={
                      tried && !row.name.trim() ? t('adminMenu.categoriesDialog.errors') : undefined
                    }
                    onChange={(event) => setRow(row.id, { name: event.target.value })}
                  />
                  <RowButtons
                    name={row.name || row.id}
                    first={index === 0}
                    last={index === rows.length - 1}
                    onMove={(by) => setEdits(moveItem(rows, index, by))}
                  />
                </div>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={row.drinks}
                    onChange={(event) => setRow(row.id, { drinks: event.target.checked })}
                  />
                  {t('adminMenu.categoriesDialog.drinks')}
                </label>
                {stations && (
                  <Select
                    id={`category-${row.id}-station`}
                    label={t('adminMenu.categoriesDialog.station')}
                    className={styles.station}
                    value={stationOf(row.id)}
                    onChange={(event) =>
                      setStationEdits({ ...stationEdits, [row.id]: event.target.value })
                    }
                  >
                    {stations.stations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </Select>
                )}
                <div className={styles.meta}>
                  <span className={styles.count}>
                    {t.plural('adminMenu.categoriesDialog.dishes', dishes)}
                  </span>
                  <span className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.link}
                      aria-expanded={open === row.id}
                      onClick={() => setOpen(open === row.id ? null : row.id)}
                    >
                      {t('adminMenu.categoriesDialog.details')}
                    </button>
                    {others.length > 0 && (
                      <button
                        type="button"
                        className={styles.danger}
                        onClick={() =>
                          setRemoving(deleting ? null : { id: row.id, moveTo: others[0]?.id ?? '' })
                        }
                      >
                        <Icon name="trash" size="xs" />
                        {t('adminMenu.categoriesDialog.delete')}
                      </button>
                    )}
                  </span>
                </div>

                {open === row.id && (
                  <div className={styles.more}>
                    <Input
                      id={`category-${row.id}-short`}
                      label={t('adminMenu.categoriesDialog.shortName')}
                      hint={t('adminMenu.categoriesDialog.shortNameHint')}
                      optional
                      value={row.shortName}
                      maxLength={40}
                      onChange={(event) => setRow(row.id, { shortName: event.target.value })}
                    />
                    <Input
                      id={`category-${row.id}-description`}
                      label={t('adminMenu.categoriesDialog.description')}
                      optional
                      value={row.description}
                      maxLength={200}
                      onChange={(event) => setRow(row.id, { description: event.target.value })}
                    />
                  </div>
                )}

                {deleting && (
                  <div className={styles.confirm} role="group" aria-label={row.name}>
                    {dishes > 0 ? (
                      <>
                        <p className={styles.confirmText}>
                          {t.plural('adminMenu.categoriesDialog.moveFirst', dishes)}
                        </p>
                        <Select
                          id={`category-${row.id}-move`}
                          label={t('adminMenu.categoriesDialog.moveTo')}
                          value={removing.moveTo}
                          onChange={(event) =>
                            setRemoving({ id: row.id, moveTo: event.target.value })
                          }
                        >
                          {others.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </Select>
                      </>
                    ) : (
                      <p className={styles.confirmText}>
                        {t('adminMenu.categoriesDialog.deleteEmpty', { name: row.name })}
                      </p>
                    )}
                    <div className={styles.confirmButtons}>
                      <Button size="sm" variant="secondary" onClick={() => setRemoving(null)}>
                        {t('adminMenu.categoriesDialog.cancel')}
                      </Button>
                      <Button
                        size="sm"
                        iconStart="trash"
                        className={styles.dangerButton}
                        loading={change.isPending}
                        onClick={() => remove(row)}
                      >
                        {dishes > 0
                          ? t('adminMenu.categoriesDialog.moveAndDelete')
                          : t('adminMenu.categoriesDialog.delete')}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {tried && invalid && (
          <p className={styles.error} role="alert">
            {t('adminMenu.categoriesDialog.errors')}
          </p>
        )}

        <section className={styles.add} aria-labelledby="category-add">
          <h3 id="category-add" className={styles.addTitle}>
            {t('adminMenu.categoriesDialog.addTitle')}
          </h3>
          <div className={styles.addRow}>
            <Input
              id="category-new"
              label={t('adminMenu.categoriesDialog.name')}
              hideLabel
              placeholder={t('adminMenu.categoriesDialog.addPlaceholder')}
              value={newName}
              maxLength={40}
              error={
                taken
                  ? t('adminMenu.categoriesDialog.taken')
                  : addTried && !newName.trim()
                    ? t('adminMenu.categoriesDialog.nameError')
                    : undefined
              }
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') add();
              }}
            />
            <Button iconStart="plus" loading={change.isPending && !removing} onClick={add}>
              {t('adminMenu.categoriesDialog.add')}
            </Button>
          </div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={drinks}
              onChange={(event) => setDrinks(event.target.checked)}
            />
            {t('adminMenu.categoriesDialog.drinks')}
          </label>
          {/* No categories yet (a new branch): nothing to keep or delete, so no note. */}
          {rows.length === 0 ? null : simple ? (
            <p className={styles.note}>
              {t('adminMenu.categoriesDialog.simpleNote', { name: rows[0]!.name })}
            </p>
          ) : (
            <p className={styles.note}>{t('adminMenu.categoriesDialog.toSimple')}</p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
