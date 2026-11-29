import clsx from 'clsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MdAdd, MdCheck, MdClose, MdMoreVert } from 'react-icons/md';

import { Book } from '@/types/book';
import { CustomShelf } from '@/types/settings';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useOpenBook } from '@/app/library/hooks/useOpenBook';
import { eventDispatcher } from '@/utils/event';
import Dialog from '@/components/Dialog';
import BookCover from '@/components/BookCover';
import Menu from '@/components/Menu';
import MenuItem from '@/components/MenuItem';
import {
  addBooksToShelves,
  createCustomShelf,
  getCustomShelves,
  getShelvedBookHashes,
  persistCustomShelves,
  removeBooksFromShelf,
} from '@/services/customShelves';

/**
 * Koodo-style shelves: shelf tabs switch between hand-picked book lists, and a
 * white card shows the active shelf as a cover grid with a total count. The
 * ⋮ menu creates, renames and deletes shelves and adds books to the current
 * one. Membership is stored in settings.customShelves; books in any shelf are
 * hidden from the home library.
 */
const CustomShelvesDialog: React.FC = () => {
  const _ = useTranslation();
  const { envConfig } = useEnv();
  const { settings } = useSettingsStore();
  const libraryBooks = useLibraryStore((s) => s.library);
  const [open, setOpen] = useState(false);
  const [activeShelfId, setActiveShelfId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<null | { kind: 'create' | 'rename' }>(null);
  const [shelfNameInput, setShelfNameInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());
  const [pickerQuery, setPickerQuery] = useState('');
  const editorInputRef = useRef<HTMLInputElement>(null);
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

  // Koodo always shows one shelf's books; select the first when none is picked
  // (on open, or after the active shelf was deleted).
  useEffect(() => {
    if (!open || activeShelfId) return;
    const first = shelves[0];
    if (first) setActiveShelfId(first.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeShelfId, settings.customShelves]);

  useEffect(() => {
    if (editorMode) editorInputRef.current?.focus();
  }, [editorMode]);

  const shelves = useMemo(() => getCustomShelves(settings), [settings.customShelves]);
  const shelfById = useMemo(
    () => new Map<string, CustomShelf>(shelves.map((shelf) => [shelf.id, shelf])),
    [shelves],
  );
  const booksByHash = useMemo(
    () => new Map(libraryBooks.filter((b) => !b.deletedAt).map((book) => [book.hash, book])),
    [libraryBooks],
  );
  const activeShelf = activeShelfId ? shelfById.get(activeShelfId) : undefined;
  const activeBooks = useMemo(
    () =>
      (activeShelf?.bookHashes ?? [])
        .map((hash) => booksByHash.get(hash))
        .filter((b): b is Book => !!b),
    [activeShelf, booksByHash],
  );
  const shelvedHashes = useMemo(() => getShelvedBookHashes(settings), [settings.customShelves]);
  const pickerBooks = useMemo(() => {
    const query = pickerQuery.trim().toLowerCase();
    return libraryBooks.filter(
      (book) =>
        !book.deletedAt &&
        !shelvedHashes.has(book.hash) &&
        (!query || book.title.toLowerCase().includes(query)),
    );
  }, [libraryBooks, shelvedHashes, pickerQuery]);

  const openEditor = (kind: 'create' | 'rename') => {
    setShelfNameInput(kind === 'rename' && activeShelf ? activeShelf.name : '');
    setEditorMode({ kind });
  };

  const submitEditor = () => {
    const name = shelfNameInput.trim();
    if (!name || !editorMode) return;
    if (editorMode.kind === 'create') {
      const shelf = createCustomShelf(name);
      void persistCustomShelves(envConfig, settings, [...shelves, shelf]);
      setActiveShelfId(shelf.id);
    } else if (activeShelf) {
      void persistCustomShelves(
        envConfig,
        settings,
        shelves.map((shelf) => (shelf.id === activeShelf.id ? { ...shelf, name } : shelf)),
      );
    }
    setEditorMode(null);
  };

  const handleDeleteCurrent = () => {
    if (!activeShelf) return;
    void persistCustomShelves(
      envConfig,
      settings,
      shelves.filter((shelf) => shelf.id !== activeShelf.id),
    );
    setConfirmDelete(false);
    setActiveShelfId(null);
  };

  const handleRemoveBook = (hash: string) => {
    if (!activeShelf) return;
    void removeBooksFromShelf(envConfig, settings, activeShelf.id, [hash]);
  };

  const togglePicker = (hash: string) => {
    setPickerSelected((prev) => {
      const next = new Set(prev);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  };

  const confirmPicker = () => {
    if (!activeShelf || pickerSelected.size === 0) return;
    void addBooksToShelves(envConfig, settings, [activeShelf.id], [...pickerSelected]);
    setPickerOpen(false);
    setPickerSelected(new Set());
    setPickerQuery('');
  };

  return (
    <Dialog
      isOpen={open}
      title={_('Shelves')}
      onClose={() => setOpen(false)}
      fullScreen
      boxClassName='bg-base-200!'
      contentClassName='min-h-0 flex-1 overflow-hidden!'
      header={
        <div className='flex h-12 w-full min-w-0 items-center justify-between px-1'>
          <h1 className='truncate px-1 text-2xl font-bold'>{_('Shelves')}</h1>
          <div className='flex shrink-0 items-center gap-2'>
            <div className='relative'>
              <button
                type='button'
                aria-label={_('Bookshelf actions')}
                aria-haspopup='menu'
                aria-expanded={menuOpen}
                className='bg-base-100 eink-bordered btn btn-ghost btn-circle h-10 min-h-10 w-10 border-0'
                onClick={() => setMenuOpen((v) => !v)}
              >
                <MdMoreVert size={20} />
              </button>
              {menuOpen && (
                <>
                  <div className='fixed inset-0 z-20' onClick={() => setMenuOpen(false)} />
                  <div className='absolute end-0 top-full z-30 mt-1'>
                    <Menu
                      className='dropdown-content no-triangle bg-base-100 rounded-box z-30 p-2 shadow-lg'
                      onCancel={() => setMenuOpen(false)}
                    >
                      <MenuItem
                        noIcon
                        label={_('Create shelf')}
                        onClick={() => {
                          setMenuOpen(false);
                          openEditor('create');
                        }}
                      />
                      {activeShelf && (
                        <MenuItem
                          noIcon
                          label={_('Rename shelf')}
                          onClick={() => {
                            setMenuOpen(false);
                            openEditor('rename');
                          }}
                        />
                      )}
                      {activeShelf && (
                        <MenuItem
                          noIcon
                          label={_('Delete current shelf')}
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirmDelete(true);
                          }}
                        />
                      )}
                      {activeShelf && (
                        <MenuItem
                          noIcon
                          label={_('Add more books')}
                          onClick={() => {
                            setMenuOpen(false);
                            setPickerOpen(true);
                          }}
                        />
                      )}
                    </Menu>
                  </div>
                </>
              )}
            </div>
            <button
              type='button'
              aria-label={_('Close')}
              className='bg-base-100 eink-bordered btn btn-ghost btn-circle h-10 min-h-10 w-10 border-0'
              onClick={() => setOpen(false)}
            >
              <MdClose size={20} />
            </button>
          </div>
        </div>
      }
    >
      <div className='flex min-h-0 flex-1 flex-col px-3 pb-4 sm:px-5 sm:pb-5'>
        {shelves.length ? (
          <>
            <div className='flex items-center gap-2 overflow-x-auto py-2'>
              {shelves.map((shelf) => (
                <button
                  key={shelf.id}
                  type='button'
                  className={clsx(
                    'bg-base-100 eink-bordered rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap',
                    shelf.id === activeShelfId
                      ? 'text-primary shadow-sm'
                      : 'text-base-content/55',
                  )}
                  onClick={() => setActiveShelfId(shelf.id)}
                >
                  {shelf.name}
                </button>
              ))}
            </div>
            <div className='bg-base-100 eink-bordered border-base-200/60 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-2xl border p-4'>
              {activeShelf && activeBooks.length ? (
                <div className='grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-6 lg:grid-cols-8'>
                  {activeBooks.map((book) => (
                    <div key={book.hash} className='group relative flex min-w-0 flex-col'>
                      <button
                        type='button'
                        className='bookitem-main aspect-28/41 w-full overflow-hidden rounded-md'
                        onClick={() => void openBook(book)}
                      >
                        <BookCover book={book} className='h-full w-full' />
                      </button>
                      <div className='line-clamp-1 mt-1.5 text-xs'>{book.title}</div>
                      <button
                        type='button'
                        aria-label={_('Remove from current shelf')}
                        title={_('Remove from current shelf')}
                        className={clsx(
                          'bg-base-300/90 absolute top-1 right-1 flex h-7 w-7 items-center',
                          'justify-center rounded-full shadow-sm sm:opacity-0 sm:transition-opacity',
                          'sm:group-hover:opacity-90',
                        )}
                        onClick={() => handleRemoveBook(book.hash)}
                      >
                        <MdClose className='size-4' />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className='flex flex-1 items-center justify-center'>
                  <p className='text-base-content/45 text-sm'>{_('Empty shelf')}</p>
                </div>
              )}
              <div className='text-base-content/45 pt-4 text-center text-sm'>
                {_('{{count}} books in total', { count: activeBooks.length })}
              </div>
            </div>
          </>
        ) : (
          <div className='flex flex-1 flex-col items-center justify-center gap-4'>
            <p className='text-base-content/55 text-sm'>{_('No shelves yet')}</p>
            <button
              type='button'
              className='btn btn-primary btn-sm'
              onClick={() => openEditor('create')}
            >
              <MdAdd className='size-4' />
              {_('Create shelf')}
            </button>
          </div>
        )}
      </div>

      {editorMode && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={() => setEditorMode(null)} />
          <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-6 shadow-xl'>
            <h3 className='text-center text-lg font-bold'>
              {editorMode.kind === 'create' ? _('Create shelf') : _('Rename shelf')}
            </h3>
            <input
              ref={editorInputRef}
              type='text'
              value={shelfNameInput}
              placeholder={_('Shelf name')}
              onChange={(e) => setShelfNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitEditor();
                if (e.key === 'Escape') setEditorMode(null);
                e.stopPropagation();
              }}
              className='input input-ghost eink-bordered border-base-200 mt-4 w-full border px-3'
            />
            <div className='mt-6 flex justify-center gap-8'>
              <button type='button' className='btn btn-ghost' onClick={() => setEditorMode(null)}>
                {_('Cancel')}
              </button>
              <button
                type='button'
                className='btn btn-primary'
                disabled={!shelfNameInput.trim()}
                onClick={submitEditor}
              >
                {_('Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={() => setConfirmDelete(false)} />
          <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-6 shadow-xl'>
            <h3 className='text-center text-lg font-bold'>{_('Delete shelf?')}</h3>
            <p className='text-base-content/60 mt-2 text-center text-sm'>
              {_('Books will remain in your library.')}
            </p>
            <div className='mt-6 flex justify-center gap-8'>
              <button type='button' className='btn btn-ghost' onClick={() => setConfirmDelete(false)}>
                {_('Cancel')}
              </button>
              <button type='button' className='btn btn-error' onClick={handleDeleteCurrent}>
                {_('Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {pickerOpen && activeShelf && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={() => setPickerOpen(false)} />
          <div className='modal-box bg-base-100 flex w-[94vw] max-w-lg flex-col rounded-2xl p-5 shadow-xl'>
            <h3 className='text-center text-lg font-bold'>{_('Add more books')}</h3>
            <input
              type='text'
              value={pickerQuery}
              placeholder={_('Search')}
              onChange={(e) => setPickerQuery(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className='input input-ghost eink-bordered border-base-200 mt-3 w-full border px-3 text-sm'
            />
            <div className='mt-3 max-h-[55vh] min-h-0 overflow-y-auto'>
              {pickerBooks.length ? (
                <div className='flex flex-col gap-1'>
                  {pickerBooks.map((book) => {
                    const selected = pickerSelected.has(book.hash);
                    return (
                      <button
                        key={book.hash}
                        type='button'
                        role='checkbox'
                        aria-checked={selected}
                        onClick={() => togglePicker(book.hash)}
                        className={clsx(
                          'flex items-center gap-3 rounded-lg px-2 py-2 text-start',
                          selected ? 'bg-primary/10' : 'hover:bg-base-200',
                        )}
                      >
                        <div className='h-14 w-10 shrink-0 overflow-hidden rounded-sm'>
                          <BookCover book={book} className='h-full w-full' />
                        </div>
                        <span className='line-clamp-1 min-w-0 flex-1 text-sm'>{book.title}</span>
                        {selected && <MdCheck className='text-primary size-5 shrink-0' />}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className='text-base-content/50 py-8 text-center text-sm'>
                  {_('No more books to add')}
                </p>
              )}
            </div>
            <div className='mt-4 flex justify-end gap-6'>
              <button type='button' className='btn btn-ghost' onClick={() => setPickerOpen(false)}>
                {_('Cancel')}
              </button>
              <button
                type='button'
                className='btn btn-primary'
                disabled={pickerSelected.size === 0}
                onClick={confirmPicker}
              >
                {_('Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
};

export default CustomShelvesDialog;
