/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { FuseOptionKey } from 'fuse.js';
import { createFuzzySearch, fuzzySearch } from '@/base/utils/FuzzySearch.ts';

export interface PartitionedSearchResult<Item> {
    exactMatches: Item[];
    fuzzyMatches: Item[];
    /** Combined ordered list (`[...exactMatches, ...fuzzyMatches]`). */
    allMatches: Item[];
    fuzzyOnlyIds: ReadonlySet<number>;
}

/**
 * Splits search results into strict/exact matches and fuzzy-only ("similar") matches
 * without duplicates, preserving fuzzy relevance ranking within each bucket while ensuring
 * strict matches missed by Fuse (e.g. comma-separated genres or long descriptions) are retained.
 */
export const partitionSearchResults = <Item extends { id: number }>(
    items: readonly Item[],
    query: string,
    options: {
        isStrictMatch: (item: Item) => boolean;
        fuzzyEnabled: boolean;
        fuzzyWeights: FuseOptionKey<Item>[];
        precomputedFuzzyMatches?: readonly Item[];
    },
): PartitionedSearchResult<Item> => {
    const strictItems = items.filter(options.isStrictMatch);
    const strictIdSet = new Set(strictItems.map((item) => item.id));

    if (!options.fuzzyEnabled || !query.trim()) {
        return {
            exactMatches: strictItems,
            fuzzyMatches: [],
            allMatches: strictItems,
            fuzzyOnlyIds: new Set<number>(),
        };
    }

    const fuzzyHits =
        options.precomputedFuzzyMatches ?? fuzzySearch(createFuzzySearch(items, options.fuzzyWeights), query);

    const exactMatches: Item[] = [];
    const exactSeen = new Set<number>();
    const fuzzyMatches: Item[] = [];
    const fuzzyOnlyIds = new Set<number>();

    fuzzyHits.forEach((item) => {
        if (strictIdSet.has(item.id)) {
            if (!exactSeen.has(item.id)) {
                exactMatches.push(item);
                exactSeen.add(item.id);
            }
        } else if (!fuzzyOnlyIds.has(item.id)) {
            fuzzyMatches.push(item);
            fuzzyOnlyIds.add(item.id);
        }
    });

    // Ensure any strict match missed by Fuse (e.g., comma-separated genre query) stays in exactMatches
    strictItems.forEach((item) => {
        if (!exactSeen.has(item.id)) {
            exactMatches.push(item);
            exactSeen.add(item.id);
        }
    });

    return {
        exactMatches,
        fuzzyMatches,
        allMatches: [...exactMatches, ...fuzzyMatches],
        fuzzyOnlyIds,
    };
};
