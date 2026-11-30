import React, { useEffect, useState } from 'react';

import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { StatisticsDb } from '@/services/statistics/statisticsDb';
import { getDailySeconds } from '@/services/statistics/readingStats';

/**
 * Ciallo-style weekly nudge: only shown when this week's reading is between
 * 1 second and 4 minutes 59 seconds. Zero reading and five minutes or more
 * deliberately show nothing, matching the original behaviour.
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
    <div
      className='mx-3 mt-2 flex items-center gap-2.5 rounded-[14px] px-3 py-2.5 sm:mx-5'
      style={{ backgroundColor: 'rgba(5, 150, 105, 0.08)' }}
    >
      {/* Roxy mascot from Ciallo Reader, kept at the original 36dp display size. */}
      <img
        src='/mascot_reading.webp'
        alt=''
        aria-hidden='true'
        className='size-9 shrink-0 object-contain'
      />
      <div className='flex min-w-0 flex-col'>
        <div className='text-[13px] font-bold' style={{ color: '#059669' }}>
          {_('This week only {{duration}} read', { duration })}
        </div>
        <div className='text-base-content/60 text-[11px]'>
          {_('Roxy is waiting with a book for your first page～')}
        </div>
      </div>
    </div>
  );
};

export default WeeklyReadingNote;
