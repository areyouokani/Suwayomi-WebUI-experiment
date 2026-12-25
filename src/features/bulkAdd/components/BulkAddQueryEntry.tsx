/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import type { BulkAddEntry } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import { BulkAddEntryStatusIndicator } from '@/features/bulkAdd/components/BulkAddEntryStatusIndicator.tsx';

export const BulkAddQueryEntry = memo(({ entry }: { entry: BulkAddEntry }) => {
    const { t } = useLingui();
    const isTabletWidth = MediaQuery.useIsTabletWidth();

    const { lineNumber, query, status, searchMatches, manualMatches, isManualSelection, ambiguityReason, isExcluded } =
        entry;

    const totalCandidates = searchMatches.length + manualMatches.length;

    const subtitle = (() => {
        if (isExcluded) {
            return t`Excluded from bulk add`;
        }
        if (status === BulkAddEntryStatus.ADDED) {
            return t`Added to library`;
        }
        if (status === BulkAddEntryStatus.ALREADY_IN_LIBRARY) {
            return t`Already in library`;
        }
        if (isManualSelection) {
            return t`Manually selected`;
        }
        if (status === BulkAddEntryStatus.AMBIGUOUS) {
            if (ambiguityReason === 'multiple_editions') {
                return plural(totalCandidates, {
                    one: '# possible match — choose edition',
                    other: '# possible matches — choose edition',
                });
            }
            if (ambiguityReason === 'similar_only') {
                return plural(totalCandidates, {
                    one: 'No exact match — # similar result',
                    other: 'No exact match — # similar results',
                });
            }
            return plural(totalCandidates, {
                one: '# match needs confirmation',
                other: '# matches need review',
            });
        }
        if (status === BulkAddEntryStatus.MATCHED) {
            return t`Matched automatically`;
        }
        return undefined;
    })();

    if (isTabletWidth) {
        return (
            <Stack sx={{ flexDirection: 'row', gap: 1, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <Stack sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="overline" color="textSecondary">
                        {t`Line ${lineNumber}`}
                    </Typography>
                    <TypographyMaxLines variant="h6" component="h3" title={query}>
                        {query}
                    </TypographyMaxLines>
                    {subtitle && (
                        <Typography variant="body2" color="textSecondary">
                            {subtitle}
                        </Typography>
                    )}
                </Stack>
                <Box sx={{ display: 'flex', alignItems: 'center', pt: 0.5 }}>
                    <BulkAddEntryStatusIndicator
                        status={status}
                        hasSelectedMatch={entry.selectedMatchMangaId != null}
                    />
                </Box>
            </Stack>
        );
    }

    return (
        <Stack sx={{ minWidth: 0, flex: 1, pr: 2 }}>
            <Typography variant="overline" color="textSecondary">
                {t`Line ${lineNumber}`}
            </Typography>
            <TypographyMaxLines variant="h6" component="h3" title={query}>
                {query}
            </TypographyMaxLines>
            {subtitle && (
                <Typography variant="body2" color="textSecondary">
                    {subtitle}
                </Typography>
            )}
        </Stack>
    );
});
