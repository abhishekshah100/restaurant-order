'use client';

import { useState } from 'react';
import { ApiError, isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useCreateIngredient, useUpdateIngredient } from '@/api/mutations';
import { Button, Dialog, Input, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { hasFeature } from '@/lib/adminPlan';
import { parseCost, parseQuantity, quantityText, UNIT_CODES } from '@/lib/inventory';
import type { Ingredient, IngredientCategory, InventoryUnit } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { IngredientActions } from './IngredientActions';
import { IngredientExpiry } from './IngredientExpiry';
import { IngredientPacks, type PackDraft } from './IngredientPacks';
import { IngredientPrep, type InputDraft } from './IngredientPrep';
import { draftKey } from './draftKey';
import { useInventoryText } from './useInventoryText';
import styles from './Inventory.module.css';
import stock from './Stock.module.css';

/**
 * A new ingredient, or one to change, for every branch of the restaurant: its name, the unit it's
 * kept in and its category; a new one also how much there is now and its price (both optional),
 * saved as its opening stock in the same step, its warn levels then setting themselves. Code,
 * packs, a warn level by hand, expiry and made here are folded under More options. An existing
 * one can be tracked here, or archived.
 */
export function IngredientDialog({
  ingredient,
  categories,
  ingredients,
  onCreated,
  onClose,
}: {
  /** None: a new ingredient. */
  ingredient?: Ingredient;
  categories: readonly IngredientCategory[];
  /** The restaurant's ingredients (a batch recipe uses bought ones). */
  ingredients: readonly Ingredient[];
  /** A new one was added (a form that opened this picks it). */
  onCreated?: (ingredient: Ingredient) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const advanced = hasFeature(branch, 'inventoryAdvanced');
  const text = useInventoryText();
  const { showToast } = useToast();
  const create = useCreateIngredient();
  const update = useUpdateIngredient();
  const [name, setName] = useState(ingredient?.name ?? '');
  const [unit, setUnit] = useState<InventoryUnit>(ingredient?.unit ?? 'kg');
  const [categoryId, setCategoryId] = useState(ingredient?.categoryId ?? '');
  const [sku, setSku] = useState(ingredient?.sku ?? '');
  const [reorder, setReorder] = useState('');
  // A new one: what there is now and its price, its opening stock.
  const [now, setNow] = useState('');
  const [price, setPrice] = useState('');
  const [packs, setPacks] = useState<PackDraft[]>(
    () =>
      ingredient?.packs.map((p) => ({
        key: draftKey(),
        name: p.name,
        quantity: quantityText(p.quantity),
      })) ?? [],
  );
  const [tried, setTried] = useState(false);
  const [taken, setTaken] = useState(false);
  // Made here in batches: how much a batch makes, and what it uses.
  const [prepOn, setPrepOn] = useState(Boolean(ingredient?.prep));
  const [expiryOn, setExpiryOn] = useState(Boolean(ingredient?.expiry));
  const [shelfLife, setShelfLife] = useState(String(ingredient?.expiry?.shelfLifeDays ?? ''));
  const [warnDays, setWarnDays] = useState(String(ingredient?.expiry?.warnDays ?? 2));
  const [batch, setBatch] = useState(quantityText(ingredient?.prep?.batchQuantity ?? 0));
  const [inputs, setInputs] = useState<InputDraft[]>(
    () =>
      ingredient?.prep?.lines.map((l) => ({
        key: draftKey(),
        ingredientId: l.ingredientId,
        quantity: quantityText(l.quantity),
        unit: l.unit,
      })) ?? [],
  );
  const raw = ingredients.filter((i) => !i.prep && i.id !== ingredient?.id);
  const batchValue = parseQuantity(batch);
  const inputRows = inputs.map((l) => ({ ...l, value: parseQuantity(l.quantity) }));
  const prepOk =
    !prepOn ||
    (batchValue !== null &&
      batchValue > 0 &&
      inputRows.length > 0 &&
      inputRows.every((l) => l.ingredientId && l.value !== null && l.value > 0) &&
      new Set(inputRows.map((l) => l.ingredientId)).size === inputRows.length);

  const packRows = packs.map((p) => ({ name: p.name.trim(), quantity: parseQuantity(p.quantity) }));
  const packsOk = packRows.every((p) => p.name && p.quantity !== null && p.quantity > 0);
  const reorderValue = reorder.trim() ? parseQuantity(reorder) : 0;
  const nowValue = now.trim() ? parseQuantity(now) : 0;
  const priceValue = price.trim() ? parseCost(price) : 0;
  const days = (text: string, min: number, max: number) => {
    const n = Number(text.trim());
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const shelfValue = shelfLife.trim() ? days(shelfLife, 1, 3650) : undefined;
  const warnValue = days(warnDays, 0, 60);
  const expiryOk = !expiryOn || (shelfValue !== null && warnValue !== null);
  const ready =
    name.trim().length > 0 &&
    packsOk &&
    reorderValue !== null &&
    nowValue !== null &&
    priceValue !== null &&
    prepOk &&
    expiryOk;
  const prep = prepOn
    ? {
        batchQuantity: batchValue ?? 0,
        lines: inputRows.map((l) => ({
          ingredientId: l.ingredientId,
          quantity: l.value ?? 0,
          ...(l.unit ? { unit: l.unit } : {}),
        })),
      }
    : null;

  const failed = (error: unknown) => {
    if (isApiError(error, 'name_taken')) {
      setTaken(true);
      return;
    }
    showToast(
      isApiError(error, 'expiry_required')
        ? t('adminInventory.errors.expiryRequired', { names: name.trim() })
        : isApiError(error, 'ingredient_in_use')
          ? error instanceof ApiError && error.body?.branches
            ? t('adminInventory.errors.held', { branches: error.body.branches.join(', ') })
            : t('adminInventory.errors.measure')
          : failedMessage(t, error, t('adminInventory.errors.failed')),
      { tone: 'error' },
    );
  };

  const submit = () => {
    setTried(true);
    if (!ready) return;
    const body = {
      name: name.trim(),
      unit,
      categoryId: categoryId || null,
      packs: packRows.map((p) => ({ name: p.name, quantity: p.quantity ?? 0 })),
      ...(prepOn || ingredient?.prep ? { prep } : {}),
    };
    const expiry = expiryOn
      ? { shelfLifeDays: shelfValue ?? null, warnDays: warnValue ?? 2 }
      : null;
    if (ingredient) {
      update.mutate(
        {
          branchId: branch.id,
          id: ingredient.id,
          body: {
            ...body,
            sku: sku.trim() || null,
            // Switching it off stops batches; untouched, nothing is sent.
            ...(expiry || ingredient.expiry ? { expiry } : {}),
          },
        },
        {
          onSuccess: () => {
            showToast(t('adminInventory.ingredients.saved', { name: body.name }), {
              tone: 'success',
            });
            onClose();
          },
          onError: failed,
        },
      );
    } else {
      create.mutate(
        {
          branchId: branch.id,
          body: {
            ...body,
            ...(sku.trim() ? { sku: sku.trim() } : {}),
            ...(reorderValue ? { reorderLevel: reorderValue } : {}),
            ...(nowValue ? { opening: { quantity: nowValue, cost: priceValue ?? 0 } } : {}),
            ...(expiry ? { expiry } : {}),
          },
        },
        {
          onSuccess: (created) => {
            showToast(t('adminInventory.ingredients.added', { name: body.name }), {
              tone: 'success',
            });
            onCreated?.(created);
            onClose();
          },
          onError: failed,
        },
      );
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={
        ingredient
          ? t('adminInventory.ingredients.editTitle', { name: ingredient.name })
          : t('adminInventory.ingredients.newTitle')
      }
      description={t('adminInventory.ingredients.shared')}
      footer={
        <Button
          block
          iconStart="check"
          loading={create.isPending || update.isPending}
          onClick={submit}
        >
          {ingredient ? t('adminInventory.ingredients.save') : t('adminInventory.ingredients.add')}
        </Button>
      }
    >
      <div className={styles.form}>
        <Input
          id="ingredient-name"
          label={t('adminInventory.ingredients.name')}
          placeholder={t('adminInventory.ingredients.namePlaceholder')}
          maxLength={80}
          value={name}
          error={
            taken
              ? t('adminInventory.errors.nameTaken')
              : tried && !name.trim()
                ? t('adminInventory.ingredients.nameRequired')
                : undefined
          }
          onChange={(event) => {
            setName(event.target.value);
            setTaken(false);
          }}
        />
        <div className={styles.fieldRow}>
          <Select
            id="ingredient-unit"
            label={t('adminInventory.ingredients.unit')}
            hint={t('adminInventory.ingredients.unitHint')}
            value={unit}
            onChange={(event) => setUnit(event.target.value as InventoryUnit)}
          >
            {UNIT_CODES.map((u) => (
              <option key={u} value={u}>
                {t(`adminInventory.unitNames.${u}`)}
              </option>
            ))}
          </Select>
          <Select
            id="ingredient-category"
            label={t('adminInventory.ingredients.category')}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">{t('adminInventory.stock.noCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        {!ingredient && (
          <div className={styles.fieldRow}>
            <Input
              id="ingredient-now"
              label={t('adminInventory.ingredients.now', { unit: text.unit(unit) })}
              hint={t('adminInventory.ingredients.nowHint')}
              inputMode="decimal"
              autoComplete="off"
              value={now}
              error={nowValue === null ? t('adminInventory.entry.quantityError') : undefined}
              onChange={(event) => setNow(event.target.value)}
            />
            <Input
              id="ingredient-price"
              label={t('adminInventory.ingredients.price', {
                symbol: region.currency.symbol,
                unit: text.unit(unit),
              })}
              hint={t('adminInventory.ingredients.priceHint')}
              inputMode="decimal"
              autoComplete="off"
              value={price}
              error={priceValue === null ? t('adminInventory.entry.costError') : undefined}
              onChange={(event) => setPrice(event.target.value)}
            />
          </div>
        )}

        {/* A warning by hand, code, packs, expiry dates and made here: most need none. */}
        <details
          className={stock.settings}
          open={
            Boolean(ingredient?.prep || ingredient?.expiry || ingredient?.sku) ||
            (ingredient?.packs.length ?? 0) > 0
          }
        >
          <summary>{t('adminInventory.ingredients.more')}</summary>
          <div className={stock.settingsBody}>
            <div className={styles.fieldRow}>
              {!ingredient && (
                <Input
                  id="ingredient-reorder"
                  label={t('adminInventory.item.reorderLevel', { unit: text.unit(unit) })}
                  hint={t('adminInventory.item.reorderHint')}
                  optional
                  inputMode="decimal"
                  value={reorder}
                  error={
                    reorderValue === null ? t('adminInventory.entry.quantityError') : undefined
                  }
                  onChange={(event) => setReorder(event.target.value)}
                />
              )}
              <Input
                id="ingredient-sku"
                label={t('adminInventory.ingredients.sku')}
                optional
                maxLength={40}
                value={sku}
                onChange={(event) => setSku(event.target.value)}
              />
            </div>
            <IngredientPacks
              packs={packs}
              rows={packRows}
              onPacks={setPacks}
              unit={unit}
              tried={tried}
            />

            {/* Expiry dates and made here are Inventory Advanced (kept for items that have them). */}
            {(advanced || ingredient?.expiry) && (
              <IngredientExpiry
                ingredient={ingredient}
                on={expiryOn}
                onToggle={setExpiryOn}
                shelfLife={shelfLife}
                shelfLifeWrong={tried && shelfValue === null}
                onShelfLife={setShelfLife}
                warnDays={warnDays}
                warnDaysWrong={tried && warnValue === null}
                onWarnDays={setWarnDays}
              />
            )}

            {(advanced || ingredient?.prep) && (
              <IngredientPrep
                on={prepOn}
                onToggle={setPrepOn}
                unit={unit}
                batch={batch}
                batchWrong={tried && !(batchValue && batchValue > 0)}
                onBatch={setBatch}
                inputs={inputs}
                rows={inputRows}
                onInputs={setInputs}
                raw={raw}
                ingredients={ingredients}
                tried={tried}
              />
            )}
          </div>
        </details>
        {ingredient && (
          <IngredientActions ingredient={ingredient} onFailed={failed} onClose={onClose} />
        )}
      </div>
    </Dialog>
  );
}
