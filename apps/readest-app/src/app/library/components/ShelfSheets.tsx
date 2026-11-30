import clsx from 'clsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { MdArrowBackIosNew, MdArrowForwardIos, MdDragIndicator } from 'react-icons/md';

import { CustomShelf } from '@/types/settings';
import { useTranslation } from '@/hooks/useTranslation';
import { useThemeStore } from '@/store/themeStore';
import { useResponsiveSize } from '@/hooks/useResponsiveSize';
import { getDirFromUILanguage } from '@/utils/rtl';

const SheetPortal: React.FC<{ children: React.ReactNode; onBackdrop?: () => void; full?: boolean }> = ({
  children,
  onBackdrop,
  full,
}) => (
  <div
    data-capture-blocking-overlay='true'
    className={clsx(
      'fixed inset-0 isolate z-[120] flex justify-center bg-black/50',
      full ? 'items-stretch' : 'items-end',
    )}
    style={{ transform: 'translateZ(0)' }}
  >
    <button
      type='button'
      aria-label='Dismiss'
      tabIndex={-1}
      className='absolute inset-0 cursor-default'
      onClick={onBackdrop}
    />
    <div className={clsx('relative w-full', !full && 'max-w-lg')}>{children}</div>
  </div>
);

const safeAreaTop = (): number => useThemeStore.getState().safeAreaInsets?.top ?? 0;

interface ShelfNameSheetProps {
  mode: 'create' | 'rename';
  initialName: string;
  onCancel: () => void;
  onSubmit: (name: string) => void;
}

/** Koodo-style bottom sheet for naming a shelf: handle, centered title, one input, footer actions. */
export const ShelfNameSheet: React.FC<ShelfNameSheetProps> = ({
  mode,
  initialName,
  onCancel,
  onSubmit,
}) => {
  const _ = useTranslation();
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 120);
    return () => clearTimeout(timer);
  }, []);

  return (
    <SheetPortal onBackdrop={onCancel}>
      <div
        className='bg-base-100 eink-bordered relative w-full rounded-t-2xl border-t px-5 pb-6 sm:max-w-lg'
        style={{ paddingTop: `${Math.max(safeAreaTop(), 8)}px` }}
      >
        <div className='flex justify-center py-2'>
          <div className='bg-base-content/25 h-1 w-10 rounded-full' />
        </div>
        <h3 className='mt-2 text-center text-lg font-bold'>
          {mode === 'create' ? _('Create shelf') : _('Rename shelf')}
        </h3>
        <input
          ref={inputRef}
          type='text'
          value={name}
          placeholder={_('Please enter shelf name')}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && name.trim()) onSubmit(name.trim());
            e.stopPropagation();
          }}
          className='input eink-bordered border-base-200 bg-base-200/60 mt-5 h-12 w-full rounded-xl border px-4 text-base outline-hidden!'
        />
        <div className='mt-6 flex items-center justify-end gap-3'>
          <button type='button' className='btn btn-ghost' onClick={onCancel}>
            {_('Cancel')}
          </button>
          <button
            type='button'
            className='btn-contrast btn'
            disabled={!name.trim()}
            onClick={() => onSubmit(name.trim())}
          >
            {_('Confirm')}
          </button>
        </div>
      </div>
    </SheetPortal>
  );
};

interface ShelfMenuSheetProps {
  onCreate: () => void;
  onSort: () => void;
  onCancel: () => void;
}

/** The shelves-page overflow menu: create a shelf and reorder shelves. */
export const ShelfMenuSheet: React.FC<ShelfMenuSheetProps> = ({ onCreate, onSort, onCancel }) => {
  const _ = useTranslation();
  return (
    <SheetPortal onBackdrop={onCancel}>
      <div
        className='bg-base-100 eink-bordered w-full rounded-t-2xl border-t px-3 pb-6 sm:max-w-lg'
        style={{ paddingTop: `${Math.max(safeAreaTop(), 8)}px` }}
      >
        <div className='flex justify-center py-2'>
          <div className='bg-base-content/25 h-1 w-10 rounded-full' />
        </div>
        <button
          type='button'
          className='hover:bg-base-200 text-base-content w-full rounded-xl px-4 py-3.5 text-start text-base'
          onClick={onCreate}
        >
          {_('Create shelf')}
        </button>
        <button
          type='button'
          className='hover:bg-base-200 text-base-content w-full rounded-xl px-4 py-3.5 text-start text-base'
          onClick={onSort}
        >
          {_('Shelf sorting')}
        </button>
        <button
          type='button'
          className='text-base-content/60 hover:bg-base-200 mt-1 w-full rounded-xl px-4 py-3.5 text-start text-base'
          onClick={onCancel}
        >
          {_('Cancel')}
        </button>
      </div>
    </SheetPortal>
  );
};

interface ShelfActionSheetProps {
  shelf: CustomShelf;
  onRename: () => void;
  onDelete: () => void;
  onCancel: () => void;
}

/** The per-shelf overflow menu: rename and delete the shelf. */
export const ShelfActionSheet: React.FC<ShelfActionSheetProps> = ({
  shelf,
  onRename,
  onDelete,
  onCancel,
}) => {
  const _ = useTranslation();
  return (
    <SheetPortal onBackdrop={onCancel}>
      <div
        className='bg-base-100 eink-bordered w-full rounded-t-2xl border-t px-3 pb-6 sm:max-w-lg'
        style={{ paddingTop: `${Math.max(safeAreaTop(), 8)}px` }}
      >
        <div className='flex justify-center py-2'>
          <div className='bg-base-content/25 h-1 w-10 rounded-full' />
        </div>
        <p className='text-base-content/55 line-clamp-1 px-2 pb-2 text-center text-sm'>
          {shelf.name}
        </p>
        <button
          type='button'
          className='hover:bg-base-200 text-base-content w-full rounded-xl px-4 py-3.5 text-start text-base'
          onClick={onRename}
        >
          {_('Rename shelf')}
        </button>
        <button
          type='button'
          className='w-full rounded-xl px-4 py-3.5 text-start text-base text-red-500 hover:bg-base-200'
          onClick={onDelete}
        >
          {_('Delete current shelf')}
        </button>
        <button
          type='button'
          className='text-base-content/60 hover:bg-base-200 mt-1 w-full rounded-xl px-4 py-3.5 text-start text-base'
          onClick={onCancel}
        >
          {_('Cancel')}
        </button>
      </div>
    </SheetPortal>
  );
};

interface SortableShelfRowProps {
  shelf: CustomShelf;
  iconSize: number;
  isRtl: boolean;
}

const SortableShelfRow: React.FC<SortableShelfRowProps> = ({ shelf, iconSize }) => {
  const _ = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: shelf.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform ? { ...transform, x: 0 } : null), transition }}
      className={clsx(
        'bg-base-100 eink-bordered border-base-200/60 flex items-center justify-between gap-2 rounded-2xl border px-5 py-4',
        isDragging && 'z-10 relative shadow-lg',
      )}
    >
      <span className='line-clamp-1 min-w-0 flex-1 text-base'>{shelf.name}</span>
      <button
        type='button'
        data-dnd-sortable-handle='true'
        aria-label={_('Drag to reorder {{label}}', { label: shelf.name })}
        title={_('Drag to reorder')}
        className='text-base-content/45 hover:text-base-content flex shrink-0 cursor-grab touch-none items-center justify-center pe-1 ps-2 active:cursor-grabbing'
        {...attributes}
        {...listeners}
      >
        <MdDragIndicator size={iconSize} aria-hidden='true' />
      </button>
    </div>
  );
};

interface ShelfSortSheetProps {
  shelves: CustomShelf[];
  onCancel: () => void;
  onConfirm: (ordered: CustomShelf[]) => void;
}

/** Full-screen Koodo-style shelf reordering page: back / title / 确认, drag rows to reorder. */
export const ShelfSortSheet: React.FC<ShelfSortSheetProps> = ({ shelves, onCancel, onConfirm }) => {
  const _ = useTranslation();
  const iconSize = useResponsiveSize(20);
  const handleSize = useResponsiveSize(20);
  const { safeAreaInsets } = useThemeStore();
  const [isRtl] = useState(() => getDirFromUILanguage() === 'rtl');
  const [draft, setDraft] = useState<CustomShelf[]>(shelves);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const changed = useMemo(
    () => draft.map((s) => s.id).join() !== shelves.map((s) => s.id).join(),
    [draft, shelves],
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraft((prev) => {
      const from = prev.findIndex((s) => s.id === active.id);
      const to = prev.findIndex((s) => s.id === over.id);
      return arrayMove(prev, from, to);
    });
  };

  return (
    <SheetPortal full>
      <div className='bg-base-200 flex w-full max-w-3xl flex-col'>
        <div
          className='flex min-h-14 items-center justify-between px-2'
          style={{ paddingTop: `${safeAreaInsets?.top || 0}px` }}
        >
          <button
            type='button'
            aria-label={_('Back')}
            className='btn btn-ghost btn-circle h-10 min-h-10 w-10'
            onClick={onCancel}
          >
            {isRtl ? <MdArrowForwardIos size={iconSize} /> : <MdArrowBackIosNew size={iconSize} />}
          </button>
          <h1 className='min-w-0 flex-1 truncate text-center text-base font-bold'>
            {_('Shelf sorting')}
          </h1>
          <button
            type='button'
            className={clsx('btn btn-ghost min-w-14 text-primary', !changed && 'btn-disabled')}
            onClick={() => onConfirm(draft)}
            disabled={!changed}
          >
            {_('Confirm')}
          </button>
        </div>
        <div className='scroll-container min-h-0 flex-1 overflow-y-auto px-4 pb-6'>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={draft.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <div className='flex flex-col gap-3'>
                {draft.map((shelf) => (
                  <SortableShelfRow
                    key={shelf.id}
                    shelf={shelf}
                    iconSize={handleSize}
                    isRtl={isRtl}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      </div>
    </SheetPortal>
  );
};
