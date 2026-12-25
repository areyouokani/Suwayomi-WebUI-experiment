/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { FolderThumbnailStyle } from '@/features/folders/Folders.types.ts';

export const FOLDER_THUMBNAIL_STYLE_STORAGE_KEY = 'folders-thumbnail-style';

export const DEFAULT_FOLDER_THUMBNAIL_STYLE: FolderThumbnailStyle = 'comic_stack';

export const FOLDER_THUMBNAIL_STYLES: readonly FolderThumbnailStyle[] = ['comic_stack', 'deck_stack', 'grid'];

export const normalizeFolderThumbnailStyle = (raw: unknown): FolderThumbnailStyle => {
    if (typeof raw === 'string' && (FOLDER_THUMBNAIL_STYLES as readonly string[]).includes(raw)) {
        return raw as FolderThumbnailStyle;
    }

    return DEFAULT_FOLDER_THUMBNAIL_STYLE;
};
