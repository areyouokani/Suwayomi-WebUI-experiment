/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import { FOLDER_SIDECAR_SCHEMA_VERSION } from '@/features/folders/Folders.types.ts';
import type { FolderItemRecord, FolderRecord } from '@/features/folders/Folders.types.ts';
import {
    parseAndValidateFolderSidecar,
    serializeFolderSidecar,
    validateFolderSidecar,
} from '@/features/folders/sidecar/folderSidecar.ts';

describe('folderSidecar', () => {
    const sampleFolders: FolderRecord[] = [
        {
            id: 'f-dc',
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: null,
            name: 'DC',
            description: 'DC Universe',
            position: 1024,
            coverMangaId: null,
            color: '#1976d2',
            createdAt: 1000,
            updatedAt: 2000,
        },
        {
            id: 'f-bat',
            categoryId: 1,
            categoryNameSnapshot: 'Comics',
            parentId: 'f-dc',
            name: 'Batman',
            description: null,
            position: 1024,
            coverMangaId: 10,
            color: null,
            createdAt: 1500,
            updatedAt: 2500,
        },
    ];

    const sampleItems: FolderItemRecord[] = [
        {
            id: 'i-1',
            categoryId: 1,
            folderId: 'f-bat',
            mangaId: 10,
            seriesTitle: 'Batman (2016)',
            sourceId: '1',
            thumbnailUrl: '/api/v1/manga/10/thumbnail',
            position: 1024,
            addedAt: 1600,
            updatedAt: 1600,
        },
    ];

    it('serializes and round-trip validates a valid schemaVersion 1 sidecar', () => {
        const sidecar = serializeFolderSidecar(sampleFolders, sampleItems, 9999);
        expect(sidecar.schemaVersion).toBe(FOLDER_SIDECAR_SCHEMA_VERSION);

        const parsed = parseAndValidateFolderSidecar(JSON.stringify(sidecar));
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
            expect(parsed.data.folders).toHaveLength(2);
            expect(parsed.data.items).toHaveLength(1);
            expect(parsed.data.exportedAt).toBe(9999);
        }
    });

    it('rejects unsupported schemaVersion and invalid JSON', () => {
        const badJson = parseAndValidateFolderSidecar('{bad');
        expect(badJson.ok).toBe(false);

        const badVersion = validateFolderSidecar({
            schemaVersion: 2,
            exportedAt: 1000,
            folders: [],
            items: [],
        });
        expect(badVersion.ok).toBe(false);
        expect(badVersion.errors.some((e) => e.path === 'schemaVersion')).toBe(true);
    });

    it('rejects parent cycles, dangling parentId, and cross-category parentId', () => {
        const cyclic = validateFolderSidecar({
            schemaVersion: 1,
            exportedAt: 1000,
            folders: [
                { ...sampleFolders[0], parentId: 'f-bat' },
                { ...sampleFolders[1], parentId: 'f-dc' },
            ],
            items: [],
        });
        expect(cyclic.ok).toBe(false);
        expect(cyclic.errors.some((e) => e.message.includes('cycle'))).toBe(true);

        const danglingParent = validateFolderSidecar({
            schemaVersion: 1,
            exportedAt: 1000,
            folders: [{ ...sampleFolders[0], parentId: 'does-not-exist' }],
            items: [],
        });
        expect(danglingParent.ok).toBe(false);

        const crossCategory = validateFolderSidecar({
            schemaVersion: 1,
            exportedAt: 1000,
            folders: [sampleFolders[0], { ...sampleFolders[1], categoryId: 99 }],
            items: [],
        });
        expect(crossCategory.ok).toBe(false);
        expect(crossCategory.errors.some((e) => e.message.includes('belongs to category'))).toBe(true);
    });

    it('rejects dangling item folderId, categoryId mismatch, and duplicate folder/manga pairs', () => {
        const badItems = validateFolderSidecar({
            schemaVersion: 1,
            exportedAt: 1000,
            folders: sampleFolders,
            items: [
                sampleItems[0],
                { ...sampleItems[0], id: 'i-dup-pair' },
                { ...sampleItems[0], id: 'i-wrong-cat', categoryId: 2, mangaId: 20 },
                { ...sampleItems[0], id: 'i-missing-folder', folderId: 'nope', mangaId: 30 },
            ],
        });

        expect(badItems.ok).toBe(false);
        expect(badItems.errors.some((e) => e.message.includes('Duplicate assignment'))).toBe(true);
        expect(badItems.errors.some((e) => e.message.includes('does not match folder'))).toBe(true);
        expect(badItems.errors.some((e) => e.message.includes('does not exist'))).toBe(true);
    });
});
