import React from 'react';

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

  if (!books.length) return null;

  return (
    <div className='no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-3 pt-3 pb-1 sm:px-5'>
      {books.map((book) => {
        const percent = getProgressPercentage(book);
        return (
          <button
            key={book.hash}
            type='button'
            className='flex w-[85%] max-w-[520px] shrink-0 snap-center items-center gap-4 rounded-2xl p-4 text-start'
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
