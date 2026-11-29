import clsx from 'clsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MdAdd,
  MdCheck,
  MdClose,
  MdMoreVert,
  MdOpenInNew,
  MdOutlineCancel,
  MdOutlineRemoveCircle,
} from 'react-icons/md';

import { Book } from '@/types/book';
import { CustomShelf } from '@/types/settings';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useThemeStore } from '@/store/themeStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useAppRouter } from '@/hooks/useAppRouter';
import { useLongPress } from '@/hooks/useLongPress';
import { useOpenBook } from '@/app/library/hooks/useOpenBook';
import { eventDispatcher } from '@/utils/event';
import { navigateToReader } from '@/utils/nav';
import Dialog from '@/components/Dialog';
import BookCover from '@/components/BookCover';
import {
  addBooksToShelves,
  createCustomShelf,
  getCustomShelves,
  getShelvedBookHashes,
  persistCustomShelves,
} from '@/services/customShelves';

type ShelfMenuAction = 'rename' | 'sort' | 'delete' | 'addBooks';

interface ShelfBookTileProps {
  book: Book;
  selected: boolean;
  selectMode: boolean;
  onOpen: () => void;
  onSelect: () => void;
  onToggle: () => void;
}

const ShelfBookTile: React.FC<ShelfBookTileProps> = ({
  book,
  selected,
  selectMode,
  onOpen,
  onSelect,
  onToggle,
}) => {
  const { handlers } = useLongPress(
    {
      onTap: () => (selectMode ? onToggle() : onOpen()),
      onLongPress: () => (selectMode ? onToggle() : onSelect()),
    },
    [selectMode, onToggle, onSelect, onOpen],
  );

  return (
    <div
      role='button'
      tabIndex={0}
      aria-pressed={selected}
      className={clsx(
        'relative flex min-w-0 cursor-pointer flex-col rounded-md',
        selectMode && 'cursor-default',
      )}
      {...handlers}
    >
      <div
        className={clsx(
          'bookitem-main relative aspect-28/41 w-full overflow-hidden rounded-md',
          selectMode && selected && 'ring-primary ring-2',
        )}
      >
        <BookCover book={book} className='h-full w-full' />
        {selectMode && (
          <span
            aria-hidden
            className={clsx(
              'absolute top-1 right-1 flex size-6 items-center justify-center rounded-full border',
              selected
                ? 'bg-primary border-primary text-base-100'
                : 'bg-base-100/80 border-base-300 text-transparent',
            )}
          >
            <MdCheck className='size-4' />
          </span>
        )}
      </div>
      <div className='line-clamp-1 mt-1.5 text-xs'>{book.title}</div>
    </div>
  );
};

/**
 * Koodo-style shelves page. Shelves stack vertically: each shelf names itself
 * and lists its books as a cover grid with a total count. Long-pressing a book
 * opens the same bottom action bar the home library shows in select mode;
 * bulk removal from shelves lives there instead of per-cover buttons. The ⋮
 * menus create, rename, sort and delete shelves and add unshelved books to one.
 */
const CustomShelvesDialog: React.FC = () => {
  const _ = useTranslation();
  const { envConfig } = useEnv();
  const { settings } = useSettingsStore();
  const libraryBooks = useLibraryStore((s) => s.library);
  const { safeAreaInsets } = useThemeStore();
  const router = useAppRouter();
  const [open, setOpen] = useState(false);
  const [topMenu, setTopMenu] = useState(false);
  const [shelfMenuId, setShelfMenuId] = useState<string | null>(null);
  const [sortMenuId, setSortMenuId] = useState<string | null>(null);
  const [editor, setEditor] = useState<null | { kind: 'create' | 'rename'; shelfId?: string }>(
    null,
  );
  const [editorName, setEditorName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pickerShelfId, setPickerShelfId] = useState<string | null>(null);
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());
  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedHashes, setSelectedHashes] = useState<Set<string>>(new Set());
  const editorInputRef = useRef<HTMLInputElement>(null);
  const { openBook } = useOpenBook({
    setLoading: () => {},
    handleBookDownload: async () => false,
  });

  useEffect(() => {
    const show = () => {
      setSelectedHashes(new Set());
      setOpen(true);
    };
    eventDispatcher.on('show-custom-shelves', show);
    return () => eventDispatcher.off('show-custom-shelves', show);
  }, []);

  useEffect(() => {
    if (editor) editorInputRef.current?.focus();
  }, [editor]);

  const shelves = useMemo(() => getCustomShelves(settings), [settings.customShelves]);
  const booksByHash = useMemo(
    () => new Map(libraryBooks.filter((b) => !b.deletedAt).map((book) => [book.hash, book])),
    [libraryBooks],
  );
  const shelvedHashes = useMemo(() => getShelvedBookHashes(settings), [settings.customShelves]);
  const menuShelf = shelfMenuId ? shelves.find((s) => s.id === shelfMenuId) : undefined;
  const pickerShelf = pickerShelfId ? shelves.find((s) => s.id === pickerShelfId) : undefined;
  const pickerBooks = useMemo(() => {
    const query = pickerQuery.trim().toLowerCase();
    return libraryBooks.filter(
      (book) =>
        !book.deletedAt &&
        !shelvedHashes.has(book.hash) &&
        (!query || book.title.toLowerCase().includes(query)),
    );
  }, [libraryBooks, shelvedHashes, pickerQuery]);

  const closeAll = () => {
    setTopMenu(false);
    setShelfMenuId(null);
    setSortMenuId(null);
  };

  const openCreate = () => {
    setEditorName('');
    setEditor({ kind: 'create' });
  };

  const openRename = (shelf: CustomShelf) => {
    setEditorName(shelf.name);
    setEditor({ kind: 'rename', shelfId: shelf.id });
  };

  const submitEditor = () => {
    const name = editorName.trim();
    if (!name || !editor) return;
    if (editor.kind === 'create') {
      void persistCustomShelves(envConfig, settings, [...shelves, createCustomShelf(name)]);
    } else {
      void persistCustomShelves(
        envConfig,
        settings,
        shelves.map((shelf) => (shelf.id === editor.shelfId ? { ...shelf, name } : shelf)),
      );
    }
    setEditor(null);
  };

  const handleDeleteShelf = (id: string) => {
    void persistCustomShelves(
      envConfig,
      settings,
      shelves.filter((shelf) => shelf.id !== id),
    );
    setConfirmDeleteId(null);
  };

  const handleSort = (shelf: CustomShelf, mode: 'title' | 'author' | 'lastRead' | 'added') => {
    const books = shelf.bookHashes
      .map((hash) => booksByHash.get(hash))
      .filter((b): b is Book => !!b);
    const compare: Record<typeof mode, (a: Book, b: Book) => number> = {
      title: (a, b) => a.title.localeCompare(b.title),
      author: (a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title),
      lastRead: (a, b) => b.updatedAt - a.updatedAt,
      added: (a, b) => b.createdAt - a.createdAt,
    };
    const ordered = [...books].sort(compare[mode]);
    const known = new Set(books.map((b) => b.hash));
    const missing = shelf.bookHashes.filter((hash) => !known.has(hash));
    void persistCustomShelves(
      envConfig,
      settings,
      shelves.map((s) =>
        s.id === shelf.id
          ? { ...s, bookHashes: [...ordered.map((b) => b.hash), ...missing] }
          : s,
      ),
    );
    setSortMenuId(null);
  };

  const removeSelectedFromShelves = () => {
    const hashes = [...selectedHashes];
    void persistCustomShelves(
      envConfig,
      settings,
      shelves.map((shelf) => ({
        ...shelf,
        bookHashes: shelf.bookHashes.filter((hash) => !hashes.includes(hash)),
      })),
    );
    setSelectedHashes(new Set());
  };

  const openSelected = () => {
    const hashes = [...selectedHashes];
    if (hashes.length === 1) {
      const book = booksByHash.get(hashes[0]!);
      if (book) void openBook(book);
    } else if (hashes.length > 1) {
      navigateToReader(router, hashes);
    }
    setSelectedHashes(new Set());
  };

  const addSelectedToShelf = () => {
    const hashes = [...selectedHashes];
    void eventDispatcher.dispatch('show-add-to-shelf', { bookHashes: hashes });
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
    if (!pickerShelf || pickerSelected.size === 0) return;
    void addBooksToShelves(envConfig, settings, [pickerShelf.id], [...pickerSelected]);
    setPickerShelfId(null);
    setPickerSelected(new Set());
    setPickerQuery('');
  };

  const selectMode = selectedHashes.size > 0;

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
                aria-expanded={topMenu}
                className='bg-base-100 eink-bordered btn btn-ghost btn-circle h-10 min-h-10 w-10 border-0'
                onClick={() => setTopMenu((v) => !v)}
              >
                <MdMoreVert size={20} />
              </button>
              {topMenu && (
                <div
                  className='fixed inset-0 z-40 flex items-start justify-end bg-black/30 pt-14 pe-2'
                  onClick={() => setTopMenu(false)}
                >
                  <div
                    className='bg-base-100 eink-bordered rounded-box border p-2 shadow-lg'
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type='button'
                      className='hover:bg-base-200 text-base-content block w-full rounded-md px-4 py-2.5 text-start text-sm whitespace-nowrap'
                      onClick={() => {
                        setTopMenu(false);
                        openCreate();
                      }}
                    >
                      {_('Create shelf')}
                    </button>
                  </div>
                </div>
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
      <div className='scroll-container min-h-0 flex-1 overflow-y-auto px-3 pb-4 sm:px-5 sm:pb-5'>
        {shelves.length ? (
          <div className='flex flex-col gap-5'>
            {shelves.map((shelf) => {
              const books = shelf.bookHashes
                .map((hash) => booksByHash.get(hash))
                .filter((b): b is Book => !!b);
              return (
                <section key={shelf.id}>
                  <div className='mb-2 flex items-center justify-between gap-2'>
                    <div className='flex min-w-0 items-baseline gap-2'>
                      <h2 className='truncate text-lg font-bold'>{shelf.name}</h2>
                      <span className='text-base-content/45 text-xs'>
                        {_('{{count}} books in total', { count: books.length })}
                      </span>
                    </div>
                    <button
                      type='button'
                      aria-label={_('More actions')}
                      className='btn btn-ghost btn-circle h-8 min-h-8 w-8 shrink-0'
                      onClick={() => setShelfMenuId(shelf.id)}
                    >
                      <MdMoreVert size={18} />
                    </button>
                  </div>
                  <div className='bg-base-100 eink-bordered border-base-200/60 rounded-2xl border p-4'>
                    {books.length ? (
                      <div className='grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-6 lg:grid-cols-8'>
                        {books.map((book) => (
                          <ShelfBookTile
                            key={book.hash}
                            book={book}
                            selected={selectedHashes.has(book.hash)}
                            selectMode={selectMode}
                            onOpen={() => void openBook(book)}
                            onSelect={() => setSelectedHashes(new Set([book.hash]))}
                            onToggle={() => {
                              setSelectedHashes((prev) => {
                                const next = new Set(prev);
                                if (next.has(book.hash)) next.delete(book.hash);
                                else next.add(book.hash);
                                return next;
                              });
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className='text-base-content/45 py-6 text-center text-sm'>
                        {_('Empty shelf')}
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className='flex flex-col items-center gap-4 py-24 text-center'>
            <p className='text-base-content/55 text-sm'>{_('No shelves yet')}</p>
            <button type='button' className='btn btn-primary btn-sm' onClick={openCreate}>
              <MdAdd className='size-4' />
              {_('Create shelf')}
            </button>
          </div>
        )}
      </div>

      {selectMode && (
        <div
          className='fixed bottom-0 left-0 right-0 z-40 flex justify-center'
          style={{ paddingBottom: `${(safeAreaInsets?.bottom || 0) + 16}px` }}
        >
          <div
            className={clsx(
              'text-base-content text-xs shadow-lg',
              'not-eink:bg-base-300 eink:bg-base-100 eink:border eink:border-base-content',
              'mx-auto w-fit max-w-[calc(100vw-1rem)] rounded-lg p-4',
              'flex flex-wrap items-center justify-center gap-x-6 gap-y-3',
              'max-[500px]:grid max-[500px]:grid-cols-4 max-[500px]:gap-x-6 max-[500px]:gap-y-3',
            )}
          >
            <button
              type='button'
              className='flex flex-col items-center justify-center gap-1'
              onClick={openSelected}
            >
              <MdOpenInNew />
              <div>{_('Open')}</div>
            </button>
            <button
              type='button'
              className='flex flex-col items-center justify-center gap-1'
              onClick={addSelectedToShelf}
            >
              <MdAdd />
              <div>{_('Add')}</div>
            </button>
            <button
              type='button'
              className='flex flex-col items-center justify-center gap-1'
              onClick={removeSelectedFromShelves}
            >
              <MdOutlineRemoveCircle className='text-red-500' />
              <div className='text-red-500'>{_('Remove from shelf')}</div>
            </button>
            <button
              type='button'
              className='flex flex-col items-center justify-center gap-1'
              onClick={() => setSelectedHashes(new Set())}
            >
              <MdOutlineCancel />
              <div>{_('Cancel')}</div>
            </button>
          </div>
        </div>
      )}

      {shelfMenuId && menuShelf && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={closeAll} />
          <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-2 shadow-xl'>
            <h3 className='text-base-content/70 line-clamp-1 px-3 py-2 text-center text-sm font-bold'>
              {menuShelf.name}
            </h3>
            <div className='mt-1 flex flex-col'>
              {(
                [
                  ['rename', _('Rename shelf')],
                  ['sort', _('Shelf sorting')],
                  ['addBooks', _('Add more books')],
                  ['delete', _('Delete current shelf')],
                ] as [ShelfMenuAction, string][]
              ).map(([action, label]) => (
                <button
                  key={action}
                  type='button'
                  className={clsx(
                    'hover:bg-base-200 rounded-lg px-4 py-3 text-start text-base',
                    action === 'delete' && 'text-red-500',
                  )}
                  onClick={() => {
                    const shelf = menuShelf;
                    setShelfMenuId(null);
                    if (action === 'rename') openRename(shelf);
                    else if (action === 'sort') setSortMenuId(shelf.id);
                    else if (action === 'addBooks') setPickerShelfId(shelf.id);
                    else setConfirmDeleteId(shelf.id);
                  }}
                >
                  {label}
                </button>
              ))}
              <button
                type='button'
                className='text-base-content/60 hover:bg-base-200 mt-1 rounded-lg px-4 py-3 text-start text-base'
                onClick={closeAll}
              >
                {_('Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {sortMenuId &&
        (() => {
          const shelf = shelves.find((s) => s.id === sortMenuId);
          if (!shelf) return null;
          return (
            <div className='fixed inset-0 z-50 flex items-center justify-center'>
              <div className='absolute inset-0 bg-black/50' onClick={() => setSortMenuId(null)} />
              <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-2 shadow-xl'>
                <h3 className='text-base-content/70 px-3 py-2 text-center text-sm font-bold'>
                  {_('Shelf sorting')}
                </h3>
                <div className='mt-1 flex flex-col'>
                  {(
                    [
                      ['title', _('Sort by title')],
                      ['author', _('Sort by author')],
                      ['lastRead', _('Sort by last read')],
                      ['added', _('Sort by date added')],
                    ] as ['title' | 'author' | 'lastRead' | 'added', string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type='button'
                      className='hover:bg-base-200 rounded-lg px-4 py-3 text-start text-base'
                      onClick={() => handleSort(shelf, mode)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type='button'
                    className='text-base-content/60 hover:bg-base-200 mt-1 rounded-lg px-4 py-3 text-start text-base'
                    onClick={() => setSortMenuId(null)}
                  >
                    {_('Cancel')}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {editor && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={() => setEditor(null)} />
          <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-6 shadow-xl'>
            <h3 className='text-center text-lg font-bold'>
              {editor.kind === 'create' ? _('Create shelf') : _('Rename shelf')}
            </h3>
            <input
              ref={editorInputRef}
              type='text'
              value={editorName}
              placeholder={_('Shelf name')}
              onChange={(e) => setEditorName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitEditor();
                if (e.key === 'Escape') setEditor(null);
                e.stopPropagation();
              }}
              className='input input-ghost eink-bordered border-base-200 mt-4 w-full border px-3'
            />
            <div className='mt-6 flex justify-center gap-8'>
              <button type='button' className='btn btn-ghost' onClick={() => setEditor(null)}>
                {_('Cancel')}
              </button>
              <button
                type='button'
                className='btn btn-primary'
                disabled={!editorName.trim()}
                onClick={submitEditor}
              >
                {_('Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteId && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={() => setConfirmDeleteId(null)} />
          <div className='modal-box bg-base-100 w-[92vw] max-w-sm rounded-2xl p-6 shadow-xl'>
            <h3 className='text-center text-lg font-bold'>{_('Delete shelf?')}</h3>
            <p className='text-base-content/60 mt-2 text-center text-sm'>
              {_('Books will remain in your library.')}
            </p>
            <div className='mt-6 flex justify-center gap-8'>
              <button
                type='button'
                className='btn btn-ghost'
                onClick={() => setConfirmDeleteId(null)}
              >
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

      {pickerShelf && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <div className='absolute inset-0 bg-black/50' onClick={() => setPickerShelfId(null)} />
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
              <button
                type='button'
                className='btn btn-ghost'
                onClick={() => setPickerShelfId(null)}
              >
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
