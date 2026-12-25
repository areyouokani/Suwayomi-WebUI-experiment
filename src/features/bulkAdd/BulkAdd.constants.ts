/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { BulkAddSearchOptions, BulkAddState } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus, BulkAddPhase } from '@/features/bulkAdd/BulkAdd.types.ts';

export const BULK_ADD_LOCAL_STORAGE_KEY = 'bulk_add_state_v1';

export const BULK_ADD_MAX_MANGAS_IN_PARALLEL = 5;
export const BULK_ADD_MAX_SOURCES_IN_PARALLEL = 6;
export const BULK_ADD_MAX_STORED_MATCHES = 15;
export const BULK_ADD_UPDATE_CHUNK_SIZE = 50;

export const DEFAULT_BULK_ADD_SEARCH_OPTIONS: BulkAddSearchOptions = {
    autoMatchYearEdition: true,
    fetchDetails: false,
    performAdvancedSearch: false,
    stripIssueNumbers: false,
};

export const BULK_ADD_GROUP_EXPAND_DEFAULT_STATE: Partial<Record<BulkAddEntryStatus, boolean>> = {
    [BulkAddEntryStatus.SEARCHING]: true,
    [BulkAddEntryStatus.ADDING]: true,
    [BulkAddEntryStatus.SEARCH_FAILED]: false,
    [BulkAddEntryStatus.ADD_FAILED]: true,
    [BulkAddEntryStatus.SEARCH_ABORTED]: false,
    [BulkAddEntryStatus.AMBIGUOUS]: false,
    [BulkAddEntryStatus.SEARCH_NO_MATCH]: false,
    [BulkAddEntryStatus.MATCHED]: false,
    [BulkAddEntryStatus.ALREADY_IN_LIBRARY]: false,
    [BulkAddEntryStatus.ADDED]: false,
};

export const DEFAULT_BULK_ADD_STATE: BulkAddState = {
    phase: BulkAddPhase.IDLE,
    rawInput: '',
    sourceIds: [],
    selectedCategoryIds: null,
    searchOptions: { ...DEFAULT_BULK_ADD_SEARCH_OPTIONS },
    entries: {},
    entryOrder: [],
    groupExpandState: { ...BULK_ADD_GROUP_EXPAND_DEFAULT_STATE },
    startedAt: null,
    isSearchStopped: false,
    isAdding: false,
};

export const BULK_ADD_STATUS_TRANSLATION: Record<BulkAddEntryStatus, MessageDescriptor> = {
    [BulkAddEntryStatus.SEARCH_PENDING]: msg`Pending…`,
    [BulkAddEntryStatus.SEARCHING]: msg`Searching…`,
    [BulkAddEntryStatus.MATCHED]: msg`Match found`,
    [BulkAddEntryStatus.AMBIGUOUS]: msg`Needs review`,
    [BulkAddEntryStatus.ALREADY_IN_LIBRARY]: msg`Already in library`,
    [BulkAddEntryStatus.SEARCH_NO_MATCH]: msg`No match found`,
    [BulkAddEntryStatus.SEARCH_FAILED]: msg`Search failed`,
    [BulkAddEntryStatus.SEARCH_ABORTED]: msg`Stopped`,
    [BulkAddEntryStatus.ADDING]: msg`Adding to library…`,
    [BulkAddEntryStatus.ADDED]: msg`Added to library`,
    [BulkAddEntryStatus.ADD_FAILED]: msg`Failed to add`,
};
