/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { ResolverChapterNode, ResolverMangaNode } from '@/features/readingLists/ReadingLists.types.ts';
import { buildRelinkItemPatch, rankRelinkMangaCandidates } from '@/features/readingLists/utils/relinkHelpers.ts';

describe('relinkHelpers', () => {
    const mangas: ResolverMangaNode[] = [
        { id: 1, title: 'Batman (2016)', thumbnailUrl: '/thumb/1', inLibrary: true, sourceId: '1' },
        { id: 2, title: 'Batman (1940)', thumbnailUrl: '/thumb/2', inLibrary: false, sourceId: '1' },
        { id: 3, title: 'The Amazing Spider-Man', thumbnailUrl: '/thumb/3', inLibrary: true, sourceId: '2' },
    ];

    it('ranks series candidates using fuzzy matching and respects inLibraryOnly filter', () => {
        const allMatches = rankRelinkMangaCandidates(mangas, 'Batman');
        expect(allMatches.map((m) => m.id)).toEqual([1, 2]);

        const libraryOnly = rankRelinkMangaCandidates(mangas, 'Batman', { inLibraryOnly: true });
        expect(libraryOnly.map((m) => m.id)).toEqual([1]);

        const fuzzy = rankRelinkMangaCandidates(mangas, 'Spidr Man');
        expect(fuzzy[0]?.id).toBe(3);
    });

    it('builds relink patch updating target IDs and snapshot metadata without overwriting list state', () => {
        const chapter: ResolverChapterNode = {
            id: 555,
            mangaId: 1,
            name: 'Batman #50 - The Wedding',
            chapterNumber: 50,
            sourceOrder: 50,
            scanlator: 'DC',
            isRead: true,
            isDownloaded: true,
            isBookmarked: false,
            pageCount: 36,
            lastPageRead: 35,
        };

        const patch = buildRelinkItemPatch(mangas[0], chapter);
        expect(patch).toEqual({
            mangaId: 1,
            chapterId: 555,
            sourceOrder: 50,
            seriesTitle: 'Batman (2016)',
            issueNumber: '50',
            chapterName: 'Batman #50 - The Wedding',
            scanlator: 'DC',
            thumbnailUrl: '/thumb/1',
        });
        expect('completedInList' in patch).toBe(false);
        expect('notes' in patch).toBe(false);
    });
});
