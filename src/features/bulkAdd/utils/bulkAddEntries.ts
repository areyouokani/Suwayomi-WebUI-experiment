/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    AddableBulkAddEntry,
    BulkAddEntry,
    BulkAddMatch,
    BulkAddProgress,
} from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';

export class BulkAddEntries {
    public static hasStatus(entry: BulkAddEntry, ...statuses: BulkAddEntryStatus[]): boolean {
        return statuses.includes(entry.status);
    }

    public static isSearching(entry: BulkAddEntry): boolean {
        return BulkAddEntries.hasStatus(entry, BulkAddEntryStatus.SEARCH_PENDING, BulkAddEntryStatus.SEARCHING);
    }

    public static isAbortable(entry: BulkAddEntry): boolean {
        return BulkAddEntries.isSearching(entry);
    }

    public static getAllMatches(entry: BulkAddEntry): BulkAddMatch[] {
        const combined: BulkAddMatch[] = [];
        const seen = new Set<number>();

        [...entry.manualMatches, ...entry.searchMatches].forEach((match) => {
            if (!seen.has(match.id)) {
                seen.add(match.id);
                combined.push(match);
            }
        });

        return combined;
    }

    public static getSelectedMatchIds(entry: BulkAddEntry): number[] {
        if (entry.selectedMatchMangaIds && entry.selectedMatchMangaIds.length > 0) {
            return [...new Set(entry.selectedMatchMangaIds)];
        }

        if (entry.selectedMatchMangaId != null) {
            return [entry.selectedMatchMangaId];
        }

        return [];
    }

    public static getSelectedMatches(entry: BulkAddEntry): BulkAddMatch[] {
        const selectedIds = BulkAddEntries.getSelectedMatchIds(entry);
        if (!selectedIds.length) {
            return [];
        }

        const byId = new Map(BulkAddEntries.getAllMatches(entry).map((match) => [match.id, match]));
        return selectedIds.map((id) => byId.get(id)).filter((match): match is BulkAddMatch => match !== undefined);
    }

    public static getSelectedMatch(entry: BulkAddEntry): BulkAddMatch | undefined {
        return BulkAddEntries.getSelectedMatches(entry)[0];
    }

    public static getOtherMatches(entry: BulkAddEntry): BulkAddMatch[] {
        const selectedIdSet = new Set(BulkAddEntries.getSelectedMatchIds(entry));
        return BulkAddEntries.getAllMatches(entry).filter((match) => !selectedIdSet.has(match.id));
    }

    public static getAddableMatches(entry: BulkAddEntry): BulkAddMatch[] {
        if (
            entry.isExcluded ||
            !BulkAddEntries.hasStatus(entry, BulkAddEntryStatus.MATCHED, BulkAddEntryStatus.ADD_FAILED)
        ) {
            return [];
        }

        return BulkAddEntries.getSelectedMatches(entry).filter((match) => !match.inLibrary);
    }

    public static getHaveStatus(entries: BulkAddEntry[], ...statuses: BulkAddEntryStatus[]): BulkAddEntry[] {
        return entries.filter((entry) => BulkAddEntries.hasStatus(entry, ...statuses));
    }

    public static getHaveStatusInOrder(entries: BulkAddEntry[], ...statuses: BulkAddEntryStatus[]): BulkAddEntry[] {
        return BulkAddEntries.getHaveStatus(entries, ...statuses).toSorted((a, b) => a.order - b.order);
    }

    public static getActiveEntriesOrdered(
        entries: BulkAddEntry[],
        activeStatus: BulkAddEntryStatus,
        ...statuses: BulkAddEntryStatus[]
    ): BulkAddEntry[] {
        return BulkAddEntries.getHaveStatus(entries, ...statuses).toSorted((a, b) => {
            if (a.status === activeStatus && b.status !== activeStatus) {
                return -1;
            }
            if (a.status !== activeStatus && b.status === activeStatus) {
                return 1;
            }
            return a.order - b.order;
        });
    }

    public static getAddable(entries: BulkAddEntry[]): AddableBulkAddEntry[] {
        return entries.filter((entry): entry is AddableBulkAddEntry => {
            if (entry.isExcluded || entry.selectedMatchMangaId == null || entry.selectedMatchSourceId == null) {
                return false;
            }

            return BulkAddEntries.getAddableMatches(entry).length > 0;
        });
    }

    public static getAddableMatchCount(entries: BulkAddEntry[]): number {
        const ids = new Set<number>();
        entries.forEach((entry) => {
            BulkAddEntries.getAddableMatches(entry).forEach((match) => ids.add(match.id));
        });
        return ids.size;
    }

    public static getProgress(entries: BulkAddEntry[]): BulkAddProgress {
        let matched = 0;
        let ambiguous = 0;
        let alreadyInLibrary = 0;
        let noMatch = 0;
        let failed = 0;
        let aborted = 0;
        let added = 0;
        let addFailed = 0;

        entries.forEach((entry) => {
            switch (entry.status) {
                case BulkAddEntryStatus.MATCHED:
                    matched += 1;
                    break;
                case BulkAddEntryStatus.AMBIGUOUS:
                    ambiguous += 1;
                    break;
                case BulkAddEntryStatus.ALREADY_IN_LIBRARY:
                    alreadyInLibrary += 1;
                    break;
                case BulkAddEntryStatus.SEARCH_NO_MATCH:
                    noMatch += 1;
                    break;
                case BulkAddEntryStatus.SEARCH_FAILED:
                    failed += 1;
                    break;
                case BulkAddEntryStatus.SEARCH_ABORTED:
                    aborted += 1;
                    break;
                case BulkAddEntryStatus.ADDED:
                    added += 1;
                    break;
                case BulkAddEntryStatus.ADD_FAILED:
                    addFailed += 1;
                    break;
                default:
                    break;
            }
        });

        return {
            total: entries.length,
            completed: matched + ambiguous + alreadyInLibrary + noMatch + failed + aborted + added + addFailed,
            matched,
            ambiguous,
            alreadyInLibrary,
            noMatch,
            failed: failed + addFailed,
            added,
        };
    }

    public static isSearchComplete(entries: BulkAddEntry[]): boolean {
        if (!entries.length) {
            return false;
        }

        return entries.every(
            (entry) =>
                !BulkAddEntries.hasStatus(entry, BulkAddEntryStatus.SEARCH_PENDING, BulkAddEntryStatus.SEARCHING),
        );
    }
}
