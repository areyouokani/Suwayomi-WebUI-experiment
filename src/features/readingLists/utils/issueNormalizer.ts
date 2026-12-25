/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ResolverChapterNode } from '@/features/readingLists/ReadingLists.types.ts';

export type NormalizedIssueKind = 'standard' | 'annual' | 'special' | 'oneshot';

export interface NormalizedIssue {
    kind: NormalizedIssueKind;
    numeric: number | null;
    canonical: string;
}

const COMBINING_DIACRITICS_REGEX = /[\u0300-\u036f]/g;
const PARENTHETICAL_YEAR_OR_VOL_REGEX =
    /\s*\((?:(?:19|20)\d{2}(?:\s*[-–—]\s*(?:(?:19|20)\d{2}|present)?)?|(?:vol(?:ume)?\.?\s*\d+))\)/gi;
const TRAILING_VOLUME_REGEX = /\s+(?:vol(?:ume)?\.?\s*\d+)$/gi;
const LEADING_ARTICLE_REGEX = /^(?:the|a|an)\s+/i;
const NON_ALPHANUMERIC_REGEX = /[^a-z0-9]+/g;

const ANNUAL_REGEX = /\bannual\b/i;
const SPECIAL_REGEX = /\bspecial\b/i;
const ONESHOT_REGEX = /\b(?:one[\s-]?shot|oneshot)\b/i;
const ISSUE_NUMBER_REGEX =
    /(?:(?:#|no\.?|num(?:ber)?\.?|issue|iss\.?|ch(?:apter)?\.?|ep(?:isode)?\.?|pt\.?|part)\s*)?(\d+(?:\.\d+)?|\.\d+)/i;

export const normalizeSeriesTitleStrict = (title: string): string =>
    title
        .normalize('NFKD')
        .replaceAll(COMBINING_DIACRITICS_REGEX, '')
        .toLowerCase()
        .replaceAll('&', ' and ')
        .replaceAll("'", '')
        .replaceAll('\u2019', '')
        .replaceAll(NON_ALPHANUMERIC_REGEX, ' ')
        .trim();

export const normalizeSeriesTitleBase = (title: string): string => {
    const withoutQualifiers = title
        .normalize('NFKD')
        .replaceAll(COMBINING_DIACRITICS_REGEX, '')
        .replaceAll(PARENTHETICAL_YEAR_OR_VOL_REGEX, '')
        .replaceAll(TRAILING_VOLUME_REGEX, '')
        .trim();

    const strict = normalizeSeriesTitleStrict(withoutQualifiers);
    const withoutArticle = strict.replace(LEADING_ARTICLE_REGEX, '').trim();

    return withoutArticle || strict;
};

const formatCanonicalNumeric = (value: number): string => {
    if (!Number.isFinite(value)) {
        return '';
    }

    if (Object.is(value, -0) || value === 0) {
        return '0';
    }

    return String(Number(value.toFixed(6)));
};

const detectIssueKind = (text: string): NormalizedIssueKind => {
    if (ANNUAL_REGEX.test(text)) {
        return 'annual';
    }

    if (SPECIAL_REGEX.test(text)) {
        return 'special';
    }

    if (ONESHOT_REGEX.test(text)) {
        return 'oneshot';
    }

    return 'standard';
};

export const normalizeIssueNumber = (raw: string | number | null | undefined): NormalizedIssue | null => {
    if (raw === null || raw === undefined) {
        return null;
    }

    if (typeof raw === 'number') {
        if (!Number.isFinite(raw) || raw < 0) {
            return null;
        }

        const canonicalNumber = formatCanonicalNumeric(raw);
        return {
            kind: 'standard',
            numeric: Number(canonicalNumber),
            canonical: `standard:${canonicalNumber}`,
        };
    }

    const trimmed = raw.trim();
    if (!trimmed) {
        return null;
    }

    const kind = detectIssueKind(trimmed);
    const match = ISSUE_NUMBER_REGEX.exec(trimmed);
    if (!match) {
        if (kind === 'oneshot') {
            return {
                kind: 'oneshot',
                numeric: null,
                canonical: 'oneshot',
            };
        }

        const fallbackToken = normalizeSeriesTitleStrict(trimmed);
        if (!fallbackToken) {
            return null;
        }

        return {
            kind,
            numeric: null,
            canonical: `${kind}:${fallbackToken}`,
        };
    }

    const parsed = Number(match[1]);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return null;
    }

    const canonicalNumber = formatCanonicalNumeric(parsed);
    return {
        kind,
        numeric: Number(canonicalNumber),
        canonical: `${kind}:${canonicalNumber}`,
    };
};

export const extractChapterIssue = (
    chapter: Pick<ResolverChapterNode, 'chapterNumber' | 'name'>,
): NormalizedIssue | null => {
    const nameKind = detectIssueKind(chapter.name);

    if (nameKind !== 'standard') {
        const fromName = normalizeIssueNumber(chapter.name);
        if (fromName) {
            return fromName;
        }

        if (Number.isFinite(chapter.chapterNumber) && chapter.chapterNumber >= 0) {
            const canonicalNumber = formatCanonicalNumeric(chapter.chapterNumber);
            return {
                kind: nameKind,
                numeric: Number(canonicalNumber),
                canonical: `${nameKind}:${canonicalNumber}`,
            };
        }

        return {
            kind: nameKind,
            numeric: null,
            canonical: nameKind,
        };
    }

    if (Number.isFinite(chapter.chapterNumber) && chapter.chapterNumber >= 0) {
        return normalizeIssueNumber(chapter.chapterNumber);
    }

    return normalizeIssueNumber(chapter.name);
};
