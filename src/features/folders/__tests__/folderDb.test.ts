/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { FolderRepository, getFolderDbName } from '@/features/folders/storage/folderDb.ts';

describe('FolderRepository (IndexedDB)', () => {
    const openRepos: FolderRepository[] = [];

    const createRepo = (nameSuffix: string) => {
        let tick = 1000;
        const repo = new FolderRepository({
            dbName: `test_folders_${nameSuffix}`,
            indexedDB: new IDBFactory(),
            now: () => {
                tick += 10;
                return tick;
            },
        });
        openRepos.push(repo);
        return repo;
    };

    afterEach(async () => {
        await Promise.all(openRepos.splice(0).map((repo) => repo.close()));
    });

    it('namespaces database names cleanly by reverse-proxy subpath', () => {
        expect(getFolderDbName('')).toBe('suwayomi_folders');
        expect(getFolderDbName('/suwayomi/')).toBe('suwayomi_folders_suwayomi');
        expect(getFolderDbName('/apps/comics/v2')).toBe('suwayomi_folders_apps_comics_v2');
    });

    it('creates nested folders, reorders/re-parents siblings, and prevents cycles', async () => {
        const repo = createRepo('crud_move');

        const dc = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        const marvel = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'Marvel' });
        const batman = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: dc.id,
            name: 'Batman',
        });

        // Reorder Marvel before DC
        await repo.moveFolder(marvel.id, null, 0);
        const stateAfterReorder = await repo.getCategoryState(1);
        const rootNames = stateAfterReorder.folders.filter((f) => f.parentId === null).map((f) => f.name);
        expect(rootNames).toEqual(['Marvel', 'DC']);

        // Reject moving DC into its descendant Batman
        await expect(repo.moveFolder(dc.id, batman.id)).rejects.toThrow(/cycle|subfolders/i);

        // Nest Marvel under DC
        await repo.moveFolder(marvel.id, dc.id, 0);
        const stateAfterNest = await repo.getCategoryState(1);
        expect(stateAfterNest.folders.find((f) => f.id === marvel.id)?.parentId).toBe(dc.id);
    });

    it('supports strict single-folder move by default and optional multi-folder assignment per category', async () => {
        const repo = createRepo('membership');

        const fBat = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'Batman' });
        const fSup = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'Superman' });
        const fOtherCat = await repo.createFolder({ categoryId: 2, categoryNameSnapshot: 'Favorites', name: 'Top' });

        const snap = { mangaId: 10, seriesTitle: 'Batman/Superman', thumbnailUrl: '/10.png' };

        // Place in category 1 Batman and category 2 Top
        await repo.moveMangasToFolder(1, fBat.id, [snap]);
        await repo.moveMangasToFolder(2, fOtherCat.id, [snap]);

        // Strict move in category 1 to Superman replaces Batman ONLY in category 1
        await repo.moveMangasToFolder(1, fSup.id, [snap]);
        const cat1AfterMove = await repo.getCategoryState(1);
        const cat2AfterMove = await repo.getCategoryState(2);
        expect(cat1AfterMove.items.map((i) => i.folderId)).toEqual([fSup.id]);
        expect(cat2AfterMove.items.map((i) => i.folderId)).toEqual([fOtherCat.id]);

        // Optional multi-folder assignment puts manga 10 in BOTH Batman and Superman in category 1
        await repo.setMangasFolders(1, [fBat.id, fSup.id], [snap]);
        const cat1Multi = await repo.getCategoryState(1);
        expect(cat1Multi.items.map((i) => i.folderId).sort()).toEqual([fBat.id, fSup.id].sort());

        // Strict move to null unfiles in category 1 without touching category 2
        await repo.moveMangasToFolder(1, null, [snap]);
        expect((await repo.getCategoryState(1)).items).toEqual([]);
        expect((await repo.getCategoryState(2)).items).toHaveLength(1);
    });

    it('deletes folders non-destructively in both reparent and unfile modes', async () => {
        const repo = createRepo('delete_modes');

        const dc = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        const bat = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: dc.id,
            name: 'Batman',
        });
        const rebirth = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: bat.id,
            name: 'Rebirth',
        });

        await repo.setMangasFolders(1, [dc.id, bat.id], [{ mangaId: 10, seriesTitle: 'Shared' }]);
        await repo.moveMangasToFolder(1, bat.id, [{ mangaId: 20, seriesTitle: 'Bat Only' }]);
        await repo.moveMangasToFolder(1, rebirth.id, [{ mangaId: 30, seriesTitle: 'Rebirth Only' }]);

        // Reparent-delete Batman -> Rebirth moves under DC, manga 20 moves to DC, manga 10 deduplicated in DC
        await repo.deleteFolder(bat.id, 'reparent');
        const afterReparent = await repo.getCategoryState(1);
        expect(afterReparent.folders.map((f) => `${f.name}:${f.parentId}`).sort()).toEqual([
            `DC:null`,
            `Rebirth:${dc.id}`,
        ]);
        const dcMangaIds = afterReparent.items
            .filter((i) => i.folderId === dc.id)
            .map((i) => i.mangaId)
            .sort((a, b) => a - b);
        expect(dcMangaIds).toEqual([10, 20]);

        // Unfile-delete DC -> removes DC + Rebirth + their folder assignments cleanly
        await repo.deleteFolder(dc.id, 'unfile');
        const afterUnfile = await repo.getCategoryState(1);
        expect(afterUnfile.folders).toEqual([]);
        expect(afterUnfile.items).toEqual([]);
    });

    it('exports, wipes, imports (replace & merge), and prunes dormant items atomically', async () => {
        const repo = createRepo('sidecar_roundtrip');

        const dc = await repo.createFolder({ categoryId: 1, categoryNameSnapshot: 'Comics', name: 'DC' });
        const bat = await repo.createFolder({
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: dc.id,
            name: 'Batman',
        });
        const created = await repo.moveMangasToFolder(1, bat.id, [
            { mangaId: 10, seriesTitle: 'Batman (2016)' },
            { mangaId: 99, seriesTitle: 'Dormant Title' },
        ]);

        const exported = await repo.exportSidecar();
        expect(exported.schemaVersion).toBe(1);
        expect(exported.folders).toHaveLength(2);
        expect(exported.items).toHaveLength(2);

        await repo.clearAll();
        expect((await repo.getAllState()).folders).toEqual([]);

        const imported = await repo.importSidecar(exported, { mode: 'replace' });
        expect(imported).toEqual({ importedFolderCount: 2, importedItemCount: 2 });

        const dormantItem = created.find((i) => i.mangaId === 99)!;
        const removed = await repo.pruneDormantItems([dormantItem.id]);
        expect(removed).toBe(1);
        expect((await repo.getCategoryState(1)).items.map((i) => i.mangaId)).toEqual([10]);
    });
});
