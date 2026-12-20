/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReadingListGraphQLDataSource } from '@/features/readingLists/resolver/readingListResolver.ts';
import type {
    IReadingListRepository,
    ReadingListItemPatch,
} from '@/features/readingLists/storage/readingListServerMetaRepo.ts';
import { matchItemsToTargetManga } from '@/features/readingLists/utils/bulkRelinkHelpers.ts';
import { buildRelinkItemPatch } from '@/features/readingLists/utils/relinkHelpers.ts';

export interface ReadingListMangaMigrationResult {
    affectedListIds: string[];
    relinkedCount: number;
    unlinkedCount: number;
}

/**
 * Remaps all reading list items linked to `fromMangaId` onto `toMangaId`'s chapters.
 * Matched issues are relinked to their corresponding destination chapter; issues that do not
 * exist on the destination source have their stale manga/chapter IDs cleared so they surface
 * as Missing instead of silently pointing at the retired source.
 */
export const migrateReadingListsForMangaCore = async (
    fromMangaId: number,
    toMangaId: number,
    repo: IReadingListRepository,
    dataSource: ReadingListGraphQLDataSource,
): Promise<ReadingListMangaMigrationResult> => {
    if (fromMangaId === toMangaId) {
        return { affectedListIds: [], relinkedCount: 0, unlinkedCount: 0 };
    }

    const lists = await repo.getAllLists();
    if (!lists.length) {
        return { affectedListIds: [], relinkedCount: 0, unlinkedCount: 0 };
    }

    const affectedByListId = new Map<string, Awaited<ReturnType<IReadingListRepository['getItems']>>>();
    await Promise.all(
        lists.map(async (list) => {
            const items = await repo.getItems(list.id);
            const affected = items.filter((item) => item.mangaId === fromMangaId);
            if (affected.length > 0) {
                affectedByListId.set(list.id, affected);
            }
        }),
    );

    if (affectedByListId.size === 0) {
        return { affectedListIds: [], relinkedCount: 0, unlinkedCount: 0 };
    }

    const [destMangas, destChapters] = await Promise.all([
        dataSource.getMangasByIds([toMangaId]),
        dataSource.getChaptersByMangaIds([toMangaId]),
    ]);
    const [destManga] = destMangas;
    if (!destManga) {
        return { affectedListIds: [], relinkedCount: 0, unlinkedCount: 0 };
    }

    let relinkedCount = 0;
    let unlinkedCount = 0;
    const affectedListIds: string[] = [];

    for (const [listId, affectedItems] of affectedByListId.entries()) {
        const { matched, unmatched } = matchItemsToTargetManga(affectedItems, destChapters);
        const updates: { itemId: string; patch: ReadingListItemPatch }[] = [
            ...matched.map(({ item, chapter }) => ({
                itemId: item.id,
                patch: buildRelinkItemPatch(destManga, chapter),
            })),
            ...unmatched.map((item) => ({
                itemId: item.id,
                patch: {
                    mangaId: null,
                    chapterId: null,
                    sourceOrder: null,
                },
            })),
        ];

        if (updates.length > 0) {
            // Sequential per list to preserve repository mutation queue clarity
            // oxlint-disable-next-line no-await-in-loop
            await repo.updateItems(listId, updates);
            affectedListIds.push(listId);
            relinkedCount += matched.length;
            unlinkedCount += unmatched.length;
        }
    }

    return { affectedListIds, relinkedCount, unlinkedCount };
};
