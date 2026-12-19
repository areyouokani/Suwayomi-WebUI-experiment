/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import {
    MIN_POSITION_GAP,
    POSITION_STEP,
    computeInsertedPosition,
    computeInsertedPositionsBatch,
    computeMovePosition,
    needsRebalance,
    rebalancePositions,
    sortByPosition,
} from '@/features/readingLists/utils/positionSpacing.ts';

describe('positionSpacing', () => {
    it('computes initial, append, prepend, and midpoint positions', () => {
        expect(computeInsertedPosition(null, null)).toBe(POSITION_STEP);
        expect(computeInsertedPosition(POSITION_STEP, null)).toBe(POSITION_STEP * 2);
        expect(computeInsertedPosition(null, POSITION_STEP)).toBe(POSITION_STEP / 2);
        expect(computeInsertedPosition(1024, 2048)).toBe(1536);
    });

    it('signals rebalance when gap falls below minimum threshold', () => {
        expect(computeInsertedPosition(100, 100 + MIN_POSITION_GAP)).toBeNull();
        expect(computeInsertedPosition(null, MIN_POSITION_GAP)).toBeNull();
        expect(needsRebalance([1024, 2048, 3072])).toBe(false);
        expect(needsRebalance([1024, 1024 + MIN_POSITION_GAP / 2])).toBe(true);
        expect(needsRebalance([0, 1024])).toBe(true);
    });

    it('rebalances items into evenly spaced POSITION_STEP increments', () => {
        const items = [
            { id: 'a', position: 1.00001, addedAt: 1 },
            { id: 'b', position: 1.00002, addedAt: 2 },
            { id: 'c', position: 1.00003, addedAt: 3 },
        ];
        const rebalanced = rebalancePositions(items);

        expect(rebalanced.map((item) => item.position)).toEqual([1024, 2048, 3072]);
        expect(needsRebalance(rebalanced.map((item) => item.position))).toBe(false);
    });

    it('computes batch insert positions and returns null when gap is too tight', () => {
        expect(computeInsertedPositionsBatch(1000, 2000, 3)).toEqual([1250, 1500, 1750]);
        expect(computeInsertedPositionsBatch(1000, 1000.0001, 3)).toBeNull();
    });

    it('handles repeated midpoint moves and automatically rebalances when precision is exhausted', () => {
        let items = [
            { id: 'a', position: 1024, addedAt: 1 },
            { id: 'b', position: 2048, addedAt: 2 },
            { id: 'c', position: 3072, addedAt: 3 },
        ];

        let rebalanceCount = 0;

        for (let i = 0; i < 40; i += 1) {
            const targetId = i % 2 === 0 ? 'c' : 'b';
            const moveResult = computeMovePosition(items, targetId, 1);

            if (moveResult.rebalanced) {
                rebalanceCount += 1;
                items = moveResult.rebalanced;
            } else {
                items = sortByPosition(
                    items.map((item) => (item.id === targetId ? { ...item, position: moveResult.position } : item)),
                );
            }
        }

        expect(rebalanceCount).toBeGreaterThan(0);
        expect(items[0].id).toBe('a');
        expect(needsRebalance(items.map((item) => item.position))).toBe(false);
    });

    it('supports reordering in a 200-item crossover list without duplicate positions', () => {
        let items = Array.from({ length: 200 }, (_, index) => ({
            id: `item-${index}`,
            position: (index + 1) * POSITION_STEP,
            addedAt: index,
        }));

        const moveToTop = computeMovePosition(items, 'item-199', 0);
        items = moveToTop.rebalanced
            ? moveToTop.rebalanced
            : sortByPosition(
                  items.map((item) => (item.id === 'item-199' ? { ...item, position: moveToTop.position } : item)),
              );

        expect(items[0].id).toBe('item-199');
        expect(new Set(items.map((item) => item.position)).size).toBe(200);
    });
});
