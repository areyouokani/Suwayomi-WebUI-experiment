/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import {
    DEFAULT_FOLDER_THUMBNAIL_STYLE,
    normalizeFolderThumbnailStyle,
} from '@/features/folders/utils/folderThumbnailStyle.ts';

describe('folderThumbnailStyle', () => {
    it('preserves valid thumbnail styles and falls back safely on invalid values', () => {
        expect(normalizeFolderThumbnailStyle('comic_stack')).toBe('comic_stack');
        expect(normalizeFolderThumbnailStyle('deck_stack')).toBe('deck_stack');
        expect(normalizeFolderThumbnailStyle('grid')).toBe('grid');

        expect(normalizeFolderThumbnailStyle(null)).toBe(DEFAULT_FOLDER_THUMBNAIL_STYLE);
        expect(normalizeFolderThumbnailStyle(undefined)).toBe(DEFAULT_FOLDER_THUMBNAIL_STYLE);
        expect(normalizeFolderThumbnailStyle('unknown_mode')).toBe(DEFAULT_FOLDER_THUMBNAIL_STYLE);
        expect(normalizeFolderThumbnailStyle(42)).toBe(DEFAULT_FOLDER_THUMBNAIL_STYLE);
    });
});
