import { v4 as uuidv4 } from 'uuid';
import type { CustomShelf, SystemSettings } from '@/types/settings';
import type { EnvConfigType } from '@/services/environment';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * Koodo-style explicit shelves. Unlike the filter-based shelves, membership is
 * an explicit, ordered list of book hashes stored in settings. A book can be in
 * several shelves at once, and books in any shelf are hidden from the home
 * library (as in Koodo).
 */

export const getCustomShelves = (settings: SystemSettings): CustomShelf[] =>
  settings.customShelves ?? [];

export const getShelvedBookHashes = (settings: SystemSettings): Set<string> =>
  new Set(getCustomShelves(settings).flatMap((shelf) => shelf.bookHashes));

export const createCustomShelf = (name: string): CustomShelf => ({
  id: uuidv4(),
  name,
  bookHashes: [],
  createdAt: Date.now(),
});

export const persistCustomShelves = async (
  envConfig: EnvConfigType,
  settings: SystemSettings,
  shelves: CustomShelf[],
): Promise<void> => {
  const store = useSettingsStore.getState();
  const next = { ...settings, customShelves: shelves } as SystemSettings;
  store.setSettings(next);
  await store.saveSettings(envConfig, next);
};

export const addBooksToShelves = async (
  envConfig: EnvConfigType,
  settings: SystemSettings,
  shelfIds: string[],
  bookHashes: string[],
): Promise<void> => {
  const shelves = getCustomShelves(settings).map((shelf) =>
    shelfIds.includes(shelf.id)
      ? {
          ...shelf,
          bookHashes: [...new Set([...shelf.bookHashes, ...bookHashes])],
        }
      : shelf,
  );
  await persistCustomShelves(envConfig, settings, shelves);
};

export const removeBooksFromShelf = async (
  envConfig: EnvConfigType,
  settings: SystemSettings,
  shelfId: string,
  bookHashes: string[],
): Promise<void> => {
  const shelves = getCustomShelves(settings).map((shelf) =>
    shelf.id === shelfId
      ? { ...shelf, bookHashes: shelf.bookHashes.filter((hash) => !bookHashes.includes(hash)) }
      : shelf,
  );
  await persistCustomShelves(envConfig, settings, shelves);
};
