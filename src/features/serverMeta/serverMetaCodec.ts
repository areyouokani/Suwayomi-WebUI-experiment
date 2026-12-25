/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export const SERVER_META_NAMESPACE_PREFIX = 'suwayomiOrg_';
export const SERVER_META_MAX_CHUNK_LENGTH = 4000;

export interface ServerMetaEntry {
    key: string;
    value: string;
}

export type ServerMetaRecord = Record<string, string>;

export const buildServerMetaKey = (suffix: string): string => `${SERVER_META_NAMESPACE_PREFIX}${suffix}`;

export const getChunkLengthKey = (baseKey: string): string => `${baseKey}_len`;

export const getChunkPartKey = (baseKey: string, index: number): string => `${baseKey}_${index}`;

export const getChunkDeletePrefix = (baseKey: string): string => `${baseKey}_`;

const isChunkPartKeyForBase = (key: string, baseKey: string): boolean => {
    const prefix = `${baseKey}_`;
    if (!key.startsWith(prefix)) {
        return false;
    }

    const tail = key.slice(prefix.length);
    return tail === 'len' || /^\d+$/.test(tail);
};

export const metaNodesToRecord = (
    nodes: readonly { key: string; value: string }[] | null | undefined,
): ServerMetaRecord => {
    const record: ServerMetaRecord = {};
    if (!nodes) {
        return record;
    }

    nodes.forEach((node) => {
        record[node.key] = node.value;
    });

    return record;
};

export const encodeChunkedMeta = (
    baseKey: string,
    value: string,
    maxChunkLength: number = SERVER_META_MAX_CHUNK_LENGTH,
): ServerMetaEntry[] => {
    if (maxChunkLength <= 0 || !Number.isInteger(maxChunkLength)) {
        throw new Error(`Invalid maxChunkLength: ${maxChunkLength}`);
    }

    if (value.length <= maxChunkLength) {
        return [{ key: baseKey, value }];
    }

    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += maxChunkLength) {
        chunks.push(value.slice(offset, offset + maxChunkLength));
    }

    const entries: ServerMetaEntry[] = [{ key: getChunkLengthKey(baseKey), value: String(chunks.length) }];
    chunks.forEach((chunk, index) => {
        entries.push({
            key: getChunkPartKey(baseKey, index),
            value: chunk,
        });
    });

    return entries;
};

export const decodeChunkedMeta = (metaMap: Readonly<ServerMetaRecord>, baseKey: string): string | null => {
    const lengthKey = getChunkLengthKey(baseKey);
    if (Object.hasOwn(metaMap, lengthKey)) {
        const rawLength = metaMap[lengthKey];
        const count = Number(rawLength);
        if (!Number.isSafeInteger(count) || count <= 0) {
            return null;
        }

        const parts: string[] = [];
        for (let index = 0; index < count; index += 1) {
            const partKey = getChunkPartKey(baseKey, index);
            if (!Object.hasOwn(metaMap, partKey)) {
                return null;
            }
            parts.push(metaMap[partKey]);
        }

        return parts.join('');
    }

    if (Object.hasOwn(metaMap, baseKey)) {
        return metaMap[baseKey];
    }

    return null;
};

export const collectExistingMetaKeysForBase = (
    metaMap: Readonly<ServerMetaRecord> | undefined,
    baseKey: string,
): string[] => {
    if (!metaMap) {
        return [];
    }

    return Object.keys(metaMap).filter((key) => key === baseKey || isChunkPartKeyForBase(key, baseKey));
};

export const computeStaleMetaKeys = (
    metaMap: Readonly<ServerMetaRecord> | undefined,
    baseKey: string,
    nextEntries: readonly ServerMetaEntry[],
): string[] => {
    const nextKeySet = new Set(nextEntries.map((entry) => entry.key));
    const existingKeys = collectExistingMetaKeysForBase(metaMap, baseKey);

    // If existingMap was not supplied or incomplete, always clean up the alternate representation's header key
    // (e.g., remove baseKey when transitioning to chunked, or remove baseKey_len when transitioning to single).
    const fallbackStale: string[] = [];
    if (nextKeySet.has(baseKey)) {
        fallbackStale.push(getChunkLengthKey(baseKey));
    } else if (nextKeySet.has(getChunkLengthKey(baseKey))) {
        fallbackStale.push(baseKey);
    }

    const staleSet = new Set<string>();
    existingKeys.forEach((key) => {
        if (!nextKeySet.has(key)) {
            staleSet.add(key);
        }
    });
    fallbackStale.forEach((key) => {
        if (!nextKeySet.has(key) && (!metaMap || Object.hasOwn(metaMap, key))) {
            staleSet.add(key);
        }
    });

    return [...staleSet];
};

export const computeDeleteTargetsForBase = (
    metaMap: Readonly<ServerMetaRecord> | undefined,
    baseKey: string,
): { keys: string[]; prefixes: string[] } => {
    const existingKeys = collectExistingMetaKeysForBase(metaMap, baseKey);
    const keySet = new Set<string>([baseKey, ...existingKeys]);

    return {
        keys: [...keySet],
        prefixes: [getChunkDeletePrefix(baseKey)],
    };
};

export const applyMetaBatchToRecord = (
    metaMap: Readonly<ServerMetaRecord>,
    operations: {
        sets?: readonly { baseKey: string; value: string }[];
        deletes?: readonly string[];
    },
    maxChunkLength: number = SERVER_META_MAX_CHUNK_LENGTH,
): ServerMetaRecord => {
    const next: ServerMetaRecord = { ...metaMap };

    (operations.deletes ?? []).forEach((baseKey) => {
        collectExistingMetaKeysForBase(next, baseKey).forEach((key) => {
            delete next[key];
        });
    });

    (operations.sets ?? []).forEach(({ baseKey, value }) => {
        const entries = encodeChunkedMeta(baseKey, value, maxChunkLength);
        const staleKeys = computeStaleMetaKeys(next, baseKey, entries);
        staleKeys.forEach((key) => {
            delete next[key];
        });
        entries.forEach((entry) => {
            next[entry.key] = entry.value;
        });
    });

    return next;
};
