/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import {
    extractChapterIssue,
    normalizeIssueNumber,
    normalizeSeriesTitleBase,
    normalizeSeriesTitleStrict,
} from '@/features/readingLists/utils/issueNormalizer.ts';

describe('issueNormalizer', () => {
    describe('normalizeSeriesTitleStrict / normalizeSeriesTitleBase', () => {
        it('normalizes punctuation, ampersands, apostrophes, and diacritics', () => {
            expect(normalizeSeriesTitleStrict("Batman & Robin's Café!")).toBe('batman and robins cafe');
            expect(normalizeSeriesTitleStrict('Spider-Man:   Blue')).toBe('spider man blue');
        });

        it('preserves publication year/volume in strict mode while stripping them in base mode', () => {
            expect(normalizeSeriesTitleStrict('Batman (2016)')).toBe('batman 2016');
            expect(normalizeSeriesTitleStrict('Batman (1940)')).toBe('batman 1940');
            expect(normalizeSeriesTitleStrict('Batman (2016)')).not.toBe(normalizeSeriesTitleStrict('Batman (1940)'));

            expect(normalizeSeriesTitleBase('Batman (2016)')).toBe('batman');
            expect(normalizeSeriesTitleBase('Batman (1940-2011)')).toBe('batman');
            expect(normalizeSeriesTitleBase('The Amazing Spider-Man Vol. 2')).toBe('amazing spider man');
            expect(normalizeSeriesTitleBase('Amazing Spider-Man (Vol. 2)')).toBe('amazing spider man');
        });
    });

    describe('normalizeIssueNumber', () => {
        it('canonicalizes leading zeros, decimals, and common issue prefixes', () => {
            expect(normalizeIssueNumber('#001')).toEqual({ kind: 'standard', numeric: 1, canonical: 'standard:1' });
            expect(normalizeIssueNumber('Issue 01')).toEqual({ kind: 'standard', numeric: 1, canonical: 'standard:1' });
            expect(normalizeIssueNumber('Ch. 012.50')).toEqual({
                kind: 'standard',
                numeric: 12.5,
                canonical: 'standard:12.5',
            });
            expect(normalizeIssueNumber('.5')).toEqual({
                kind: 'standard',
                numeric: 0.5,
                canonical: 'standard:0.5',
            });
            expect(normalizeIssueNumber(0)).toEqual({ kind: 'standard', numeric: 0, canonical: 'standard:0' });
        });

        it('distinguishes Annual, Special, and One-Shot from standard issues', () => {
            const annual1 = normalizeIssueNumber('Annual #01');
            const issue1 = normalizeIssueNumber('#1');
            const special2 = normalizeIssueNumber('Special 2');
            const oneshot = normalizeIssueNumber('One-Shot');

            expect(annual1).toEqual({ kind: 'annual', numeric: 1, canonical: 'annual:1' });
            expect(annual1?.canonical).not.toBe(issue1?.canonical);
            expect(special2).toEqual({ kind: 'special', numeric: 2, canonical: 'special:2' });
            expect(oneshot).toEqual({ kind: 'oneshot', numeric: null, canonical: 'oneshot' });
        });

        it('returns null for negative numbers and empty inputs', () => {
            expect(normalizeIssueNumber(-1)).toBeNull();
            expect(normalizeIssueNumber('')).toBeNull();
            expect(normalizeIssueNumber('   ')).toBeNull();
            expect(normalizeIssueNumber(null)).toBeNull();
            expect(normalizeIssueNumber(undefined)).toBeNull();
        });
    });

    describe('extractChapterIssue', () => {
        it('prefers Annual/Special qualifiers in chapter name over bare chapterNumber', () => {
            expect(extractChapterIssue({ chapterNumber: 1, name: 'Batman Annual #1' })).toEqual({
                kind: 'annual',
                numeric: 1,
                canonical: 'annual:1',
            });
        });

        it('uses chapterNumber when recognized and falls back to name when chapterNumber is -1', () => {
            expect(extractChapterIssue({ chapterNumber: 12.5, name: 'Some Arc Title' })).toEqual({
                kind: 'standard',
                numeric: 12.5,
                canonical: 'standard:12.5',
            });
            expect(extractChapterIssue({ chapterNumber: -1, name: 'Issue #042 - Finale' })).toEqual({
                kind: 'standard',
                numeric: 42,
                canonical: 'standard:42',
            });
        });
    });
});
