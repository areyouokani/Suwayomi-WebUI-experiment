/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { ReadingListRecord, ReadingListSummary } from '@/features/readingLists/ReadingLists.types.ts';
import {
    DEFAULT_READING_LIST_SORT_PREFERENCE,
    filterReadingLists,
    normalizeReadingListSortPreference,
    sortReadingLists,
} from '@/features/readingLists/utils/readingListSort.ts';

const makeList = (
    id: string,
    name: string,
    overrides: Partial<Pick<ReadingListRecord, 'description' | 'createdAt' | 'updatedAt'>> = {},
): ReadingListRecord => ({
    id,
    name,
    description: null,
    cursorItemId: null,
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
});

describe('readingListSort', () => {
    const lists: ReadingListRecord[] = [
        makeList('list-a', 'Event 10', {
            description: 'Big crossover finale',
            createdAt: 3000,
            updatedAt: 5000,
        }),
        makeList('list-b', 'Event 2', {
            description: 'Early tie-ins',
            createdAt: 1000,
            updatedAt: 7000,
        }),
        makeList('list-c', 'alpha run', {
            description: null,
            createdAt: 2000,
            updatedAt: 6000,
        }),
        makeList('list-d', 'Empty Event', {
            description: 'Waiting for issues',
            createdAt: 4000,
            updatedAt: 4000,
        }),
    ];

    const summaries: Record<string, ReadingListSummary> = {
        'list-a': { totalCount: 10, completedCount: 5 }, // 50%, 5 remaining
        'list-b': { totalCount: 4, completedCount: 4 }, // 100%, 0 remaining
        'list-c': { totalCount: 20, completedCount: 0 }, // 0%, 20 remaining
        'list-d': { totalCount: 0, completedCount: 0 }, // 0%, 0 remaining
    };

    it('sorts by updatedAt descending and ascending without mutating input', () => {
        const originalIds = lists.map((list) => list.id);

        expect(sortReadingLists(lists, summaries, { sortBy: 'updatedAt', direction: 'desc' }).map((l) => l.id)).toEqual(
            ['list-b', 'list-c', 'list-a', 'list-d'],
        );
        expect(sortReadingLists(lists, summaries, { sortBy: 'updatedAt', direction: 'asc' }).map((l) => l.id)).toEqual([
            'list-d',
            'list-a',
            'list-c',
            'list-b',
        ]);
        expect(lists.map((list) => list.id)).toEqual(originalIds);
    });

    it('sorts by createdAt descending and ascending', () => {
        expect(sortReadingLists(lists, summaries, { sortBy: 'createdAt', direction: 'desc' }).map((l) => l.id)).toEqual(
            ['list-d', 'list-a', 'list-c', 'list-b'],
        );
        expect(sortReadingLists(lists, summaries, { sortBy: 'createdAt', direction: 'asc' }).map((l) => l.id)).toEqual([
            'list-b',
            'list-c',
            'list-a',
            'list-d',
        ]);
    });

    it('sorts alphabetically with natural numeric collation and case insensitivity', () => {
        expect(
            sortReadingLists(lists, summaries, { sortBy: 'alphabetically', direction: 'asc' }).map((l) => l.name),
        ).toEqual(['alpha run', 'Empty Event', 'Event 2', 'Event 10']);

        expect(
            sortReadingLists(lists, summaries, { sortBy: 'alphabetically', direction: 'desc' }).map((l) => l.name),
        ).toEqual(['Event 10', 'Event 2', 'Empty Event', 'alpha run']);
    });

    it('sorts by completion progress with deterministic tie-breakers', () => {
        expect(sortReadingLists(lists, summaries, { sortBy: 'progress', direction: 'desc' }).map((l) => l.id)).toEqual([
            'list-b', // 100%
            'list-a', // 50%
            'list-c', // 0% (0/20)
            'list-d', // 0% (0/0)
        ]);

        expect(sortReadingLists(lists, summaries, { sortBy: 'progress', direction: 'asc' }).map((l) => l.id)).toEqual([
            'list-d', // 0% (0/0)
            'list-c', // 0% (0/20)
            'list-a', // 50%
            'list-b', // 100%
        ]);
    });

    it('sorts by remaining items and total items in both directions', () => {
        expect(
            sortReadingLists(lists, summaries, { sortBy: 'remainingCount', direction: 'desc' }).map((l) => l.id),
        ).toEqual(['list-c', 'list-a', 'list-b', 'list-d']);

        expect(
            sortReadingLists(lists, summaries, { sortBy: 'remainingCount', direction: 'asc' }).map((l) => l.id),
        ).toEqual(['list-d', 'list-b', 'list-a', 'list-c']);

        expect(
            sortReadingLists(lists, summaries, { sortBy: 'totalCount', direction: 'desc' }).map((l) => l.id),
        ).toEqual(['list-c', 'list-a', 'list-b', 'list-d']);

        expect(sortReadingLists(lists, summaries, { sortBy: 'totalCount', direction: 'asc' }).map((l) => l.id)).toEqual(
            ['list-d', 'list-b', 'list-a', 'list-c'],
        );
    });

    it('breaks timestamp ties alphabetically by name', () => {
        const tied = [
            makeList('z', 'Zeta', { createdAt: 5000, updatedAt: 5000 }),
            makeList('a', 'Alpha', { createdAt: 5000, updatedAt: 5000 }),
        ];

        expect(sortReadingLists(tied, {}, { sortBy: 'updatedAt', direction: 'desc' }).map((l) => l.id)).toEqual([
            'a',
            'z',
        ]);
    });

    it('filters lists by name or description case-insensitively', () => {
        expect(filterReadingLists(lists, '').map((l) => l.id)).toEqual(['list-a', 'list-b', 'list-c', 'list-d']);
        expect(filterReadingLists(lists, '  EVENT ').map((l) => l.id)).toEqual(['list-a', 'list-b', 'list-d']);
        expect(filterReadingLists(lists, 'crossover').map((l) => l.id)).toEqual(['list-a']);
        expect(filterReadingLists(lists, 'nonexistent')).toEqual([]);
    });

    it('normalizes valid and malformed persisted sort preferences safely', () => {
        expect(normalizeReadingListSortPreference(null)).toEqual(DEFAULT_READING_LIST_SORT_PREFERENCE);
        expect(normalizeReadingListSortPreference('invalid')).toEqual(DEFAULT_READING_LIST_SORT_PREFERENCE);
        expect(normalizeReadingListSortPreference({ sortBy: 'unknown', direction: 'asc' })).toEqual({
            sortBy: 'updatedAt',
            direction: 'asc',
        });
        expect(normalizeReadingListSortPreference({ sortBy: 'alphabetically', direction: 'sideways' })).toEqual({
            sortBy: 'alphabetically',
            direction: 'asc',
        });
        expect(normalizeReadingListSortPreference({ sortBy: 'progress', direction: 'asc' })).toEqual({
            sortBy: 'progress',
            direction: 'asc',
        });
    });
});
