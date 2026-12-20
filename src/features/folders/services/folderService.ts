/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { MangaBaseFieldsFragment } from '@/lib/graphql/generated/graphql.ts';
import { MANGA_BASE_FIELDS } from '@/lib/graphql/manga/MangaFragments.ts';
import { Mangas } from '@/features/manga/services/Mangas.ts';
import type { FolderMangaSnapshotInput, FolderSidecarV1 } from '@/features/folders/Folders.types.ts';
import type {
    IFolderRepository,
    LegacyFolderMigrationResult,
} from '@/features/folders/storage/folderServerMetaRepo.ts';
import {
    CategoryMetaFolderRepository,
    migrateLegacyIndexedDbFoldersToServer,
} from '@/features/folders/storage/folderServerMetaRepo.ts';
import { createSuwayomiServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';

let repositoryInstance: CategoryMetaFolderRepository | null = null;
let migrationPromise: Promise<LegacyFolderMigrationResult> | null = null;

export const getFolderRepository = (): IFolderRepository => {
    if (!repositoryInstance) {
        repositoryInstance = new CategoryMetaFolderRepository({
            client: createSuwayomiServerMetaClient(),
        });
    }

    return repositoryInstance;
};

export const migrateLegacyFoldersIfNeeded = (): Promise<LegacyFolderMigrationResult> => {
    if (!migrationPromise) {
        const repo = getFolderRepository() as CategoryMetaFolderRepository;
        migrationPromise = migrateLegacyIndexedDbFoldersToServer(repo).catch(() => ({
            migrated: false,
            migratedFolderCount: 0,
            migratedItemCount: 0,
        }));
    }

    return migrationPromise;
};

export const buildFolderMangaSnapshotsFromCache = (mangaIds: readonly number[]): FolderMangaSnapshotInput[] =>
    mangaIds.map((mangaId) => {
        const cached = Mangas.getFromCache<MangaBaseFieldsFragment>(mangaId, MANGA_BASE_FIELDS, 'MANGA_BASE_FIELDS');
        return {
            mangaId,
            seriesTitle: cached?.title ?? `Series #${mangaId}`,
            sourceId: cached?.sourceId ?? null,
            thumbnailUrl: cached?.thumbnailUrl ?? null,
        };
    });

export const downloadFolderSidecar = (sidecar: FolderSidecarV1, fileNamePrefix: string): void => {
    const safePrefix =
        fileNamePrefix
            .trim()
            .toLowerCase()
            .replaceAll(/[^a-z0-9_-]+/g, '-')
            .replaceAll(/^-+|-+$/g, '') || 'suwayomi-folders';

    const dateStamp = new Date(sidecar.exportedAt).toISOString().slice(0, 10);
    const filename = `${safePrefix}-${dateStamp}.v${sidecar.schemaVersion}.json`;
    const blob = new Blob([JSON.stringify(sidecar, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
};
