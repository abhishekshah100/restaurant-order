'use client';

import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useSlipHeading } from '@/components/kitchen/board/KotPrint';
import { useSlipPrinter } from '@/components/kitchen/board/useSlipPrinter';
import { useStationNames } from '@/components/kitchen/useStationNames';
import { jobSlips, type TicketJob } from '@/lib/ticketPrinting';
import { useAdminWorkspace } from './AdminWorkspace';

interface TicketPrints {
  /** Prints a job's station tickets on this device (sent and changed ones claimed first). */
  print: (job: TicketJob) => void;
  /** Reads what printing needs now (the menu, the stations), so a ticket sent soon prints at once. */
  prepare: () => void;
}

const TicketPrintsContext = createContext<TicketPrints>({ print: () => {}, prepare: () => {} });

/** Printing station tickets from the admin pages (the order pad, an order's detail). */
export const useTicketPrints = () => useContext(TicketPrintsContext);

/**
 * Station tickets printed from the admin pages, on this device: the printer lives here, so a
 * ticket still prints after the order pad that sent it has closed. Nothing is read (the menu,
 * the stations) until the first job, or until a pad that prints is opened (`prepare`): then the
 * pad's claim goes out before a kitchen screen's or print desk's.
 */
export function TicketPrintProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<readonly { id: string; job: TicketJob }[]>([]);
  const [prepared, setPrepared] = useState(false);
  const print = useCallback(
    (job: TicketJob) => setJobs((was) => [...was, { id: crypto.randomUUID(), job }]),
    [],
  );
  const prepare = useCallback(() => setPrepared(true), []);
  const value = useMemo(() => ({ print, prepare }), [print, prepare]);
  return (
    <TicketPrintsContext.Provider value={value}>
      {children}
      {/* Its own boundary: the slips' words (GET /content/kitchen) may not be read yet on the
          admin pages, and suspending outside one froze the whole page (2026-12-10). */}
      {(prepared || jobs.length > 0) && (
        <Suspense fallback={null}>
          <TicketPrinter jobs={jobs} />
        </Suspense>
      )}
    </TicketPrintsContext.Provider>
  );
}

/** Prints each job once the menu (and stations) are read; kept once there. */
function TicketPrinter({ jobs }: { jobs: readonly { id: string; job: TicketJob }[] }) {
  const { region } = useAdminWorkspace();
  const names = useStationNames();
  const heading = useSlipHeading(names);
  const printer = useSlipPrinter(names.dishOf, heading);
  const { print, printClaimed } = printer;
  const { ready, stationsOn, categoryOf, stationOrder } = names;
  const done = useRef(new Set<string>());

  useEffect(() => {
    if (!ready) return;
    for (const { id, job } of jobs) {
      if (done.current.has(id)) continue;
      done.current.add(id);
      const { slips, claim } = jobSlips(job, region, stationsOn, categoryOf, stationOrder);
      // Asked for from the toast: printed whatever another device did (as COPY if it printed).
      if (claim) void printClaimed(slips, { orCopy: true });
      else print(slips);
    }
  }, [categoryOf, jobs, print, printClaimed, ready, region, stationOrder, stationsOn]);

  return printer.sheet;
}
