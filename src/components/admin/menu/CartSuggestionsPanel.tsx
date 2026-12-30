'use client';

import { useState } from 'react';
import type { AdminCartSuggestions, CartSuggestion } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useAdminCartSuggestions, useContent } from '@/api/hooks';
import { useSaveCartSuggestions } from '@/api/mutations';
import { Chip, Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { MenuCatalog } from '@/lib/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import {
  AutoRow,
  DishSelect,
  GuestsSee,
  Pins,
  Source,
  SuggestionsFooter,
  SuggestionsLoading,
} from './SuggestionParts';
import styles from './SearchSuggestionsDialog.module.css';

/** The most pins (the cart shows three cards). */
const MAX_PINS = 3;

interface Draft {
  enabled: boolean;
  categories: string[];
  pins: string[];
}

const draftOf = (saved: AdminCartSuggestions): Draft => ({
  enabled: saved.enabled,
  categories: saved.categories,
  pins: saved.pins.map((p) => p.slug),
});

/**
 * Admin › Menu › Suggestions › Cart: "Goes well with your order". On or off; the categories its
 * dishes come from; staff's pins (shown first); and a preview — pick a dish, see what a guest with
 * it in the cart is offered, and why.
 */
export function CartSuggestionsPanel({
  menu,
  onClose,
}: {
  menu: MenuCatalog;
  onClose: () => void;
}) {
  const { branch } = useAdminWorkspace();
  const [preview, setPreview] = useState<string>();
  const { data, isError, refetch } = useAdminCartSuggestions(branch.id, preview);

  return data ? (
    <Editor saved={data} menu={menu} preview={preview} onPreview={setPreview} onClose={onClose} />
  ) : (
    <SuggestionsLoading failed={isError} onRetry={() => void refetch()} />
  );
}

function Editor({
  saved,
  menu,
  preview,
  onPreview,
  onClose,
}: {
  saved: AdminCartSuggestions;
  menu: MenuCatalog;
  preview: string | undefined;
  onPreview: (slug: string) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useSaveCartSuggestions();
  const [draft, setDraft] = useState<Draft>(() => draftOf(saved));
  const savedDraft = draftOf(saved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedDraft);
  const set = (fields: Partial<Draft>) => setDraft({ ...draft, ...fields });
  const previewDish = saved.preview.dish ? menu.getDish(saved.preview.dish) : undefined;

  const toggleCategory = (id: string) =>
    set({
      categories: draft.categories.includes(id)
        ? draft.categories.filter((c) => c !== id)
        : // Kept in the menu's order.
          menu.categories.map((c) => c.id).filter((c) => c === id || draft.categories.includes(c)),
    });

  const submit = () =>
    save.mutate(
      { branchId: branch.id, body: draft, preview },
      {
        onSuccess: (next) => {
          setDraft(draftOf(next));
          showToast(t('adminMenu.suggestions.saved'), { tone: 'success' });
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminMenu.failed')), { tone: 'error' }),
      },
    );

  const sourceText = (item: CartSuggestion) => {
    switch (item.source) {
      case 'pinned':
        return t('adminMenu.suggestions.source.pinned');
      case 'together':
        return t.plural('adminMenu.suggestions.cart.together', item.count ?? 0, {
          dish: item.withName ?? '',
        });
      case 'popular':
        return t.plural('adminMenu.suggestions.source.month', item.count ?? 0);
      default:
        return t('adminMenu.suggestions.cart.fromMenu');
    }
  };

  return (
    <>
      <div className={styles.body}>
        <section className={styles.section} aria-labelledby="cart-suggestions-title">
          <h3 id="cart-suggestions-title" className={styles.heading}>
            <Icon name="bag" size="xs" />
            {t('adminMenu.suggestions.cart.title')}
          </h3>
          <p className={styles.hint}>{t('adminMenu.suggestions.cart.hint')}</p>

          <AutoRow
            label={t('adminMenu.suggestions.cart.enabled')}
            hint={t('adminMenu.suggestions.cart.enabledHint')}
            checked={draft.enabled}
            onChange={(enabled) => set({ enabled })}
          />

          <h4 className={styles.subheading}>{t('adminMenu.suggestions.cart.from')}</h4>
          <p className={styles.hint}>{t('adminMenu.suggestions.cart.fromHint')}</p>
          <div
            className={styles.chips}
            role="group"
            aria-label={t('adminMenu.suggestions.cart.from')}
          >
            {menu.categories.map((c) => (
              <Chip
                key={c.id}
                pressed={draft.categories.includes(c.id)}
                onClick={() => toggleCategory(c.id)}
              >
                {c.name}
              </Chip>
            ))}
          </div>

          <Pins
            id="cart-suggestions-pin"
            title={t('adminMenu.suggestions.cart.pins')}
            menu={menu}
            pins={draft.pins}
            saved={saved.pins}
            max={MAX_PINS}
            onChange={(pins) => set({ pins })}
          />

          <GuestsSee dirty={dirty}>
            <DishSelect
              id="cart-suggestions-preview"
              label={t('adminMenu.suggestions.cart.previewLabel')}
              menu={menu}
              value={saved.preview.dish ?? ''}
              onChange={onPreview}
            />
            {!saved.enabled && (
              <p className={styles.dirty}>{t('adminMenu.suggestions.cart.offNote')}</p>
            )}
            {saved.preview.dishes.length === 0 ? (
              <p className={styles.empty}>{t('adminMenu.suggestions.cart.nothing')}</p>
            ) : (
              <ol className={styles.list}>
                {saved.preview.dishes.map((item) => (
                  <li key={item.slug} className={styles.item}>
                    <span className={styles.itemName}>{item.name}</span>
                    <Source
                      pinned={item.source === 'pinned'}
                      plain={item.source === 'menu'}
                      text={sourceText(item)}
                    />
                  </li>
                ))}
              </ol>
            )}
            {previewDish && (
              <p className={styles.hint}>
                {t('adminMenu.suggestions.cart.previewNote', { dish: previewDish.name })}
              </p>
            )}
          </GuestsSee>
        </section>
      </div>

      <SuggestionsFooter dirty={dirty} saving={save.isPending} onSave={submit} onClose={onClose} />
    </>
  );
}
