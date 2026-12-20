/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { FolderRepository } from '@/features/folders/storage/folderDb.ts';
import {
    CategoryMetaFolderRepository,
    FOLDERS_CATEGORY_META_KEY,
    migrateLegacyIndexedDbFoldersToServer,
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

    it('migrates legacy IndexedDB folders once without duplicating existing server folders', async () => {
        const legacyRepo = new FolderRepository({
            dbName: `legacy_folders_${Math.random().toString(36).slice(2)}`,
            indexedDB: new IDBFactory(),
            now: () => 1700000000000,
        });
        const dc = await legacyRepo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        await legacyRepo.moveMangasToFolder(1, dc.id, [{ mangaId: 10, seriesTitle: 'Batman' }]);

        const { client } = createMockServerMetaClient([{ categoryId: 1, categoryName: 'Comics' }]);
        const serverRepo = new CategoryMetaFolderRepository({ client, now: () => 1700000001000 });

        const memoryStorage = new Map<string, string>();
        const storage = {
            getItem: (key: string) => memoryStorage.get(key) ?? null,
            setItem: (key: string, value: string) => {
                memoryStorage.set(key, value);
            },
        };

        const first = await migrateLegacyIndexedDbFoldersToServer(serverRepo, { legacyRepo, storage });
        expect(first).toEqual({ migrated: true, migratedFolderCount: 1, migratedItemCount: 1 });

        const serverState = await serverRepo.getAllState();
        expect(serverState.folders.map((f) => f.name)).toEqual(['DC']);
        expect(serverState.items.map((i) => i.mangaId)).toEqual([10]);

        // Second run is a no-op because the migration flag is set
        const second = await migrateLegacyIndexedDbFoldersToServer(serverRepo, { legacyRepo, storage });
        expect(second).toEqual({ migrated: false, migratedFolderCount: 0, migratedItemCount: 0 });

        await legacyRepo.close();
    });
});
