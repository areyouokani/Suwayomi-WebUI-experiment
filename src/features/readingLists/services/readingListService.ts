/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReadingListSidecarV1 } from '@/features/readingLists/ReadingLists.types.ts';
import type { ReadingListGraphQLDataSource } from '@/features/readingLists/resolver/readingListResolver.ts';
import { createSuwayomiGraphQLDataSource } from '@/features/readingLists/resolver/suwayomiGraphQLDataSource.ts';
import type { IReadingListRepository } from '@/features/readingLists/storage/readingListServerMetaRepo.ts';
import { GlobalMetaReadingListRepository } from '@/features/readingLists/storage/readingListServerMetaRepo.ts';
import { createSuwayomiServerMetaClient } from '@/features/serverMeta/serverMetaClient.ts';

let repositorySingleton: GlobalMetaReadingListRepository | null = null;
let dataSourceSingleton: ReadingListGraphQLDataSource | null = null;

export const getReadingListRepository = (): IReadingListRepository => {
    if (!repositorySingleton) {
        repositorySingleton = new GlobalMetaReadingListRepository({
            client: createSuwayomiServerMetaClient(),
        });
    }

    return repositorySingleton;
};

export const refreshReadingListsFromServer = async (): Promise<void> => {
    getReadingListRepository();
    if (repositorySingleton) {
        await repositorySingleton.refreshFromServer(true);
    }
};

export const getReadingListDataSource = (): ReadingListGraphQLDataSource => {
    if (!dataSourceSingleton) {
        dataSourceSingleton = createSuwayomiGraphQLDataSource();
    }

    return dataSourceSingleton;
};

export const invalidateReadingListCatalogCache = (): void => {
    dataSourceSingleton?.invalidateCatalogCache?.();
};

export const sanitizeExportFilename = (name: string): string => {
    const slug = name
        .trim()
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/g, '-')
        .replaceAll(/^-+|-+$/g, '');

    return slug || 'reading-lists';
};

export const downloadReadingListSidecar = (sidecar: ReadingListSidecarV1, baseName: string): void => {
    const json = JSON.stringify(sidecar, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `${sanitizeExportFilename(baseName)}.reading-list.v1.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
    }, 1000);
};
