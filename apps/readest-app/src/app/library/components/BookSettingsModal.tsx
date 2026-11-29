import React, { useEffect, useState } from 'react';
import Dialog from '@/components/Dialog';
import BoxedList from '@/components/settings/primitives/BoxedList';
import SettingsSwitchRow from '@/components/settings/primitives/SettingsSwitchRow';
import { Book } from '@/types/book';
import { useEnv } from '@/context/EnvContext';
import { useSettingsStore } from '@/store/settingsStore';
import { useTranslation } from '@/hooks/useTranslation';

interface BookSettingsModalProps {
  book: Book;
  isOpen: boolean;
  onClose: () => void;
}

const BookSettingsModal: React.FC<BookSettingsModalProps> = ({ book, isOpen, onClose }) => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const { settings } = useSettingsStore();
  const [hideImages, setHideImages] = useState(false);

  useEffect(() => {
    if (!isOpen || !appService) return;
    let stale = false;
    void appService.loadBookConfig(book, settings).then((config) => {
      if (!stale) setHideImages(config.viewSettings?.hideImages ?? false);
    });
    return () => {
      stale = true;
    };
  }, [book, settings, isOpen, appService]);

  const handleToggleHideImages = () => {
    const next = !hideImages;
    setHideImages(next);
    if (!appService) return;
    void appService.loadBookConfig(book, settings).then((config) => {
      config.viewSettings = { ...config.viewSettings, hideImages: next };
      config.updatedAt = Date.now();
      return appService.saveBookConfig(book, config, settings);
    });
  };

  return (
    <Dialog
      isOpen={isOpen}
      title={_('Book Settings')}
      onClose={onClose}
      boxClassName='w-[92vw] max-w-[420px]'
    >
      <BoxedList title={_('Images')}>
        <SettingsSwitchRow
          label={_('Hide images')}
          description={_('Hide all images in this book while reading.')}
          checked={hideImages}
          onChange={handleToggleHideImages}
          data-setting-id='hide-images'
        />
      </BoxedList>
    </Dialog>
  );
};

export default BookSettingsModal;
