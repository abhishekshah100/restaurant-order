'use client';

import Link from 'next/link';
import { useCallback, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { cx } from '@/lib/cx';
import styles from './Tabs.module.css';

export interface TabItem {
  id: string;
  label: string;
  /** When set, the tab is a link (navigation tabs). */
  href?: string;
  /** Something waiting there (a small badge beside the label; none at 0). */
  count?: number;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  /** Called for button tabs; link tabs navigate. */
  onChange?: (id: string) => void;
  /** Accessible name for the tab strip. */
  label: string;
  flush?: boolean;
  className?: string;
}

/** Inset of the indicator bar from each side of the tab label. */
const INDICATOR_INSET = 2;

/**
 * Underlined tab strip. With `href` items it renders a <nav> of links
 * (aria-current marks the active one); otherwise a group of toggle buttons
 * with a roving tabindex: Tab enters on the active button, arrows / Home / End move.
 *
 * The strip scrolls sideways: soft fades on the edges show there's more, the
 * active tab is scrolled into view, and a rounded indicator slides under it.
 */
export function Tabs({ items, value, onChange, label, flush, className }: TabsProps) {
  const scrollRef = useRef<HTMLElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const isNav = items.every((item) => item.href !== undefined);

  /** Edge fades: only where there is more to scroll to. */
  const updateFades = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    el.dataset.moreLeft = String(el.scrollLeft > 2);
    el.dataset.moreRight = String(el.scrollLeft < max - 2);
  }, []);

  /** Moves the indicator under the active tab and keeps that tab in view. */
  const place = useCallback((behavior: ScrollBehavior) => {
    const el = scrollRef.current;
    const bar = indicatorRef.current;
    const active = el?.querySelector<HTMLElement>('[data-active="true"]');
    if (!el || !bar || !active) return;
    // Every size first, then every write: a read after a write lays the whole page out again.
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    const viewLeft = el.scrollLeft;
    const viewWidth = el.clientWidth;
    const max = el.scrollWidth - viewWidth;

    bar.style.width = `${Math.max(0, width - INDICATOR_INSET * 2)}px`;
    bar.style.transform = `translateX(${left + INDICATOR_INSET}px)`;
    el.dataset.ready = 'true';
    let scrollLeft = viewLeft;
    if (left < viewLeft + 24 || left + width > viewLeft + viewWidth - 40) {
      scrollLeft = Math.min(max, Math.max(0, left - (viewWidth - width) / 2));
      el.scrollTo({ left: scrollLeft, behavior });
    }
    el.dataset.moreLeft = String(scrollLeft > 2);
    el.dataset.moreRight = String(scrollLeft < max - 2);
  }, []);

  // What the indicator depends on: a parent's new but equal `items` array doesn't move it.
  const itemsKey = items.map((item) => `${item.id}:${item.label}:${item.count ?? ''}`).join('|');
  useLayoutEffect(() => {
    if (placed.current) {
      place('smooth');
      return;
    }
    // First placement in the next frame, with the browser's own layout, not inside hydration
    // (it forced a layout of the whole page there). Until then `.on::after` underlines the tab.
    const frame = requestAnimationFrame(() => {
      placed.current = true;
      place('auto');
    });
    return () => cancelAnimationFrame(frame);
  }, [value, itemsKey, place]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const reflow = () => place('auto');
    const observer = new ResizeObserver(reflow);
    observer.observe(el);
    // Web fonts change label widths once they load. Asked in a frame: reading `fonts.ready`
    // lays the page out, and right after hydration that is the whole menu.
    let frame = requestAnimationFrame(() => {
      document.fonts?.ready
        .then(() => {
          frame = requestAnimationFrame(reflow);
        })
        .catch(() => {});
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [place]);

  const indicator = <span ref={indicatorRef} className={styles.indicator} aria-hidden="true" />;
  const scrollerClass = cx(styles.tabs, flush && styles.flush);

  // Roving tabindex: only the active button (or the first, if none is) is in the tab order.
  const tabStop = items.some((item) => item.id === value) ? value : items[0]?.id;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(scrollRef.current?.querySelectorAll('button') ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = buttons.length - 1;
    else return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  return (
    <div className={cx(styles.wrap, className)}>
      {isNav ? (
        <nav
          ref={(el) => {
            scrollRef.current = el;
          }}
          className={scrollerClass}
          aria-label={label}
          onScroll={updateFades}
        >
          {items.map((item) => {
            const on = item.id === value;
            return (
              <Link
                key={item.id}
                href={item.href as string}
                className={cx(styles.tab, on && styles.on)}
                aria-current={on ? 'true' : undefined}
                data-active={on || undefined}
              >
                {item.label}
                {item.count ? <span className={styles.count}>{item.count}</span> : null}
              </Link>
            );
          })}
          {indicator}
        </nav>
      ) : (
        <div
          ref={(el) => {
            scrollRef.current = el;
          }}
          className={scrollerClass}
          role="group"
          aria-label={label}
          onKeyDown={onKeyDown}
          onScroll={updateFades}
        >
          {items.map((item) => {
            const on = item.id === value;
            return (
              <button
                key={item.id}
                type="button"
                className={cx(styles.tab, on && styles.on)}
                aria-pressed={on}
                tabIndex={item.id === tabStop ? 0 : -1}
                data-active={on || undefined}
                onClick={() => onChange?.(item.id)}
              >
                {item.label}
                {item.count ? <span className={styles.count}>{item.count}</span> : null}
              </button>
            );
          })}
          {indicator}
        </div>
      )}
    </div>
  );
}
