/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import { parseReadingOrderText } from '@/features/readingLists/parser/pasteListParser.ts';

describe('pasteListParser', () => {
    it('parses numbered, bulleted, checkbox, and markdown-linked comic lines with notes', () => {
        const text = `
# Act 1: Prelude
// comment line
---
1. Batman (2016) #1 - Opening issue
- [x] **[The Amazing Spider-Man Vol. 2 #12.5](https://example.com/asm)** — Tie-in note
* X-Men Annual #1 | Mutant crossover
4) Watchmen One-Shot
5. One Piece Chapter 1044
`;

        const result = parseReadingOrderText(text);

        expect(result.unparsedLines).toHaveLength(0);
        expect(result.entries).toEqual([
            expect.objectContaining({ seriesTitle: 'Batman (2016)', issueNumber: '1', notes: 'Opening issue' }),
            expect.objectContaining({
                seriesTitle: 'The Amazing Spider-Man Vol. 2',
                issueNumber: '12.5',
                notes: 'Tie-in note',
            }),
            expect.objectContaining({ seriesTitle: 'X-Men', issueNumber: 'Annual 1', notes: 'Mutant crossover' }),
            expect.objectContaining({ seriesTitle: 'Watchmen', issueNumber: 'One-Shot', notes: null }),
            expect.objectContaining({ seriesTitle: 'One Piece', issueNumber: '1044', notes: null }),
        ]);
    });

    it('expands issue ranges and comma-separated issue lists while preserving duplicates', () => {
        const text = `
Batman (2016) #1-3 - Arc start
Uncanny X-Men #129, 130, #132
Batman (2016) #1 - Intentional re-read
`;
        const result = parseReadingOrderText(text);

        expect(result.unparsedLines).toHaveLength(0);
        expect(result.entries.map((e) => `${e.seriesTitle} :: ${e.issueNumber}`)).toEqual([
            'Batman (2016) :: 1',
            'Batman (2016) :: 2',
            'Batman (2016) :: 3',
            'Uncanny X-Men :: 129',
            'Uncanny X-Men :: 130',
            'Uncanny X-Men :: 132',
            'Batman (2016) :: 1',
        ]);
    });

    it('supports CSV and TSV lines', () => {
        const text = `
Detective Comics (2016), #934, Monster Men part 1
Nightwing (2016)\t5\tPart 2
`;
        const result = parseReadingOrderText(text);

        expect(result.unparsedLines).toHaveLength(0);
        expect(result.entries).toEqual([
            expect.objectContaining({
                seriesTitle: 'Detective Comics (2016)',
                issueNumber: '934',
                notes: 'Monster Men part 1',
            }),
            expect.objectContaining({ seriesTitle: 'Nightwing (2016)', issueNumber: '5', notes: 'Part 2' }),
        ]);
    });

    it('reports oversized ranges, descending ranges, and lines missing issue numbers cleanly', () => {
        const text = `
Batman #1-500
Batman #5-2
Just a random note without numbers
Batman #7
`;
        const result = parseReadingOrderText(text, { maxRangeExpansion: 200 });

        expect(result.entries).toHaveLength(1);
        expect(result.entries[0].issueNumber).toBe('7');
        expect(result.unparsedLines).toHaveLength(3);
        expect(result.unparsedLines[0].reason).toContain('exceeds max limit');
        expect(result.unparsedLines[1].reason).toContain('descending');
        expect(result.unparsedLines[2].reason).toContain('issue or chapter number');
    });
});
