'use client';

import { Fragment, useMemo, useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useContent, useIngredients, useInventoryStock, useRecipe } from '@/api/hooks';
import { useSaveRecipe } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { cx } from '@/lib/cx';
import { parseQuantity, quantityText, UNITS } from '@/lib/inventory';
import { sizeFactor } from '@/lib/recipeTemplates';
import type { RecipeLineInput, RecipeResponse } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { NewIngredientButton } from './NewIngredientButton';
import { RecipeLine } from './RecipeLine';
import { RecipeQuickStart } from './RecipeQuickStart';
import { draftKey } from './draftKey';
import { draftsOf, sectionsOf, type Draft, type Section } from './recipeDraft';
import styles from './Inventory.module.css';

/**
 * A dish's recipe: what every portion uses, a size's own recipe (else it uses the dish's), what
 * each add-on and option adds and each leave-out takes off. What a portion costs and its food
 * cost show as it's edited (managers), from today's average costs.
 */
function RecipeEditor({ recipe, onClose }: { recipe: RecipeResponse; onClose: () => void }) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useSaveRecipe();
  const ingredientData = useIngredients(branch.id).data;
  const stockData = useInventoryStock(branch.id).data;
  const ingredients = useMemo(() => ingredientData?.ingredients ?? [], [ingredientData]);
  const [lines, setLines] = useState<Draft[]>(() => draftsOf(recipe));
  const [tried, setTried] = useState(false);
  const [extras, setExtras] = useState(() =>
    recipe.lines.some((l) => !['dish', 'size'].includes(l.part)),
  );
  const sections = useMemo(() => sectionsOf(recipe, t), [recipe, t]);
  const costs = useMemo(
    () =>
      new Map(
        (stockData?.items ?? []).flatMap((s) =>
          s.cost !== undefined ? [[s.ingredientId, s]] : [],
        ),
      ),
    [stockData],
  );
  const dropped = recipe.lines.filter((l) => l.unknown).length;
  const update = (key: number, change: Partial<Draft>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const add = (s: Section, from: Partial<Draft> = {}) =>
    setLines((all) => [
      ...all,
      {
        key: draftKey(),
        part: s.part,
        code: s.code,
        choice: s.choice,
        ingredientId: '',
        quantity: '',
        unit: '',
        ...from,
      },
    ]);
  const inSection = (s: Section) =>
    lines.filter((l) => l.part === s.part && l.code === s.code && l.choice === s.choice);

  /** A line's cost (minor units), when its ingredient's cost is known. */
  const lineCost = (l: Draft): number | null => {
    const item = costs.get(l.ingredientId);
    const quantity = parseQuantity(l.quantity);
    if (!item || item.cost === undefined || quantity === null) return null;
    const unit = l.unit || item.unit;
    const inOwn = (quantity * UNITS[unit].factor) / UNITS[item.unit].factor;
    return inOwn * item.cost * money.minorUnit;
  };
  const costOfLines = (ls: readonly Draft[]) => ls.reduce((sum, l) => sum + (lineCost(l) ?? 0), 0);
  const base = sections[0] as Section;
  /** A portion of the dish, or of a size (its own lines, else the dish's). */
  const portionCost = (s?: Section) => {
    const own = s ? inSection(s) : [];
    return costOfLines(own.length > 0 ? own : inSection(base));
  };
  const showCosts = recipe.portions !== undefined;
  const foodCost = (costMinor: number, price: number) => {
    if (price <= 0) return null;
    const pct = Math.round((costMinor / (price * money.minorUnit)) * 1000) / 10;
    return (
      <span className={cx(styles.chip, pct > recipe.foodCostTarget ? styles.out : styles.ok)}>
        {t('adminInventory.recipes.foodCost', { pct })}
      </span>
    );
  };

  const problems = new Map<number, 'ingredient' | 'quantity' | null>(
    lines.map((l) => {
      const q = parseQuantity(l.quantity);
      return [l.key, !l.ingredientId ? 'ingredient' : q === null || q <= 0 ? 'quantity' : null];
    }),
  );
  const duplicate = (l: Draft) =>
    lines.some(
      (o) =>
        o.key !== l.key &&
        o.ingredientId === l.ingredientId &&
        o.part === l.part &&
        o.code === l.code &&
        o.choice === l.choice,
    );
  const ready = lines.every((l) => problems.get(l.key) === null && !duplicate(l));

  const submit = () => {
    setTried(true);
    if (!ready) return;
    const body: RecipeLineInput[] = lines.map((l) => ({
      part: l.part,
      ...(l.code ? { code: l.code } : {}),
      ...(l.choice ? { choice: l.choice } : {}),
      ingredientId: l.ingredientId,
      quantity: parseQuantity(l.quantity) ?? 0,
      ...(l.unit ? { unit: l.unit } : {}),
    }));
    save.mutate(
      { branchId: branch.id, slug: recipe.dish.slug, lines: body },
      {
        onSuccess: () => {
          showToast(t('adminInventory.recipes.saved', { name: recipe.dish.name }), {
            tone: 'success',
          });
          onClose();
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminInventory.errors.failed')), { tone: 'error' }),
      },
    );
  };

  const renderLine = (l: Draft) => (
    <RecipeLine
      key={l.key}
      line={l}
      ingredients={ingredients}
      problem={tried ? problems.get(l.key) : null}
      twice={tried && duplicate(l)}
      cost={showCosts ? lineCost(l) : null}
      noPrice={costs.get(l.ingredientId)?.cost === 0}
      onChange={(change) => update(l.key, change)}
      onRemove={() => setLines((all) => all.filter((o) => o.key !== l.key))}
    />
  );

  const renderSection = (s: Section) => {
    const own = inSection(s);
    return (
      <section key={s.id} className={styles.line} aria-label={s.title}>
        <div className={styles.lineHead}>
          <h3 className={styles.label}>{s.title}</h3>
          {showCosts && (s.part === 'dish' || s.part === 'size') && (
            <span className={styles.actions}>
              <span className={styles.muted}>
                {money.formatMinor(Math.round(portionCost(s.part === 'size' ? s : undefined)))}
              </span>
              {s.size
                ? foodCost(portionCost(s), s.size.price)
                : recipe.dish.sizes.length === 0 && recipe.dish.price !== undefined
                  ? foodCost(portionCost(), recipe.dish.price)
                  : null}
            </span>
          )}
        </div>
        {s.hint && <p className={styles.muted}>{s.hint}</p>}
        {s.part === 'size' && own.length === 0 ? (
          <>
            <p className={styles.muted}>{t('adminInventory.recipes.usesBase')}</p>
            <Button
              variant="ghost"
              iconStart="copy"
              onClick={() =>
                inSection(base).forEach((b) =>
                  add(s, { ingredientId: b.ingredientId, quantity: b.quantity, unit: b.unit }),
                )
              }
            >
              {t('adminInventory.recipes.ownRecipe')}
            </Button>
            {(() => {
              // Another size with its own recipe: fill this one from it, scaled (Half = ½ Full).
              const from = main.find(
                (o) => o.part === 'size' && o.code !== s.code && inSection(o).length > 0,
              );
              const fromSize = recipe.dish.sizes.find((z) => z.code === from?.code);
              const thisSize = recipe.dish.sizes.find((z) => z.code === s.code);
              if (!from || !fromSize || !thisSize) return null;
              const factor = sizeFactor(thisSize, fromSize);
              return (
                <Button
                  variant="ghost"
                  iconStart="copy"
                  onClick={() =>
                    inSection(from).forEach((b) => {
                      const q = parseQuantity(b.quantity);
                      add(s, {
                        ingredientId: b.ingredientId,
                        quantity:
                          q === null
                            ? b.quantity
                            : quantityText(Math.round(q * factor * 1000) / 1000),
                        unit: b.unit,
                      });
                    })
                  }
                >
                  {t('adminInventory.recipes.scaleFrom', { name: fromSize.name, factor })}
                </Button>
              );
            })()}
          </>
        ) : (
          own.map(renderLine)
        )}
        <div className={styles.actions}>
          <Button variant="ghost" iconStart="plus" onClick={() => add(s)}>
            {t('adminInventory.recipes.addLine')}
          </Button>
          <NewIngredientButton onAdded={(i) => add(s, { ingredientId: i.id })} />
        </div>
      </section>
    );
  };

  const main = sections.filter((s) => s.part === 'dish' || s.part === 'size');
  const rest = sections.filter((s) => s.part !== 'dish' && s.part !== 'size');

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminInventory.recipes.title', { name: recipe.dish.name })}
      description={t('adminInventory.recipes.body')}
      footer={
        <Button block iconStart="check" loading={save.isPending} onClick={submit}>
          {t('adminInventory.recipes.save')}
        </Button>
      }
    >
      <div className={styles.form}>
        {dropped > 0 && (
          <p className={styles.error}>{t.plural('adminInventory.recipes.dropped', dropped)}</p>
        )}
        {showCosts && (
          <p className={styles.muted}>
            {t('adminInventory.recipes.targetLine', { pct: recipe.foodCostTarget })}
          </p>
        )}
        <RecipeQuickStart
          recipe={recipe}
          lines={lines}
          onLines={setLines}
          ingredients={ingredients}
        />
        {main.map(renderSection)}
        {rest.length > 0 &&
          (extras ? (
            <Fragment>{rest.map(renderSection)}</Fragment>
          ) : (
            <button type="button" className={styles.linkButton} onClick={() => setExtras(true)}>
              {t('adminInventory.recipes.showExtras', { count: rest.length })}
            </button>
          ))}
      </div>
    </Dialog>
  );
}

/** A dish's recipe, read first (GET …/inventory/recipes/:dishSlug). */
export function RecipeDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const query = useRecipe(branch.id, slug);
  if (!query.data) {
    return (
      <Dialog open onClose={onClose} presentation="adaptive" title={t('adminInventory.loading')}>
        <p className={styles.muted} aria-busy={!query.isError}>
          {query.isError ? t('adminInventory.failed') : t('adminInventory.loading')}
        </p>
      </Dialog>
    );
  }
  return <RecipeEditor key={slug} recipe={query.data} onClose={onClose} />;
}
