/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { FolderSidecarV1 } from '@/features/folders/Folders.types.ts';
import type { FolderImportResolverDataSource } from '@/features/folders/resolver/folderSidecarResolver.ts';
import { resolveFolderSidecarImport } from '@/features/folders/resolver/folderSidecarResolver.ts';

describe('folderSidecarResolver', () => {
    const dataSource: FolderImportResolverDataSource = {
        async getCategories() {
            return [
                { id: 10, name: 'Comics' },
                { id: 20, name: 'Manga' },
            ];
        },
        async getCategoryMangaIds(categoryId) {
            if (categoryId === 10) {
                return [101, 102];
            }
            if (categoryId === 20) {
                return [201];
            }
            return [];
        },
        async getLibraryMangas() {
            return [
                { id: 101, title: 'Batman (2016)', thumbnailUrl: '/thumb/101.png', sourceId: '1' },
                { id: 102, title: 'The Amazing Spider-Man', thumbnailUrl: '/thumb/102.png', sourceId: '1' },
                { id: 201, title: 'Batman (2016)', thumbnailUrl: '/thumb/201.png', sourceId: '2' },
                { id: 301, title: 'Saga', thumbnailUrl: '/thumb/301.png', sourceId: '1' },
            ];
        },
    };

    it('resolves categories by exact ID or normalized name and remaps manga IDs with category preference', async () => {
        const sidecar: FolderSidecarV1 = {
            schemaVersion: 1,
            exportedAt: 5000,
            folders: [
                {
                    id: 'f-1',
                    categoryId: 999, // Old server ID, should fall back to name "Comics" -> id 10
                    categoryNameSnapshot: '  comics  ',
                    parentId: null,
                    name: 'Superheroes',
                    description: null,
                    position: 1024,
                    coverMangaId: 500, // Old ID for Batman (2016)
                    color: null,
                    createdAt: 1000,
                    updatedAt: 1000,
                },
            ],
            items: [
                // Matches Batman (2016) by title fallback; prefers id 101 (in category 10) over id 201 (in category 20)
                {
                    id: 'i-1',
                    categoryId: 999,
                    folderId: 'f-1',
                    mangaId: 500,
                    seriesTitle: 'Batman (2016)',
                    sourceId: null,
                    thumbnailUrl: null,
                    position: 1024,
                    addedAt: 1000,
                    updatedAt: 1000,
                },
                // Matches The Amazing Spider-Man via base title normalization (leading article stripped)
                {
                    id: 'i-2',
                    categoryId: 999,
                    folderId: 'f-1',
                    mangaId: 501,
                    seriesTitle: 'Amazing Spider-Man',
                    sourceId: null,
                    thumbnailUrl: null,
                    position: 2048,
                    addedAt: 1001,
                    updatedAt: 1001,
                },
                // Exact ID match (301 = Saga), but NOT in category 10 -> resolved as dormant
                {
                    id: 'i-3',
                    categoryId: 999,
                    folderId: 'f-1',
                    mangaId: 301,
                    seriesTitle: 'Saga',
                    sourceId: null,
                    thumbnailUrl: null,
                    position: 3072,
                    addedAt: 1002,
                    updatedAt: 1002,
                },
                // Missing completely from library -> kept dormant with original metadata
                {
                    id: 'i-4',
                    categoryId: 999,
                    folderId: 'f-1',
                    mangaId: 888,
                    seriesTitle: 'Deleted Series',
                    sourceId: null,
                    thumbnailUrl: null,
                    position: 4096,
                    addedAt: 1003,
                    updatedAt: 1003,
                },
            ],
        };

        const preview = await resolveFolderSidecarImport(sidecar, dataSource);

        expect(preview.categories).toHaveLength(1);
        expect(preview.categories[0].status).toBe('resolved');
        expect(preview.categories[0].matchMethod).toBe('normalized_name');
        expect(preview.categories[0].category?.id).toBe(10);

        expect(preview.stats.resolvedCategories).toBe(1);
        expect(preview.stats.resolvedItems).toBe(2);
        expect(preview.stats.dormantItems).toBe(1);
        expect(preview.stats.missingItems).toBe(1);

        expect(preview.resolvedSidecar.folders[0].categoryId).toBe(10);
        expect(preview.resolvedSidecar.folders[0].coverMangaId).toBe(101);
        expect(preview.resolvedSidecar.items.map((item) => [item.id, item.categoryId, item.mangaId])).toEqual([
            ['i-1', 10, 101],
            ['i-2', 10, 102],
            ['i-3', 10, 301],
            ['i-4', 10, 888],
        ]);
    });
});
