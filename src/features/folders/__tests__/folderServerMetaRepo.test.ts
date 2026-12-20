/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import {
    CategoryMetaFolderRepository,
    FOLDERS_CATEGORY_META_KEY,
} from '@/features/folders/storage/folderServerMetaRepo.ts';
import type { CategoryMetaSnapshot, ServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';
import type { ServerMetaRecord } from '@/features/serverMeta/serverMetaCodec.ts';
import {
    applyMetaBatchToRecord,
    decodeChunkedMeta,
    encodeChunkedMeta,
    getChunkLengthKey,
} from '@/features/serverMeta/serverMetaCodec.ts';

const createMockServerMetaClient = (
    initialCategories: readonly { categoryId: number; categoryName: string; meta?: ServerMetaRecord }[],
) => {
    const categories = new Map<number, CategoryMetaSnapshot>();
    initialCategories.forEach((cat) => {
        categories.set(cat.categoryId, {
            categoryId: cat.categoryId,
            categoryName: cat.categoryName,
            meta: { ...(cat.meta ?? {}) },
        });
    });

    const client: ServerMetaClient = {
        async getGlobalMetaMap() {
            return {};
        },
        async batchUpdateGlobalMeta() {},
        async getCategoriesMeta() {
            return [...categories.values()].map((cat) => ({
                ...cat,
                meta: { ...cat.meta },
            }));
        },
        async batchUpdateCategoryMetas(operations) {
            operations.forEach((op) => {
                const cat = categories.get(op.categoryId);
                if (!cat) {
                    throw new Error(`Missing category ${op.categoryId}`);
                }
                if (op.value === null) {
                    cat.meta = applyMetaBatchToRecord(cat.meta, { deletes: [op.baseKey] });
                } else {
                    cat.meta = applyMetaBatchToRecord(cat.meta, {
                        sets: [{ baseKey: op.baseKey, value: op.value }],
                    });
                }
            });
        },
    };

    return { client, categories };
};

describe('CategoryMetaFolderRepository', () => {
    it('persists folders and items in CategoryMeta across repository instances', async () => {
        const { client, categories } = createMockServerMetaClient([
            { categoryId: 1, categoryName: 'Comics' },
            { categoryId: 2, categoryName: 'Manga' },
        ]);

        const repoA = new CategoryMetaFolderRepository({ client, now: () => 1700000000000 });
        const dc = await repoA.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        const batman = await repoA.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: dc.id,
            name: 'Batman',
        });

        await repoA.moveMangasToFolder(1, batman.id, [
            { mangaId: 10, seriesTitle: 'Batman (2016)', sourceId: '1', thumbnailUrl: '/api/v1/manga/10/thumbnail' },
        ]);

        // Unrelated category remains untouched
        expect(categories.get(2)?.meta).toEqual({});
        expect(decodeChunkedMeta(categories.get(1)!.meta, FOLDERS_CATEGORY_META_KEY)).not.toBeNull();

        // Simulate second device / fresh browser reading from server
        const repoB = new CategoryMetaFolderRepository({ client, now: () => 1700000001000 });
        const stateB = await repoB.getAllState();
        expect(stateB.folders.map((f) => f.name).sort()).toEqual(['Batman', 'DC']);
        expect(stateB.folders.find((f) => f.id === batman.id)?.parentId).toBe(dc.id);
        expect(stateB.items).toHaveLength(1);
        expect(stateB.items[0].mangaId).toBe(10);
    });

    it('chunks large category payloads exceeding 4000 chars and cleans up keys when emptied', async () => {
        const { client, categories } = createMockServerMetaClient([{ categoryId: 1, categoryName: 'Comics' }]);
        const repo = new CategoryMetaFolderRepository({ client, now: () => 1700000000000 });

        const big = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'Mega Event' });
        const manySeries = Array.from({ length: 40 }, (_, index) => ({
            mangaId: index + 1,
            seriesTitle: `Very Long Comic Series Title Number ${index + 1} - Omnibus Edition`,
            sourceId: '1',
            thumbnailUrl: `/api/v1/manga/${index + 1}/thumbnail`,
        }));
        await repo.moveMangasToFolder(1, big.id, manySeries);

        const rawMeta = categories.get(1)!.meta;
        expect(Object.hasOwn(rawMeta, getChunkLengthKey(FOLDERS_CATEGORY_META_KEY))).toBe(true);
        const reassembled = decodeChunkedMeta(rawMeta, FOLDERS_CATEGORY_META_KEY);
        expect(reassembled).not.toBeNull();
        expect(encodeChunkedMeta(FOLDERS_CATEGORY_META_KEY, reassembled!).length).toBeGreaterThan(1);

        // Deleting the last folder removes all CategoryMeta keys cleanly
        await repo.deleteFolder(big.id, 'unfile');
        expect(categories.get(1)!.meta).toEqual({});
    });

    it('prevents cycles, supports reparent delete, multi-folder assignment, dormant prune, and sidecar export/import', async () => {
        const { client } = createMockServerMetaClient([{ categoryId: 1, categoryName: 'Comics' }]);
        const repo = new CategoryMetaFolderRepository({ client, now: () => 1700000000000 });

        const root = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        const child = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: root.id,
            name: 'Batman',
        });
        const alt = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'Favorites' });

        await expect(repo.moveFolder(root.id, child.id)).rejects.toThrow(/itself or one of its subfolders/);

        await repo.setMangasFolders(1, [child.id, alt.id], [{ mangaId: 10, seriesTitle: 'Batman (2016)' }]);
        const stateAfterMulti = await repo.getCategoryState(1);
        expect(stateAfterMulti.items).toHaveLength(2);

        const sidecar = await repo.exportSidecar();
        expect(sidecar.folders).toHaveLength(3);
        expect(sidecar.items).toHaveLength(2);

        // Reparent delete moves child up to root and unfiles nothing unnecessarily
        await repo.deleteFolder(root.id, 'reparent');
        const afterDelete = await repo.getCategoryState(1);
        expect(afterDelete.folders.find((f) => f.id === child.id)?.parentId).toBeNull();

        // Prune one item
        const pruned = await repo.pruneDormantItems([afterDelete.items[0].id]);
        expect(pruned).toBe(1);

        // Replace import restores exact sidecar snapshot
        await repo.importSidecar(sidecar, { mode: 'replace' });
        const restored = await repo.getAllState();
        expect(restored.folders).toHaveLength(3);
        expect(restored.items).toHaveLength(2);
    });

    it('migrates folder assignments and pinned folder covers to destination manga ID without duplicates', async () => {
        const { client } = createMockServerMetaClient([{ categoryId: 1, categoryName: 'Comics' }]);
        const repo = new CategoryMetaFolderRepository({ client, now: () => 1700000000000 });

        const folderA = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            name: 'Shonen',
            coverMangaId: 750,
        });
        const folderB = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            name: 'Favorites',
        });

        // Old manga 750 in both folders; destination 1645 already in folderB
        await repo.setMangasFolders(1, [folderA.id, folderB.id], [{ mangaId: 750, seriesTitle: 'Bleach' }]);
        await repo.moveMangasToFolder(1, folderB.id, [{ mangaId: 1645, seriesTitle: 'Bleach (New)' }]);

        const migratedCount = await repo.migrateManga(750, {
            mangaId: 1645,
            seriesTitle: 'Bleach',
            sourceId: '200',
            thumbnailUrl: '/api/v1/manga/1645/thumbnail',
        });
        expect(migratedCount).toBe(2);

        const state = await repo.getCategoryState(1);
        expect(state.folders.find((f) => f.id === folderA.id)?.coverMangaId).toBe(1645);
        expect(state.items.filter((i) => i.mangaId === 750)).toHaveLength(0);
        // FolderA got remapped to 1645, FolderB kept single deduplicated entry for 1645
        expect(
            state.items
                .filter((i) => i.mangaId === 1645)
                .map((i) => i.folderId)
                .sort(),
        ).toEqual([folderA.id, folderB.id].sort());
    });

    it('coalesces concurrent cold ensureLoaded calls and supports skipRefresh on migrateManga', async () => {
        let fetchCount = 0;
        const { client } = createMockServerMetaClient([{ categoryId: 1, categoryName: 'Comics' }]);
        const countingClient: ServerMetaClient = {
            ...client,
            async getCategoriesMeta(options) {
                fetchCount += 1;
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 10);
                });
                return client.getCategoriesMeta(options);
            },
        };

        const repo = new CategoryMetaFolderRepository({ client: countingClient, now: () => 1700000000000 });
        await Promise.all([repo.getCategoryState(1), repo.getCategoryState(1)]);
        expect(fetchCount).toBe(1);

        const folder = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        await repo.moveMangasToFolder(1, folder.id, [{ mangaId: 10, seriesTitle: 'Batman' }]);

        const fetchesBeforeMigrate = fetchCount;
        const migrated = await repo.migrateManga(
            10,
            { mangaId: 20, seriesTitle: 'Batman (New)' },
            { skipRefresh: true },
        );
        expect(migrated).toBe(1);
        expect(fetchCount).toBe(fetchesBeforeMigrate);
    });
});
