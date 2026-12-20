/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReadingListMangaMigrationResult } from '@/features/readingLists/resolver/readingListMigrationCore.ts';
import { migrateReadingListsForMangaCore } from '@/features/readingLists/resolver/readingListMigrationCore.ts';
import {
    getReadingListDataSource,
    getReadingListRepository,
    refreshReadingListsFromServer,
} from '@/features/readingLists/services/readingListService.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';

export const migrateReadingListsForManga = async (
    fromMangaId: number,
    toMangaId: number,
): Promise<ReadingListMangaMigrationResult> => {
    await refreshReadingListsFromServer();
    const result = await migrateReadingListsForMangaCore(
        fromMangaId,
        toMangaId,
        getReadingListRepository(),
        getReadingListDataSource(),
    );

    if (result.affectedListIds.length > 0 && useReadingListsStore.getState().hasLoadedLists) {
        await useReadingListsStore.getState().loadLists();
    }

    return result;
};
