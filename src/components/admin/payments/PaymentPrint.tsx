'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/endpoints';
import { useContent } from '@/api/hooks';
import { refreshAfter } from '@/api/refreshAfter';
import { useAdminToken } from '@/hooks/useAdminSession';
import type { InvoiceDetail } from '@/api/contracts';
import { type DueGroup, type LedgerLine } from '@/lib/adminPayments';
import { brandName } from '@/lib/branchParts';
import { safeFileName } from '@/lib/fileName';
import { canShareFile, downloadFile, needsTap, shareFile } from '@/lib/saveFile';
import type { Order } from '@/types/order';
import { Button, Dialog } from '@/components/ui';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { InvoiceDoc } from './InvoiceDoc';
import styles from './PaymentPrint.module.css';
import {
  BillDoc,
  PrintPlaceContext,
  ReportDoc,
  invoicesOf,
  type DayMoney,
  type PrintPlace,
} from './PaymentDocs';

/** Set on <html> while a bill or the day report prints: everything else on the page is hidden. */
const PRINTING = 'printing-payments';

type Printable =
  /** `copy`: which print of its tax invoice this is (more than 0: a copy, so marked). */
  | { kind: 'bill'; orders: Order[]; copy?: number }
  /** An invoice or credit note from its saved copy; `copy` as for a bill. */
  | { kind: 'invoice'; detail: InvoiceDetail; copy: number }
  | { kind: 'report'; money: DayMoney; lines: LedgerLine[]; due: DueGroup[]; period: string }
  /** Any other sheet drawn by its page (the cash register's close report), with its file name. */
  | { kind: 'sheet'; body: ReactNode; fileName: string };

/**
 * Printing from the Payments page: `bill(orders)` prints the bill for an order or a table (a
 * receipt once it's paid: what was paid, how and when); `report(money, lines, due, period)`
 * prints the day report for `period` (the day's money as it was taken, by method, every payment
 * and refund, what's still to collect); `other(body, fileName)` prints another page's sheet (the
 * cash register's close report and History). The page is put in the document and the browser's print dialog
 * opens in the same click; it's taken away at the next tap or key press. The page has no margin, so browsers leave out their own header and
 * footer (date, title, address); the sheet keeps its own.
 */
export function usePaymentPrint() {
  const workspace = useAdminWorkspace();
  const token = useAdminToken();
  const client = useQueryClient();
  // Each tax invoice printed is recorded (the original, then copies), after the dialog opened:
  // the print can't wait for the server (phones print only from the tap itself).
  const record = (ids: readonly string[]) => {
    if (!token || ids.length === 0) return;
    void Promise.allSettled(
      ids.map((id) => api.invoicePrinted(token, workspace.branch.id, id, 'print')),
    ).then(() => refreshAfter(client, 'invoicePrinted', workspace.branch.id));
  };
  const recordPrints = (doc: Printable) => {
    if (doc.kind === 'invoice') record([doc.detail.id]);
    if (doc.kind === 'bill') record(doc.orders.flatMap((o) => (o.invoice ? [o.invoice.id] : [])));
  };
  return usePrintDoc(workspace, recordPrints);
}

/**
 * The same bill for a guest's order (the order page's "Get invoice"), as a PDF file to keep:
 * staff and guests get one bill, drawn for the branch the order is from. A file rather than the
 * print dialog: phones (and the browsers inside chat apps) print badly or not at all, but all of
 * them download. On a phone the file goes to its share sheet (Save to Files, Print, WhatsApp),
 * so the guest never leaves the page; if making it took too long for the phone to allow that, a
 * small "Your invoice is ready" sheet asks for one more tap. On a computer it downloads.
 * `download(orders)` resolves once the file is handed over; it throws if it can't be made.
 */
export function useBillDownload(place: PrintPlace) {
  const t = useContent('common');
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [busy, setBusy] = useState(false);
  /** A file made, waiting for a tap to open the share sheet. */
  const [ready, setReady] = useState<File | null>(null);
  const holder = useRef<HTMLDivElement>(null);

  /** The file to the phone's share sheet, or downloaded; a fresh tap is asked for if needed. */
  const handOver = async (file: File) => {
    if (!canShareFile(file)) {
      downloadFile(file, file.name);
      return;
    }
    try {
      await shareFile(file);
      setReady(null);
    } catch (error) {
      if (needsTap(error)) setReady(file);
      else downloadFile(file, file.name);
    }
  };

  const download = async (next: Order[]) => {
    setBusy(true);
    try {
      flushSync(() => setOrders(next));
      const node = holder.current;
      if (!node) throw new Error('The bill could not be drawn');
      // Downloaded only when a bill is asked for (about 300 kB together).
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
        // Its fonts loaded, or the drawing falls back to another (older browsers lack this).
        document.fonts?.ready,
      ]);
      const canvas = await html2canvas(node, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      // One page as long as the bill, like a till roll: its width in CSS pixels, its height to scale.
      const width = node.offsetWidth;
      const height = (canvas.height / canvas.width) * width;
      const pdf = new jsPDF({
        unit: 'px',
        format: [width, height],
        orientation: height > width ? 'portrait' : 'landscape',
        hotfixes: ['px_scaling'],
      });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, width, height);
      const name = safeFileName(
        t('adminPayments.receipt.fileName', {
          company: brandName(place.region.name),
          orders: next.map((o) => o.id).join(', '),
        }),
      );
      const file = new File([pdf.output('blob')], `${name}.pdf`, { type: 'application/pdf' });
      // Not pdf.save(): on an iPhone it replaces the page with the PDF.
      await handOver(file);
    } finally {
      setOrders(null);
      setBusy(false);
    }
  };

  const sheet = (
    <>
      {orders &&
        createPortal(
          <PrintPlaceContext.Provider value={place}>
            <div ref={holder} className={styles.capture} aria-hidden="true">
              <BillDoc orders={orders} />
            </div>
          </PrintPlaceContext.Provider>,
          document.body,
        )}
      {ready && (
        <Dialog
          open
          onClose={() => setReady(null)}
          presentation="adaptive"
          title={t('adminPayments.receipt.ready.title')}
          description={t('adminPayments.receipt.ready.body')}
          footer={
            <Button block iconStart="receipt" onClick={() => void handOver(ready)}>
              {t('adminPayments.receipt.ready.save')}
            </Button>
          }
        >
          <p className="t-small c2">{ready.name}</p>
        </Dialog>
      )}
    </>
  );

  return { download, busy, sheet };
}

function usePrintDoc(place: PrintPlace, onPrinted?: (doc: Printable) => void) {
  const t = useContent('common');
  const [doc, setDoc] = useState<Printable | null>(null);

  // Put away once the person is back on the page: their next tap or key press. Not on
  // `afterprint`: phones print in the background and fire it at once, before the print preview
  // has read the page, which then printed the whole page or nothing.
  useEffect(() => {
    if (!doc) return;
    const done = () => {
      document.documentElement.classList.remove(PRINTING);
      setDoc(null);
    };
    const listen = window.setTimeout(() => {
      window.addEventListener('pointerdown', done, { once: true, capture: true });
      window.addEventListener('keydown', done, { once: true, capture: true });
    }, 0);
    return () => {
      window.clearTimeout(listen);
      window.removeEventListener('pointerdown', done, { capture: true });
      window.removeEventListener('keydown', done, { capture: true });
    };
  }, [doc]);
  // Leaving the page while a sheet is out: nothing stays hidden.
  useEffect(() => () => document.documentElement.classList.remove(PRINTING), []);

  /**
   * Draws the sheet at once and opens the print dialog in the same tap or click: phones (iPhone
   * Safari above all) only print from the person's own action, not from a timer or an effect.
   */
  const print = (next: Printable) => {
    const root = document.documentElement;
    flushSync(() => setDoc(next));
    root.classList.add(PRINTING);
    // The tab's title names a saved PDF ("Bill BLR-001"); the page's comes back after.
    const pageTitle = document.title;
    document.title =
      next.kind === 'bill'
        ? t('adminPayments.receipt.fileName', {
            company: brandName(place.region.name),
            orders: next.orders.map((o) => o.id).join(', '),
          })
        : next.kind === 'invoice'
          ? `${brandName(place.region.name)} - ${next.detail.number}`
          : next.kind === 'sheet'
            ? next.fileName
            : t('adminPayments.report.fileName', {
                company: brandName(place.region.name),
                period: next.period,
              });
    window.addEventListener('afterprint', () => (document.title = pageTitle), { once: true });
    window.print();
    onPrinted?.(next);
  };

  const sheet =
    doc &&
    createPortal(
      <PrintPlaceContext.Provider value={place}>
        <div className={styles.sheet} data-print-sheet="">
          {doc.kind === 'bill' ? (
            <BillDoc orders={doc.orders} copy={doc.copy} />
          ) : doc.kind === 'invoice' ? (
            <InvoiceDoc doc={doc.detail.document} copy={doc.copy} />
          ) : doc.kind === 'sheet' ? (
            doc.body
          ) : (
            <ReportDoc money={doc.money} lines={doc.lines} due={doc.due} period={doc.period} />
          )}
        </div>
      </PrintPlaceContext.Provider>,
      document.body,
    );

  return {
    bill: (orders: Order[]) => {
      // Printed before: this one's a copy (the highest count of the bill's invoices).
      const invoices = invoicesOf(orders);
      const copy = invoices ? Math.max(...invoices.map((i) => i.prints)) : undefined;
      print({ kind: 'bill', orders, ...(copy ? { copy } : {}) });
    },
    /** An invoice or credit note as issued: the original, or (printed before) a copy. */
    invoice: (detail: InvoiceDetail) => print({ kind: 'invoice', detail, copy: detail.prints }),
    report: (money: DayMoney, lines: LedgerLine[], due: DueGroup[], period: string) =>
      print({ kind: 'report', money, lines, due, period }),
    /** Another page's sheet (drawn with `PrintHead` and this file's styles), named `fileName`. */
    other: (body: ReactNode, fileName: string) => print({ kind: 'sheet', body, fileName }),
    sheet,
  };
}
