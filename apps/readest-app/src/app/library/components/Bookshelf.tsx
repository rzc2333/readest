import LibraryEmptyState from './LibraryEmptyState';
import clsx from 'clsx';
import { MdManageSearch } from 'react-icons/md';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOverlayScrollbars } from 'overlayscrollbars-react';
import 'overlayscrollbars/overlayscrollbars.css';
import { Book, BooksGroup, type LibrarySearchConfig, ReadingStatus } from '@/types/book';
import { LibraryGroupByType, LibrarySortByType, LibraryViewModeType } from '@/types/settings';
import { useEnv } from '@/context/EnvContext';
import { useThemeStore } from '@/store/themeStore';
import { useAutoFocus } from '@/hooks/useAutoFocus';
import { useSettingsStore } from '@/store/settingsStore';
import { isAbsBookOrphaned, useABSServerStore } from '@/store/absServerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { selectActiveBookDownloadProgress, useTransferStore } from '@/store/transferStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useMedianPageDurationsSecs } from '@/hooks/useMedianPageDurationSecs';
import { useBookshelfDate } from '@/hooks/useBookshelfDate';
import { navigateToLibrary, navigateToReader, showReaderWindow } from '@/utils/nav';
import {
  canRemoveFromDeviceOnly,
  createBookFilter,
  createBookSorter,
  ensureLibraryGroupByType,
  expandBookshelfSelection,
  getCommonGroupName,
  resolveCurrentShelfBooks,
  selectAbsOfflineBooks,
  selectDownloadableBooks,
  withReadingStatus,
} from '../utils/libraryUtils';
import { readBookshelves } from '@/services/bookshelves/state';
import {
  assignBookshelfOwnership,
  evaluateBookshelves,
  matchBookshelves,
} from '@/services/bookshelves/evaluate';
import {
  getGlobalBookshelfSort,
  resolveBookshelfSort,
  resolveBookshelfMetadataSort,
  resolveLibrarySortOrder,
} from '@/services/bookshelves/sorting';
import {
  getActiveBookshelfGroupBy,
  resolveBookshelfGroupBy,
} from '@/services/bookshelves/grouping';
import { updateBookshelf } from '@/services/bookshelves/persistence';
import { saveBookshelfGroupChanges } from '@/services/bookshelves/groupChanges';
import {
  bookshelfItemId,
  bookshelfOrderScope,
  groupDroppedBook,
  moveBookshelfItem,
  moveBookshelfItemToParent,
  renameBookshelfGroupOrder,
  renameBookshelfOrderTimes,
  mergeBookshelfVisibleOrder,
} from '@/services/bookshelves/ordering';
import { presentBookshelf } from '@/services/bookshelves/presentation';
import type { BookshelfDefinition } from '@/types/bookshelf';
import { resolveBookshelfLayout } from '@/services/bookshelves/definitions';
import BookshelfStream, { type ShelfSection } from './BookshelfStream';
import { eventDispatcher } from '@/utils/event';
import { getLocalBookFilename } from '@/utils/book';
import { MIMETYPES, EXTS } from '@/libs/document';
import { makeSafeFilename } from '@/utils/misc';
import { md5Fingerprint } from '@/utils/md5';
import { isTauriAppPlatform } from '@/services/environment';
import { isLocalSendEnabled } from '@/services/localsend/devicePrefs';
import { splitLibraryOpenIds } from '@/utils/audiobook';

import { useSpatialNavigation } from '../hooks/useSpatialNavigation';
import DeleteConfirmAlert from '@/components/DeleteConfirmAlert';
import Spinner from '@/components/Spinner';
import ModalPortal from '@/components/ModalPortal';
import BookshelfItem from './BookshelfItem';
import { BookshelfDragDrop, BookshelfDragItem, type BookshelfDrop } from './BookshelfDragDrop';
import SelectModeActions from './SelectModeActions';
import BookSettingsModal from './BookSettingsModal';
import ShareBookDialog from './ShareBookDialog';
import { createCollectionPack, READEST_PACK_MIME } from '@/services/pack/packService';
import { useAuth } from '@/context/AuthContext';
import TaggingModal from './TaggingModal';
import SetStatusAlert from './SetStatusAlert';
import { useOpenBook } from '../hooks/useOpenBook';
import LibrarySearchResults from './LibrarySearchResults';
import {
  createCustomShelf,
  getCustomShelves,
  getShelvedBookHashes,
  persistCustomShelves,
} from '@/services/customShelves';
import { ShelfActionSheet, ShelfMenuSheet, ShelfNameSheet, ShelfSortSheet } from './ShelfSheets';
import { MdAdd, MdClose, MdMoreVert } from 'react-icons/md';

export interface ContentSearchRequest {
  query: string;
  config: LibrarySearchConfig;
}

interface BookshelfProps {
  libraryBooks: Book[];
  isSelectMode: boolean;
  isSelectAll: boolean;
  isSelectNone: boolean;
  onScrollerRef: (el: HTMLDivElement | null) => void;
  handleImportBooks: (anchor: HTMLElement) => void;
  handleBookDownload: (
    book: Book,
    options?: { redownload?: boolean; queued?: boolean; silent?: boolean },
  ) => Promise<boolean>;
  handleBookUpload: (book: Book, syncBooks?: boolean) => Promise<boolean>;
  handleBookDelete: (book: Book, syncBooks?: boolean) => Promise<boolean>;
  handleBookPurge: (book: Book, syncBooks?: boolean) => Promise<boolean>;
  handleBookDeleteLocalCopy: (book: Book, syncBooks?: boolean) => Promise<boolean>;
  handleSetSelectMode: (selectMode: boolean) => void;
  handleShowDetailsBook: (book: Book) => void;
  handleLibraryNavigation: (targetGroup: string, shelfId?: string) => void;
  handlePushLibrary: () => Promise<void>;
  /** Direct (non-queued) downloads only; queue transfers are read from the store. */
  booksTransferProgress: { [key: string]: number };
  contentSearch: ContentSearchRequest | null;
  onSearchContents: () => void;
  onSearchProgress?: (value: number | null) => void;
  /** Rendered inside the same scroll container as the books (e.g. reading cards + weekly note). */
  header?: React.ReactNode;
}

const DEFAULT_FOOTER_HEIGHT = 34;

const Bookshelf: React.FC<BookshelfProps> = ({
  libraryBooks,
  isSelectMode,
  isSelectAll,
  isSelectNone,
  onScrollerRef,
  handleImportBooks,
  handleBookUpload,
  handleBookDownload,
  handleBookDelete,
  handleBookPurge,
  handleBookDeleteLocalCopy,
  handleSetSelectMode,
  handleShowDetailsBook,
  handleLibraryNavigation,
  handlePushLibrary,
  booksTransferProgress,
  contentSearch,
  onSearchContents,
  onSearchProgress,
  header,
}) => {
  const _ = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { envConfig, appService } = useEnv();
  const { settings } = useSettingsStore();
  const { safeAreaInsets } = useThemeStore();

  const groupId = searchParams?.get('group') || '';
  const shelfId = searchParams?.get('shelf') || '';
  const activeShelfId = shelfId || 'default';
  const queryTerm = searchParams?.get('q')?.trim() || null;
  // Tag/subject links and legacy `?group=` deep links carry no shelf, so the
  // group spans the whole library instead of Default's filters and exclusions
  // (which own every audiobook and podcast).
  const unscopedGroup = !!groupId && !shelfId;
  const storedDefinitions = useMemo(
    () => readBookshelves(settings),
    [
      settings.bookshelves,
      settings.libraryViewMode,
      settings.libraryHideCovers,
      settings.libraryCoverFit,
      settings.librarySkeuomorphicCovers,
      settings.librarySortBy,
      settings.librarySortAscending,
      settings.libraryThenSortBy,
      settings.libraryThenSortAscending,
      settings.libraryRecentShelfEnabled,
      settings.libraryGroupBy,
      settings.librarySortByAuto,
    ],
  );
  const globalSort = useMemo(
    () => getGlobalBookshelfSort(settings, searchParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      settings.libraryGroupBy,
      settings.librarySortBy,
      settings.librarySortCustom,
      settings.librarySortByAuto,
      settings.librarySortAscending,
      settings.libraryThenSortBy,
      settings.libraryThenSortAscending,
      settings.librarySortOrder,
      searchParams,
    ],
  );
  const globalSortOrder = useMemo(
    () =>
      Array.isArray(settings.librarySortOrder) && settings.librarySortOrder.length > 0
        ? resolveLibrarySortOrder(settings, globalSort, searchParams)
        : undefined,
    [settings, globalSort, searchParams],
  );
  const definitions = useMemo(
    () => {
      const def = storedDefinitions.find((s) => s.id === 'default') ?? storedDefinitions[0];
      if (!def) return [];
      return [
        {
          ...def,
          enabled: true,
          exclusive: false,
          includeExclusiveBooks: true,
          filters: { type: 'group' as const, match: 'all' as const, children: [] },
          useGlobalGrouping: false,
          groupBy: LibraryGroupByType.None,
          // Custom order is excluded by the shelf schema; fall back to the
          // metadata sort so the single flat shelf always validates.
          sort:
            resolveBookshelfSort(def, globalSort).by === LibrarySortByType.Custom
              ? { ...globalSort, by: LibrarySortByType.Updated }
              : resolveBookshelfSort(def, globalSort),
        },
      ];
    },
    [storedDefinitions, globalSort],
  );
  const defaultShelf = definitions.find((s) => s.id === 'default')!;
  const viewMode = searchParams?.get('view') || settings.libraryViewMode;
  const globalGroupBy = ensureLibraryGroupByType(
    searchParams?.get('groupBy'),
    settings.libraryGroupBy,
  );
  const groupBy = getActiveBookshelfGroupBy(settings, searchParams);
  // Inside a series the breadcrumb names it, so each cover only needs its number.
  const showSeriesIndex = !!groupId && !queryTerm && groupBy === LibraryGroupByType.Series;
  const activeShelf = definitions.find((s) => s.id === activeShelfId);
  // Reading pace loads only when Time Remaining is rank 1 or 2 (mirrored into
  // by/thenBy). The saved list always holds every criterion, so checking all of
  // it would query reading statistics on every library load; deeper ranks use
  // the default pace.
  const showTimeRemaining = queryTerm
    ? globalSort.by === 'timeRemaining' || globalSort.thenBy === 'timeRemaining'
    : definitions.some((s) => {
        const sort = resolveBookshelfMetadataSort(s);
        return s.enabled && (sort.by === 'timeRemaining' || sort.thenBy === 'timeRemaining');
      });

  const [loading, setLoading] = useState(false);
  const [showSelectModeActions, setShowSelectModeActions] = useState(false);
  const [selectModeActionsHeight, setSelectModeActionsHeight] = useState(0);
  const [bookIdsToDelete, setBookIdsToDelete] = useState<string[]>([]);
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);
  const [showStatusAlert, setShowStatusAlert] = useState(false);
  const [tagBookHashes, setTagBookHashes] = useState<string[] | null>(null);
  const [settingsBook, setSettingsBook] = useState<Book | null>(null);
  // Koodo-style shelves page: a view of the library, not a dialog, so the
  // home long-press selection and its action bar work here unchanged.
  const [shelfView, setShelfView] = useState(false);
  const [shelfMenuOpen, setShelfMenuOpen] = useState(false);
  const [nameSheet, setNameSheet] = useState<null | { kind: 'create' | 'rename'; shelfId?: string }>(
    null,
  );
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [actionSheetId, setActionSheetId] = useState<string | null>(null);
  const [confirmShelfDeleteId, setConfirmShelfDeleteId] = useState<string | null>(null);
  const [importBookUrl] = useState(searchParams?.get('url') || '');

  // Bumped by each deletion run and by Cancel; a run stops once it is stale.
  const deletionRunRef = useRef(0);
  const selectAllAppliedRef = useRef(false);
  const isImportingBook = useRef(false);
  const parentAfterMove = useRef<{ groupId: string; parent: string } | null>(null);
  const autofocusRef = useAutoFocus<HTMLDivElement>();
  useSpatialNavigation(autofocusRef);

  const { setCurrentBookshelf, setLibrary, updateBooks } = useLibraryStore();
  const { setSelectedBooks, getSelectedBooks, toggleSelectedBook } = useLibraryStore();
  // The raw Set from the store: its identity only changes when the selection
  // does, so memos keyed on it stay stable across unrelated re-renders
  // (getSelectedBooks() allocates a fresh array per call).
  const { selectedBooks: selectedBookSet } = useLibraryStore();
  const { getGroupName } = useLibraryStore();

  const uiLanguage = localStorage?.getItem('i18nextLng') || '';

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(window.location.search);
      const wasInsideGroup = !!params.get('group');

      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === '') {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      });

      if (params.get('sort') === LibrarySortByType.Updated) params.delete('sort');
      if (params.get('order') === 'desc') params.delete('order');
      if (params.get('thenOrder') === 'asc') params.delete('thenOrder');
      if (params.get('groupBy') === LibraryGroupByType.Group) params.delete('groupBy');
      if (params.get('cover') === 'crop') params.delete('cover');
      if (params.get('view') === 'grid') params.delete('view');

      const newParamString =
        params.toString() || (wasInsideGroup && updates['group'] === null ? 'group=' : '');
      const currentParamString = window.location.search.slice(1);

      if (newParamString !== currentParamString) {
        navigateToLibrary(router, newParamString);
      }
    },
    [router, searchParams],
  );

  // ABS books whose server row hasn't reached this device (or was removed)
  // can't stream, have no cover source, and can't be opened — hide them from
  // every shelf derivation (grid, groups, recent shelf, search). They stay in
  // the store and keep syncing; they reappear the moment the server row
  // lands. `absServers` and `settings.absServers` are deps because the orphan
  // check reads the server store with a settings fallback, both of which
  // hydrate asynchronously after the cached library first renders. Keying on
  // the one settings field it reads keeps unrelated settings writes from
  // re-filtering and re-sorting every shelf.
  const absServers = useABSServerStore((state) => state.servers);
  const shelvedHashes = useMemo(() => getShelvedBookHashes(settings), [settings.customShelves]);
  const visibleBooks = useMemo(
    () =>
      libraryBooks.filter(
        (book) => !book.deletedAt && !isAbsBookOrphaned(book) && !shelvedHashes.has(book.hash),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [libraryBooks, absServers, settings.absServers, shelvedHashes],
  );

  const filteredBooks = useMemo(() => {
    const bookFilter = createBookFilter(queryTerm);
    return queryTerm ? visibleBooks.filter((book) => bookFilter(book)) : visibleBooks;
  }, [visibleBooks, queryTerm]);

  const manualGroupName = groupBy === LibraryGroupByType.Group ? getGroupName(groupId) : undefined;
  const pageDurations = useMedianPageDurationsSecs(libraryBooks, showTimeRemaining);
  const today = useBookshelfDate(definitions);
  const rawMatches = useMemo(
    () => matchBookshelves(visibleBooks, definitions, today),
    [visibleBooks, definitions, today],
  );
  const ownership = useMemo(
    () => assignBookshelfOwnership(definitions, rawMatches),
    [definitions, rawMatches],
  );
  const results = useMemo(
    () =>
      evaluateBookshelves(
        visibleBooks,
        definitions,
        uiLanguage,
        pageDurations,
        rawMatches,
        ownership,
        globalSortOrder,
      ),
    [visibleBooks, definitions, uiLanguage, pageDurations, rawMatches, ownership, globalSortOrder],
  );
  // Searching book contents inside an opened group stays inside that group,
  // read from the same shelf the group was opened from.
  const contentSearchBooks = useMemo(() => {
    if (!groupId) return visibleBooks;
    const shelfBooks = unscopedGroup
      ? visibleBooks
      : (results.find((r) => r.definition.id === activeShelfId)?.books ?? []);
    return resolveCurrentShelfBooks(shelfBooks, groupBy, groupId, manualGroupName);
  }, [visibleBooks, results, groupId, unscopedGroup, activeShelfId, groupBy, manualGroupName]);
  const sections = useMemo<ShelfSection[]>(() => {
    // Search is a flat view of every eligible library book, independent of all shelves.
    if (queryTerm)
      return [
        {
          definition: {
            ...defaultShelf,
            name: _('Search results'),
            sort: globalSort,
            layout: viewMode === 'list' ? 'list' : 'grid',
          },
          items: [...filteredBooks].sort(
            createBookSorter(
              globalSort.by,
              uiLanguage,
              globalSort.thenBy,
              globalSort.ascending,
              globalSort.thenAscending,
              pageDurations,
              globalSortOrder,
            ),
          ),
        },
      ];
    return (
      unscopedGroup
        ? [
            {
              definition: defaultShelf,
              books: visibleBooks,
              matching: visibleBooks.length,
              excluded: 0,
            },
          ]
        : results.filter((r) => !groupId || r.definition.id === activeShelfId)
    )
      .map((result) => {
        const definition: BookshelfDefinition = {
          ...result.definition,
          layout: resolveBookshelfLayout(result.definition, viewMode),
        };
        // Legacy group links have no shelf and use their URL/global grouping.
        if (groupId) {
          definition.useGlobalGrouping = false;
          definition.groupBy = groupBy;
        }
        return {
          definition,
          hideHeading: definition.id === 'default',
          items: presentBookshelf(
            { ...result, definition },
            { libraryGroupBy: globalGroupBy },
            uiLanguage,
            pageDurations,
            groupId,
            manualGroupName,
            globalSortOrder,
          ),
        };
      })
      .filter((section) => section.items.length > 0);
  }, [
    results,
    queryTerm,
    filteredBooks,
    defaultShelf,
    viewMode,
    groupId,
    activeShelfId,
    unscopedGroup,
    visibleBooks,
    groupBy,
    globalGroupBy,
    globalSort,
    globalSortOrder,
    uiLanguage,
    pageDurations,
    manualGroupName,
    _,
  ]);
  const sortedBookshelfItems = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  );
  const currentShelfBooks = useMemo(
    () => [
      ...new Map(
        sortedBookshelfItems
          .flatMap((item) => ('books' in item ? item.books : [item]))
          .map((book) => [book.hash, book]),
      ).values(),
    ],
    [sortedBookshelfItems],
  );
  useEffect(() => {
    // A search with no hits filters the group down to nothing; that must not
    // throw the user back to the library root.
    if (!groupId || queryTerm) return;
    if (!unscopedGroup && !activeShelf?.enabled) updateUrlParams({ group: null, shelf: null });
    else if (currentShelfBooks.length === 0) {
      const slash = manualGroupName?.lastIndexOf('/') ?? -1;
      const parent =
        parentAfterMove.current?.groupId === groupId
          ? parentAfterMove.current.parent
          : slash > 0
            ? manualGroupName!.slice(0, slash)
            : '';
      parentAfterMove.current = null;
      updateUrlParams({
        group: parent ? md5Fingerprint(parent) : null,
        shelf: parent ? shelfId : null,
      });
    }
  }, [
    groupId,
    queryTerm,
    unscopedGroup,
    activeShelf?.enabled,
    currentShelfBooks.length,
    updateUrlParams,
    manualGroupName,
    shelfId,
  ]);

  useEffect(() => {
    const onAdded = () => handleSetSelectMode(false);
    eventDispatcher.on('added-to-shelf', onAdded);
    return () => eventDispatcher.off('added-to-shelf', onAdded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const show = () => {
      setShelfView(true);
      eventDispatcher.dispatch('custom-shelves-view', { open: true });
    };
    eventDispatcher.on('show-custom-shelves', show);
    return () => {
      eventDispatcher.off('show-custom-shelves', show);
      eventDispatcher.dispatch('custom-shelves-view', { open: false });
    };
  }, []);

  useEffect(() => {
    if (isImportingBook.current) return;
    isImportingBook.current = true;

    if (importBookUrl && appService) {
      const importBook = async () => {
        console.log('Importing book from URL:', importBookUrl);
        const book = await appService.importBook(importBookUrl, libraryBooks);
        if (book) {
          setLibrary(libraryBooks);
          appService.saveLibraryBooks(libraryBooks);
          navigateToReader(router, [book.hash]);
        }
      };
      importBook();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importBookUrl, appService]);

  useEffect(() => {
    setCurrentBookshelf(currentShelfBooks);
  }, [currentShelfBooks, setCurrentBookshelf]);

  const toggleSelection = useCallback(
    (id: string, group?: BooksGroup) => {
      if (group) {
        // Read the live selection: memoized cards keep the `toggleSelection`
        // closure from when select mode was entered, so a captured
        // `selectedBookSet` would replace the selection with a stale snapshot.
        const selected = useLibraryStore.getState().selectedBooks;
        const allSelected = group.books.every((book) => selected.has(book.hash));
        const next = new Set(selected);
        for (const book of group.books) {
          if (allSelected) next.delete(book.hash);
          else next.add(book.hash);
        }
        setSelectedBooks([...next]);
      } else toggleSelectedBook(id);
    },
    [toggleSelectedBook, setSelectedBooks],
  );

  const openSelectedBooks = () => {
    handleSetSelectMode(false);
    const { audiobookHash, readerIds, droppedAudiobooks } = splitLibraryOpenIds(
      getSelectedBooks(),
      (hash) => libraryBooks.find((book) => book.hash === hash),
    );
    if (audiobookHash) {
      router.push(`/player?id=${audiobookHash}`);
      return;
    }
    if (droppedAudiobooks) {
      eventDispatcher.dispatch('toast', {
        message: _('Audiobooks open in the player'),
        type: 'info',
      });
    }
    if (readerIds.length === 0) return;
    if (appService?.hasWindow && settings.openBookInNewWindow) {
      showReaderWindow(appService, readerIds);
    } else {
      setTimeout(() => setLoading(true), 200);
      navigateToReader(router, readerIds);
    }
  };

  const openBookDetails = () => {
    handleSetSelectMode(false);
    const selectedBooks = getSelectedBooks();
    const book = libraryBooks.find((book) => book.hash === selectedBooks[0]);
    if (book) {
      handleShowDetailsBook(book);
    }
  };

  const openBookSettings = () => {
    const selectedBooks = getSelectedBooks();
    const book = libraryBooks.find((book) => book.hash === selectedBooks[0]);
    if (book) setSettingsBook(book);
  };

  // `bookIdsToDelete` always holds book hashes by the time we get here —
  // group ids are expanded into their constituent hashes at intake (see
  // `deleteSelectedBooks` and `handleDeleteBooksIntent`), so a top-level
  // folder is now resolved against the rendered group's `books` rollup,
  // which already includes nested sub-folder books.
  const getBooksToDelete = () => {
    const wanted = new Set(bookIdsToDelete);
    return filteredBooks.filter((book) => wanted.has(book.hash) && !book.deletedAt);
  };

  const runDeletion = async (
    books: Book[],
    deleteBook: (book: Book, syncBooks?: boolean) => Promise<boolean>,
  ) => {
    const run = ++deletionRunRef.current;
    const concurrency = 20;

    for (let i = 0; i < books.length && run === deletionRunRef.current; i += concurrency) {
      const batch = books.slice(i, i + concurrency);
      await Promise.all(batch.map((book) => deleteBook(book, false)));
    }
    handlePushLibrary();
    // Cancel already closed this run's alert, and a newer run owns the one
    // that may be open now.
    if (run !== deletionRunRef.current) return;
    setSelectedBooks([]);
    setShowDeleteAlert(false);
    setShowSelectModeActions(true);
  };

  // Toggling "purge all reading data" on the confirmation routes the whole
  // batch through the purge path, which also wipes each book's reading-data
  // sidecars (config/nav) instead of leaving the metadata folder behind.
  const confirmDelete = (purgeData: boolean) =>
    runDeletion(getBooksToDelete(), purgeData ? handleBookPurge : handleBookDelete);

  // "Remove from Device Only" (#7318) skips the selected books that would be
  // left with no copy anywhere, or that have nothing on this device.
  const confirmDeleteLocalCopies = () =>
    runDeletion(getBooksToDelete().filter(canRemoveFromDeviceOnly), handleBookDeleteLocalCopy);

  const deleteSelectedBooks = () => {
    // Expand any group ids in the selection into the book hashes they
    // visually represent — `generateBookshelfItems` rolls nested-folder
    // books into the parent group, and we want every one of them queued
    // for deletion, not just the books whose own `groupId` happens to
    // match the top-level group's id.
    setBookIdsToDelete(expandBookshelfSelection(getSelectedBooks(), sortedBookshelfItems));
    setShowSelectModeActions(false);
    setShowDeleteAlert(true);
  };

  const addSelectedToShelf = () => {
    const hashes = expandBookshelfSelection(getSelectedBooks(), sortedBookshelfItems);
    // The dialog is a modal overlay at the page level, so the action bar can
    // stay put — cancelling then leaves the user exactly where they were.
    void eventDispatcher.dispatch('show-add-to-shelf', { bookHashes: hashes });
  };

  const tagSelectedBooks = () => {
    setTagBookHashes(expandBookshelfSelection(getSelectedBooks(), sortedBookshelfItems));
    setShowSelectModeActions(false);
  };

  const showStatusSelection = () => {
    setShowSelectModeActions(false);
    setShowStatusAlert(true);
  };

  const sendSelectedBook = async () => {
    // "Send" hands the actual book file (epub/pdf/...) to the OS share
    // sheet (UIActivityViewController on iOS, Intent.ACTION_SEND on
    // Android, NSSharingServicePicker on macOS) so the user can fire it
    // off to Mail / Messages / WeChat / AirDrop / etc. Backed by
    // tauri-plugin-sharekit via appService.saveFile({ share: true }).
    //
    // This is intentionally distinct from the per-item "Share Book"
    // context menu, which uploads the book to the readest backend and
    // generates a public link. "Send" is offline file egress; "Share
    // Book" is remote collaboration. They share zero infra.
    //
    // Linux has no system share sheet, and Windows is intentionally
    // disabled (issue #4343 — WebView2's native share UI blocks the main
    // thread waiting on cancel/complete callbacks that may never fire).
    // We hide the button entirely on those platforms (see sendEnabled
    // in the JSX) so users don't see an action that can't be honoured.

    const ids = getSelectedBooks();
    if (ids.length !== 1) return;
    const book = filteredBooks.find((b) => b.hash === ids[0]);
    if (!book || !appService) return;

    // Anchor the macOS share popover to the selected book's cover, not
    // to the Send button — the user just tapped/clicked the book, so
    // their visual focus is on the cover. We look the cover up via the
    // `data-book-hash` attribute that BookshelfItem stamps on its root
    // div. The rect must be captured *before* setShowSelectModeActions
    // tears the popup down (the bookshelf itself stays mounted, but we
    // still want to grab it up front to keep the share-call site
    // simple). preferredEdge='bottom' maps to NSMinYEdge, which in
    // WKWebView's flipped coord space is the rect's top edge, so the
    // popover renders above the cover (and only auto-flips below when
    // there's no room above). On iOS / Android the share sheet is modal
    // and ignores sharePosition, so this work is harmless there.
    const coverEl = document.querySelector<HTMLElement>(`[data-book-hash="${book.hash}"]`);
    const anchorRect = coverEl?.getBoundingClientRect();
    const sharePosition = anchorRect
      ? {
          x: anchorRect.left + anchorRect.width / 2,
          y: anchorRect.top + anchorRect.height / 2,
          preferredEdge: 'bottom' as const,
        }
      : undefined;

    setShowSelectModeActions(false);
    handleSetSelectMode(false);

    try {
      // Resolve the file the same way bookContent.resolveBookContentSource
      // does, but via the public AppService surface (the underlying `fs`
      // is protected): managed copy under Books/<hash>/ first, then the
      // device-local in-place import path. Cloud-only books or remote
      // URL books can't be shared without first downloading them.
      const managedPath = getLocalBookFilename(book);
      let path: string;
      let base: 'Books' | 'None';
      if (await appService.exists(managedPath, 'Books')) {
        path = managedPath;
        base = 'Books';
      } else if (book.filePath && (await appService.exists(book.filePath, 'None'))) {
        path = book.filePath;
        base = 'None';
      } else {
        eventDispatcher.dispatch('toast', {
          type: 'warning',
          message: _('Book file is not available locally'),
          timeout: 2500,
        });
        return;
      }
      const ext = EXTS[book.format] ?? 'bin';
      const mimeType = MIMETYPES[book.format]?.[0] ?? 'application/octet-stream';
      const baseName = makeSafeFilename(book.sourceTitle || book.title || book.hash);
      const shareFilename = `${baseName}.${ext}`;

      // Native (Tauri) only — the Share button is hidden on web because
      // browsers can't surface a real "share to <app>" sheet for an
      // arbitrary local file. Hand the already-on-disk file straight to
      // the OS share sheet via `options.filePath`. Without it,
      // saveFile() falls back to writing a temp copy under
      // BaseDirectory.Temp, which on Android resolves to
      // /data/local/tmp/ — the app sandbox has no write permission
      // there and the call fails with EACCES ("failed to open file at
      // path: /data/local/tmp/...epub Permission denied (os error
      // 13)"). Passing the absolute path also avoids re-buffering the
      // whole epub/pdf into memory just to have saveFile write it back
      // to disk.
      const absoluteFilePath = await appService.resolveFilePath(path, base);
      // `null` content: there's nothing to write — the file already lives at
      // `filePath`, which the native share path reads directly.
      await appService.saveFile(shareFilename, null, {
        share: true,
        mimeType,
        filePath: absoluteFilePath,
        sharePosition,
      });
    } catch (err) {
      console.error('Failed to send book file:', err);
      eventDispatcher.dispatch('toast', {
        type: 'error',
        message: _('Failed to send book'),
        timeout: 2500,
      });
    }
  };

  const sendSelectedNearby = () => {
    const ids = expandBookshelfSelection(getSelectedBooks(), sortedBookshelfItems);
    const books = ids
      .map((id) => filteredBooks.find((book) => book.hash === id))
      .filter((book): book is Book => !!book);
    if (books.length === 0) return;
    setShowSelectModeActions(false);
    handleSetSelectMode(false);

    // Several books from one group travel as a .rbooks pack so the receiver
    // restores the group; a single book is sent as itself.
    const collectionName = books.length > 1 ? getCommonGroupName(books) : undefined;

    eventDispatcher.dispatch('localsend-send-books', {
      books,
      asPack: !!collectionName,
      collectionName,
    });
  };

  const handlePackSelectedBooks = async () => {
    if (!appService) return;
    const ids = expandBookshelfSelection(getSelectedBooks(), sortedBookshelfItems);
    const books = ids
      .map((id) => filteredBooks.find((book) => book.hash === id))
      .filter((book): book is Book => !!book);
    if (books.length === 0) return;

    setShowSelectModeActions(false);
    handleSetSelectMode(false);

    eventDispatcher.dispatch('toast', {
      type: 'info',
      message: _('Creating package for {{count}} book(s)...', { count: books.length }),
      timeout: 3000,
    });

    try {
      const result = await createCollectionPack(appService, books, getCommonGroupName(books));
      if (!result) {
        eventDispatcher.dispatch('toast', {
          type: 'warning',
          message: _('No local files available to pack'),
          timeout: 3000,
        });
        return;
      }

      if (result.count < books.length) {
        eventDispatcher.dispatch('toast', {
          type: 'warning',
          message: _('{{count}} book(s) omitted (file not available locally)', {
            count: books.length - result.count,
          }),
          timeout: 4000,
        });
      }

      const saved = await appService.saveFile(result.filename, result.data, {
        mimeType: READEST_PACK_MIME,
      });
      if (!saved) return;

      eventDispatcher.dispatch('toast', {
        type: 'success',
        message: _('Exported {{filename}}', { filename: result.filename }),
        timeout: 3000,
      });
    } catch (err) {
      console.error('Failed to create book pack:', err);
      eventDispatcher.dispatch('toast', {
        type: 'error',
        message: _('Failed to export package'),
        timeout: 3000,
      });
    }
  };

  const updateBooksStatus = async (status: ReadingStatus | undefined) => {
    const selectedIds = getSelectedBooks();
    const booksToUpdate: Book[] = [];

    for (const id of selectedIds) {
      const book = filteredBooks.find((b) => b.hash === id);
      if (book) {
        booksToUpdate.push(withReadingStatus(book, status));
      }
    }

    if (booksToUpdate.length > 0) {
      await updateBooks(envConfig, booksToUpdate);
    }

    setSelectedBooks([]);
    setShowStatusAlert(false);
    setShowSelectModeActions(true);
  };

  const selectedBookObjects = useMemo(() => {
    const hashes = expandBookshelfSelection(getSelectedBooks(), sortedBookshelfItems);
    return hashes
      .map((hash) => filteredBooks.find((book) => book.hash === hash))
      .filter((book): book is Book => !!book);
  }, [selectedBookSet, filteredBooks, sortedBookshelfItems, getSelectedBooks]);
  const allPinned = selectedBookObjects.length > 0 && selectedBookObjects.every((book) => book.pinned);

  const togglePinSelectedBooks = async () => {
    if (selectedBookObjects.length === 0) return;
    const pin = !allPinned;
    const updated = selectedBookObjects.map((book) => ({
      ...book,
      pinned: pin,
      updatedAt: Date.now(),
    }));
    await updateBooks(envConfig, updated);
  };

  const handleUpdateReadingStatus = useCallback(
    async (book: Book, status: ReadingStatus | undefined) => {
      const updatedBook = withReadingStatus(book, status);
      await updateBooks(envConfig, [updatedBook]);
    },
    [envConfig, updateBooks],
  );

  const handleDeleteBooksIntent = (event: CustomEvent) => {
    const { ids } = event.detail;
    setBookIdsToDelete(ids);
    setShowSelectModeActions(false);
    setShowDeleteAlert(true);
  };

  useEffect(() => {
    if (isSelectMode) {
      setShowSelectModeActions(true);
      if (isSelectAll) {
        // `isSelectAll` stays latched until select mode or navigation clears
        // it, so applying it again whenever the shelves recompute would undo
        // the user's manual unticks. Honour each request once.
        if (!selectAllAppliedRef.current) {
          selectAllAppliedRef.current = true;
          setSelectedBooks(currentShelfBooks.map((book) => book.hash));
        }
        return;
      }
      selectAllAppliedRef.current = false;
      if (isSelectNone) {
        setSelectedBooks([]);
      }
    } else {
      selectAllAppliedRef.current = false;
      setSelectedBooks([]);
      setShowSelectModeActions(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSelectMode, isSelectAll, isSelectNone, currentShelfBooks]);

  useEffect(() => {
    eventDispatcher.on('delete-books', handleDeleteBooksIntent);
    return () => {
      eventDispatcher.off('delete-books', handleDeleteBooksIntent);
    };
  }, []);

  const { user } = useAuth();
  const [shareDialogBook, setShareDialogBook] = useState<Book | null>(null);

  useEffect(() => {
    const handleShareIntent = (event: CustomEvent) => {
      const book = (event.detail as { book?: Book } | undefined)?.book;
      if (!book) return;
      if (!user) {
        // Logged-out users can't share their own files; route through the
        // login flow instead. The /auth route preserves a return path.
        eventDispatcher.dispatch('toast', {
          type: 'info',
          message: _('Sign in to share books'),
          timeout: 2500,
        });
        return;
      }
      setShareDialogBook(book);
    };
    eventDispatcher.on('show-share-dialog', handleShareIntent);
    return () => {
      eventDispatcher.off('show-share-dialog', handleShareIntent);
    };
  }, [user, _]);

  // OverlayScrollbars + Virtuoso integration: Virtuoso manages its own
  // scroller; OverlayScrollbars wraps it for overlay scrollbar rendering.
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [initialize, osInstance] = useOverlayScrollbars({
    defer: true,
    options: { scrollbars: { autoHide: 'scroll', visibility: 'hidden' } },
    events: {
      initialized(instance) {
        const { viewport } = instance.elements();
        viewport.style.overflowX = 'var(--os-viewport-overflow-x)';
        viewport.style.overflowY = 'var(--os-viewport-overflow-y)';
      },
    },
  });

  useEffect(() => {
    // Use the stream's immediate wrapper so OS keeps the viewport inside the
    // measured container instead of moving it beside an empty full-width div.
    const root = scroller?.parentElement;
    if (scroller && root) {
      initialize({ target: root, elements: { viewport: scroller } });
    }
    return () => osInstance()?.destroy();
  }, [scroller, initialize, osInstance]);

  // Expose the Virtuoso scroller to the parent for pull-to-refresh & scroll save.
  const handleScrollerRef = useCallback(
    (el: HTMLElement | Window | null) => {
      const div = el instanceof HTMLElement ? el : null;
      setScroller(div);
      onScrollerRef(div as HTMLDivElement | null);
    },
    [onScrollerRef],
  );

  const selectedBooks = getSelectedBooks();

  // Bulk download (#5244): a selected group stands in for every book it shows,
  // which is how a 300-book folder gets onto a new device in one action. Only
  // worth computing while the select-mode bar is up.
  const downloadableBooks = isSelectMode
    ? selectDownloadableBooks(selectedBooks, sortedBookshelfItems, filteredBooks)
    : [];
  // Audiobookshelf audiobooks have no cloud copy; Download keeps them on the
  // device instead (#6256), which needs a native filesystem.
  const absOfflineBooks =
    isSelectMode && isTauriAppPlatform()
      ? selectAbsOfflineBooks(selectedBooks, sortedBookshelfItems, filteredBooks)
      : [];

  const downloadSelectedBooks = async () => {
    const books = downloadableBooks;
    if (books.length === 0 && absOfflineBooks.length === 0) return;
    handleSetSelectMode(false);
    // The library page owns the premium gate (useAbsOfflineDownload).
    if (absOfflineBooks.length > 0) {
      eventDispatcher.dispatch('abs-offline-download', { books: absOfflineBooks });
    }
    if (books.length === 0) return;
    // One summary up front rather than a toast per book: the Readest Cloud
    // path returns as soon as each book is queued, but a file backend
    // actually fetches them, and either way the user needs immediate feedback
    // that the batch started.
    eventDispatcher.dispatch('toast', {
      type: 'info',
      timeout: 2000,
      message: _('Downloading {{count}} book(s)', { count: books.length }),
    });
    // Batched like the bulk delete path so a file backend isn't hit with
    // hundreds of simultaneous fetches.
    const concurrency = 20;
    let failed = 0;
    for (let i = 0; i < books.length; i += concurrency) {
      const batch = books.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map((book) => handleBookDownload(book, { queued: true, silent: true })),
      );
      failed += results.filter((ok) => !ok).length;
    }
    if (failed > 0) {
      eventDispatcher.dispatch('toast', {
        type: 'error',
        message: _('Failed to download {{count}} book(s)', { count: failed }),
      });
    }
  };

  const { openBook } = useOpenBook({ setLoading, handleBookDownload });
  const openSearchResult = useCallback(
    (book: Book, cfi: string) => openBook(book, cfi, { highlightSearchResult: true }),
    [openBook],
  );

  const dropPending = useRef(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const dragDisabled =
    isSelectMode || savingOrder || !!queryTerm || !!contentSearch?.query.trim() || !appService;
  const handleBookshelfDrop = useCallback(
    async ({ source, target, shelf, mode }: BookshelfDrop) => {
      if (dropPending.current) return;
      const section = sections.find((section) => section.definition.id === shelf.id);
      if (!section) return;
      dropPending.current = true;
      setSavingOrder(true);
      try {
        const grouping = resolveBookshelfGroupBy(shelf, globalGroupBy);
        const parent = grouping === 'group' ? manualGroupName || '' : groupId;
        const scope = bookshelfOrderScope(grouping, parent);
        if (mode === 'parent') {
          if (grouping !== 'group' || !manualGroupName) return;
          const moved = moveBookshelfItemToParent(
            source,
            manualGroupName,
            useLibraryStore.getState().library,
          );
          if (!moved?.books.length) return;
          const parentScope = bookshelfOrderScope('group', moved.parent);
          const result = unscopedGroup
            ? { definition: shelf, books: visibleBooks, matching: visibleBooks.length, excluded: 0 }
            : results.find((result) => result.definition.id === shelf.id);
          const parentItems = result
            ? presentBookshelf(
                { ...result, definition: shelf },
                { libraryGroupBy: globalGroupBy },
                uiLanguage,
                pageDurations,
                moved.parent ? md5Fingerprint(moved.parent) : '',
                moved.parent,
              )
            : [];
          const base = readBookshelves(useSettingsStore.getState().settings);
          const names = useLibraryStore
            .getState()
            .getGroups()
            .map((group) => group.name);
          const draft = base.map((current): BookshelfDefinition => {
            const renamed =
              moved.oldGroupName && moved.newGroupName
                ? renameBookshelfGroupOrder(
                    current.manualOrder,
                    names,
                    moved.oldGroupName,
                    moved.newGroupName,
                  )
                : current.manualOrder;
            const renamedTimes =
              moved.oldGroupName && moved.newGroupName
                ? renameBookshelfOrderTimes(
                    current.manualOrderUpdatedAt,
                    moved.oldGroupName,
                    moved.newGroupName,
                  )
                : current.manualOrderUpdatedAt;
            if (current.id !== shelf.id)
              return renamed === current.manualOrder
                ? current
                : { ...current, manualOrder: renamed, manualOrderUpdatedAt: renamedTimes };
            const manualOrder = { ...renamed };
            if (shelf.sort.by === 'custom') {
              if (renamed?.[scope])
                manualOrder[scope] = mergeBookshelfVisibleOrder(
                  section.items,
                  renamed[scope],
                ).filter((id) => id !== bookshelfItemId(source) && id !== moved.itemId);
              // The moved item lands right after the group it left.
              const order = mergeBookshelfVisibleOrder(parentItems, renamed?.[parentScope]).filter(
                (id) => id !== moved.itemId,
              );
              const group = order.indexOf(`g:${md5Fingerprint(manualGroupName)}`);
              order.splice(group < 0 ? order.length : group + 1, 0, moved.itemId);
              manualOrder[parentScope] = order;
            }
            return {
              ...current,
              manualOrder,
              manualOrderUpdatedAt: renamedTimes,
            };
          });
          parentAfterMove.current = { groupId, parent: moved.parent };
          await saveBookshelfGroupChanges(envConfig, base, draft, moved.books);
          return;
        }
        const grouped =
          mode === 'group' && 'hash' in source && grouping === 'group'
            ? groupDroppedBook(
                source,
                target,
                useLibraryStore.getState().library,
                _('Untitled Group'),
                parent,
              )
            : null;
        const update = (current: BookshelfDefinition): BookshelfDefinition => {
          if (grouped && (shelf.sort.by !== 'custom' || !current.manualOrder?.[scope]))
            return current;
          let order = moveBookshelfItem(
            section.items,
            shelf.sort.by === 'custom' ? current.manualOrder?.[scope] : undefined,
            bookshelfItemId(source),
            bookshelfItemId(target),
            mode === 'after',
          );
          if (grouped) {
            const destination =
              'books' in target ? bookshelfItemId(target) : `g:${grouped.groupId}`;
            order = order
              .filter((id) => id !== bookshelfItemId(source))
              .map((id) => (id === bookshelfItemId(target) ? destination : id));
          }
          return {
            ...current,
            useGlobalSort: false,
            customSortFallback:
              shelf.sort.by === 'custom' ? current.customSortFallback : shelf.sort,
            sort: { by: 'custom', ascending: true, thenBy: 'none', thenAscending: true },
            manualOrder: { ...current.manualOrder, [scope]: order },
            manualOrderUpdatedAt: grouped
              ? current.manualOrderUpdatedAt
              : {
                  ...current.manualOrderUpdatedAt,
                  [scope]: Date.now(),
                },
          };
        };
        if (grouped) {
          const base = readBookshelves(useSettingsStore.getState().settings);
          const draft = base.map((current) =>
            current.id === shelf.id ? update(current) : current,
          );
          await saveBookshelfGroupChanges(envConfig, base, draft, grouped.books);
        } else await updateBookshelf(envConfig, shelf.id, update);
      } catch {
        parentAfterMove.current = null;
        eventDispatcher.dispatch('toast', {
          type: 'error',
          message: _('Failed to save bookshelves.'),
        });
      } finally {
        dropPending.current = false;
        setSavingOrder(false);
      }
    },
    [
      sections,
      globalGroupBy,
      manualGroupName,
      groupId,
      envConfig,
      results,
      unscopedGroup,
      visibleBooks,
      uiLanguage,
      pageDurations,
      _,
    ],
  );

  // Cover transfer overlay progress for every book on screen, from both
  // sources: queued downloads live in the transfer store, direct ones in
  // `booksTransferProgress`. Merged on read so neither has to reconcile
  // against the other's lifecycle, and so the recent strip and the grid
  // cannot disagree about the same book. Selecting `transfers` keeps the
  // subscription off the store's unrelated UI fields.
  const transfers = useTransferStore((state) => state.transfers);
  const transferProgress = useMemo(
    () => ({ ...selectActiveBookDownloadProgress(transfers), ...booksTransferProgress }),
    [transfers, booksTransferProgress],
  );

  // Reserve enough trailing space for the fixed select-mode action bar so the
  // last book scrolls clear of it (#5175). `selectModeActionsHeight` already
  // includes the bar's safe-area padding and is 0 whenever the bar is hidden,
  // so the baseline breathing room applies at all other times.
  const footerHeight =
    selectModeActionsHeight > 0
      ? selectModeActionsHeight + DEFAULT_FOOTER_HEIGHT
      : DEFAULT_FOOTER_HEIGHT;

  const renderBookshelfItem = useCallback(
    (item: Book | BooksGroup, mode: LibraryViewModeType, shelf: BookshelfDefinition) => (
      <BookshelfDragItem
        item={item}
        shelf={shelf}
        disabled={dragDisabled || shelf.sort.by !== 'custom'}
      >
        <BookshelfItem
          dragEnabled={!dragDisabled && shelf.sort.by === 'custom'}
          item={item}
          mode={mode}
          coverFit={shelf.coverFit || 'crop'}
          skeuomorphicCovers={shelf.skeuomorphicCovers}
          showPageCount={shelf.showPageCount}
          coverOnly={!!shelf.coverOnly && mode === 'grid'}
          isSelectMode={isSelectMode}
          itemSelected={
            'hash' in item
              ? selectedBookSet.has(item.hash)
              : item.books.every((book) => selectedBookSet.has(book.hash)) ||
                selectedBookSet.has(item.id)
          }
          setLoading={setLoading}
          toggleSelection={(id) => toggleSelection(id, 'books' in item ? item : undefined)}
          handleGroupBooks={addSelectedToShelf}
          handleBookUpload={handleBookUpload}
          handleBookDownload={handleBookDownload}
          handleBookDelete={handleBookDelete}
          handleSetSelectMode={handleSetSelectMode}
          handleShowDetailsBook={handleShowDetailsBook}
          handleLibraryNavigation={(group) => handleLibraryNavigation(group, shelf.id)}
          handleUpdateReadingStatus={handleUpdateReadingStatus}
          transferProgress={'hash' in item ? (transferProgress[item.hash] ?? null) : null}
          showTimeRemaining={
            resolveBookshelfMetadataSort(shelf).by === 'timeRemaining' ||
            resolveBookshelfMetadataSort(shelf).thenBy === 'timeRemaining'
          }
          showSeriesIndex={showSeriesIndex}
        />
      </BookshelfDragItem>
    ),
    [
      isSelectMode,
      selectedBookSet,
      toggleSelection,
      addSelectedToShelf,
      handleBookUpload,
      handleBookDownload,
      handleBookDelete,
      handleSetSelectMode,
      handleShowDetailsBook,
      handleLibraryNavigation,
      handleUpdateReadingStatus,
      transferProgress,
      showSeriesIndex,
      dragDisabled,
    ],
  );
  const customShelves = useMemo(() => getCustomShelves(settings), [settings.customShelves]);
  const shelvedBooks = useMemo(() => {
    const byHash = new Map(
      libraryBooks.filter((book) => !book.deletedAt).map((book) => [book.hash, book]),
    );
    return customShelves.map((shelf) => ({
      shelf,
      books: shelf.bookHashes
        .map((hash) => byHash.get(hash))
        .filter((book): book is Book => !!book),
    }));
  }, [customShelves, libraryBooks]);

  const closeShelfView = () => {
    setShelfView(false);
    eventDispatcher.dispatch('custom-shelves-view', { open: false });
    handleSetSelectMode(false);
  };

  const submitShelfName = (name: string) => {
    if (!nameSheet) return;
    const next =
      nameSheet.kind === 'create'
        ? [...customShelves, createCustomShelf(name)]
        : customShelves.map((shelf) =>
            shelf.id === nameSheet.shelfId ? { ...shelf, name } : shelf,
          );
    void persistCustomShelves(envConfig, settings, next);
    setNameSheet(null);
  };

  const deleteShelf = (id: string) => {
    void persistCustomShelves(
      envConfig,
      settings,
      customShelves.filter((shelf) => shelf.id !== id),
    );
    setConfirmShelfDeleteId(null);
  };

  const removeSelectedFromShelves = () => {
    const hashes = getSelectedBooks();
    void persistCustomShelves(
      envConfig,
      settings,
      customShelves.map((shelf) => ({
        ...shelf,
        bookHashes: shelf.bookHashes.filter((hash) => !hashes.includes(hash)),
      })),
    );
    handleSetSelectMode(false);
  };

  const renderShelfBook = (book: Book) => (
    <BookshelfItem
      key={book.hash}
      dragEnabled={false}
      item={book}
      mode='grid'
      coverFit={defaultShelf.coverFit || 'crop'}
      skeuomorphicCovers={defaultShelf.skeuomorphicCovers}
      showPageCount={defaultShelf.showPageCount}
      isSelectMode={isSelectMode}
      itemSelected={selectedBookSet.has(book.hash)}
      setLoading={setLoading}
      toggleSelection={(id) => toggleSelection(id)}
      handleGroupBooks={addSelectedToShelf}
      handleBookUpload={handleBookUpload}
      handleBookDownload={handleBookDownload}
      handleBookDelete={handleBookDelete}
      handleSetSelectMode={handleSetSelectMode}
      handleShowDetailsBook={handleShowDetailsBook}
      handleLibraryNavigation={(group) => handleLibraryNavigation(group)}
      handleUpdateReadingStatus={handleUpdateReadingStatus}
      transferProgress={transferProgress[book.hash] ?? null}
      showTimeRemaining={false}
    />
  );

  const shelfViewContent = (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div
        className='flex items-center justify-between gap-2 px-4 pb-1 pt-2'
        style={{
          paddingTop: `${(safeAreaInsets?.top || 0) + 8}px`,
        }}
      >
        <h2 className='text-2xl font-bold'>{_('Shelves')}</h2>
        <div className='flex shrink-0 items-center gap-1'>
          <button
            type='button'
            aria-label={_('Bookshelf actions')}
            className='btn btn-ghost btn-circle h-10 min-h-10 w-10'
            onClick={() => setShelfMenuOpen(true)}
          >
            <MdMoreVert size={20} />
          </button>
          <button
            type='button'
            aria-label={_('Close')}
            className='btn btn-ghost btn-circle h-10 min-h-10 w-10'
            onClick={closeShelfView}
          >
            <MdClose size={20} />
          </button>
        </div>
      </div>
      <div className='scroll-container min-h-0 flex-1 overflow-y-auto px-3 pb-6'>
        {shelvedBooks.length ? (
          <div className='flex flex-col gap-5'>
            {shelvedBooks.map(({ shelf, books }) => (
              <section key={shelf.id}>
                <div className='mb-2 flex items-center justify-between gap-2 px-1'>
                  <div className='flex min-w-0 items-baseline gap-2'>
                    <h3 className='truncate text-lg font-bold'>{shelf.name}</h3>
                    <span className='text-base-content/45 text-xs'>
                      {_('{{count}} books in total', { count: books.length })}
                    </span>
                  </div>
                  <button
                    type='button'
                    aria-label={_('More actions')}
                    className='btn btn-ghost btn-circle h-8 min-h-8 w-8 shrink-0'
                    onClick={() => setActionSheetId(shelf.id)}
                  >
                    <MdMoreVert size={18} />
                  </button>
                </div>
                <div className='bg-base-100 eink-bordered border-base-200/60 rounded-2xl border p-4'>
                  {books.length ? (
                    <div className='grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-6 lg:grid-cols-8'>
                      {books.map(renderShelfBook)}
                    </div>
                  ) : (
                    <p className='text-base-content/45 py-6 text-center text-sm'>
                      {_('Empty shelf')}
                    </p>
                  )}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className='flex flex-col items-center gap-4 py-24 text-center'>
            <p className='text-base-content/55 text-sm'>{_('No shelves yet')}</p>
            <button
              type='button'
              className='btn btn-primary btn-sm'
              onClick={() => setNameSheet({ kind: 'create' })}
            >
              <MdAdd className='size-4' />
              {_('Create shelf')}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // The big plus import tile was removed: importing lives in the search bar.
  const importTile = undefined;
  const importAction = undefined;

  return (
    <div
      ref={autofocusRef}
      tabIndex={-1}
      role='main'
      aria-label={_('Bookshelf')}
      className='bookshelf flex min-h-0 grow flex-col focus:outline-hidden'
    >
      {!contentSearch?.query.trim() && queryTerm && (
        <div className='flex shrink-0 justify-center px-4 pb-2'>
          <button
            type='button'
            onClick={onSearchContents}
            className={clsx(
              'eink-bordered border-base-200 bg-base-100 hover:border-base-300 hover:bg-base-300/40',
              'text-base-content/80 hover:text-base-content not-eink:transition-colors',
              'flex h-9 items-center gap-2 rounded-lg border px-4 text-sm font-medium duration-150',
              'focus-visible:ring-base-content/15 focus-visible:outline-hidden focus-visible:ring-2',
            )}
          >
            <MdManageSearch aria-hidden='true' className='h-5 w-5' />
            {_('Search in book contents')}
          </button>
        </div>
      )}
      {shelfView ? (
        shelfViewContent
      ) : !visibleBooks.length ? (
        <div className='flex min-h-0 flex-1 items-center-safe justify-center overflow-y-auto p-6'>
          <LibraryEmptyState onImport={handleImportBooks} />
        </div>
      ) : contentSearch?.query.trim() && appService ? (
        <LibrarySearchResults
          appService={appService}
          books={contentSearchBooks}
          query={contentSearch.query.trim()}
          config={contentSearch.config}
          onSelectResult={openSearchResult}
          onProgress={onSearchProgress}
        />
      ) : (
        // The OverlayScrollbars root and the search results are siblings on
        // purpose: OS decorates this subtree with its own DOM, and letting
        // React swap children inside it caused NotFoundError crashes on
        // WebKit when a search was cleared.
        <div className='relative min-h-0 flex-1'>
          <BookshelfDragDrop
            sections={sections}
            groupBy={globalGroupBy}
            disabled={dragDisabled}
            onDrop={handleBookshelfDrop}
            parentGroupName={manualGroupName}
          >
            <BookshelfStream
              scrollKey={searchParams?.toString() ?? ''}
              pageNavigation={!!settings.globalViewSettings?.isEink}
              hidePageButtons={settings.hideBookshelfPageButtons}
              navigationBottomInset={
                selectModeActionsHeight ||
                (appService?.hasSafeAreaInset ? (safeAreaInsets?.bottom || 0) * 0.33 : 0)
              }
              pageDurations={pageDurations}
              sections={sections}
              autoColumns={settings.libraryAutoColumns}
              fixedColumns={settings.libraryColumns}
              footerHeight={footerHeight}
              importAction={importAction}
              importTile={importTile}
              header={header}
              renderItem={renderBookshelfItem}
              onScrollerRef={handleScrollerRef}
            />
          </BookshelfDragDrop>
        </div>
      )}
      {loading && (
        <div className='fixed inset-0 z-50 flex items-center justify-center'>
          <Spinner loading />
        </div>
      )}
      {!tagBookHashes && isSelectMode && showSelectModeActions && (
        <SelectModeActions
          selectedBooks={selectedBooks}
          safeAreaBottom={safeAreaInsets?.bottom || 0}
          onHeightChange={setSelectModeActionsHeight}
          // Native send targets: iOS, Android, macOS — route through
          // tauri-plugin-sharekit (UIActivityViewController /
          // Intent.ACTION_SEND / NSSharingServicePicker). Linux has no
          // system share sheet, Windows WebView2 share UI is disabled
          // upstream (issue #4343 — deadlocks the main thread), and web
          // browsers don't expose a real "send file to <app>" sheet, so
          // the button is hidden on those platforms.
          sendEnabled={
            !!appService &&
            (appService.isIOSApp || appService.isAndroidApp || appService.isMacOSApp)
          }
          sendNearbyEnabled={isTauriAppPlatform() && isLocalSendEnabled()}
          onSendNearby={sendSelectedNearby}
          canDownload={downloadableBooks.length + absOfflineBooks.length > 0}
          onOpen={openSelectedBooks}
          onGroup={addSelectedToShelf}
          onTag={tagSelectedBooks}
          onDetails={openBookDetails}
          onBookSettings={openBookSettings}
          onStatus={showStatusSelection}
          onDownload={downloadSelectedBooks}
          onSend={sendSelectedBook}
          onPack={handlePackSelectedBooks}
          onRemoveFromShelf={shelfView ? removeSelectedFromShelves : undefined}
          onPin={togglePinSelectedBooks}
          allPinned={allPinned}
          onDelete={deleteSelectedBooks}
          onCancel={() => handleSetSelectMode(false)}
        />
      )}
      {settingsBook && (
        <ModalPortal showOverlay={false}>
          <BookSettingsModal book={settingsBook} isOpen onClose={() => setSettingsBook(null)} />
        </ModalPortal>
      )}
      {shelfMenuOpen && (
        <ShelfMenuSheet
          onCreate={() => {
            setShelfMenuOpen(false);
            setNameSheet({ kind: 'create' });
          }}
          onSort={() => {
            setShelfMenuOpen(false);
            setSortSheetOpen(true);
          }}
          onCancel={() => setShelfMenuOpen(false)}
        />
      )}
      {nameSheet && (
        <ShelfNameSheet
          mode={nameSheet.kind}
          initialName={
            nameSheet.kind === 'rename'
              ? (customShelves.find((shelf) => shelf.id === nameSheet.shelfId)?.name ?? '')
              : ''
          }
          onCancel={() => setNameSheet(null)}
          onSubmit={submitShelfName}
        />
      )}
      {sortSheetOpen && (
        <ShelfSortSheet
          shelves={customShelves}
          onCancel={() => setSortSheetOpen(false)}
          onConfirm={(ordered) => {
            void persistCustomShelves(envConfig, settings, ordered);
            setSortSheetOpen(false);
          }}
        />
      )}
      {actionSheetId &&
        (() => {
          const shelf = customShelves.find((s) => s.id === actionSheetId);
          if (!shelf) return null;
          return (
            <ShelfActionSheet
              shelf={shelf}
              onRename={() => {
                setActionSheetId(null);
                setNameSheet({ kind: 'rename', shelfId: shelf.id });
              }}
              onDelete={() => {
                setActionSheetId(null);
                setConfirmShelfDeleteId(shelf.id);
              }}
              onCancel={() => setActionSheetId(null)}
            />
          );
        })()}
      {confirmShelfDeleteId && (
        <div
          className={clsx('delete-alert fixed bottom-0 left-0 right-0 z-50 flex justify-center')}
          style={{ paddingBottom: `${(safeAreaInsets?.bottom || 0) + 16}px` }}
        >
          <DeleteConfirmAlert
            title={_('Delete shelf?')}
            message={_('Books will remain in your library.')}
            onCancel={() => setConfirmShelfDeleteId(null)}
            onConfirm={() => deleteShelf(confirmShelfDeleteId)}
          />
        </div>
      )}
      {tagBookHashes && (
        <ModalPortal>
          <TaggingModal
            libraryBooks={libraryBooks}
            bookHashes={tagBookHashes}
            onCancel={() => {
              setTagBookHashes(null);
              setShowSelectModeActions(true);
            }}
            onConfirm={() => {
              setTagBookHashes(null);
              handleSetSelectMode(false);
            }}
          />
        </ModalPortal>
      )}
      {showDeleteAlert && (
        <div
          className={clsx('delete-alert fixed bottom-0 left-0 right-0 z-50 flex justify-center')}
          style={{
            paddingBottom: `${(safeAreaInsets?.bottom || 0) + 16}px`,
          }}
        >
          <DeleteConfirmAlert
            title={_('Confirm Deletion')}
            message={_('Are you sure to delete {{count}} selected book(s)?', {
              count: getBooksToDelete().length,
            })}
            showPurgeToggle
            deviceOnlyCount={getBooksToDelete().filter(canRemoveFromDeviceOnly).length}
            onCancel={() => {
              deletionRunRef.current++;
              setShowDeleteAlert(false);
              setShowSelectModeActions(true);
            }}
            onConfirm={confirmDelete}
            onConfirmDeviceOnly={confirmDeleteLocalCopies}
          />
        </div>
      )}
      {showStatusAlert && (
        <SetStatusAlert
          selectedCount={getSelectedBooks().length}
          safeAreaBottom={safeAreaInsets?.bottom || 0}
          onCancel={() => {
            setShowStatusAlert(false);
            setShowSelectModeActions(true);
          }}
          onUpdateStatus={updateBooksStatus}
        />
      )}
      <ShareBookDialog
        isOpen={!!shareDialogBook}
        book={shareDialogBook}
        onClose={() => setShareDialogBook(null)}
      />
    </div>
  );
};

export default Bookshelf;
