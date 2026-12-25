/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export const POSITION_STEP = 1024;
export const MIN_POSITION_GAP = 1e-4;

export const computeInsertedPosition = (prevPosition: number | null, nextPosition: number | null): number | null => {
    if (prevPosition === null && nextPosition === null) {
        return POSITION_STEP;
    }

    if (prevPosition !== null && nextPosition === null) {
        if (!Number.isFinite(prevPosition)) {
            return null;
        }
        return prevPosition + POSITION_STEP;
    }

    if (prevPosition === null && nextPosition !== null) {
        if (!Number.isFinite(nextPosition) || nextPosition <= MIN_POSITION_GAP * 2) {
            return null;
        }
        return nextPosition / 2;
    }

    if (
        prevPosition === null ||
        nextPosition === null ||
        !Number.isFinite(prevPosition) ||
        !Number.isFinite(nextPosition)
    ) {
        return null;
    }

    const gap = nextPosition - prevPosition;
    if (gap <= MIN_POSITION_GAP * 2) {
        return null;
    }

    const midpoint = prevPosition + gap / 2;
    if (midpoint <= prevPosition || midpoint >= nextPosition) {
        return null;
    }

    return midpoint;
};

export const rebalancePositions = <T extends { position: number }>(items: readonly T[]): T[] =>
    items.map((item, index) => ({
        ...item,
        position: (index + 1) * POSITION_STEP,
    }));

export const computeInsertedPositionsBatch = (
    prevPosition: number | null,
    nextPosition: number | null,
    count: number,
): number[] | null => {
    if (count <= 0) {
        return [];
    }

    if (prevPosition === null && nextPosition === null) {
        return Array.from({ length: count }, (_, index) => (index + 1) * POSITION_STEP);
    }

    if (prevPosition !== null && nextPosition === null) {
        if (!Number.isFinite(prevPosition)) {
            return null;
        }
        return Array.from({ length: count }, (_, index) => prevPosition + (index + 1) * POSITION_STEP);
    }

    if (prevPosition === null && nextPosition !== null) {
        if (!Number.isFinite(nextPosition)) {
            return null;
        }
        const step = nextPosition / (count + 1);
        if (step <= MIN_POSITION_GAP) {
            return null;
        }
        return Array.from({ length: count }, (_, index) => step * (index + 1));
    }

    if (
        prevPosition === null ||
        nextPosition === null ||
        !Number.isFinite(prevPosition) ||
        !Number.isFinite(nextPosition)
    ) {
        return null;
    }

    const gap = nextPosition - prevPosition;
    const step = gap / (count + 1);
    if (step <= MIN_POSITION_GAP) {
        return null;
    }

    const positions = Array.from({ length: count }, (_, index) => prevPosition + step * (index + 1));
    for (let i = 0; i < positions.length; i += 1) {
        const lower = i === 0 ? prevPosition : positions[i - 1];
        const upper = i === positions.length - 1 ? nextPosition : positions[i + 1];
        if (positions[i] <= lower || positions[i] >= upper) {
            return null;
        }
    }

    return positions;
};
