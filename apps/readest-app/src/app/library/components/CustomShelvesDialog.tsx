import clsx from 'clsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MdAdd, MdArrowBackIosNew, MdArrowForwardIos, MdClose, MdDelete } from 'react-icons/md';

import { Book } from '@/types/book';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useOpenBook } from '@/app/library/hooks/useOpenBook';
import { getDirFromUILanguage } from '@/utils/rtl';
import { eventDispatcher } from '@/utils/event';
import Dialog from '@/components/Dialog';
import BookCover from '@/components/BookCover';
import {
  createCustomShelf,
  getCustomShelves,
  persistCustomShelves,
  removeBooksFromShelf,
} from '@/services/customShelves';

/**
 * Koodo-style shelves: an explicit list of shelves holding hand-picked books.
 * Tapping a shelf opens its books; books added to any shelf are hidden from the
 * home library. Membership is stored in settings.customShelves.
 */
const CustomShelvesDialog: React.FC = () => {
  const _ = useTranslation();
  const { envConfig } = useEnv();
  const { settings } = useSettingsStore();
  const libraryBooks = useLibraryStore((s) => s.library);
  const [open, setOpen] = useState(false);
  const [activeShelfId, setActiveShelfId] = useState<string | null>(null);
  const [newShelfName, setNewShelfName] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isRtl] = useState(() => getDirFromUILanguage() === 'rtl');
  const createInputRef = useRef<HTMLInputElement>(null);
  const { openBook } = useOpenBook({
    setLoading: () => {},
    handleBookDownload: async () => false,
  });

  useEffect(() => {
    const show = () => {
      setActiveShelfId(null);
      setOpen(true);
    };
    eventDispatcher.on('show-custom-shelves', show);
    return () => eventDispatcher.off('show-custom-shelves', show);
  }, []);

  useEffect(() => {
    if (showCreate) createInputRef.current?.focus();
  }, [showCreate]);

  const shelves = useMemo(() => getCustomShelves(settings), [settings.customShelves]);
  const shelfById = useMemo(
    () => new Map(shelves.map((shelf) => [shelf.id, shelf])),
    [shelves],
  );
  const booksByHash = useMemo(
    () => new Map(libraryBooks.filter((b) => !b.deletedAt).map((book) => [book.hash, book])),
    [libraryBooks],
  );
  const activeShelf = activeShelfId ? shelfById.get(activeShelfId) : undefined;
  const activeBooks = useMemo(
    () => (activeShelf?.bookHashes ?? []).map((hash) => booksByHash.get(hash)).filter((b): b is Book => !!b),
    [activeShelf, booksByHash],
  );

  const handleCreateShelf = () => {
    const name = newShelfName.trim();
    if (!name) return;
    const shelf = createCustomShelf(name);
    void persistCustomShelves(envConfig, settings, [...shelves, shelf]);
    setNewShelfName('');
    setShowCreate(false);
    setActiveShelfId(shelf.id);
  };

  const handleDeleteShelf = (id: string) => {
    void persistCustomShelves(
      envConfig,
      settings,
      shelves.filter((shelf) => shelf.id !== id),
    );
    setConfirmDeleteId(null);
    setActiveShelfId(null);
  };

  const handleRemoveBook = (hash: string) => {
    if (!activeShelf) return;
    void removeBooksFromShelf(envConfig, settings, activeShelf.id, [hash]);
  };

  return (
    <Dialog
      isOpen={open}
      title={_('Shelves')}
      onClose={() => setOpen(false)}
      fullScreen
      contentClassName='min-h-0 flex-1 overflow-hidden! sm:px-6!'
    >
      <div className='flex min-h-0 flex-1 flex-col'>
        <div className='flex items-center justify-between gap-2 py-2'>
          <div className='flex min-w-0 items-center gap-2'>
            {activeShelf ? (
              <button
                type='button'
                aria-label={_('Back')}
                className='btn btn-ghost btn-circle h-9 min-h-9 w-9'
                onClick={() => setActiveShelfId(null)}
              >
                {isRtl ? <MdArrowForwardIos size={20} /> : <MdArrowBackIosNew size={20} />}
              </button>
            ) : null}
            <h2 className='truncate text-lg font-bold'>
              {activeShelf ? activeShelf.name : _('Shelves')}
            </h2>
            {activeShelf ? (
              <span className='text-base-content/60 text-sm'>
                {_('{{count}} books', { count: activeBooks.length })}
              </span>
            ) : null}
          </div>
          {!activeShelf && (
            <button
              type='button'
              aria-label={_('Create shelf')}
              className='btn btn-primary btn-sm'
              onClick={() => setShowCreate(true)}
            >
              <MdAdd className='size-4' />
              <span>{_('Create shelf')}</span>
            </button>
          )}
        </div>

        {showCreate && !activeShelf && (
          <div className='flex items-center gap-2 py-2'>
            <input
              ref={createInputRef}
              type='text'
              value={newShelfName}
              placeholder={_('Please enter shelf name')}
              onChange={(e) => setNewShelfName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateShelf();
                if (e.key === 'Escape') setShowCreate(false);
                e.stopPropagation();
              }}
              className='input input-ghost eink-bordered border-base-200 min-w-0 flex-1 border px-2 text-base outline-hidden! sm:text-sm'
            />
            <button
              type='button'
              className='btn btn-primary btn-sm'
              onClick={handleCreateShelf}
              disabled={!newShelfName.trim()}
            >
              {_('Confirm')}
            </button>
            <button
              type='button'
              className='btn btn-ghost btn-sm'
              onClick={() => setShowCreate(false)}
            >
              {_('Cancel')}
            </button>
          </div>
        )}

        <div className='scroll-container min-h-0 flex-1 overflow-y-auto pb-4'>
          {activeShelf ? (
            activeBooks.length ? (
              <div className='grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6'>
                {activeBooks.map((book) => (
                  <div key={book.hash} className='group relative flex min-w-0 flex-col'>
                    <button
                      type='button'
                      className='bookitem-main aspect-28/41 w-full overflow-hidden rounded-sm'
                      onClick={() => void openBook(book)}
                    >
                      <BookCover book={book} className='h-full w-full' />
                    </button>
                    <div className='line-clamp-1 mt-1 text-xs'>{book.title}</div>
                    <button
                      type='button'
                      aria-label={_('Remove from current shelf')}
                      title={_('Remove from current shelf')}
                      className={clsx(
                        'bg-base-300/90 absolute top-1 right-1 hidden h-7 w-7 items-center',
                        'justify-center rounded-full group-hover:flex',
                      )}
                      onClick={() => handleRemoveBook(book.hash)}
                    >
                      <MdClose className='size-4' />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className='text-base-content/60 py-10 text-center text-sm'>{_('Empty shelf')}</p>
            )
          ) : shelves.length ? (
            <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4'>
              {shelves.map((shelf) => {
                const covers = shelf.bookHashes
                  .map((hash) => booksByHash.get(hash))
                  .filter((b): b is Book => !!b)
                  .slice(0, 4);
                return (
                  <div key={shelf.id} className='group relative min-w-0'>
                    <button
                      type='button'
                      className='bg-base-100 eink-bordered border-base-200 hover:border-base-300 flex w-full flex-col items-center gap-2 rounded-lg border p-3 text-center'
                      onClick={() => setActiveShelfId(shelf.id)}
                    >
                      <div className='flex h-24 w-full items-center justify-center gap-1 overflow-hidden'>
                        {covers.length ? (
                          covers.map((book, i) => (
                            <div
                              key={`${book.hash}-${i}`}
                              className='h-22 w-16 shrink-0 overflow-hidden rounded-sm'
                            >
                              <BookCover book={book} className='h-full w-full' />
                            </div>
                          ))
                        ) : (
                          <span className='text-base-content/40 text-3xl'>·</span>
                        )}
                      </div>
                      <div className='line-clamp-1 w-full text-sm font-medium'>{shelf.name}</div>
                      <div className='text-base-content/60 text-xs'>
                        {_('{{count}} books', { count: shelf.bookHashes.length })}
                      </div>
                    </button>
                    <button
                      type='button'
                      aria-label={_('Delete shelf')}
                      title={_('Delete shelf')}
                      className={clsx(
                        'bg-base-300/90 absolute top-1 right-1 hidden h-7 w-7 items-center',
                        'justify-center rounded-full group-hover:flex',
                      )}
                      onClick={() => setConfirmDeleteId(shelf.id)}
                    >
                      <MdDelete className='size-4 text-red-500' />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className='flex flex-col items-center py-16 text-center'>
              <p className='text-base-content/60 text-sm'>{_('No shelves yet')}</p>
              <button
                type='button'
                className='btn btn-primary btn-sm mt-4'
                onClick={() => setShowCreate(true)}
              >
                <MdAdd className='size-4' />
                {_('Create shelf')}
              </button>
            </div>
          )}
        </div>
      </div>

      {confirmDeleteId && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-6 shadow-xl'>
            <h3 className='text-center text-lg font-bold'>{_('Delete shelf?')}</h3>
            <p className='text-base-content/60 mt-2 text-center text-sm'>
              {_('Books will remain in your library.')}
            </p>
            <div className='mt-6 flex justify-center gap-8'>
              <button type='button' className='btn btn-ghost' onClick={() => setConfirmDeleteId(null)}>
                {_('Cancel')}
              </button>
              <button
                type='button'
                className='btn btn-error'
                onClick={() => handleDeleteShelf(confirmDeleteId)}
              >
                {_('Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
};

export default CustomShelvesDialog;
