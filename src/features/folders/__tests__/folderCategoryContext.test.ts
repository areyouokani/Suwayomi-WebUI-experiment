/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { FolderItemRecord } from '@/features/folders/Folders.types.ts';
import {
    resolveSelectableCategoriesAndDefault,
    resolveSharedSingleFolderId,
} from '@/features/folders/utils/folderCategoryContext.ts';

describe('folderCategoryContext', () => {
    const allCategories = [
        { id: 0, name: 'Default' },
        { id: 1, name: 'Comics' },
        { id: 2, name: 'Manga' },
        { id: 3, name: 'Favorites' },
    ];

    it('waits while single-manga categories are still loading instead of flashing Default (0)', () => {
        const result = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: true,
            singleMangaCategoryIds: null,
            activeLibraryCategoryId: 1,
        });

        expect(result.isReady).toBe(false);
        expect(result.selectableCategories).toEqual([]);
        expect(result.defaultCategoryId).toBeNull();
    });

    it('strictly scopes single manga to its assigned category and never picks empty Default (0)', () => {
        const result = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: true,
            singleMangaCategoryIds: [1],
            activeLibraryCategoryId: null,
            urlTabCategoryId: undefined,
        });

        expect(result.isReady).toBe(true);
        expect(result.selectableCategories.map((c) => c.id)).toEqual([1]);
        expect(result.defaultCategoryId).toBe(1);
    });

    it('prefers the active Library category tab when a single manga belongs to multiple categories', () => {
        const fromLibrary = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: true,
            singleMangaCategoryIds: [1, 3],
            activeLibraryCategoryId: 3,
        });

        expect(fromLibrary.selectableCategories.map((c) => c.id)).toEqual([1, 3]);
        expect(fromLibrary.defaultCategoryId).toBe(3);

        const fromSeriesScreen = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: true,
            singleMangaCategoryIds: [1, 3],
            activeLibraryCategoryId: null,
        });
        expect(fromSeriesScreen.defaultCategoryId).toBe(1);
    });

    it('falls back to Default (0) only when a single manga has no explicit server categories', () => {
        const result = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: true,
            singleMangaCategoryIds: [],
            activeLibraryCategoryId: null,
        });

        expect(result.isReady).toBe(true);
        expect(result.selectableCategories.map((c) => c.id)).toEqual([0]);
        expect(result.defaultCategoryId).toBe(0);
    });

    it('defaults bulk selection to active Library tab (or first non-Default category when no tab is active)', () => {
        const onComicsTabWithoutUrlParam = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: false,
            singleMangaCategoryIds: null,
            activeLibraryCategoryId: 2,
            urlTabCategoryId: undefined,
        });
        expect(onComicsTabWithoutUrlParam.isReady).toBe(true);
        expect(onComicsTabWithoutUrlParam.defaultCategoryId).toBe(2);

        const withoutActiveTab = resolveSelectableCategoriesAndDefault({
            allCategories,
            isSingleManga: false,
            singleMangaCategoryIds: null,
            activeLibraryCategoryId: null,
            urlTabCategoryId: undefined,
        });
        expect(withoutActiveTab.defaultCategoryId).toBe(1);
    });

    it('detects shared single folder across bulk-selected mangas', () => {
        const items: FolderItemRecord[] = [
            {
                id: 'i-1',
                categoryId: 1,
                folderId: 'f-dc',
                mangaId: 10,
                seriesTitle: 'Batman',
                sourceId: '1',
                thumbnailUrl: null,
                position: 1024,
                addedAt: 1000,
                updatedAt: 1000,
            },
            {
                id: 'i-2',
                categoryId: 1,
                folderId: 'f-dc',
                mangaId: 20,
                seriesTitle: 'Superman',
                sourceId: '1',
                thumbnailUrl: null,
                position: 2048,
                addedAt: 1001,
                updatedAt: 1001,
            },
            {
                id: 'i-3',
                categoryId: 1,
                folderId: 'f-marvel',
                mangaId: 30,
                seriesTitle: 'Spider-Man',
                sourceId: '1',
                thumbnailUrl: null,
                position: 1024,
                addedAt: 1002,
                updatedAt: 1002,
            },
        ];

        expect(resolveSharedSingleFolderId(items, 1, [10, 20])).toBe('f-dc');
        expect(resolveSharedSingleFolderId(items, 1, [10, 30])).toBeNull();
        expect(resolveSharedSingleFolderId(items, 1, [10, 99])).toBeNull();
    });
});
