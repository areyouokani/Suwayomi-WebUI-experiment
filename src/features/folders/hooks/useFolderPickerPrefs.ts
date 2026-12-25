/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useCallback, useMemo } from 'react';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import type { FolderRecord } from '@/features/folders/Folders.types.ts';
import type { FolderSortMode, FolderSortPrefs } from '@/features/folders/utils/folderTree.ts';
import { DEFAULT_FOLDER_SORT_PREFS, normalizeFolderSortPrefs } from '@/features/folders/utils/folderTree.ts';

const FOLDER_PICKER_SORT_STORAGE_KEY = 'folders:pickerSortPrefs';

/**
 * Sort preference (per device, localStorage) and pin toggling (synced: stored on the folder in CategoryMeta)
 * shared by the "Move to Folder" and "Move folder" dialogs.
 */
export const useFolderPickerPrefs = () => {
    const [rawPrefs, setRawPrefs] = useLocalStorage<FolderSortPrefs>(
        FOLDER_PICKER_SORT_STORAGE_KEY,
        DEFAULT_FOLDER_SORT_PREFS,
    );
    const updateFolder = useFoldersStore((state) => state.updateFolder);

    const prefs = useMemo(() => normalizeFolderSortPrefs(rawPrefs), [rawPrefs]);

    const setMode = useCallback(
        (mode: FolderSortMode) => setRawPrefs(normalizeFolderSortPrefs({ ...prefs, mode })),
        [prefs, setRawPrefs],
    );
    const toggleReversed = useCallback(
        () => setRawPrefs(normalizeFolderSortPrefs({ ...prefs, reversed: !prefs.reversed })),
        [prefs, setRawPrefs],
    );
    const togglePinned = useCallback(
        (folder: FolderRecord) => {
            updateFolder(folder.id, { pinned: !folder.pinned }).catch(
                defaultPromiseErrorHandler('useFolderPickerPrefs::togglePinned'),
            );
        },
        [updateFolder],
    );

    return { prefs, setMode, toggleReversed, togglePinned };
};
