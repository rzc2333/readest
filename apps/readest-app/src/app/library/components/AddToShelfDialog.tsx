import clsx from 'clsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MdAdd, MdCheck } from 'react-icons/md';

import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { useTranslation } from '@/hooks/useTranslation';
import { eventDispatcher } from '@/utils/event';
import Dialog from '@/components/Dialog';
import { addBooksToShelves, createCustomShelf, getCustomShelves, persistCustomShelves } from '@/services/customShelves';

interface AddToShelfPayload {
  bookHashes: string[];
}

/** Select existing shelves and/or create a new one, then add the given books. */
const AddToShelfDialog: React.FC = () => {
  const _ = useTranslation();
  const { envConfig } = useEnv();
  const { settings } = useSettingsStore();
  const [open, setOpen] = useState(false);
  const [bookHashes, setBookHashes] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newShelfName, setNewShelfName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const show = (event: CustomEvent) => {
      const payload = (event.detail ?? {}) as AddToShelfPayload;
      setBookHashes(payload.bookHashes ?? []);
      setSelectedIds([]);
      setNewShelfName('');
      setOpen(true);
    };
    eventDispatcher.on('show-add-to-shelf', show);
    return () => eventDispatcher.off('show-add-to-shelf', show);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const shelves = useMemo(() => getCustomShelves(settings), [settings.customShelves]);

  const toggle = (id: string) =>
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );

  const handleConfirm = () => {
    const name = newShelfName.trim();
    let ids = [...selectedIds];
    if (name) {
      const shelf = createCustomShelf(name);
      ids.push(shelf.id);
      void persistCustomShelves(envConfig, settings, [...shelves, shelf]).then(() => {
        if (ids.length) void addBooksToShelves(envConfig, useSettingsStore.getState().settings, ids, bookHashes);
      });
    } else if (ids.length) {
      void addBooksToShelves(envConfig, settings, ids, bookHashes);
    }
    setOpen(false);
    eventDispatcher.dispatch('added-to-shelf');
  };

  return (
    <Dialog
      isOpen={open}
      title={_('Select shelf')}
      onClose={() => setOpen(false)}
      boxClassName='w-[92vw] max-w-md'
      contentClassName='px-4! py-3!'
    >
      <div className='flex min-h-0 flex-col'>
        <p className='text-base-content/60 mb-3 text-sm'>
          {_('{{count}} books selected', { count: bookHashes.length })}
        </p>
        <div className='scroll-container max-h-[45vh] min-h-0 overflow-y-auto'>
          {shelves.length ? (
            <div className='flex flex-col gap-1'>
              {shelves.map((shelf) => {
                const checked = selectedIds.includes(shelf.id);
                return (
                  <button
                    key={shelf.id}
                    type='button'
                    role='checkbox'
                    aria-checked={checked}
                    onClick={() => toggle(shelf.id)}
                    className={clsx(
                      'hover:bg-base-200 flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-start',
                      checked && 'bg-base-200',
                    )}
                  >
                    <span className='truncate text-sm'>{shelf.name}</span>
                    <span className='flex items-center gap-2'>
                      <span className='text-base-content/60 text-xs'>
                        {_('{{count}} books', { count: shelf.bookHashes.length })}
                      </span>
                      {checked && <MdCheck className='text-primary size-5' />}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className='text-base-content/60 py-4 text-center text-sm'>{_('No shelves yet')}</p>
          )}
        </div>
        <label className='text-base-content/60 mt-4 mb-1 ps-1 text-xs'>{_('Create shelf')}</label>
        <input
          ref={inputRef}
          type='text'
          value={newShelfName}
          placeholder={_('Please enter shelf name')}
          onChange={(e) => setNewShelfName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleConfirm();
            e.stopPropagation();
          }}
          className='input input-ghost eink-bordered border-base-200 w-full border px-3 text-sm outline-hidden!'
        />
        <div className='mt-5 flex justify-end gap-6'>
          <button type='button' className='btn btn-ghost' onClick={() => setOpen(false)}>
            {_('Cancel')}
          </button>
          <button
            type='button'
            className='btn btn-primary'
            disabled={!newShelfName.trim() && selectedIds.length === 0}
            onClick={handleConfirm}
          >
            <MdAdd className='size-4' />
            {_('Add')}
          </button>
        </div>
      </div>
    </Dialog>
  );
};

export default AddToShelfDialog;
