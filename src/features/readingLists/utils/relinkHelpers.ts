/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Fuse from 'fuse.js';
import type {
    ReadingListItemRecord,
    ResolverChapterNode,
    ResolverMangaNode,
} from '@/features/readingLists/ReadingLists.types.ts';

export const rankRelinkMangaCandidates = (
    mangas: readonly ResolverMangaNode[],
    query: string,
    options: { inLibraryOnly?: boolean; limit?: number } = {},
): ResolverMangaNode[] => {
    const { inLibraryOnly = false, limit = 50 } = options;
    const scoped = inLibraryOnly ? mangas.filter((manga) => manga.inLibrary) : [...mangas];
    const trimmed = query.trim();

    if (!trimmed) {
        return scoped
            .sort((a, b) => Number(b.inLibrary) - Number(a.inLibrary) || a.title.localeCompare(b.title))
            .slice(0, limit);
    }

    const fuse = new Fuse(scoped, {
        keys: ['title'],
        threshold: 0.45,
        ignoreLocation: true,
        includeScore: true,
    });

    return fuse
        .search(trimmed)
        .sort((a, b) => {
            const scoreDiff = (a.score ?? 1) - (b.score ?? 1);
            if (Math.abs(scoreDiff) > 0.05) {
                return scoreDiff;
            }
            return Number(b.item.inLibrary) - Number(a.item.inLibrary);
        })
        .slice(0, limit)
        .map((result) => result.item);
};

export const buildRelinkItemPatch = (
    manga: ResolverMangaNode,
    chapter: ResolverChapterNode,
): Pick<
    ReadingListItemRecord,
    | 'mangaId'
    | 'chapterId'
    | 'sourceOrder'
    | 'seriesTitle'
    | 'issueNumber'
    | 'chapterName'
    | 'scanlator'
    | 'thumbnailUrl'
> => ({
    mangaId: manga.id,
    chapterId: chapter.id,
    sourceOrder: chapter.sourceOrder,
    seriesTitle: manga.title,
    issueNumber:
        Number.isFinite(chapter.chapterNumber) && chapter.chapterNumber >= 0 ? String(chapter.chapterNumber) : null,
    chapterName: chapter.name,
    scanlator: chapter.scanlator,
    thumbnailUrl: manga.thumbnailUrl,
});
