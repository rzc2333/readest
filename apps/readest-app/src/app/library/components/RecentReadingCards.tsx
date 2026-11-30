import React, { useRef } from 'react';
import { MdChevronLeft, MdChevronRight } from 'react-icons/md';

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

/**
 * The three most recently read books as horizontal progress cards. A native
 * horizontally scrollable row (same technique as the library carousel) keeps
 * touch swiping smooth; the chevrons give desktop/mouse users a way to page.
 */
const RecentReadingCards: React.FC<RecentReadingCardsProps> = ({
  books,
  setLoading,
  handleBookDownload,
}) => {
  const _ = useTranslation();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { openBook } = useOpenBook({ setLoading, handleBookDownload });

  if (!books.length) return null;

  const scroll = (direction: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <div className='relative shrink-0 px-3 pb-1 pt-2 sm:px-5'>
      <div className='mb-2 flex items-center justify-between px-1'>
        <h2 className='text-base-content/70 text-sm font-bold'>{_('Recently read')}</h2>
        <div className='flex gap-1'>
          <button
            type='button'
            aria-label={_('Previous books')}
            className='btn btn-ghost btn-circle h-8 min-h-8 w-8'
            onClick={() => scroll(-1)}
          >
            <MdChevronLeft size={18} />
          </button>
          <button
            type='button'
            aria-label={_('Next books')}
            className='btn btn-ghost btn-circle h-8 min-h-8 w-8'
            onClick={() => scroll(1)}
          >
            <MdChevronRight size={18} />
          </button>
        </div>
      </div>
      <div
        ref={scrollerRef}
        className='no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-1'
      >
        {books.map((book) => {
          const percent = getProgressPercentage(book);
          return (
            <button
              key={book.hash}
              type='button'
              className='bg-base-100 eink-bordered border-base-200/60 flex w-[78%] max-w-[420px] shrink-0 snap-center items-center gap-3 rounded-2xl border p-3 text-start shadow-sm sm:w-[46%]'
              onClick={() => void openBook(book)}
            >
              <div className='h-32 w-22 shrink-0 overflow-hidden rounded-md'>
                <BookCover book={book} className='h-full w-full' />
              </div>
              <div className='flex min-w-0 flex-1 flex-col gap-1'>
                <div className='line-clamp-2 text-sm font-semibold'>{book.title}</div>
                {book.author ? (
                  <div className='text-base-content/55 line-clamp-1 text-xs'>{book.author}</div>
                ) : null}
                <div className='text-base-content/60 mt-auto text-xs'>
                  {_('Reading progress')}: {percent ?? 0}%
                </div>
                <div className='bg-base-200 h-1.5 w-full overflow-hidden rounded-full'>
                  <div
                    className='bg-primary h-full rounded-full'
                    style={{ width: `${percent ?? 0}%` }}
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
