'use client';

import { useState, type FormEvent } from 'react';
import type { AdminSearchSuggestions } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useAdminSearchSuggestions, useContent } from '@/api/hooks';
import { useSaveSearchSuggestions } from '@/api/mutations';
import { Button, Dialog, Icon, IconButton, Input, Tabs } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { brandName } from '@/lib/branchParts';
import type { MenuCatalog } from '@/lib/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CartSuggestionsPanel } from './CartSuggestionsPanel';
import {
  AutoRow,
  GuestsSee,
  Pins,
  Source,
  SuggestionsFooter,
  SuggestionsLoading,
} from './SuggestionParts';
import styles from './SearchSuggestionsDialog.module.css';

/** The most of each that guests see (the server checks the same). */
const MAX_PINS = 4;
const MAX_WORDS = 6;
const MAX_WORD_LENGTH = 40;

interface Draft {
  trendingAuto: boolean;
  pins: string[];
  popularAuto: boolean;
  words: string[];
}

const draftOf = (saved: AdminSearchSuggestions): Draft => ({
  trendingAuto: saved.trending.auto,
  pins: saved.trending.pins.map((p) => p.slug),
  popularAuto: saved.popular.auto,
  words: saved.popular.words,
});

const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Admin › Menu › Suggestions, two tabs. Search: what guests see on the search screen before they
 * type, and where each one comes from. Cart: "Goes well with your order" (CartSuggestionsPanel).
 * On Search, Staff pin dishes and add their own words (shown first); with
 * "Fill from orders" on, the rest are what's ordered most. "Guests see now" is the saved state.
 */
export function SearchSuggestionsDialog({
  menu,
  onClose,
}: {
  menu: MenuCatalog;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const [tab, setTab] = useState<'search' | 'cart'>('search');
  const { data, isError, refetch } = useAdminSearchSuggestions(branch.id);

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="panel"
      className={styles.dialog}
      title={t('adminMenu.suggestions.title')}
      description={t(`adminMenu.suggestions.subtitles.${tab}`)}
    >
      <Tabs
        className={styles.tabs}
        label={t('adminMenu.suggestions.title')}
        value={tab}
        onChange={(id) => setTab(id === 'cart' ? 'cart' : 'search')}
        items={[
          { id: 'search', label: t('adminMenu.suggestions.tabs.search') },
          { id: 'cart', label: t('adminMenu.suggestions.tabs.cart') },
        ]}
      />
      {tab === 'cart' ? (
        <CartSuggestionsPanel menu={menu} onClose={onClose} />
      ) : data ? (
        <Editor saved={data} menu={menu} restaurant={brandName(branch.name)} onClose={onClose} />
      ) : (
        <SuggestionsLoading failed={isError} onRetry={() => void refetch()} />
      )}
    </Dialog>
  );
}

function Editor({
  saved,
  menu,
  restaurant,
  onClose,
}: {
  saved: AdminSearchSuggestions;
  menu: MenuCatalog;
  restaurant: string;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useSaveSearchSuggestions();
  const [draft, setDraft] = useState<Draft>(() => draftOf(saved));
  const [word, setWord] = useState('');
  const [wordError, setWordError] = useState<string>();
  const dirty = !sameDraft(draft, draftOf(saved));
  const set = (fields: Partial<Draft>) => setDraft({ ...draft, ...fields });

  const addWord = (event: FormEvent) => {
    event.preventDefault();
    const next = word.trim().replace(/\s+/g, ' ');
    if (!next) {
      setWordError(t('adminMenu.suggestions.popular.wordError'));
      return;
    }
    if (draft.words.some((w) => w.toLowerCase() === next.toLowerCase())) {
      setWordError(t('adminMenu.suggestions.popular.duplicate'));
      return;
    }
    set({ words: [...draft.words, next] });
    setWord('');
    setWordError(undefined);
  };

  const submit = () =>
    save.mutate(
      {
        branchId: branch.id,
        body: {
          trending: { auto: draft.trendingAuto, pins: draft.pins },
          popular: { auto: draft.popularAuto, words: draft.words },
        },
      },
      {
        onSuccess: (next) => {
          setDraft(draftOf(next));
          showToast(t('adminMenu.suggestions.saved'), { tone: 'success' });
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminMenu.failed')), { tone: 'error' }),
      },
    );

  return (
    <>
      <div className={styles.body}>
        {/* ---------- Trending tonight ---------- */}
        <section className={styles.section} aria-labelledby="suggestions-trending">
          <h3 id="suggestions-trending" className={styles.heading}>
            <Icon name="sparkle" size="xs" />
            {t('adminMenu.suggestions.trending.title')}
          </h3>
          <p className={styles.hint}>{t('adminMenu.suggestions.trending.hint')}</p>

          <AutoRow
            label={t('adminMenu.suggestions.trending.auto')}
            hint={t('adminMenu.suggestions.trending.autoHint')}
            checked={draft.trendingAuto}
            onChange={(trendingAuto) => set({ trendingAuto })}
          />

          <Pins
            id="suggestions-pin"
            title={t('adminMenu.suggestions.trending.pins')}
            menu={menu}
            pins={draft.pins}
            saved={saved.trending.pins}
            max={MAX_PINS}
            onChange={(pins) => set({ pins })}
          />

          <GuestsSee dirty={dirty}>
            {saved.trending.showing.length === 0 ? (
              <p className={styles.empty}>{t('adminMenu.suggestions.trending.nothing')}</p>
            ) : (
              <ol className={styles.list}>
                {saved.trending.showing.map((item) => (
                  <li key={item.slug} className={styles.item}>
                    <span className={styles.itemName}>{item.name}</span>
                    <Source
                      pinned={item.source === 'pinned'}
                      text={
                        item.source === 'pinned'
                          ? t('adminMenu.suggestions.source.pinned')
                          : t.plural(`adminMenu.suggestions.source.${item.source}`, item.count ?? 0)
                      }
                    />
                  </li>
                ))}
              </ol>
            )}
          </GuestsSee>
        </section>

        {/* ---------- Popular at … ---------- */}
        <section className={styles.section} aria-labelledby="suggestions-popular">
          <h3 id="suggestions-popular" className={styles.heading}>
            <Icon name="flame" size="xs" />
            {t('adminMenu.suggestions.popular.title', { restaurant })}
          </h3>
          <p className={styles.hint}>{t('adminMenu.suggestions.popular.hint')}</p>

          <AutoRow
            label={t('adminMenu.suggestions.popular.auto')}
            hint={t('adminMenu.suggestions.popular.autoHint')}
            checked={draft.popularAuto}
            onChange={(popularAuto) => set({ popularAuto })}
          />

          <h4 className={styles.subheading}>{t('adminMenu.suggestions.popular.words')}</h4>
          {draft.words.length === 0 ? (
            <p className={styles.empty}>{t('adminMenu.suggestions.popular.noWords')}</p>
          ) : (
            <ul className={styles.chips}>
              {draft.words.map((w) => (
                <li key={w} className={styles.chip}>
                  {w}
                  <IconButton
                    icon="x"
                    size="sm"
                    label={t('adminMenu.suggestions.popular.remove', { word: w })}
                    onClick={() => set({ words: draft.words.filter((x) => x !== w) })}
                  />
                </li>
              ))}
            </ul>
          )}
          {draft.words.length < MAX_WORDS ? (
            <form className={styles.addRow} onSubmit={addWord} noValidate>
              <Input
                id="suggestions-word"
                label={t('adminMenu.suggestions.popular.wordLabel')}
                hideLabel
                placeholder={t('adminMenu.suggestions.popular.wordPlaceholder')}
                maxLength={MAX_WORD_LENGTH}
                value={word}
                error={wordError}
                onChange={(event) => {
                  setWord(event.target.value);
                  setWordError(undefined);
                }}
              />
              <Button type="submit" variant="secondary" iconStart="plus">
                {t('adminMenu.suggestions.popular.add')}
              </Button>
            </form>
          ) : (
            <p className={styles.empty}>
              {t('adminMenu.suggestions.popular.full', { count: MAX_WORDS })}
            </p>
          )}

          <GuestsSee dirty={dirty}>
            {saved.popular.showing.length === 0 ? (
              <p className={styles.empty}>{t('adminMenu.suggestions.popular.nothing')}</p>
            ) : (
              <ol className={styles.list}>
                {saved.popular.showing.map((item) => (
                  <li key={item.term} className={styles.item}>
                    <span className={styles.itemName}>{item.term}</span>
                    <Source
                      pinned={item.source === 'word'}
                      text={
                        item.source === 'word'
                          ? t('adminMenu.suggestions.source.word')
                          : t.plural('adminMenu.suggestions.source.month', item.count ?? 0)
                      }
                    />
                  </li>
                ))}
              </ol>
            )}
          </GuestsSee>
        </section>
      </div>

      <SuggestionsFooter dirty={dirty} saving={save.isPending} onSave={submit} onClose={onClose} />
    </>
  );
}
