/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { FolderItemRecord, FolderLiveMangaInfo, FolderRecord } from '@/features/folders/Folders.types.ts';
import {
    buildCategoryFolderTree,
    computeCategoryFolderStats,
    findDormantFolderItems,
    flattenFolderTree,
    getDescendantFolderIds,
    getFolderAncestors,
    partitionCategoryMangasForFolder,
    wouldCreateFolderCycle,
} from '@/features/folders/utils/folderTree.ts';

const makeFolder = (id: string, name: string, overrides: Partial<FolderRecord> = {}): FolderRecord => ({
    id,
    categoryId: 1,
    categoryNameSnapshot: 'Comics',
    parentId: null,
    name,
    description: null,
    position: 1024,
    coverMangaId: null,
    color: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
});

const makeItem = (
    id: string,
    folderId: string,
    mangaId: number,
    overrides: Partial<FolderItemRecord> = {},
): FolderItemRecord => ({
    id,
    categoryId: 1,
    folderId,
    mangaId,
    seriesTitle: `Series ${mangaId}`,
    sourceId: '1',
    thumbnailUrl: `/thumb/${mangaId}.png`,
    position: 1024,
    addedAt: 1000,
    updatedAt: 1000,
    ...overrides,
});

describe('folderTree', () => {
    const folders: FolderRecord[] = [
        makeFolder('dc', 'DC', { position: 1024 }),
        makeFolder('marvel', 'Marvel', { position: 2048 }),
        makeFolder('batman', 'Batman', { parentId: 'dc', position: 1024 }),
        makeFolder('superman', 'Superman', { parentId: 'dc', position: 2048 }),
        makeFolder('rebirth', 'Rebirth', { parentId: 'batman', position: 1024 }),
        makeFolder('other-cat', 'Manga Root', { categoryId: 2, categoryNameSnapshot: 'Manga', position: 1024 }),
    ];

    const liveMangas: FolderLiveMangaInfo[] = [
        { id: 10, title: 'Batman (2016)', thumbnailUrl: '/thumb/10.png', unreadCount: 5 },
        { id: 20, title: 'Detective Comics', thumbnailUrl: '/thumb/20.png', unreadCount: 3 },
        { id: 30, title: 'Batman/Superman', thumbnailUrl: '/thumb/30.png', unreadCount: 4 },
        { id: 40, title: 'Spider-Man', thumbnailUrl: '/thumb/40.png', unreadCount: 2 },
        { id: 50, title: 'Unfiled Indie', thumbnailUrl: '/thumb/50.png', unreadCount: 1 },
    ];

    // Note: manga 30 is assigned to BOTH batman and superman (multi-folder); manga 99 is dormant (removed from category)
    const items: FolderItemRecord[] = [
        makeItem('i-1', 'rebirth', 10),
        makeItem('i-2', 'batman', 20),
        makeItem('i-3', 'batman', 30),
        makeItem('i-4', 'superman', 30),
        makeItem('i-5', 'marvel', 40),
        makeItem('i-dormant', 'rebirth', 99),
        makeItem('i-other-cat', 'other-cat', 10, { categoryId: 2 }),
    ];

    it('builds scoped tree, flattens depth-first, and computes ancestor breadcrumbs', () => {
        const tree = buildCategoryFolderTree(folders, 1);
        const flat = flattenFolderTree(tree);

        expect(flat.map((n) => `${n.depth}:${n.folder.id}`)).toEqual([
            '0:dc',
            '1:batman',
            '2:rebirth',
            '1:superman',
            '0:marvel',
        ]);

        expect(getFolderAncestors(folders, 'rebirth').map((f) => f.id)).toEqual(['dc', 'batman', 'rebirth']);
        expect([...getDescendantFolderIds(folders, 'dc')].sort()).toEqual(['batman', 'rebirth', 'superman']);
    });

    it('detects self and descendant cycles accurately', () => {
        expect(wouldCreateFolderCycle(folders, 'dc', 'dc')).toBe(true);
        expect(wouldCreateFolderCycle(folders, 'dc', 'batman')).toBe(true);
        expect(wouldCreateFolderCycle(folders, 'dc', 'rebirth')).toBe(true);
        expect(wouldCreateFolderCycle(folders, 'dc', 'marvel')).toBe(false);
        expect(wouldCreateFolderCycle(folders, 'rebirth', null)).toBe(false);
    });

    it('computes deduplicated recursive counts, unread totals, dormant counts, and 2x2 cover mosaics', () => {
        const stats = computeCategoryFolderStats(folders, items, 1, liveMangas);

        // DC contains manga 10 (5), 20 (3), 30 (4) — 30 appears in both batman and superman but MUST only count once
        expect(stats.dc.directSeriesCount).toBe(0);
        expect(stats.dc.recursiveSeriesCount).toBe(3);
        expect(stats.dc.directSubfolderCount).toBe(2);
        expect(stats.dc.recursiveUnreadCount).toBe(12);
        expect(stats.dc.dormantRecursiveCount).toBe(1);
        expect(stats.dc.mosaicThumbnails).toEqual(['/thumb/20.png', '/thumb/30.png', '/thumb/10.png']);

        expect(stats.rebirth.directSeriesCount).toBe(1);
        expect(stats.rebirth.dormantDirectCount).toBe(1);
        expect(stats.rebirth.mosaicThumbnails).toEqual(['/thumb/10.png']);

        // Pinned coverMangaId overrides mosaic with single cover
        const pinnedFolders = folders.map((f) => (f.id === 'dc' ? { ...f, coverMangaId: 10 } : f));
        const pinnedStats = computeCategoryFolderStats(pinnedFolders, items, 1, liveMangas);
        expect(pinnedStats.dc.mosaicThumbnails).toEqual(['/thumb/10.png']);
    });

    it('partitions category root (unfiled), direct folder, includeSubfolders, flatView, and subtree search', () => {
        // Category root shows top-level folders + unfiled manga (50 only)
        const root = partitionCategoryMangasForFolder(folders, items, 1, liveMangas, null, {
            includeSubfolders: false,
            flatView: false,
        });
        expect(root.visibleSubfolders.map((f) => f.id)).toEqual(['dc', 'marvel']);
        expect(root.visibleMangas.map((m) => m.id)).toEqual([50]);

        // Inside batman (direct only): shows rebirth subfolder + direct items 20, 30
        const batmanDirect = partitionCategoryMangasForFolder(folders, items, 1, liveMangas, 'batman', {
            includeSubfolders: false,
            flatView: false,
        });
        expect(batmanDirect.visibleSubfolders.map((f) => f.id)).toEqual(['rebirth']);
        expect(batmanDirect.visibleMangas.map((m) => m.id)).toEqual([20, 30]);

        // Inside batman with includeSubfolders: includes rebirth's manga 10 as well
        const batmanRecursive = partitionCategoryMangasForFolder(folders, items, 1, liveMangas, 'batman', {
            includeSubfolders: true,
            flatView: false,
        });
        expect(batmanRecursive.visibleMangas.map((m) => m.id)).toEqual([10, 20, 30]);

        // Flat view bypasses folders completely
        const flat = partitionCategoryMangasForFolder(folders, items, 1, liveMangas, 'batman', {
            includeSubfolders: false,
            flatView: true,
        });
        expect(flat.visibleSubfolders).toEqual([]);
        expect(flat.visibleMangas.map((m) => m.id)).toEqual([10, 20, 30, 40, 50]);

        // Search inside DC matches nested folder name + nested series only within DC
        const dcSearch = partitionCategoryMangasForFolder(folders, items, 1, liveMangas, 'dc', {
            includeSubfolders: false,
            flatView: false,
            query: 'rebirth',
        });
        expect(dcSearch.visibleSubfolders.map((f) => f.id)).toEqual(['rebirth']);
        expect(dcSearch.visibleMangas.map((m) => m.id)).toEqual([10, 20, 30]);
    });

    it('identifies dormant items strictly scoped to each category', () => {
        const liveByCat = new Map<number, ReadonlySet<number>>([
            [1, new Set([10, 20, 30, 40, 50])],
            [2, new Set([10])],
        ]);

        const dormant = findDormantFolderItems(items, liveByCat);
        expect(dormant.map((i) => i.id)).toEqual(['i-dormant']);
    });
});
