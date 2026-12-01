import React, { useEffect, useState } from 'react';

import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { StatisticsDb } from '@/services/statistics/statisticsDb';
import { getDailySeconds, getReadingBars } from '@/services/statistics/readingStats';
import { useReadingStatsStore } from '@/store/readingStatsStore';

/**
 * Reading-nudge card mirroring Ciallo's four tiers. The period follows the
 * reading-statistics dialog's selection (week / month / year) via a shared
 * store, so the two views always agree.
 *
 *   0 seconds          -> no card
 *   1s .. 4m59s        -> "only N" + waiting line
 *   5m .. 59m          -> "read N minutes" + satisfied line
 *   1 hour or more     -> "read N hours N minutes" + worn-out line
 */
const WeeklyReadingNote: React.FC = () => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const { range } = useReadingStatsStore();
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!appService) return;
    let cancelled = false;
    void StatisticsDb.open(appService)
      .then(async (db) => {
        const quarters = await db.getQuarterHourDurations();
        const daily = getDailySeconds(quarters);
        const total = getReadingBars(daily, range).reduce((sum, bar) => sum + bar.seconds, 0);
        if (!cancelled) setSeconds(total);
      })
      .catch(() => {
        // Statistics are optional; a missing DB simply hides the note.
      });
    return () => {
      cancelled = true;
    };
  }, [appService, range]);

  if (seconds === null) return null;

  const periodLabel =
    range === 'week' ? _('This week') : range === 'month' ? _('This month') : _('This year');

  let title: string;
  let subtitle: string;
  if (seconds < 1) {
    title = _('No reading statistics yet');
    subtitle = _('Roxy is holding the book, waiting for your first page～');
  } else if (seconds < 300) {
    const duration =
      seconds < 60
        ? _('{{count}}s', { count: seconds })
        : _('{{count}}m', { count: Math.floor(seconds / 60) });
    title = _('{{period}} only {{duration}} read', { period: periodLabel, duration });
    subtitle = _('Roxy is holding the book, waiting for your next page～');
  } else if (seconds < 3600) {
    title = _('{{period}} read {{duration}}', {
      period: periodLabel,
      duration: _('{{count}}m', { count: Math.floor(seconds / 60) }),
    });
    subtitle = _('Roxy is delighted by all the pages you turned～');
  } else {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    title = _('{{period}} read {{duration}}', {
      period: periodLabel,
      duration: _('{{hours}}h {{minutes}}m', { hours, minutes }),
    });
    subtitle = _('Roxy is almost worn out from all those pages～');
  }

  return (
    <div
      className='mx-3 my-3 flex items-center gap-2.5 rounded-[14px] px-3 py-2.5 sm:mx-5'
      style={{ backgroundColor: '#d9f0e6' }}
    >
      <img
        src='/mascot_hat.png'
        alt=''
        aria-hidden='true'
        className='size-9 shrink-0 object-contain'
      />
      <div className='flex min-w-0 flex-col'>
        <div className='text-[13px] font-bold' style={{ color: '#059669' }}>
          {title}
        </div>
        <div className='text-base-content/60 text-[11px]'>{subtitle}</div>
      </div>
    </div>
  );
};

export default WeeklyReadingNote;
