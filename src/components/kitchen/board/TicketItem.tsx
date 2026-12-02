import { useContent } from '@/api/hooks';
import { Icon, VegMark } from '@/components/ui';
import { cx } from '@/lib/cx';
import { kitchenItem, stockIssue } from '@/lib/kitchenItems';
import type { Dish } from '@/types/menu';
import type { OrderItem } from '@/types/order';
import styles from './TicketCard.module.css';

export interface TicketItemProps {
  item: OrderItem;
  /** The dish on the menu now (its choices' names, whether it's in stock); undefined if it's gone. */
  dish: Dish | undefined;
  plated: boolean;
  /** Ticks it off or on; none on a ticket that's been cancelled. */
  onTogglePlated?: () => void;
  /** Offered on tickets still to cook: the kitchen can't make (some of) it. */
  onCantMake?: () => void;
}

/**
 * One item on a ticket, the way a cook reads it: the quantity, the dish and its size, each
 * choice by its slot (a thali's curry, bread, rice…), add-ons, what to leave out (highlighted),
 * the guest's note, and a warning when the dish has gone off the menu since. Under it, side by
 * side: Mark done when it's plated (then a "✓ Done" tag with Undo; the dish itself marks it
 * done too, never undoes it) and Out of stock,
 * which takes it off the guest's bill (and, if chosen, the dish off the menu). What
 * the kitchen couldn't make shows struck through.
 */
export function TicketItem({ item, dish, plated, onTogglePlated, onCantMake }: TicketItemProps) {
  const t = useContent('kitchen');
  const view = kitchenItem(item, dish);
  const issue = stockIssue(item, dish);
  // None of it to make: struck through, nothing to tap.
  const gone = item.quantity === 0;
  const canTick = Boolean(onTogglePlated) && !gone;
  const canSayOut = Boolean(onCantMake) && !gone && !plated;

  return (
    <li className={cx(styles.itemRow, plated && styles.plated, gone && styles.gone)}>
      {/*
       * The dish itself marks it done too (a big target for a busy hand); it never undoes it, so
       * a stray tap can't take a done dish back: that's Undo.
       */}
      <div
        className={cx(styles.item, canTick && !plated && styles.tappable)}
        onClick={canTick && !plated ? onTogglePlated : undefined}
      >
        <span className={styles.qty}>{gone ? item.unavailable : item.quantity}</span>
        <span className={styles.itemBody}>
          <span className={styles.itemName}>
            <VegMark veg={item.veg} decorative />
            {item.name}
            {view.size && <span className={styles.variant}>{view.size}</span>}
          </span>
          {view.choices.length > 0 && (
            <span className={styles.choices}>
              {view.choices.map((c) => (
                <span key={`${c.group ?? ''}${c.choice}`} className={styles.choice}>
                  {c.group && <span className={styles.choiceGroup}>{c.group}</span>}
                  <span>{c.choice}</span>
                </span>
              ))}
            </span>
          )}
          {view.addOns.map((name) => (
            <span key={name} className={styles.detail}>
              {t('ticket.addOn', { item: name })}
            </span>
          ))}
          {view.removals.length > 0 && (
            <span className={styles.removals}>
              {view.removals.map((name) => (
                <span key={name} className={styles.removal}>
                  {t('ticket.without', { item: name.toLowerCase() })}
                </span>
              ))}
            </span>
          )}
          {view.fallback.map((line) => (
            <span key={line} className={styles.detail}>
              {line}
            </span>
          ))}
          {item.note && (
            <span className={styles.itemNote}>
              <span className="visually-hidden">{t('ticket.itemNote')}</span>
              {item.note}
            </span>
          )}
          {item.unavailable ? (
            <span className={styles.stockIssue}>
              <Icon name="xc" size="xs" />
              {t.plural('ticket.stock.unavailable', item.unavailable)}
            </span>
          ) : null}
          {issue && !gone && (
            <span className={styles.stockIssue}>
              <Icon name="alert" size="xs" />
              {t(`ticket.stock.issue.${issue}`)}
            </span>
          )}
        </span>
      </div>
      {/*
       * What can be done with the dish, side by side: Mark done and Out of stock. Once done, a
       * green "✓ Done" tag (not a button) and a small Undo for a wrong tap. None where there's
       * nothing to do.
       */}
      {(canTick || (plated && !gone) || canSayOut) && (
        <div className={styles.itemActions}>
          {plated && !gone ? (
            <>
              <span className={styles.doneTag}>
                <Icon name="check" size="xs" />
                {t('ticket.doneLabel')}
              </span>
              {canTick && (
                <button
                  type="button"
                  className={styles.actionPill}
                  aria-label={t('ticket.undoDoneLabel', { item: item.name })}
                  onClick={onTogglePlated}
                >
                  {t('ticket.undoDone')}
                </button>
              )}
            </>
          ) : (
            canTick && (
              <button
                type="button"
                className={styles.actionPill}
                aria-label={t('ticket.plate', { item: item.name })}
                onClick={onTogglePlated}
              >
                {t('ticket.markDone')}
              </button>
            )
          )}
          {canSayOut && (
            <button
              type="button"
              className={cx(styles.actionPill, styles.outOfStock)}
              onClick={onCantMake}
              aria-label={t('ticket.stock.markLabel', { dish: item.name })}
            >
              {t('ticket.stock.mark')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
