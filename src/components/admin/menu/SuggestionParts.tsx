'use client';

import { useState, type ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Icon, IconButton, Select, Skeleton } from '@/components/ui';
import type { MenuCatalog } from '@/lib/menu';
import { Switch } from './Switch';
import styles from './SearchSuggestionsDialog.module.css';

/* Pieces both Suggestions tabs (Search, Cart) are made of. */

/** "Fill from orders": the switch, what it does, and its state in words. */
export function AutoRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={styles.auto}>
      <div>
        <p className={styles.autoLabel}>{label}</p>
        <p className={styles.hint}>{hint}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** What guests see now (as saved), with a note while there are unsaved changes. */
export function GuestsSee({ dirty, children }: { dirty: boolean; children: ReactNode }) {
  const t = useContent('common');
  return (
    <div className={styles.preview}>
      <h4 className={styles.subheading}>{t('adminMenu.suggestions.guestsSee')}</h4>
      {dirty && <p className={styles.dirty}>{t('adminMenu.suggestions.unsaved')}</p>}
      {children}
    </div>
  );
}

/**
 * Where a suggestion came from: staff ("Pinned by you"), orders ("Ordered 14 times today"), or
 * the menu itself ("From the menu").
 */
export function Source({
  pinned,
  plain,
  text,
}: {
  pinned: boolean;
  plain?: boolean;
  text: string;
}) {
  return (
    <span
      className={pinned ? styles.sourcePinned : plain ? styles.sourcePlain : styles.sourceOrders}
    >
      <Icon name={pinned ? 'pin' : plain ? 'list' : 'flame'} size="xs" />
      {text}
    </span>
  );
}

/** While a tab's settings load, or once they couldn't be read. */
export function SuggestionsLoading({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const t = useContent('common');
  return failed ? (
    <div className={styles.body}>
      <p className={styles.error} role="alert">
        {t('adminMenu.suggestions.loadFailed')}
      </p>
      <Button variant="secondary" onClick={onRetry}>
        {t('adminMenu.suggestions.retry')}
      </Button>
    </div>
  ) : (
    <div className={styles.body}>
      <Skeleton shape="block" height={180} />
      <Skeleton shape="block" height={140} />
    </div>
  );
}

/** The dishes staff pin to the front, up to `max`: each can go again, and a picker adds one. */
export function Pins({
  id,
  title,
  menu,
  pins,
  saved,
  max,
  onChange,
}: {
  /** The picker's. */
  id: string;
  title: string;
  menu: MenuCatalog;
  pins: readonly string[];
  /** The pins as saved: which of them guests can't order now. */
  saved: readonly { slug: string; showing: boolean }[];
  max: number;
  onChange: (pins: string[]) => void;
}) {
  const t = useContent('common');
  const [pick, setPick] = useState('');
  // Pin was tapped with no dish chosen: the picker says so.
  const [tried, setTried] = useState(false);
  const hidden = new Set(saved.filter((p) => !p.showing).map((p) => p.slug));

  const pin = () => {
    setTried(true);
    if (!pick || pins.length >= max) return;
    onChange([...pins, pick]);
    setPick('');
    setTried(false);
  };

  return (
    <>
      <h4 className={styles.subheading}>{title}</h4>
      {pins.length === 0 ? (
        <p className={styles.empty}>{t('adminMenu.suggestions.trending.noPins')}</p>
      ) : (
        <ul className={styles.list}>
          {pins.map((slug) => {
            const name = menu.getDish(slug)?.name ?? slug;
            return (
              <li key={slug} className={styles.item}>
                <Icon name="pin" size="xs" className={styles.pinIcon} />
                <span className={styles.itemName}>{name}</span>
                {hidden.has(slug) && (
                  <span className={styles.warn}>
                    {t('adminMenu.suggestions.trending.hiddenPin')}
                  </span>
                )}
                <IconButton
                  icon="x"
                  size="sm"
                  label={t('adminMenu.suggestions.trending.unpin', { dish: name })}
                  onClick={() => onChange(pins.filter((p) => p !== slug))}
                />
              </li>
            );
          })}
        </ul>
      )}
      {pins.length < max ? (
        <div className={styles.addRow}>
          <DishSelect
            id={id}
            label={t('adminMenu.suggestions.trending.pinLabel')}
            placeholder={t('adminMenu.suggestions.trending.pinPlaceholder')}
            menu={menu}
            exclude={pins}
            value={pick}
            error={tried && !pick ? t('adminMenu.suggestions.trending.pickError') : undefined}
            onChange={setPick}
          />
          <Button variant="secondary" iconStart="pin" onClick={pin}>
            {t('adminMenu.suggestions.trending.pin')}
          </Button>
        </div>
      ) : (
        <p className={styles.empty}>{t('adminMenu.suggestions.trending.full', { count: max })}</p>
      )}
    </>
  );
}

/** A dish from the menu, by category. */
export function DishSelect({
  id,
  label,
  placeholder,
  menu,
  exclude = [],
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  placeholder?: string;
  menu: MenuCatalog;
  exclude?: readonly string[];
  value: string;
  error?: string;
  onChange: (slug: string) => void;
}) {
  return (
    <Select
      id={id}
      label={label}
      hideLabel={placeholder !== undefined}
      value={value}
      error={error}
      onChange={(event) => onChange(event.target.value)}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {menu.categories.map((c) => {
        const dishes = menu.dishesIn(c.id).filter((d) => !exclude.includes(d.slug));
        return dishes.length === 0 ? null : (
          <optgroup key={c.id} label={c.name}>
            {dishes.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </Select>
  );
}

/** Close and Save, under either tab. */
export function SuggestionsFooter({
  dirty,
  saving,
  onSave,
  onClose,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  return (
    <div className={styles.footer}>
      <Button variant="secondary" onClick={onClose}>
        {t('adminMenu.suggestions.close')}
      </Button>
      <Button iconStart="check" disabled={!dirty} loading={saving} onClick={onSave}>
        {t('adminMenu.suggestions.save')}
      </Button>
    </div>
  );
}
