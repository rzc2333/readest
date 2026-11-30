import React, { useEffect, useState } from 'react';
import { MdMenuBook } from 'react-icons/md';

import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { StatisticsDb } from '@/services/statistics/statisticsDb';
import { getDailySeconds } from '@/services/statistics/readingStats';

/**
 * Koodo/Ciallo-style weekly nudge: only shown when this week's reading is
 * between 1 second and 4 minutes 59 seconds. Zero reading and five minutes or
 * more deliberately show nothing, matching the original behaviour.
 */
const WeeklyReadingNote: React.FC = () => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!appService) return;
    let cancelled = false;
    void StatisticsDb.open(appService)
      .then(async (db) => {
        const quarters = await db.getQuarterHourDurations();
        const daily = getDailySeconds(quarters);
        // Natural week starting Monday, like the original implementation.
        const now = new Date();
        const day = now.getDay();
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));
        const live = [...daily].reduce((sum, [key, value]) => {
          const date = new Date(`${key}T00:00:00`);
          return date >= monday && date <= now ? sum + value : sum;
        }, 0);
        if (!cancelled) setSeconds(live);
      })
      .catch(() => {
        // Statistics are optional; a missing DB simply hides the note.
      });
    return () => {
      cancelled = true;
    };
  }, [appService]);

  if (seconds === null || seconds < 1 || seconds >= 300) return null;

  const duration =
    seconds < 60
      ? _('{{count}}s', { count: seconds })
      : _('{{count}}m', { count: Math.floor(seconds / 60) });

  return (
    <div className='mx-3 mb-1 flex items-center gap-3 rounded-2xl bg-emerald-100/70 px-4 py-3 sm:mx-5 dark:bg-emerald-900/20'>
      <div className='bg-emerald-200/70 flex size-10 shrink-0 items-center justify-center rounded-full dark:bg-emerald-800/40'>
        <MdMenuBook className='size-5 text-emerald-700 dark:text-emerald-300' />
      </div>
      <div className='flex min-w-0 flex-col'>
        <div className='text-sm font-bold text-emerald-700 dark:text-emerald-300'>
          {_('This week only {{duration}} read', { duration })}
        </div>
        <div className='text-base-content/65 text-xs'>
          {_('Roxy is waiting with a book for your first page～')}
        </div>
      </div>
    </div>
  );
};

export default WeeklyReadingNote;
