/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    ReadingListItemRecord,
    ReadingListRecord,
    ReadingListSidecarItemV1,
    ReadingListSidecarListV1,
    ReadingListSidecarV1,
} from '@/features/readingLists/ReadingLists.types.ts';
import { READING_LIST_SIDECAR_SCHEMA_VERSION } from '@/features/readingLists/ReadingLists.types.ts';
import { sortByPosition } from '@/features/readingLists/utils/positionSpacing.ts';

export type SidecarErrorCode =
    | 'INVALID_JSON'
    | 'INVALID_ROOT'
    | 'UNSUPPORTED_SCHEMA_VERSION'
    | 'INVALID_FIELD_TYPE'
    | 'EMPTY_REQUIRED_STRING'
    | 'DUPLICATE_LIST_ID'
    | 'DUPLICATE_ITEM_ID'
    | 'INVALID_CURSOR_ITEM_ID'
    | 'INVALID_POSITION';

export interface SidecarValidationError {
    path: string;
    code: SidecarErrorCode;
    message: string;
}

export type SidecarValidationResult =
    | { ok: true; data: ReadingListSidecarV1 }
    | { ok: false; errors: SidecarValidationError[] };

export class ReadingListSidecarValidationError extends Error {
    public readonly errors: SidecarValidationError[];

    constructor(errors: SidecarValidationError[]) {
        super(
            errors.length
                ? `Invalid reading list sidecar: ${errors[0].path} (${errors[0].code}): ${errors[0].message}`
                : 'Invalid reading list sidecar',
        );
        this.name = 'ReadingListSidecarValidationError';
        this.errors = errors;
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const validateRequiredString = (value: unknown, path: string, errors: SidecarValidationError[]): string | null => {
    if (typeof value !== 'string') {
        errors.push({
            path,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected a string',
        });
        return null;
    }

    const trimmed = value.trim();
    if (!trimmed) {
        errors.push({
            path,
            code: 'EMPTY_REQUIRED_STRING',
            message: 'Expected a non-empty string',
        });
        return null;
    }

    return trimmed;
};

const validateNullableString = (value: unknown, path: string, errors: SidecarValidationError[]): string | null => {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value !== 'string') {
        errors.push({
            path,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected a string or null',
        });
        return null;
    }

    return value;
};

const validateNullableInteger = (value: unknown, path: string, errors: SidecarValidationError[]): number | null => {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value !== 'number' || !Number.isInteger(value)) {
        errors.push({
            path,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected an integer or null',
        });
        return null;
    }

    return value;
};

const validateFiniteNumber = (
    value: unknown,
    path: string,
    errors: SidecarValidationError[],
    code: SidecarErrorCode = 'INVALID_FIELD_TYPE',
): number | null => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push({
            path,
            code,
            message: 'Expected a finite number',
        });
        return null;
    }

    return value;
};

const validateBoolean = (value: unknown, path: string, errors: SidecarValidationError[]): boolean | null => {
    if (typeof value !== 'boolean') {
        errors.push({
            path,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected a boolean',
        });
        return null;
    }

    return value;
};

const validateSidecarItem = (
    rawItem: unknown,
    itemPath: string,
    seenItemIds: Set<string>,
    errors: SidecarValidationError[],
): ReadingListSidecarItemV1 | null => {
    if (!isRecord(rawItem)) {
        errors.push({
            path: itemPath,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected an item object',
        });
        return null;
    }

    const id = validateRequiredString(rawItem.id, `${itemPath}.id`, errors);
    if (id !== null) {
        if (seenItemIds.has(id)) {
            errors.push({
                path: `${itemPath}.id`,
                code: 'DUPLICATE_ITEM_ID',
                message: `Duplicate item id "${id}"`,
            });
        } else {
            seenItemIds.add(id);
        }
    }

    const position = validateFiniteNumber(rawItem.position, `${itemPath}.position`, errors, 'INVALID_POSITION');
    const completedInList = validateBoolean(rawItem.completedInList, `${itemPath}.completedInList`, errors);
    const mangaId = validateNullableInteger(rawItem.mangaId, `${itemPath}.mangaId`, errors);
    const chapterId = validateNullableInteger(rawItem.chapterId, `${itemPath}.chapterId`, errors);
    const sourceOrder = validateNullableInteger(rawItem.sourceOrder, `${itemPath}.sourceOrder`, errors);
    const seriesTitle = validateRequiredString(rawItem.seriesTitle, `${itemPath}.seriesTitle`, errors);
    const issueNumber = validateNullableString(rawItem.issueNumber, `${itemPath}.issueNumber`, errors);
    const chapterName = validateNullableString(rawItem.chapterName, `${itemPath}.chapterName`, errors);
    const scanlator = validateNullableString(rawItem.scanlator, `${itemPath}.scanlator`, errors);
    const thumbnailUrl = validateNullableString(rawItem.thumbnailUrl, `${itemPath}.thumbnailUrl`, errors);
    const notes = validateNullableString(rawItem.notes, `${itemPath}.notes`, errors);
    const addedAt = validateFiniteNumber(rawItem.addedAt, `${itemPath}.addedAt`, errors);
    const updatedAt = validateFiniteNumber(rawItem.updatedAt, `${itemPath}.updatedAt`, errors);

    if (
        id === null ||
        position === null ||
        completedInList === null ||
        seriesTitle === null ||
        addedAt === null ||
        updatedAt === null
    ) {
        return null;
    }

    return {
        id,
        position,
        completedInList,
        mangaId,
        chapterId,
        sourceOrder,
        seriesTitle,
        issueNumber,
        chapterName,
        scanlator,
        thumbnailUrl,
        notes,
        addedAt,
        updatedAt,
    };
};

const validateSidecarList = (
    rawList: unknown,
    listPath: string,
    seenListIds: Set<string>,
    seenItemIds: Set<string>,
    errors: SidecarValidationError[],
): ReadingListSidecarListV1 | null => {
    if (!isRecord(rawList)) {
        errors.push({
            path: listPath,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected a reading list object',
        });
        return null;
    }

    const id = validateRequiredString(rawList.id, `${listPath}.id`, errors);
    if (id !== null) {
        if (seenListIds.has(id)) {
            errors.push({
                path: `${listPath}.id`,
                code: 'DUPLICATE_LIST_ID',
                message: `Duplicate list id "${id}"`,
            });
        } else {
            seenListIds.add(id);
        }
    }

    const name = validateRequiredString(rawList.name, `${listPath}.name`, errors);
    const description = validateNullableString(rawList.description, `${listPath}.description`, errors);
    const cursorItemId = validateNullableString(rawList.cursorItemId, `${listPath}.cursorItemId`, errors);
    const createdAt = validateFiniteNumber(rawList.createdAt, `${listPath}.createdAt`, errors);
    const updatedAt = validateFiniteNumber(rawList.updatedAt, `${listPath}.updatedAt`, errors);

    const validatedItems: ReadingListSidecarItemV1[] = [];
    const listItemIds = new Set<string>();

    if (!Array.isArray(rawList.items)) {
        errors.push({
            path: `${listPath}.items`,
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected an array of reading list items',
        });
    } else {
        rawList.items.forEach((rawItem, itemIndex) => {
            const validated = validateSidecarItem(rawItem, `${listPath}.items[${itemIndex}]`, seenItemIds, errors);
            if (validated) {
                validatedItems.push(validated);
                listItemIds.add(validated.id);
            }
        });
    }

    if (cursorItemId !== null && Array.isArray(rawList.items) && !listItemIds.has(cursorItemId)) {
        errors.push({
            path: `${listPath}.cursorItemId`,
            code: 'INVALID_CURSOR_ITEM_ID',
            message: `cursorItemId "${cursorItemId}" does not match any item in list`,
        });
    }

    if (id === null || name === null || createdAt === null || updatedAt === null || !Array.isArray(rawList.items)) {
        return null;
    }

    return {
        id,
        name,
        description,
        cursorItemId,
        createdAt,
        updatedAt,
        items: sortByPosition(validatedItems),
    };
};

export const validateReadingListSidecar = (raw: unknown): SidecarValidationResult => {
    const errors: SidecarValidationError[] = [];

    if (!isRecord(raw)) {
        return {
            ok: false,
            errors: [
                {
                    path: '$',
                    code: 'INVALID_ROOT',
                    message: 'Expected a JSON object at the root of the reading list sidecar',
                },
            ],
        };
    }

    if (raw.schemaVersion !== READING_LIST_SIDECAR_SCHEMA_VERSION) {
        errors.push({
            path: '$.schemaVersion',
            code: 'UNSUPPORTED_SCHEMA_VERSION',
            message: `Expected schemaVersion ${READING_LIST_SIDECAR_SCHEMA_VERSION}, received ${String(raw.schemaVersion)}`,
        });
    }

    const exportedAt = validateFiniteNumber(raw.exportedAt, '$.exportedAt', errors);

    const validatedLists: ReadingListSidecarListV1[] = [];
    const seenListIds = new Set<string>();
    const seenItemIds = new Set<string>();

    if (!Array.isArray(raw.lists)) {
        errors.push({
            path: '$.lists',
            code: 'INVALID_FIELD_TYPE',
            message: 'Expected an array of reading lists',
        });
    } else {
        raw.lists.forEach((rawList, listIndex) => {
            const validated = validateSidecarList(rawList, `$.lists[${listIndex}]`, seenListIds, seenItemIds, errors);
            if (validated) {
                validatedLists.push(validated);
            }
        });
    }

    if (errors.length > 0 || exportedAt === null) {
        return {
            ok: false,
            errors,
        };
    }

    return {
        ok: true,
        data: {
            schemaVersion: READING_LIST_SIDECAR_SCHEMA_VERSION,
            exportedAt,
            lists: validatedLists,
        },
    };
};

export const parseAndValidateReadingListSidecar = (jsonText: string): SidecarValidationResult => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(jsonText);
    } catch (e) {
        return {
            ok: false,
            errors: [
                {
                    path: '$',
                    code: 'INVALID_JSON',
                    message: e instanceof Error ? e.message : 'Failed to parse JSON',
                },
            ],
        };
    }

    return validateReadingListSidecar(parsed);
};

export const serializeReadingListSidecar = (
    entries: ReadonlyArray<{ list: ReadingListRecord; items: readonly ReadingListItemRecord[] }>,
    exportedAt: number = Date.now(),
): ReadingListSidecarV1 => ({
    schemaVersion: READING_LIST_SIDECAR_SCHEMA_VERSION,
    exportedAt,
    lists: entries.map(({ list, items }) => ({
        id: list.id,
        name: list.name,
        description: list.description,
        cursorItemId: list.cursorItemId,
        createdAt: list.createdAt,
        updatedAt: list.updatedAt,
        items: sortByPosition(items).map((item) => ({
            id: item.id,
            position: item.position,
            completedInList: item.completedInList,
            mangaId: item.mangaId,
            chapterId: item.chapterId,
            sourceOrder: item.sourceOrder,
            seriesTitle: item.seriesTitle,
            issueNumber: item.issueNumber,
            chapterName: item.chapterName,
            scanlator: item.scanlator,
            thumbnailUrl: item.thumbnailUrl,
            notes: item.notes,
            addedAt: item.addedAt,
            updatedAt: item.updatedAt,
        })),
    })),
});
