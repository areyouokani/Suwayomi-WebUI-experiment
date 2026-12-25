/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { enhancedCleanup } from '@/base/utils/Strings.ts';
import type { BulkAddMatch, BulkAddMatchReason } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import type { SourceIdInfo } from '@/features/source/Source.types.ts';

export type RawBulkAddCandidate = Omit<BulkAddMatch, 'matchReason'>;

export interface EvaluateCandidatesOptions {
    autoMatchYearEdition: boolean;
    sourcePriorityOrder: SourceIdInfo['id'][];
    maxStoredMatches?: number;
}

export interface EvaluatedCandidatesResult {
    status:
        | BulkAddEntryStatus.MATCHED
        | BulkAddEntryStatus.ALREADY_IN_LIBRARY
        | BulkAddEntryStatus.AMBIGUOUS
        | BulkAddEntryStatus.SEARCH_NO_MATCH;
    matches: BulkAddMatch[];
    selectedMatch: BulkAddMatch | null;
    ambiguityReason: string | undefined;
}

const YEAR_TOKEN_REGEX = /\b(?:19|20)\d{2}\b/;
const TRAILING_EDITION_TAG_REGEX =
    /\s*(?:\((?:(?:19|20)\d{2}(?:\s*[-–—]\s*(?:(?:19|20)\d{2}|\?))?|vol\.?\s*\d+|v\d+|digital|colored?|full\s+color|official|manga|comic|remastered|reprint|edition)\)|\[(?:(?:19|20)\d{2}(?:\s*[-–—]\s*(?:(?:19|20)\d{2}|\?))?|vol\.?\s*\d+|v\d+|digital|colored?|official)\])\s*$/i;

export const hasYearToken = (title: string): boolean => YEAR_TOKEN_REGEX.test(title);

export const stripTrailingEditionOrYear = (title: string): string => {
    let current = title.trim();
    let previous = '';

    while (current !== previous) {
        previous = current;
        current = current.replace(TRAILING_EDITION_TAG_REGEX, '').trim();
    }

    return current;
};

const getNormalizedTokens = (normalized: string): string[] => normalized.split(' ').filter((token) => token.length > 0);

const getSimilarityScore = (
    normalizedQuery: string,
    queryTokens: string[],
    normalizedCandidate: string,
    reason: BulkAddMatchReason,
): number => {
    if (reason === 'exact') {
        return 1000;
    }

    if (reason === 'base_title') {
        return 800;
    }

    if (!normalizedQuery || !normalizedCandidate) {
        return 0;
    }

    if (normalizedCandidate.startsWith(`${normalizedQuery} `) || normalizedCandidate.startsWith(normalizedQuery)) {
        return 500 - Math.min(200, Math.abs(normalizedCandidate.length - normalizedQuery.length));
    }

    if (normalizedCandidate.includes(normalizedQuery)) {
        return 300 - Math.min(150, Math.abs(normalizedCandidate.length - normalizedQuery.length));
    }

    const candidateTokens = new Set(getNormalizedTokens(normalizedCandidate));
    if (queryTokens.length > 0) {
        const overlapCount = queryTokens.filter((token) => candidateTokens.has(token)).length;
        if (overlapCount > 0) {
            const ratio = overlapCount / queryTokens.length;
            return Math.round(ratio * 200) - Math.min(50, Math.abs(candidateTokens.size - queryTokens.length) * 5);
        }
    }

    return 0;
};

const getSourcePriorityIndex = (sourceId: SourceIdInfo['id'], sourcePriorityOrder: SourceIdInfo['id'][]): number => {
    const index = sourcePriorityOrder.indexOf(sourceId);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
};

const classifyCandidateReason = (
    normalizedQuery: string,
    queryHasYear: boolean,
    candidateTitle: string,
): BulkAddMatchReason => {
    const normalizedCandidate = enhancedCleanup(candidateTitle);
    if (normalizedCandidate === normalizedQuery) {
        return 'exact';
    }

    if (!queryHasYear) {
        const baseCandidate = enhancedCleanup(stripTrailingEditionOrYear(candidateTitle));
        if (baseCandidate === normalizedQuery) {
            return 'base_title';
        }
    }

    return 'similar';
};

export const evaluateBulkAddCandidates = (
    query: string,
    rawCandidates: RawBulkAddCandidate[],
    options: EvaluateCandidatesOptions,
): EvaluatedCandidatesResult => {
    const { autoMatchYearEdition, sourcePriorityOrder, maxStoredMatches = 15 } = options;

    // Deduplicate by manga.id while preserving first-seen source priority order
    const uniqueCandidates: RawBulkAddCandidate[] = [];
    const seenIds = new Set<number>();
    rawCandidates.forEach((candidate) => {
        if (!seenIds.has(candidate.id)) {
            seenIds.add(candidate.id);
            uniqueCandidates.push(candidate);
        }
    });

    if (uniqueCandidates.length === 0) {
        return {
            status: BulkAddEntryStatus.SEARCH_NO_MATCH,
            matches: [],
            selectedMatch: null,
            ambiguityReason: undefined,
        };
    }

    const normalizedQuery = enhancedCleanup(query);
    const queryHasYear = hasYearToken(query);
    const queryTokens = getNormalizedTokens(normalizedQuery);

    const scoredCandidates = uniqueCandidates.map((candidate, originalIndex) => {
        const matchReason = classifyCandidateReason(normalizedQuery, queryHasYear, candidate.title);
        const normalizedCandidate = enhancedCleanup(candidate.title);
        const similarityScore = getSimilarityScore(normalizedQuery, queryTokens, normalizedCandidate, matchReason);
        const sourcePriority = getSourcePriorityIndex(candidate.sourceId, sourcePriorityOrder);

        return {
            match: {
                ...candidate,
                matchReason,
            } satisfies BulkAddMatch,
            similarityScore,
            sourcePriority,
            originalIndex,
        };
    });

    // Sort: highest match tier / similarity first, then source priority, then original order
    const sorted = [...scoredCandidates].sort((a, b) => {
        if (a.similarityScore !== b.similarityScore) {
            return b.similarityScore - a.similarityScore;
        }
        if (a.sourcePriority !== b.sourcePriority) {
            return a.sourcePriority - b.sourcePriority;
        }
        return a.originalIndex - b.originalIndex;
    });

    const strongMatches = sorted.filter(
        (item) => item.match.matchReason === 'exact' || item.match.matchReason === 'base_title',
    );
    const exactMatches = sorted.filter((item) => item.match.matchReason === 'exact');

    // Keep all strong matches plus top remaining candidates up to maxStoredMatches
    const strongIds = new Set(strongMatches.map((item) => item.match.id));
    const trimmedSorted = [
        ...strongMatches,
        ...sorted
            .filter((item) => !strongIds.has(item.match.id))
            .slice(0, Math.max(0, maxStoredMatches - strongMatches.length)),
    ];
    const matches = trimmedSorted.map((item) => item.match);

    // Check highest-priority source that produced any exact or base_title match
    if (strongMatches.length > 0) {
        const topPrioritySource = Math.min(...strongMatches.map((item) => item.sourcePriority));
        const topSourceExact = exactMatches.filter((item) => item.sourcePriority === topPrioritySource);
        const topSourceBase = strongMatches.filter(
            (item) => item.sourcePriority === topPrioritySource && item.match.matchReason === 'base_title',
        );

        // Unambiguous case 1: Sole exact match in top-priority source and no competing base-title editions
        if (topSourceExact.length === 1 && topSourceBase.length === 0) {
            const winner = topSourceExact[0].match;
            return {
                status: winner.inLibrary ? BulkAddEntryStatus.ALREADY_IN_LIBRARY : BulkAddEntryStatus.MATCHED,
                matches,
                selectedMatch: winner,
                ambiguityReason: undefined,
            };
        }

        // Unambiguous case 2: No exact match, sole year/edition match in top-priority source (when enabled)
        if (autoMatchYearEdition && topSourceExact.length === 0 && topSourceBase.length === 1) {
            const winner = topSourceBase[0].match;
            return {
                status: winner.inLibrary ? BulkAddEntryStatus.ALREADY_IN_LIBRARY : BulkAddEntryStatus.MATCHED,
                matches,
                selectedMatch: winner,
                ambiguityReason: undefined,
            };
        }

        // Multiple exact or year/edition variants in the same source -> ambiguous!
        const variantCount = topSourceExact.length + topSourceBase.length;
        return {
            status: BulkAddEntryStatus.AMBIGUOUS,
            matches,
            selectedMatch: null,
            ambiguityReason: variantCount > 1 ? 'multiple_editions' : 'edition_mismatch',
        };
    }

    // No exact or base-title matches, only similar candidates returned by the source -> ambiguous!
    return {
        status: BulkAddEntryStatus.AMBIGUOUS,
        matches,
        selectedMatch: null,
        ambiguityReason: 'similar_only',
    };
};

export const buildAdvancedSearchQueries = (query: string): string[] => {
    const words = enhancedCleanup(query)
        .split(' ')
        .filter((word) => word.length >= 3);

    const uniqueQueries = [query];
    words.forEach((word) => {
        if (!uniqueQueries.some((existing) => enhancedCleanup(existing) === word)) {
            uniqueQueries.push(word);
        }
    });

    return uniqueQueries;
};
