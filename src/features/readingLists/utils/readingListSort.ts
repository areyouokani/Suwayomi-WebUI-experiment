/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReadingListRecord, ReadingListSummary } from '@/features/readingLists/ReadingLists.types.ts';

export type ReadingListSortKey =
    | 'updatedAt'
    | 'createdAt'
    | 'alphabetically'
    | 'progress'
    | 'remainingCount'
    | 'totalCount';

export type ReadingListSortDirection = 'asc' | 'desc';

export interface ReadingListSortPreference {
    sortBy: ReadingListSortKey;
    direction: ReadingListSortDirection;
}

export const READING_LIST_SORT_STORAGE_KEY = 'reading-lists-sort';

export const READING_LIST_SORT_KEYS: readonly ReadingListSortKey[] = [
    'updatedAt',
    'createdAt',
    'alphabetically',
    'progress',
    'remainingCount',
    'totalCount',
];

export const DEFAULT_READING_LIST_SORT_DIRECTION: Record<ReadingListSortKey, ReadingListSortDirection> = {
    updatedAt: 'desc',
    createdAt: 'desc',
    alphabetically: 'asc',
    progress: 'desc',
    remainingCount: 'desc',
    totalCount: 'desc',
};

export const DEFAULT_READING_LIST_SORT_PREFERENCE: ReadingListSortPreference = {
    sortBy: 'updatedAt',
    direction: 'desc',
};

const EMPTY_SUMMARY: ReadingListSummary = {
    totalCount: 0,
    completedCount: 0,
};

const titleCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const isReadingListSortKey = (value: unknown): value is ReadingListSortKey =>
    typeof value === 'string' && (READING_LIST_SORT_KEYS as readonly string[]).includes(value);

const isReadingListSortDirection = (value: unknown): value is ReadingListSortDirection =>
    value === 'asc' || value === 'desc';

export const normalizeReadingListSortPreference = (raw: unknown): ReadingListSortPreference => {
    if (!raw || typeof raw !== 'object') {
        return DEFAULT_READING_LIST_SORT_PREFERENCE;
    }

    const candidate = raw as Partial<Record<keyof ReadingListSortPreference, unknown>>;
    const sortBy = isReadingListSortKey(candidate.sortBy)
        ? candidate.sortBy
        : DEFAULT_READING_LIST_SORT_PREFERENCE.sortBy;
    const direction = isReadingListSortDirection(candidate.direction)
        ? candidate.direction
        : DEFAULT_READING_LIST_SORT_DIRECTION[sortBy];

    return { sortBy, direction };
};

export const filterReadingLists = (lists: readonly ReadingListRecord[], query: string): ReadingListRecord[] => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
        return [...lists];
    }

    return lists.filter((list) => {
        const nameMatch = list.name.toLowerCase().includes(normalizedQuery);
        if (nameMatch) {
            return true;
        }

        return (list.description ?? '').toLowerCase().includes(normalizedQuery);
    });
};

const getSummary = (summaries: Readonly<Record<string, ReadingListSummary>>, listId: string): ReadingListSummary =>
    summaries[listId] ?? EMPTY_SUMMARY;

const getProgressRatio = (summary: ReadingListSummary): number =>
    summary.totalCount > 0 ? summary.completedCount / summary.totalCount : 0;

const getRemainingCount = (summary: ReadingListSummary): number =>
    Math.max(0, summary.totalCount - summary.completedCount);

export const sortReadingLists = (
    lists: readonly ReadingListRecord[],
    summaries: Readonly<Record<string, ReadingListSummary>>,
    preference: ReadingListSortPreference,
): ReadingListRecord[] => {
    const dir = preference.direction === 'asc' ? 1 : -1;

    return [...lists].sort((a, b) => {
        const nameCompare = () => titleCollator.compare(a.name, b.name);
        const idCompare = () => a.id.localeCompare(b.id);

        switch (preference.sortBy) {
            case 'updatedAt':
                return (a.updatedAt - b.updatedAt) * dir || nameCompare() || idCompare();

            case 'createdAt':
                return (a.createdAt - b.createdAt) * dir || nameCompare() || idCompare();

            case 'alphabetically':
                return nameCompare() * dir || b.updatedAt - a.updatedAt || idCompare();

            case 'progress': {
                const summaryA = getSummary(summaries, a.id);
                const summaryB = getSummary(summaries, b.id);

                return (
                    (getProgressRatio(summaryA) - getProgressRatio(summaryB)) * dir ||
                    (summaryA.completedCount - summaryB.completedCount) * dir ||
                    (summaryA.totalCount - summaryB.totalCount) * dir ||
                    nameCompare() ||
                    idCompare()
                );
            }

            case 'remainingCount': {
                const summaryA = getSummary(summaries, a.id);
                const summaryB = getSummary(summaries, b.id);

                return (
                    (getRemainingCount(summaryA) - getRemainingCount(summaryB)) * dir ||
                    (summaryA.totalCount - summaryB.totalCount) * dir ||
                    nameCompare() ||
                    idCompare()
                );
            }

            case 'totalCount': {
                const summaryA = getSummary(summaries, a.id);
                const summaryB = getSummary(summaries, b.id);

                return (
                    (summaryA.totalCount - summaryB.totalCount) * dir ||
                    (summaryA.completedCount - summaryB.completedCount) * dir ||
                    nameCompare() ||
                    idCompare()
                );
            }

            default:
                return 0;
        }
    });
};
