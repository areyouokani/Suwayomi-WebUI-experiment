/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import {
    applyMetaBatchToRecord,
    buildServerMetaKey,
    collectExistingMetaKeysForBase,
    computeDeleteTargetsForBase,
    computeStaleMetaKeys,
    decodeChunkedMeta,
    encodeChunkedMeta,
    getChunkLengthKey,
    getChunkPartKey,
    metaNodesToRecord,
    SERVER_META_MAX_CHUNK_LENGTH,
} from '@/features/serverMeta/serverMetaCodec.ts';

describe('serverMetaCodec', () => {
    it('stores values within the chunk limit in a single key without chunk wrapper', () => {
        const key = buildServerMetaKey('folders_v1');
        const exact = 'a'.repeat(SERVER_META_MAX_CHUNK_LENGTH);
        const entries = encodeChunkedMeta(key, exact);

        expect(entries).toEqual([{ key, value: exact }]);
        expect(decodeChunkedMeta(metaNodesToRecord(entries), key)).toBe(exact);
    });

    it('chunks values exceeding the chunk limit and reassembles them losslessly', () => {
        const key = buildServerMetaKey('readingList_1_v1');
        const payload = `${'x'.repeat(4000)}🎉${'y'.repeat(4500)}`;
        const entries = encodeChunkedMeta(key, payload, 4000);

        expect(entries).toHaveLength(4); // _len + 3 parts
        expect(entries[0]).toEqual({ key: getChunkLengthKey(key), value: '3' });
        expect(entries[1].key).toBe(getChunkPartKey(key, 0));
        expect(entries[2].key).toBe(getChunkPartKey(key, 1));
        expect(entries[3].key).toBe(getChunkPartKey(key, 2));

        const record = metaNodesToRecord(entries);
        expect(decodeChunkedMeta(record, key)).toBe(payload);
    });

    it('returns null when a chunked entry is missing a part or has an invalid length', () => {
        const key = buildServerMetaKey('broken_v1');
        expect(decodeChunkedMeta({ [getChunkLengthKey(key)]: '2', [getChunkPartKey(key, 0)]: 'abc' }, key)).toBeNull();
        expect(decodeChunkedMeta({ [getChunkLengthKey(key)]: '0' }, key)).toBeNull();
        expect(decodeChunkedMeta({ [getChunkLengthKey(key)]: 'nan' }, key)).toBeNull();
        expect(decodeChunkedMeta({}, key)).toBeNull();
    });

    it('computes stale keys when growing from single to chunked, shrinking chunks, or reverting to single', () => {
        const key = buildServerMetaKey('test_v1');

        // Single -> chunked: baseKey becomes stale
        const singleRecord = { [key]: 'short' };
        const chunkedEntries = encodeChunkedMeta(key, 'a'.repeat(25), 10);
        expect(computeStaleMetaKeys(singleRecord, key, chunkedEntries)).toEqual([key]);

        // 3 chunks -> 2 chunks: _2 becomes stale
        const threeChunks = metaNodesToRecord(chunkedEntries);
        const twoChunkEntries = encodeChunkedMeta(key, 'b'.repeat(15), 10);
        expect(computeStaleMetaKeys(threeChunks, key, twoChunkEntries)).toEqual([getChunkPartKey(key, 2)]);

        // 3 chunks -> single: _len, _0, _1, _2 all become stale
        const backToSingle = encodeChunkedMeta(key, 'small', 10);
        expect(computeStaleMetaKeys(threeChunks, key, backToSingle).sort()).toEqual(
            [getChunkLengthKey(key), getChunkPartKey(key, 0), getChunkPartKey(key, 1), getChunkPartKey(key, 2)].sort(),
        );
    });

    it('does not collide with sibling keys that share a prefix', () => {
        const listA = buildServerMetaKey('readingList_abc_v1');
        const listAB = buildServerMetaKey('readingList_abc_extra_v1');
        const record = {
            [getChunkLengthKey(listA)]: '2',
            [getChunkPartKey(listA, 0)]: 'part0',
            [getChunkPartKey(listA, 1)]: 'part1',
            [listAB]: 'sibling',
        };

        expect(collectExistingMetaKeysForBase(record, listA).sort()).toEqual(
            [getChunkLengthKey(listA), getChunkPartKey(listA, 0), getChunkPartKey(listA, 1)].sort(),
        );
        expect(computeDeleteTargetsForBase(record, listA)).toEqual({
            keys: [listA, getChunkLengthKey(listA), getChunkPartKey(listA, 0), getChunkPartKey(listA, 1)],
            prefixes: [`${listA}_`],
        });
    });

    it('applies batch sets and deletes cleanly to an in-memory meta record', () => {
        const keyA = buildServerMetaKey('a_v1');
        const keyB = buildServerMetaKey('b_v1');
        const initial = applyMetaBatchToRecord(
            {},
            {
                sets: [
                    { baseKey: keyA, value: '123456789012345' },
                    { baseKey: keyB, value: 'hello' },
                ],
            },
            10,
        );

        expect(decodeChunkedMeta(initial, keyA)).toBe('123456789012345');
        expect(decodeChunkedMeta(initial, keyB)).toBe('hello');

        const updated = applyMetaBatchToRecord(
            initial,
            {
                sets: [{ baseKey: keyA, value: 'short' }],
                deletes: [keyB],
            },
            10,
        );

        expect(updated).toEqual({ [keyA]: 'short' });
        expect(decodeChunkedMeta(updated, keyA)).toBe('short');
        expect(decodeChunkedMeta(updated, keyB)).toBeNull();
    });
});
