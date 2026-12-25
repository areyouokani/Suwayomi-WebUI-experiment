/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo, useMemo } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import SearchIcon from '@mui/icons-material/Search';
import { useLingui } from '@lingui/react/macro';
import type { BulkAddEntry as BulkAddEntryModel, BulkAddMatch } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntries } from '@/features/bulkAdd/utils/bulkAddEntries.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { BulkAddQueryEntry } from '@/features/bulkAdd/components/BulkAddQueryEntry.tsx';
import { BulkAddDestinationEntry } from '@/features/bulkAdd/components/BulkAddDestinationEntry.tsx';
import { BulkAddMatchedEntry } from '@/features/bulkAdd/components/BulkAddMatchedEntry.tsx';
import { BulkAddEntryActions } from '@/features/bulkAdd/components/BulkAddEntryActions.tsx';
import { BulkAddEntryStatusIndicator } from '@/features/bulkAdd/components/BulkAddEntryStatusIndicator.tsx';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { applyStyles } from '@/base/utils/ApplyStyles.ts';

const BulkAddMatchesPanel = ({
    entryId,
    query,
    allMatches,
    selectedMatchIdSet,
    onDone,
}: {
    entryId: string;
    query: string;
    allMatches: BulkAddMatch[];
    selectedMatchIdSet: ReadonlySet<number>;
    onDone: () => void;
}) => {
    const { t } = useLingui();
    const allSelected = allMatches.length > 0 && allMatches.every((m) => selectedMatchIdSet.has(m.id));
    const hasAnySelected = selectedMatchIdSet.size > 0;

    return (
        <>
            <Stack
                sx={{
                    flexDirection: 'row',
                    gap: 1,
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                }}
            >
                <Typography variant="h6" component="h2">
                    {t`Matches`}
                </Typography>
                <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    {allMatches.length > 1 && (
                        <Button
                            size="small"
                            variant="text"
                            onClick={() =>
                                BulkAddManager.setSelectedMatches(
                                    entryId,
                                    allSelected ? [] : allMatches.map((m) => m.id),
                                )
                            }
                        >
                            {allSelected ? t`Clear selection` : t`Select all`}
                        </Button>
                    )}
                    {hasAnySelected && (
                        <Button size="small" variant="contained" onClick={onDone}>
                            {t`Done`}
                        </Button>
                    )}
                    <Button
                        startIcon={<SearchIcon />}
                        variant="text"
                        onClick={() => BulkAddManager.openManualSearch(entryId, query)}
                    >
                        {t`Manual search`}
                    </Button>
                </Stack>
            </Stack>
            <Stack sx={{ pt: 2 }}>
                {allMatches.map((match) => (
                    <BulkAddMatchedEntry
                        key={match.id}
                        entryId={entryId}
                        match={match}
                        isSelected={selectedMatchIdSet.has(match.id)}
                    />
                ))}
            </Stack>
        </>
    );
};

const BulkAddEntryMobile = memo(
    ({
        entry,
        selectedMatches,
        allMatches,
        otherMatches,
        selectedMatchIdSet,
        isExpanded,
        setIsExpanded,
        isAddedOrAdding,
    }: {
        entry: BulkAddEntryModel;
        selectedMatches: BulkAddMatch[];
        allMatches: BulkAddMatch[];
        otherMatches: BulkAddMatch[];
        selectedMatchIdSet: ReadonlySet<number>;
        isExpanded: boolean;
        setIsExpanded: (expanded: boolean) => void;
        isAddedOrAdding: boolean;
    }) => (
        <>
            <BulkAddQueryEntry entry={entry} />
            <BulkAddDestinationEntry
                entryId={entry.id}
                query={entry.query}
                selectedMatches={selectedMatches}
                error={entry.error}
                status={entry.status}
                otherResultsCount={otherMatches.length}
                isExpanded={isExpanded}
                setIsExpanded={setIsExpanded}
            />

            <Collapse in={isExpanded && !isAddedOrAdding} unmountOnExit>
                <Divider sx={{ mb: 1 }} />
                <BulkAddMatchesPanel
                    entryId={entry.id}
                    query={entry.query}
                    allMatches={allMatches}
                    selectedMatchIdSet={selectedMatchIdSet}
                    onDone={() => setIsExpanded(false)}
                />
            </Collapse>

            <BulkAddEntryActions
                entryId={entry.id}
                query={entry.query}
                hasSelectedMatch={selectedMatches.length > 0}
                otherResultsCount={otherMatches.length}
                isExpanded={isExpanded}
                setIsExpanded={setIsExpanded}
                isExcluded={entry.isExcluded}
                isAbortable={BulkAddEntries.isAbortable(entry)}
                isAddedOrAdding={isAddedOrAdding}
            />
        </>
    ),
);

const BulkAddEntryDesktop = memo(
    ({
        entry,
        selectedMatches,
        allMatches,
        otherMatches,
        selectedMatchIdSet,
        isExpanded,
        setIsExpanded,
        isAddedOrAdding,
    }: {
        entry: BulkAddEntryModel;
        selectedMatches: BulkAddMatch[];
        allMatches: BulkAddMatch[];
        otherMatches: BulkAddMatch[];
        selectedMatchIdSet: ReadonlySet<number>;
        isExpanded: boolean;
        setIsExpanded: (expanded: boolean) => void;
        isAddedOrAdding: boolean;
    }) => (
        <>
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                }}
            >
                <BulkAddQueryEntry entry={entry} />

                <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 2 }}>
                    <Box sx={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <BulkAddEntryStatusIndicator
                            status={entry.status}
                            hasSelectedMatch={selectedMatches.length > 0}
                        />
                        <BulkAddDestinationEntry
                            entryId={entry.id}
                            query={entry.query}
                            selectedMatches={selectedMatches}
                            error={entry.error}
                            status={entry.status}
                            otherResultsCount={otherMatches.length}
                            isExpanded={isExpanded}
                            setIsExpanded={setIsExpanded}
                        />
                    </Box>

                    <BulkAddEntryActions
                        entryId={entry.id}
                        query={entry.query}
                        hasSelectedMatch={selectedMatches.length > 0}
                        otherResultsCount={otherMatches.length}
                        isExpanded={isExpanded}
                        setIsExpanded={setIsExpanded}
                        isExcluded={entry.isExcluded}
                        isAbortable={BulkAddEntries.isAbortable(entry)}
                        isAddedOrAdding={isAddedOrAdding}
                    />
                </Box>
            </Box>

            <Collapse in={isExpanded && !isAddedOrAdding} unmountOnExit>
                <Divider sx={{ my: 3 }} />
                <BulkAddMatchesPanel
                    entryId={entry.id}
                    query={entry.query}
                    allMatches={allMatches}
                    selectedMatchIdSet={selectedMatchIdSet}
                    onDone={() => setIsExpanded(false)}
                />
            </Collapse>
        </>
    ),
);

export const BulkAddEntry = memo(({ entry: propEntry }: { entry: BulkAddEntryModel }) => {
    const isTabletWidth = MediaQuery.useIsTabletWidth();
    const entry = useMemo(() => BulkAddManager.getUpToDateEntry(propEntry), [propEntry]);

    const selectedMatches = useMemo(() => BulkAddEntries.getSelectedMatches(entry), [entry]);
    const allMatches = useMemo(() => BulkAddEntries.getAllMatches(entry), [entry]);
    const otherMatches = useMemo(() => BulkAddEntries.getOtherMatches(entry), [entry]);
    const selectedMatchIdSet = useMemo(() => new Set(selectedMatches.map((m) => m.id)), [selectedMatches]);
    const isAddedOrAdding = entry.status === BulkAddEntryStatus.ADDED || entry.status === BulkAddEntryStatus.ADDING;

    const handleSetExpanded = (expanded: boolean) => {
        BulkAddManager.setEntryMatchesExpandState(entry.id, expanded);
    };

    const EntryComponent = isTabletWidth ? BulkAddEntryMobile : BulkAddEntryDesktop;

    return (
        <Paper
            sx={{
                opacity: !isAddedOrAdding && entry.isExcluded ? 0.5 : 1,
                ...applyStyles(isTabletWidth, {
                    flexDirection: 'column',
                    display: 'flex',
                    p: 2,
                    gap: 2,
                }),
                ...applyStyles(!isTabletWidth, {
                    px: 2,
                    py: 2,
                    pr: 4,
                }),
            }}
        >
            <EntryComponent
                entry={entry}
                selectedMatches={selectedMatches}
                allMatches={allMatches}
                otherMatches={otherMatches}
                selectedMatchIdSet={selectedMatchIdSet}
                isExpanded={entry.areMatchesExpanded}
                setIsExpanded={handleSetExpanded}
                isAddedOrAdding={isAddedOrAdding}
            />
        </Paper>
    );
});
