/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type {
    FolderItemRecord,
    FolderRecord,
    FolderSidecarFolderV1,
    FolderSidecarItemV1,
    FolderSidecarV1,
} from '@/features/folders/Folders.types.ts';
import { FOLDER_SIDECAR_SCHEMA_VERSION } from '@/features/folders/Folders.types.ts';
import { compareFoldersByPosition } from '@/features/folders/utils/folderTree.ts';

export interface FolderSidecarValidationIssue {
    path: string;
    message: string;
}

export type FolderSidecarValidationResult =
    | { ok: true; data: FolderSidecarV1; errors: [] }
    | { ok: false; data: null; errors: FolderSidecarValidationIssue[] };

export class FolderSidecarValidationError extends Error {
    public readonly issues: FolderSidecarValidationIssue[];

    constructor(issues: FolderSidecarValidationIssue[]) {
        const summary = issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
        super(`Invalid Folders JSON sidecar: ${summary}`);
        this.name = 'FolderSidecarValidationError';
        this.issues = issues;
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const isNullableString = (value: unknown): value is string | null =>
    value === null || value === undefined || typeof value === 'string';

const isSafeInteger = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isNullableSafeInteger = (value: unknown): value is number | null =>
    value === null || value === undefined || isSafeInteger(value);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const validateFolder = (
    raw: unknown,
    path: string,
    issues: FolderSidecarValidationIssue[],
): FolderSidecarFolderV1 | null => {
    if (!isRecord(raw)) {
        issues.push({ path, message: 'Expected an object' });
        return null;
    }

    const startErrors = issues.length;

    if (!isNonEmptyString(raw.id)) {
        issues.push({ path: `${path}.id`, message: 'Expected a non-empty string' });
    }
    if (!isSafeInteger(raw.categoryId)) {
        issues.push({ path: `${path}.categoryId`, message: 'Expected a non-negative safe integer' });
    }
    if (typeof raw.categoryNameSnapshot !== 'string') {
        issues.push({ path: `${path}.categoryNameSnapshot`, message: 'Expected a string' });
    }
    if (raw.parentId !== null && raw.parentId !== undefined && !isNonEmptyString(raw.parentId)) {
        issues.push({ path: `${path}.parentId`, message: 'Expected null or a non-empty string' });
    }
    if (!isNonEmptyString(raw.name)) {
        issues.push({ path: `${path}.name`, message: 'Expected a non-empty string' });
    }
    if (!isNullableString(raw.description)) {
        issues.push({ path: `${path}.description`, message: 'Expected string or null' });
    }
    if (!isFiniteNumber(raw.position)) {
        issues.push({ path: `${path}.position`, message: 'Expected a finite number' });
    }
    if (!isNullableSafeInteger(raw.coverMangaId)) {
        issues.push({ path: `${path}.coverMangaId`, message: 'Expected null or a non-negative safe integer' });
    }
    if (!isNullableString(raw.color)) {
        issues.push({ path: `${path}.color`, message: 'Expected string or null' });
    }
    if (raw.pinned !== undefined && raw.pinned !== null && typeof raw.pinned !== 'boolean') {
        issues.push({ path: `${path}.pinned`, message: 'Expected boolean when present' });
    }
    if (raw.manualSort !== undefined && raw.manualSort !== null && typeof raw.manualSort !== 'boolean') {
        issues.push({ path: `${path}.manualSort`, message: 'Expected boolean when present' });
    }
    if (!isFiniteNumber(raw.createdAt)) {
        issues.push({ path: `${path}.createdAt`, message: 'Expected a finite timestamp' });
    }
    if (!isFiniteNumber(raw.updatedAt)) {
        issues.push({ path: `${path}.updatedAt`, message: 'Expected a finite timestamp' });
    }

    if (issues.length > startErrors) {
        return null;
    }

    return {
        id: (raw.id as string).trim(),
        categoryId: raw.categoryId as number,
        categoryNameSnapshot: (raw.categoryNameSnapshot as string).trim(),
        parentId: raw.parentId ? (raw.parentId as string).trim() : null,
        name: (raw.name as string).trim(),
        description: (raw.description as string | null | undefined) ?? null,
        position: raw.position as number,
        coverMangaId: (raw.coverMangaId as number | null | undefined) ?? null,
        color: (raw.color as string | null | undefined) ?? null,
        ...(raw.pinned === true ? { pinned: true } : {}),
        ...(raw.manualSort === true ? { manualSort: true } : {}),
        createdAt: raw.createdAt as number,
        updatedAt: raw.updatedAt as number,
    };
};

const validateItem = (
    raw: unknown,
    path: string,
    issues: FolderSidecarValidationIssue[],
): FolderSidecarItemV1 | null => {
    if (!isRecord(raw)) {
        issues.push({ path, message: 'Expected an object' });
        return null;
    }

    const startErrors = issues.length;

    if (!isNonEmptyString(raw.id)) {
        issues.push({ path: `${path}.id`, message: 'Expected a non-empty string' });
    }
    if (!isSafeInteger(raw.categoryId)) {
        issues.push({ path: `${path}.categoryId`, message: 'Expected a non-negative safe integer' });
    }
    if (!isNonEmptyString(raw.folderId)) {
        issues.push({ path: `${path}.folderId`, message: 'Expected a non-empty string' });
    }
    if (!isSafeInteger(raw.mangaId)) {
        issues.push({ path: `${path}.mangaId`, message: 'Expected a non-negative safe integer' });
    }
    if (!isNonEmptyString(raw.seriesTitle)) {
        issues.push({ path: `${path}.seriesTitle`, message: 'Expected a non-empty string' });
    }
    if (!isNullableString(raw.sourceId)) {
        issues.push({ path: `${path}.sourceId`, message: 'Expected string or null' });
    }
    if (!isNullableString(raw.thumbnailUrl)) {
        issues.push({ path: `${path}.thumbnailUrl`, message: 'Expected string or null' });
    }
    if (!isFiniteNumber(raw.position)) {
        issues.push({ path: `${path}.position`, message: 'Expected a finite number' });
    }
    if (!isFiniteNumber(raw.addedAt)) {
        issues.push({ path: `${path}.addedAt`, message: 'Expected a finite timestamp' });
    }
    if (!isFiniteNumber(raw.updatedAt)) {
        issues.push({ path: `${path}.updatedAt`, message: 'Expected a finite timestamp' });
    }

    if (issues.length > startErrors) {
        return null;
    }

    return {
        id: (raw.id as string).trim(),
        categoryId: raw.categoryId as number,
        folderId: (raw.folderId as string).trim(),
        mangaId: raw.mangaId as number,
        seriesTitle: (raw.seriesTitle as string).trim(),
        sourceId: (raw.sourceId as string | null | undefined) ?? null,
        thumbnailUrl: (raw.thumbnailUrl as string | null | undefined) ?? null,
        position: raw.position as number,
        addedAt: raw.addedAt as number,
        updatedAt: raw.updatedAt as number,
    };
};

const detectFolderCycles = (
    folders: readonly FolderSidecarFolderV1[],
    folderById: ReadonlyMap<string, FolderSidecarFolderV1>,
    issues: FolderSidecarValidationIssue[],
): void => {
    // 0 = unvisited, 1 = visiting, 2 = verified acyclic
    const state = new Map<string, number>();

    folders.forEach((folder, index) => {
        if (state.get(folder.id) === 2) {
            return;
        }

        const trail: string[] = [];
        const trailSet = new Set<string>();
        let cursor: FolderSidecarFolderV1 | undefined = folder;

        while (cursor) {
            if (state.get(cursor.id) === 2) {
                break;
            }
            if (trailSet.has(cursor.id)) {
                issues.push({
                    path: `folders[${index}].parentId`,
                    message: `Folder "${folder.id}" participates in a parent cycle`,
                });
                break;
            }
            trail.push(cursor.id);
            trailSet.add(cursor.id);
            cursor = cursor.parentId ? folderById.get(cursor.parentId) : undefined;
        }

        trail.forEach((id) => state.set(id, 2));
    });
};

export const validateFolderSidecar = (raw: unknown): FolderSidecarValidationResult => {
    const issues: FolderSidecarValidationIssue[] = [];

    if (!isRecord(raw)) {
        return {
            ok: false,
            data: null,
            errors: [{ path: '$', message: 'Expected a JSON object' }],
        };
    }

    if (raw.schemaVersion !== FOLDER_SIDECAR_SCHEMA_VERSION) {
        issues.push({
            path: 'schemaVersion',
            message: `Unsupported schemaVersion "${String(raw.schemaVersion)}" (expected ${FOLDER_SIDECAR_SCHEMA_VERSION})`,
        });
    }

    if (!isFiniteNumber(raw.exportedAt)) {
        issues.push({ path: 'exportedAt', message: 'Expected a finite numeric timestamp' });
    }

    if (!Array.isArray(raw.folders)) {
        issues.push({ path: 'folders', message: 'Expected an array of folders' });
    }

    if (!Array.isArray(raw.items)) {
        issues.push({ path: 'items', message: 'Expected an array of folder items' });
    }

    if (issues.length > 0) {
        return { ok: false, data: null, errors: issues };
    }

    const parsedFolders: FolderSidecarFolderV1[] = [];
    const folderById = new Map<string, FolderSidecarFolderV1>();

    (raw.folders as unknown[]).forEach((entry, index) => {
        const folder = validateFolder(entry, `folders[${index}]`, issues);
        if (!folder) {
            return;
        }
        if (folderById.has(folder.id)) {
            issues.push({ path: `folders[${index}].id`, message: `Duplicate folder id "${folder.id}"` });
            return;
        }
        folderById.set(folder.id, folder);
        parsedFolders.push(folder);
    });

    // Referential integrity on parentId (exists + same categoryId + no self-parent)
    parsedFolders.forEach((folder, index) => {
        if (folder.parentId === null) {
            return;
        }
        if (folder.parentId === folder.id) {
            issues.push({ path: `folders[${index}].parentId`, message: 'Folder cannot be its own parent' });
            return;
        }
        const parent = folderById.get(folder.parentId);
        if (!parent) {
            issues.push({
                path: `folders[${index}].parentId`,
                message: `Parent folder "${folder.parentId}" does not exist in sidecar`,
            });
            return;
        }
        if (parent.categoryId !== folder.categoryId) {
            issues.push({
                path: `folders[${index}].parentId`,
                message: `Parent folder "${folder.parentId}" belongs to category ${parent.categoryId}, expected ${folder.categoryId}`,
            });
        }
    });

    detectFolderCycles(parsedFolders, folderById, issues);

    const parsedItems: FolderSidecarItemV1[] = [];
    const seenItemIds = new Set<string>();
    const seenFolderMangaPairs = new Set<string>();

    (raw.items as unknown[]).forEach((entry, index) => {
        const item = validateItem(entry, `items[${index}]`, issues);
        if (!item) {
            return;
        }
        if (seenItemIds.has(item.id)) {
            issues.push({ path: `items[${index}].id`, message: `Duplicate item id "${item.id}"` });
            return;
        }
        seenItemIds.add(item.id);

        const folder = folderById.get(item.folderId);
        if (!folder) {
            issues.push({
                path: `items[${index}].folderId`,
                message: `Folder "${item.folderId}" does not exist in sidecar`,
            });
            return;
        }

        if (folder.categoryId !== item.categoryId) {
            issues.push({
                path: `items[${index}].categoryId`,
                message: `Item categoryId ${item.categoryId} does not match folder "${item.folderId}" categoryId ${folder.categoryId}`,
            });
            return;
        }

        const pairKey = `${item.folderId}:${item.mangaId}`;
        if (seenFolderMangaPairs.has(pairKey)) {
            issues.push({
                path: `items[${index}]`,
                message: `Duplicate assignment of manga ${item.mangaId} in folder "${item.folderId}"`,
            });
            return;
        }
        seenFolderMangaPairs.add(pairKey);
        parsedItems.push(item);
    });

    if (issues.length > 0) {
        return { ok: false, data: null, errors: issues };
    }

    return {
        ok: true,
        data: {
            schemaVersion: FOLDER_SIDECAR_SCHEMA_VERSION,
            exportedAt: raw.exportedAt as number,
            folders: parsedFolders,
            items: parsedItems,
        },
        errors: [],
    };
};

export const parseAndValidateFolderSidecar = (jsonText: string): FolderSidecarValidationResult => {
    try {
        const parsed = JSON.parse(jsonText) as unknown;
        return validateFolderSidecar(parsed);
    } catch (err) {
        return {
            ok: false,
            data: null,
            errors: [
                {
                    path: '$',
                    message: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON',
                },
            ],
        };
    }
};

export const serializeFolderSidecar = (
    folders: readonly FolderRecord[],
    items: readonly FolderItemRecord[],
    exportedAt: number = Date.now(),
): FolderSidecarV1 => {
    const sortedFolders = [...folders].sort((a, b) => a.categoryId - b.categoryId || compareFoldersByPosition(a, b));
    const folderIds = new Set(sortedFolders.map((folder) => folder.id));

    const sortedItems = items
        .filter((item) => folderIds.has(item.folderId))
        .sort(
            (a, b) =>
                a.categoryId - b.categoryId ||
                a.folderId.localeCompare(b.folderId) ||
                a.position - b.position ||
                a.addedAt - b.addedAt ||
                a.id.localeCompare(b.id),
        );

    return {
        schemaVersion: FOLDER_SIDECAR_SCHEMA_VERSION,
        exportedAt,
        folders: sortedFolders.map((folder) => ({
            id: folder.id,
            categoryId: folder.categoryId,
            categoryNameSnapshot: folder.categoryNameSnapshot,
            parentId: folder.parentId,
            name: folder.name,
            description: folder.description,
            position: folder.position,
            coverMangaId: folder.coverMangaId,
            color: folder.color,
            ...(folder.pinned ? { pinned: true } : {}),
            ...(folder.manualSort ? { manualSort: true } : {}),
            createdAt: folder.createdAt,
            updatedAt: folder.updatedAt,
        })),
        items: sortedItems.map((item) => ({
            id: item.id,
            categoryId: item.categoryId,
            folderId: item.folderId,
            mangaId: item.mangaId,
            seriesTitle: item.seriesTitle,
            sourceId: item.sourceId,
            thumbnailUrl: item.thumbnailUrl,
            position: item.position,
            addedAt: item.addedAt,
            updatedAt: item.updatedAt,
        })),
    };
};
