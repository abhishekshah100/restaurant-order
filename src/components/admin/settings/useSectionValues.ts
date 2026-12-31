'use client';

import {
  useAdminBranches,
  useAdminOffers,
  useAdminPromoCodes,
  useAdminStaff,
  useBranchSettings,
  useContent,
  useFloorLayout,
} from '@/api/hooks';
import { useBranchTimes } from '@/hooks/useBranchTimes';
import { useNow } from '@/hooks/useNow';
import { offerStanding } from '@/lib/adminOffers';
import { planModes } from '@/lib/adminPlan';
import { promoStanding } from '@/lib/adminPromoCodes';
import type { SettingsSectionId, SettingsTopicId, settingsFor } from '@/lib/adminSettings';
import { payScreens, payWays } from '@/lib/branchSettings';
import { layoutTotals } from '@/lib/floorLayout';
import { formatRate } from '@/lib/pricing';
import { WEEKDAYS } from '@/types/branch';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

const listed = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

/** "10:00 AM – 3:00 PM, 6:00 PM – 11:00 PM" breaking onto a new line only between sessions. */
const unbroken = (hours: string) =>
  hours.replace(/ ([AP]M)/g, '\u00a0$1').replace(/ – /g, '\u00a0–\u00a0');

/**
 * What each section of Settings is set to now, in a line ("5 ways to pay · VAT 13% · service
 * charge 10%"), once it's read. Asks only for what this person may open (`sections`).
 */
export function useSectionValues(
  sections: ReturnType<typeof settingsFor>,
): Partial<Record<SettingsTopicId, string>> {
  const t = useContent('common');
  const cart = useContent('cart');
  const { branch, region } = useAdminWorkspace();
  const now = useNow(60_000);
  const today = useBranchTimes(region);
  const opens = (page: SettingsSectionId) =>
    sections.some((s) => s.pages.some((p) => p.id === page));
  const layout = useFloorLayout(branch.id).data;
  const branches = useAdminBranches().data;
  const data = useBranchSettings(opens('details') ? branch.id : undefined).data;
  const offers = useAdminOffers(opens('offers') ? branch.id : undefined).data ?? [];
  const codes = useAdminPromoCodes(opens('promoCodes') ? branch.id : undefined).data ?? [];
  const team = useAdminStaff(opens('staff') ? branch.id : undefined).data;
  const values: Partial<Record<SettingsTopicId, string>> = {};

  if (data) {
    const { details, hours, services, tax, payments } = data.settings;
    values.info = t(`adminSettings.topics.info.${opens('legal') ? 'nowLegal' : 'now'}`, {
      area: details.shortName,
      city: details.city,
    });
    if (today) {
      const days = t.plural(
        'adminSettings.topics.hours.days',
        WEEKDAYS.filter((d) => hours.days[d].length > 0).length,
      );
      values.hours = today.closedToday
        ? t('adminSettings.topics.hours.nowClosed', { days })
        : t('adminSettings.topics.hours.now', { days, today: unbroken(today.hoursToday) });
    }
    const modes = planModes(branch).filter((m) => services[m]);
    values.ordering =
      listed(...modes.map((m) => t(`modes.${m}`))) || t('adminSettings.topics.ordering.none');
    const ways = payWays(payments, data.choices.payments, payScreens(modes));
    values.billing = t('adminSettings.topics.billing.now', {
      ways: t.plural(
        'adminSettings.topics.billing.ways',
        ways.filter((w) => w.on.length > 0).length,
      ),
      taxes: tax.enabled
        ? tax.lines
            .map((l) => cart(`priceSummary.lines.${l.labelKey}`, { rate: formatRate(l.rateBp) }))
            .join(', ')
        : t('adminSettings.topics.billing.noTax'),
      service:
        tax.serviceChargeBp === null
          ? t('adminSettings.topics.billing.noService')
          : t('adminSettings.topics.billing.service', { rate: formatRate(tax.serviceChargeBp) }),
    });
  }
  if (layout) {
    const totals = layoutTotals(layout);
    values.tables = t('adminSettings.topics.tables.now', {
      areas: t.plural('adminSettings.counts.areas', totals.areas),
      tables: t.plural('adminSettings.counts.tables', totals.tables),
      seats: t.plural('adminSettings.counts.seats', totals.seats),
    });
  }
  if (now) {
    // Those switched on and still to run, not the paused or the past.
    const runs = (standing: string) => !['paused', 'ended', 'usedUp'].includes(standing);
    const on = offers.filter((o) => runs(offerStanding(o, now, region.timezone)));
    const usable = codes.filter((c) => runs(promoStanding(c, now, region.timezone))).length;
    values.offers = listed(
      on.length === 1
        ? on[0]?.name
        : on.length > 1 && t.plural('adminSettings.topics.offers.offers', on.length),
      usable > 0 && t.plural('adminSettings.topics.offers.codes', usable),
    );
  }
  if (team) {
    values.team = listed(
      t.plural('adminSettings.topics.team.people', team.staff.length),
      t.plural('adminSettings.topics.team.roles', team.roles.length),
    );
  }
  if (branches) {
    values.branches = listed(
      t.plural('adminSettings.counts.branches', branches.length),
      branch.plan?.name,
    );
  }
  return values;
}
