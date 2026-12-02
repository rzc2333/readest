import React, { useRef, useState } from 'react';

import { Book } from '@/types/book';
import { useTranslation } from '@/hooks/useTranslation';
import { useOpenBook } from '@/app/library/hooks/useOpenBook';
import { getProgressPercentage } from '@/app/library/utils/libraryUtils';
import BookCover from '@/components/BookCover';

interface RecentReadingCardsProps {
  books: Book[];
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  handleBookDownload: (
    book: Book,
    options?: { redownload?: boolean; queued?: boolean },
  ) => Promise<boolean>;
}

const SWIPE_THRESHOLD = 40;

/**
 * The three most recently read books as Koodo-style cream progress cards.
 *
 * A transform-based carousel instead of native scrolling: rendering
 * `[1,2,3,1,2,3,1,2,3]`-style clones around the three real slides lets a swipe
 * past either end wrap seamlessly — the transition is only disabled for the
 * instant the index teleports between the clone groups, so no flicker shows.
 */
const RecentReadingCards: React.FC<RecentReadingCardsProps> = ({
  books,
  setLoading,
  handleBookDownload,
}) => {
  const _ = useTranslation();
  const { openBook } = useOpenBook({ setLoading, handleBookDownload });
  const [index, setIndex] = useState(books.length); // start on the middle copy
  const [animate, setAnimate] = useState(true);
  const touchStartX = useRef<number | null>(null);

  const count = books.length;
  const slides = count ? [...books, ...books, ...books] : [];

  const goTo = (next: number, smooth: boolean) => {
    setAnimate(smooth);
    setIndex(next);
  };

  const step = (direction: number) => {
    if (!count) return;
    const next = index + direction;
    if (next >= count * 2 || next < count) {
      // Leaving the clone range: teleport to the equivalent slide one group
      // away. The neighbouring slide shows the same book, so the instant jump
      // is invisible, and swiping can continue in both directions forever.
      goTo(next < count ? next + count : next - count, false);
    } else {
      goTo(next, true);
    }
  };

  if (!count) return null;

  return (
    <div
      className='overflow-hidden pt-3'
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]!.clientX;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const delta = e.changedTouches[0]!.clientX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(delta) < SWIPE_THRESHOLD) return;
        step(delta < 0 ? 1 : -1);
      }}
    >
      <div
        className='flex'
        style={{
          transform: `translateX(calc(${-index * 100}% - ${index * 12}px))`,
          transition: animate ? 'transform 300ms ease-out' : 'none',
        }}
      >
        {slides.map((book, slideIndex) => {
          const percent = getProgressPercentage(book);
          return (
            <button
              key={`${book.hash}-${slideIndex}`}
              type='button'
              className='mx-1.5 flex w-full shrink-0 items-center gap-4 rounded-2xl p-4 text-start'
              style={{ backgroundColor: '#faf3e3' }}
              onClick={() => void openBook(book)}
            >
              <div className='h-32 w-22 shrink-0 overflow-hidden rounded-lg shadow-sm'>
                <BookCover book={book} className='h-full w-full' />
              </div>
              <div className='flex min-w-0 flex-1 flex-col gap-1'>
                <div className='line-clamp-2 text-[15px] font-bold text-[#4a3f30]'>
                  {book.title}
                </div>
                {book.author ? (
                  <div className='line-clamp-1 text-xs text-[#8c7d66]'>{book.author}</div>
                ) : null}
                <div className='mt-auto text-xs text-[#8c7d66]'>
                  {_('Reading progress')}: {percent}%
                </div>
                <div className='mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e8dfc8]'>
                  <div
                    className='h-full rounded-full bg-[#c89b5a]'
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default RecentReadingCards;
