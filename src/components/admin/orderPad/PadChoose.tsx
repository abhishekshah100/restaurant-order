'use client';

import { useContent } from '@/api/hooks';
import { Chip, Input, OptionGroup, QuantityStepper, VegMark } from '@/components/ui';
import { isMixedVeg, lineVeg } from '@/lib/vegMarks';
import { addOnsFor, choicesFor, groupsFor, normaliseConfig } from '@/lib/options';
import type { LineConfig } from '@/types/cart';
import type { Dish } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './OrderPad.module.css';

/** The list with `item` on, or off when it's there. */
const toggle = (list: readonly string[], item: string) =>
  list.includes(item) ? list.filter((i) => i !== item) : [...list, item];

/**
 * A dish's choices before it's added: its size and each choice group (the usual ones picked
 * already), add-ons (charged, as on the guest's menu), what to leave out, the dish's quick notes,
 * how many, and a note for the kitchen.
 */
export function PadChoose({
  dish,
  config,
  quantity,
  onChange,
}: {
  dish: Dish;
  config: LineConfig;
  quantity: number;
  onChange: (config: LineConfig, quantity: number) => void;
}) {
  const t = useContent('common');
  const menuText = useContent('menu');
  const { money } = useAdminWorkspace();
  const set = (next: LineConfig) => onChange(normaliseConfig(dish, next), quantity);
  const addOns = addOnsFor(dish, config.variantId);

  return (
    <div className={styles.choose}>
      <p className={styles.chooseDescription}>{dish.description}</p>

      {dish.variants && dish.variants.length > 0 && (
        <OptionGroup
          type="radio"
          id="pad-size"
          title={dish.variantLabel ?? t('adminOrderPad.choose.size')}
          value={config.variantId}
          onChange={(variantId) => set({ ...config, variantId })}
          choices={dish.variants.map((v) => ({
            id: v.id,
            // A mixed dish (Veg / Chicken): each choice with its own mark.
            label: isMixedVeg(dish) ? (
              <span className={styles.vegLabel}>
                <VegMark veg={lineVeg(dish, v.id)} />
                {v.name}
              </span>
            ) : (
              v.name
            ),
            price: money.format(v.price),
            disabled: v.available === false,
          }))}
        />
      )}

      {groupsFor(dish, config.variantId).map((group) => (
        <OptionGroup
          key={group.id}
          type="radio"
          id={`pad-${group.id}`}
          title={group.name}
          value={config.options[group.id]}
          onChange={(choice) =>
            set({ ...config, options: { ...config.options, [group.id]: choice } })
          }
          choices={choicesFor(group, config.variantId).map((c) => ({
            id: c.name,
            label: c.name,
            price: c.price
              ? t('adminOrderPad.choose.extra', { amount: money.format(c.price) })
              : undefined,
          }))}
        />
      ))}

      {addOns.length > 0 && (
        <OptionGroup
          type="checkbox"
          id="pad-addons"
          title={menuText('options.addOns')}
          hint={
            dish.maxAddOns !== undefined
              ? menuText('options.optionalUpTo', { max: dish.maxAddOns })
              : menuText('options.optional')
          }
          max={dish.maxAddOns}
          value={config.addOnIds}
          onChange={(addOnIds) => set({ ...config, addOnIds })}
          choices={addOns.map((a) => ({
            id: a.id,
            label: a.name,
            price: money.addOnPrice(a.price, t('price.free')),
          }))}
        />
      )}

      {dish.removables && dish.removables.length > 0 && (
        <ChipGroup id="pad-leave-out" title={menuText('options.leaveOut')}>
          {dish.removables.map((r) => (
            <Chip
              key={r.id}
              iconStart={config.removals.includes(r.id) ? 'check' : undefined}
              pressed={config.removals.includes(r.id)}
              onClick={() => set({ ...config, removals: toggle(config.removals, r.id) })}
            >
              {menuText('options.without', { item: r.name.toLowerCase() })}
            </Chip>
          ))}
        </ChipGroup>
      )}

      {dish.quickInstructions && dish.quickInstructions.length > 0 && (
        <ChipGroup id="pad-quick-notes" title={menuText('options.quickInstructions')}>
          {dish.quickInstructions.map((text) => (
            <Chip
              key={text}
              pressed={config.instructions.includes(text)}
              onClick={() => set({ ...config, instructions: toggle(config.instructions, text) })}
            >
              {text}
            </Chip>
          ))}
        </ChipGroup>
      )}

      <div className={styles.quantityRow}>
        <span className={styles.quantityLabel}>{t('adminOrderPad.choose.quantity')}</span>
        <QuantityStepper
          value={quantity}
          min={1}
          itemName={dish.name}
          onChange={(next) => onChange(config, next)}
        />
      </div>

      <Input
        id="pad-dish-note"
        label={t('adminOrderPad.choose.note')}
        optional
        placeholder={t('adminOrderPad.choose.notePlaceholder')}
        value={config.note}
        onChange={(event) => onChange({ ...config, note: event.target.value }, quantity)}
      />
    </div>
  );
}

/** A titled row of chips (leave-outs, quick notes), optional. */
function ChipGroup({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  const menuText = useContent('menu');
  return (
    <div className={styles.chipGroup}>
      <div className={styles.chipHead}>
        <h3 id={`${id}-title`} className="t-h3">
          {title}
        </h3>
        <span className={styles.chipHint}>{menuText('options.optional')}</span>
      </div>
      <div className={styles.chipList} role="group" aria-labelledby={`${id}-title`}>
        {children}
      </div>
    </div>
  );
}
