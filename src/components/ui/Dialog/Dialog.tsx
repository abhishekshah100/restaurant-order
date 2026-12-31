'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useContent } from '@/api/hooks';
import { DESKTOP_QUERY } from '@/hooks/useMediaQuery';
import { cx } from '@/lib/cx';
import { Icon } from '../Icon/Icon';
import { IconButton } from '../IconButton/IconButton';
import { useOverlay } from './useOverlay';
import styles from './Dialog.module.css';

export type DialogPresentation = 'sheet' | 'modal' | 'adaptive' | 'panel';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Accessible title, shown in the header unless `hideTitle` or `labelledBy`. */
  title: ReactNode;
  /** Id of a heading inside `header` that names the dialog; replaces the built-in header. */
  labelledBy?: string;
  /** Custom header that stays fixed above the scrolling content (use with `labelledBy`). */
  header?: ReactNode;
  hideTitle?: boolean;
  description?: ReactNode;
  /** sheet (mobile), modal (desktop), adaptive (sheet → modal at 1024px), panel (slide-over). */
  presentation?: DialogPresentation;
  /** Fixed footer, e.g. the "Add to cart" row. */
  footer?: ReactNode;
  /**
   * Which page of a multi-step dialog is showing. A new page starts from the top; going back
   * to one shown before (and left for this one) opens it where it was scrolled to.
   */
  page?: string;
  children: ReactNode;
  className?: string;
  /**
   * Whether a tap outside or a swipe down closes it. Left out: not while it holds a field to type
   * in (a form: a stray tap would lose the typing), else yes. The close button and Esc always do.
   */
  closeOnOutside?: boolean;
}

/** Drag distance (px) or flick speed (px/ms) that closes a sheet. */
const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 0.6;
/** Fields typed in, which make a dialog a form (search boxes, ticks and choices don't). */
const TYPING_FIELDS =
  'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=search])' +
  ':not([type=range]):not([type=file]):not([type=button]):not([type=submit]), textarea, ' +
  '[contenteditable="true"]';

/** Lets the swipe-away transition finish before closing. */
const SWIPE_CLOSE_MS = 180;

/**
 * Accessible dialog: portal, focus trap, Esc and scrim to close (not the scrim while it holds a
 * form's fields), body scroll lock, focus restored to the trigger on close.
 *
 * The header and footer stay put while only the middle scrolls. Scroll hints
 * (a hairline under the header, a fade and lifted footer when there's more
 * below) show where content continues. As a bottom sheet it can be swiped down
 * to close from the grab handle or header.
 */
export function Dialog({
  open,
  onClose,
  title,
  labelledBy,
  header,
  hideTitle,
  description,
  presentation = 'adaptive',
  footer,
  page,
  children,
  className,
  closeOnOutside,
}: DialogProps) {
  const t = useContent('common');
  const ref = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipeTimer = useRef<number | undefined>(undefined);
  const titleId = useId();
  const descId = useId();
  const { visible, close } = useOverlay(ref, open, onClose);
  const drag = useRef<{
    id: number;
    startY: number;
    t: number;
    dy: number;
    active: boolean;
  } | null>(null);

  useEffect(() => () => window.clearTimeout(swipeTimer.current), []);

  /* ---------- Scroll hints ---------- */
  const updateScrollHints = useCallback(() => {
    const body = bodyRef.current;
    const el = ref.current;
    if (!body || !el) return;
    el.dataset.scrolled = String(body.scrollTop > 2);
    el.dataset.more = String(body.scrollTop + body.clientHeight < body.scrollHeight - 2);
  }, []);

  /** "More below": on down most of a screen, for staff who don't think to scroll. */
  const scrollDown = () => {
    const body = bodyRef.current;
    body?.scrollBy({ top: body.clientHeight * 0.7, behavior: 'smooth' });
  };

  useLayoutEffect(() => {
    if (!visible) return;
    const body = bodyRef.current;
    if (!body) return;
    updateScrollHints();
    const observer = new ResizeObserver(updateScrollHints);
    observer.observe(body);
    if (body.firstElementChild) observer.observe(body.firstElementChild);
    return () => observer.disconnect();
  }, [visible, updateScrollHints]);

  /* ---------- Pages ---------- */
  // Where the body was scrolled to before this render (read before a new page clamps it).
  const lastTop = useRef(0);
  const shownPage = useRef(page);
  // The pages left for the one showing, oldest first, with where each was scrolled to.
  const behind = useRef<{ page?: string; top: number }[]>([]);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || page === shownPage.current) return;
    const back = behind.current.findIndex((p) => p.page === page);
    if (back >= 0) {
      body.scrollTop = behind.current[back]!.top;
      behind.current = behind.current.slice(0, back);
    } else {
      behind.current.push({ page: shownPage.current, top: lastTop.current });
      body.scrollTop = 0;
    }
    shownPage.current = page;
    lastTop.current = body.scrollTop;
    updateScrollHints();
  }, [page, updateScrollHints]);

  const onBodyScroll = () => {
    if (bodyRef.current) lastTop.current = bodyRef.current.scrollTop;
    updateScrollHints();
  };

  /** A tap outside or a swipe down leaves it open (a form, unless told otherwise). */
  const keepsOpen = () =>
    closeOnOutside === undefined
      ? ref.current?.querySelector(TYPING_FIELDS) != null
      : !closeOnOutside;

  /* ---------- Swipe down to close (bottom sheets only) ---------- */
  const isSheetNow = () =>
    presentation === 'sheet' ||
    (presentation === 'adaptive' && !window.matchMedia(DESKTOP_QUERY).matches);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || keepsOpen() || !isSheetNow()) return;
    if ((event.target as HTMLElement).closest('button, a, input, textarea, select')) return;
    drag.current = {
      id: event.pointerId,
      startY: event.clientY,
      t: performance.now(),
      dy: 0,
      active: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el || event.pointerId !== d.id) return;
    const dy = event.clientY - d.startY;
    if (!d.active) {
      if (dy < 6) return;
      d.active = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      el.style.transition = 'none';
      el.style.animation = 'none';
    }
    d.dy = Math.max(0, dy);
    el.style.transform = `translateY(${d.dy}px)`;
    if (scrimRef.current) {
      scrimRef.current.style.opacity = String(Math.max(0.2, 1 - d.dy / (el.offsetHeight || 1)));
    }
  };

  const endDrag = () => {
    const d = drag.current;
    const el = ref.current;
    drag.current = null;
    if (!d?.active || !el) return;
    const velocity = d.dy / Math.max(1, performance.now() - d.t);
    el.style.transition = 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)';
    if (d.dy > CLOSE_DISTANCE || velocity > CLOSE_VELOCITY) {
      el.style.transform = 'translateY(100%)';
      window.clearTimeout(swipeTimer.current);
      swipeTimer.current = window.setTimeout(close, SWIPE_CLOSE_MS);
    } else {
      el.style.transform = '';
      if (scrimRef.current) scrimRef.current.style.opacity = '';
    }
  };

  if (!visible) return null;

  return createPortal(
    <>
      <div
        ref={scrimRef}
        className={styles.scrim}
        onClick={() => {
          if (!keepsOpen()) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={ref}
        className={cx(styles.dialog, styles[presentation], className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy ?? titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
      >
        <div
          className={styles.dragZone}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className={styles.grabber} aria-hidden="true" />
          {labelledBy ? (
            header && <div className={styles.headCustom}>{header}</div>
          ) : (
            <div className={styles.head}>
              <h2 id={titleId} className={hideTitle ? 'visually-hidden' : styles.title}>
                {title}
              </h2>
              <IconButton icon="x" label={t('dialog.close')} variant="soft" onClick={onClose} />
            </div>
          )}
        </div>
        <div className={styles.bodyWrap}>
          <div ref={bodyRef} className={styles.body} onScroll={onBodyScroll}>
            <div className={styles.content}>
              {description && (
                <div id={descId} className="t-body c2">
                  {description}
                </div>
              )}
              {children}
            </div>
          </div>
          <span className={styles.fade} aria-hidden="true" />
          {/* Until the first scroll: a plain sign that the dialog goes on below. */}
          <button
            type="button"
            className={styles.moreBelow}
            tabIndex={-1}
            aria-hidden="true"
            onClick={scrollDown}
          >
            {t('dialog.moreBelow')}
            <Icon name="chevd" size="xs" />
          </button>
        </div>
        {footer && <div className={styles.foot}>{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

export function Sheet(props: Omit<DialogProps, 'presentation'>) {
  return <Dialog {...props} presentation="sheet" />;
}
