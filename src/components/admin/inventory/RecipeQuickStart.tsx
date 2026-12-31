import { useQueryClient } from '@tanstack/react-query';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useContent, useRecipes } from '@/api/hooks';
import { recipeQuery } from '@/api/queries';
import { useTwoTaps } from '@/components/admin/useTwoTaps';
import { Button, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminToken } from '@/hooks/useAdminSession';
import { applyTemplate, findTemplate, sizeFactor } from '@/lib/recipeTemplates';
import type { Ingredient, RecipeResponse } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { asDrafts, type Draft } from './recipeDraft';
import { RECIPE_TEMPLATES } from './recipeTemplateList';
import quick from './RecipeQuick.module.css';

/** Quick start: a dish's recipe filled in from a template, or copied from another dish. */
export function RecipeQuickStart({
  recipe,
  lines,
  onLines: setLines,
  ingredients,
}: {
  recipe: RecipeResponse;
  lines: readonly Draft[];
  onLines: Dispatch<SetStateAction<Draft[]>>;
  ingredients: readonly Ingredient[];
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const token = useAdminToken();
  const client = useQueryClient();
  const others = (useRecipes(branch.id).data?.dishes ?? []).filter(
    (d) => d.lines > 0 && d.slug !== recipe.dish.slug,
  );
  const template = findTemplate(recipe.dish.name, RECIPE_TEMPLATES);
  // A template over what's already written asks twice (it replaces every plate's lines).
  const twoTaps = useTwoTaps();
  const written = lines.some((l) => (l.part === 'dish' || l.part === 'size') && l.ingredientId);
  // What a quick start did: filled in, and what it couldn't (ingredients not added yet).
  const [notice, setNotice] = useState<{ missing: string[] } | null>(null);
  const [copying, setCopying] = useState(false);
  /** The biggest size: templates are for a full plate. */
  const fullSize = [...recipe.dish.sizes].sort(
    (a, b) =>
      (sizeFactor(b, { name: 'Full', price: 0 }) || b.price) -
      (sizeFactor(a, { name: 'Full', price: 0 }) || a.price),
  )[0];
  /** Replaces what every plate and each size use (add-ons and options stay). */
  const replaceMain = (next: Draft[]) =>
    setLines((all) => [...all.filter((l) => l.part !== 'dish' && l.part !== 'size'), ...next]);

  const fillTemplate = () => {
    if (!template) return;
    if (recipe.dish.sizes.length > 0 && fullSize) {
      const missing = new Set<string>();
      const next = recipe.dish.sizes.flatMap((size) => {
        const result = applyTemplate(template, ingredients, sizeFactor(size, fullSize));
        result.missing.forEach((m) => missing.add(m));
        return asDrafts({ part: 'size', code: size.code }, result.lines);
      });
      replaceMain(next);
      setNotice({ missing: [...missing] });
    } else {
      const result = applyTemplate(template, ingredients);
      replaceMain(asDrafts({ part: 'dish', code: '' }, result.lines));
      setNotice({ missing: result.missing });
    }
  };

  const copyFrom = async (slug: string) => {
    if (!slug) return;
    setCopying(true);
    try {
      const source = await client.fetchQuery(recipeQuery(token, branch.id, slug));
      const known = source.lines.filter((l) => !l.unknown);
      const dishLines = known.filter((l) => l.part === 'dish');
      // No recipe for every plate: the biggest size's.
      const biggest = [...source.dish.sizes].sort((a, b) => b.price - a.price)[0];
      const from =
        dishLines.length > 0
          ? dishLines
          : known.filter((l) => l.part === 'size' && l.code === biggest?.code);
      replaceMain(asDrafts({ part: 'dish', code: '' }, from));
      setNotice({ missing: [] });
    } catch (error) {
      showToast(failedMessage(t, error, t('adminInventory.errors.failed')), { tone: 'error' });
    } finally {
      setCopying(false);
    }
  };

  if (!template && others.length === 0) return null;
  return (
    <section className={quick.start} aria-labelledby="recipe-quick">
      <h3 id="recipe-quick" className={quick.startTitle}>
        {t('adminInventory.recipes.quickStart')}
      </h3>
      <div className={quick.startActions}>
        {template && (
          <Button
            iconStart="sparkle"
            onClick={() => (written ? twoTaps.tap(fillTemplate) : fillTemplate())}
          >
            {twoTaps.isArmed()
              ? t('adminInventory.recipes.replaceConfirm')
              : t('adminInventory.recipes.useTemplate', { name: template.dishes[0] ?? '' })}
          </Button>
        )}
        {others.length > 0 && (
          <Select
            id="recipe-copy"
            searchable
            label={t('adminInventory.recipes.copyFrom')}
            value=""
            disabled={copying}
            onChange={(event) => void copyFrom(event.target.value)}
          >
            <option value="" disabled>
              {t('adminInventory.recipes.copyPick')}
            </option>
            {others.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {notice && (
        <p className={quick.notice} role="status">
          {t('adminInventory.recipes.filled')}
          {notice.missing.length > 0 &&
            ` ${t('adminInventory.recipes.missing', { names: notice.missing.join(', ') })}`}
        </p>
      )}
    </section>
  );
}
