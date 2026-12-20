/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import { enhancedCleanup } from '@/base/utils/Strings.ts';
import { partitionSearchResults } from '@/features/library/utils/librarySearchPartition.ts';

interface MockLibraryManga {
    id: number;
    title: string;
    genre: string[];
    description?: string | null;
}

const WEIGHTS = [
    { name: 'title', weight: 10 },
    { name: 'genre', weight: 2.5 },
    { name: 'description', weight: 0.5 },
];

const strictMatch = (query: string, manga: MockLibraryManga): boolean => {
    const cleaned = enhancedCleanup(query);
    if (enhancedCleanup(manga.title).includes(cleaned)) {
        return true;
    }
    const genreTokens = query.split(',').map(enhancedCleanup).filter(Boolean);
    const cleanedGenres = manga.genre.map(enhancedCleanup).join(', ');
    if (genreTokens.length > 0 && genreTokens.every((token) => cleanedGenres.includes(token))) {
        return true;
    }
    return enhancedCleanup(manga.description ?? '').includes(cleaned);
};

describe('partitionSearchResults', () => {
    const catalog: MockLibraryManga[] = [
        { id: 1, title: 'Naruto', genre: ['Action', 'Shounen'] },
        { id: 2, title: 'Bleach', genre: ['Action', 'Shounen'] },
        { id: 3, title: 'Vinland Saga', genre: ['Adventure', 'Shonen'] },
        { id: 4, title: 'Berserk', genre: ['Action', 'Shonen'] },
        { id: 5, title: 'Shounen Note', genre: ['Drama'] },
    ];

    it('separates strict matches from fuzzy-only matches and ranks title matches first', () => {
        const result = partitionSearchResults(catalog, 'Shounen', {
            isStrictMatch: (m) => strictMatch('Shounen', m),
            fuzzyEnabled: true,
            fuzzyWeights: WEIGHTS,
        });

        expect(result.exactMatches.map((m) => m.id)).toEqual([5, 1, 2]);
        expect(result.fuzzyMatches.map((m) => m.id)).toEqual([3, 4]);
        expect([...result.fuzzyOnlyIds].sort()).toEqual([3, 4]);
        expect(result.allMatches.map((m) => m.id)).toEqual([5, 1, 2, 3, 4]);
    });

    it('returns only fuzzy matches for typo queries with zero exact matches', () => {
        const result = partitionSearchResults(catalog, 'Narutoo', {
            isStrictMatch: (m) => strictMatch('Narutoo', m),
            fuzzyEnabled: true,
            fuzzyWeights: WEIGHTS,
        });

        expect(result.exactMatches).toEqual([]);
        expect(result.fuzzyMatches.map((m) => m.id)).toEqual([1]);
        expect(result.fuzzyOnlyIds.has(1)).toBe(true);
    });

    it('preserves strict comma-separated genre matches even when fuzzy search is enabled', () => {
        const result = partitionSearchResults(catalog, 'action, shounen', {
            isStrictMatch: (m) => strictMatch('action, shounen', m),
            fuzzyEnabled: true,
            fuzzyWeights: WEIGHTS,
        });

        expect(result.exactMatches.map((m) => m.id).sort()).toEqual([1, 2]);
        expect(result.fuzzyOnlyIds.has(1)).toBe(false);
        expect(result.fuzzyOnlyIds.has(2)).toBe(false);
    });

    it('returns no fuzzy matches when fuzzySearch is disabled', () => {
        const result = partitionSearchResults(catalog, 'Shounen', {
            isStrictMatch: (m) => strictMatch('Shounen', m),
            fuzzyEnabled: false,
            fuzzyWeights: WEIGHTS,
        });

        expect(result.exactMatches.map((m) => m.id)).toEqual([1, 2, 5]);
        expect(result.fuzzyMatches).toEqual([]);
        expect(result.fuzzyOnlyIds.size).toBe(0);
    });
});
