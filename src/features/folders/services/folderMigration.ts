/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { GetMangasBaseQuery, GetMangasBaseQueryVariables } from '@/lib/graphql/generated/graphql.ts';
import { GET_MANGAS_BASE } from '@/lib/graphql/manga/MangaQuery.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { getFolderRepository } from '@/features/folders/services/folderService.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';

export const migrateFoldersForManga = async (
    fromMangaId: number,
    toMangaId: number,
    fallbackTitle: string,
): Promise<number> => {
    if (fromMangaId === toMangaId) {
        return 0;
    }

    const repo = getFolderRepository();
    const { folders, items } = await repo.getAllState();
    const hasReference =
        items.some((item) => item.mangaId === fromMangaId) ||
        folders.some((folder) => folder.coverMangaId === fromMangaId);
    if (!hasReference) {
        return 0;
    }

    let seriesTitle = fallbackTitle;
    let sourceId: string | null | undefined;
    let thumbnailUrl: string | null | undefined;

    try {
        const res = await requestManager.getMangas<GetMangasBaseQuery, GetMangasBaseQueryVariables>(
            GET_MANGAS_BASE,
            { filter: { id: { equalTo: toMangaId } } },
            { fetchPolicy: 'network-only' },
        ).response;
        const dest = res.data?.mangas.nodes[0];
        if (dest) {
            ({ title: seriesTitle, sourceId, thumbnailUrl } = dest);
        }
    } catch {
        // Fall back to provided title if metadata fetch fails
    }

    const migratedCount = await repo.migrateManga(
        fromMangaId,
        {
            mangaId: toMangaId,
            seriesTitle,
            sourceId,
            thumbnailUrl,
        },
        { skipRefresh: true },
    );

    if (migratedCount > 0 && useFoldersStore.getState().hasLoaded) {
        await useFoldersStore.getState().loadAll();
    }

    return migratedCount;
};
