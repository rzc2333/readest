import React, { useCallback, useEffect, useRef } from 'react';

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

/** The three most recently read books as Koodo-style cream progress cards. */
const RecentReadingCards: React.FC<RecentReadingCardsProps> = ({
  books,
  setLoading,
  handleBookDownload,
}) => {
  const _ = useTranslation();
  const { openBook } = useOpenBook({ setLoading, handleBookDownload });
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Three identical groups: start in the middle. When the user reaches either
  // outer group we jump by exactly one group width, so the visible card does
  // not change and swiping can continue in both directions forever.
  const slides = books.length ? [...books, ...books, ...books] : [];

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || books.length === 0) return;
    const groupWidth = el.scrollWidth / 3;
    if (el.scrollLeft < groupWidth * 0.5) {
      el.scrollLeft += groupWidth;
    } else if (el.scrollLeft > groupWidth * 1.5) {
      el.scrollLeft -= groupWidth;
    }
  }, [books.length]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (el && books.length) el.scrollLeft = el.scrollWidth / 3;
  }, [books.length]);

  if (!books.length) return null;

  return (
    <div
      ref={scrollerRef}
      onScroll={handleScroll}
      className='no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-3 pt-3 sm:px-5'
    >
      {slides.map((book, index) => {
        const percent = getProgressPercentage(book);
        return (
          <button
            key={`${book.hash}-${index}`}
            type='button'
            className='flex w-full shrink-0 snap-center items-center gap-4 rounded-2xl p-4 text-start'
            style={{ backgroundColor: '#faf3e3' }}
            onClick={() => void openBook(book)}
          >
            <div className='h-32 w-22 shrink-0 overflow-hidden rounded-lg shadow-sm'>
              <BookCover book={book} className='h-full w-full' />
            </div>
            <div className='flex min-w-0 flex-1 flex-col gap-1'>
              <div className='line-clamp-2 text-[15px] font-bold text-[#4a3f30]'>{book.title}</div>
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
  );
};

export default RecentReadingCards;
