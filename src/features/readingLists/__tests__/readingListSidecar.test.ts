/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import type { ReadingListSidecarV1 } from '@/features/readingLists/ReadingLists.types.ts';
import {
    parseAndValidateReadingListSidecar,
    serializeReadingListSidecar,
    validateReadingListSidecar,
} from '@/features/readingLists/sidecar/readingListSidecar.ts';

const createValidSidecar = (): ReadingListSidecarV1 => ({
    schemaVersion: 1,
    exportedAt: 1730000000000,
    lists: [
        {
            id: 'list-1',
            name: 'Crisis Event',
            description: 'Main crossover reading order',
            cursorItemId: 'item-2',
            createdAt: 1730000000000,
            updatedAt: 1730000000500,
            items: [
                {
                    id: 'item-1',
                    position: 1024,
                    completedInList: true,
                    mangaId: 10,
                    chapterId: 101,
                    sourceOrder: 1,
                    seriesTitle: 'Batman (2016)',
                    issueNumber: '1',
                    chapterName: 'Issue #1',
                    scanlator: 'DC',
                    thumbnailUrl: '/api/v1/manga/10/thumbnail',
                    notes: null,
                    addedAt: 1730000000100,
                    updatedAt: 1730000000100,
                },
                {
                    id: 'item-2',
                    position: 2048,
                    completedInList: false,
                    mangaId: 10,
                    chapterId: 101, // intentional duplicate chapterId with distinct item.id
                    sourceOrder: 1,
                    seriesTitle: 'Batman (2016)',
                    issueNumber: '1',
                    chapterName: 'Issue #1 (re-read)',
                    scanlator: 'DC',
                    thumbnailUrl: '/api/v1/manga/10/thumbnail',
                    notes: 'Re-read flashback',
                    addedAt: 1730000000200,
                    updatedAt: 1730000000200,
                },
            ],
        },
    ],
});

describe('readingListSidecar', () => {
    it('accepts a valid schemaVersion: 1 sidecar and preserves duplicate chapterId entries', () => {
        const sidecar = createValidSidecar();
        const result = parseAndValidateReadingListSidecar(JSON.stringify(sidecar));

        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.data.schemaVersion).toBe(1);
            expect(result.data.lists[0].items).toHaveLength(2);
            expect(result.data.lists[0].items[0].chapterId).toBe(101);
            expect(result.data.lists[0].items[1].chapterId).toBe(101);
            expect(result.data.lists[0].items[0].id).not.toBe(result.data.lists[0].items[1].id);
        }
    });

    it('rejects malformed JSON strings', () => {
        const result = parseAndValidateReadingListSidecar('{not valid json');

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.errors[0].code).toBe('INVALID_JSON');
        }
    });

    it('rejects unsupported schemaVersion values', () => {
        const sidecar = { ...createValidSidecar(), schemaVersion: 2 };
        const result = validateReadingListSidecar(sidecar);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.errors.some((err) => err.code === 'UNSUPPORTED_SCHEMA_VERSION')).toBe(true);
        }
    });

    it('rejects duplicate item.id values and invalid cursorItemId references', () => {
        const sidecar = createValidSidecar();
        sidecar.lists[0].cursorItemId = 'non-existent-item';
        sidecar.lists[0].items[1].id = 'item-1';

        const result = validateReadingListSidecar(sidecar);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            const codes = result.errors.map((err) => err.code);
            expect(codes).toContain('DUPLICATE_ITEM_ID');
            expect(codes).toContain('INVALID_CURSOR_ITEM_ID');
        }
    });

    it('rejects non-finite positions and empty required strings', () => {
        const sidecar = createValidSidecar();
        sidecar.lists[0].name = '   ';
        sidecar.lists[0].items[0].position = Number.NaN;
        sidecar.lists[0].items[0].seriesTitle = '';

        const result = validateReadingListSidecar(sidecar);

        expect(result.ok).toBe(false);
        if (!result.ok) {
            const codes = result.errors.map((err) => err.code);
            expect(codes).toContain('EMPTY_REQUIRED_STRING');
            expect(codes).toContain('INVALID_POSITION');
        }
    });

    it('serializes records in position order for lossless round-trip validation', () => {
        const serialized = serializeReadingListSidecar(
            [
                {
                    list: {
                        id: 'l-1',
                        name: 'Ordered List',
                        description: null,
                        cursorItemId: 'i-a',
                        createdAt: 100,
                        updatedAt: 200,
                    },
                    items: [
                        {
                            id: 'i-b',
                            listId: 'l-1',
                            position: 2048,
                            completedInList: false,
                            mangaId: 1,
                            chapterId: 2,
                            sourceOrder: 2,
                            seriesTitle: 'Series A',
                            issueNumber: '2',
                            chapterName: '#2',
                            scanlator: null,
                            thumbnailUrl: null,
                            notes: null,
                            addedAt: 102,
                            updatedAt: 102,
                        },
                        {
                            id: 'i-a',
                            listId: 'l-1',
                            position: 1024,
                            completedInList: true,
                            mangaId: 1,
                            chapterId: 1,
                            sourceOrder: 1,
                            seriesTitle: 'Series A',
                            issueNumber: '1',
                            chapterName: '#1',
                            scanlator: null,
                            thumbnailUrl: null,
                            notes: null,
                            addedAt: 101,
                            updatedAt: 101,
                        },
                    ],
                },
            ],
            999,
        );

        const validated = validateReadingListSidecar(serialized);
        expect(validated.ok).toBe(true);
        if (validated.ok) {
            expect(validated.data.lists[0].items.map((item) => item.id)).toEqual(['i-a', 'i-b']);
            expect(validated.data.exportedAt).toBe(999);
        }
    });
});
