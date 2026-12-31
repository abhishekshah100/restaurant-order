import { useEffect } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent } from '@/api/hooks';
import type { TicketJob } from '@/lib/ticketPrinting';
import { useTicketPrints } from '../shell/TicketPrints';
import { usePadPrint } from './usePadPrint';

/**
 * Station tickets (KOT, BOT…) for what's sent: where this device prints them, sent with
 * `printHere` (the server marks them printed, so no kitchen screen or print desk prints them
 * too) and printed at once; else offered on the toast (claimed then). Backend only.
 */
export function usePadTickets() {
  const t = useContent('common');
  const printable = isBackendEnabled();
  const [padPrint, setPadPrint] = usePadPrint();
  const printHere = printable && padPrint;
  const printFlag = printHere ? { printHere: true } : {};
  const tickets = useTicketPrints();
  const { prepare } = tickets;
  useEffect(() => {
    if (printHere) prepare();
  }, [prepare, printHere]);
  const printAfter = (job: TicketJob) => {
    if (!printable) return {};
    if (printHere) {
      tickets.print(job.kind === 'copy' ? job : { ...job, printed: true });
      return {};
    }
    return {
      actionLabel: t('adminOrderPad.printTickets.action'),
      onAction: () => tickets.print(job),
    };
  };
  return { printable, padPrint, setPadPrint, printHere, printFlag, printAfter };
}
