/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReactNode } from 'react';
import { memo } from 'react';
import type { ButtonProps } from '@mui/material/Button';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import Stack from '@mui/material/Stack';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import { useLingui } from '@lingui/react/macro';
import { Virtuoso } from 'react-virtuoso';
import type { BulkAddEntry as BulkAddEntryModel, BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddEntry } from '@/features/bulkAdd/components/BulkAddEntry.tsx';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { OffsetComponentWithContainer } from '@/base/components/OffsetComponent.tsx';

const VirtuosoListWrapper = memo(({ children, ...props }: { children?: ReactNode }) => (
    <Stack {...props} sx={{ gap: 1 }}>
        {children}
    </Stack>
));

export const BulkAddEntryGroup = memo(
    ({
        status,
        title,
        entries,
        color,
        allowExpandAllEntries = false,
    }: {
        status: BulkAddEntryStatus;
        title: string;
        entries: BulkAddEntryModel[];
        color: ButtonProps['color'];
        allowExpandAllEntries?: boolean;
    }) => {
        const { t } = useLingui();
        const isExpanded = BulkAddManager.useGroupExpandState(status);

        if (!entries.length) {
            return null;
        }

        const allEntriesExpanded = allowExpandAllEntries && entries.every((entry) => entry.areMatchesExpanded);

        return (
            <Stack sx={{ width: '100%', gap: 2 }}>
                <OffsetComponentWithContainer
                    wrapperComponent={Stack}
                    sx={{ pt: 2, backgroundColor: 'background.default' }}
                    component={
                        <Stack direction="row" sx={{ gap: 1, alignItems: 'stretch' }}>
                            <Button
                                onClick={() => BulkAddManager.setGroupExpandState(status, !isExpanded)}
                                color={color}
                                variant="outlined"
                                startIcon={isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                                size="large"
                                sx={{
                                    flexGrow: 1,
                                    py: 2,
                                    justifyContent: 'center',
                                    '& .MuiButton-startIcon': {
                                        position: 'absolute',
                                        left: (theme) => theme.spacing(4),
                                        margin: 0,
                                    },
                                }}
                            >
                                {title}
                            </Button>
                            {allowExpandAllEntries && isExpanded && (
                                <Button
                                    color={color}
                                    variant="outlined"
                                    startIcon={allEntriesExpanded ? <UnfoldLessIcon /> : <UnfoldMoreIcon />}
                                    onClick={() =>
                                        BulkAddManager.setAllEntriesExpandedForStatus(status, !allEntriesExpanded)
                                    }
                                    sx={{ whiteSpace: 'nowrap', px: 2 }}
                                >
                                    {allEntriesExpanded ? t`Collapse all` : t`Expand all`}
                                </Button>
                            )}
                        </Stack>
                    }
                >
                    <Collapse in={isExpanded} unmountOnExit>
                        <Virtuoso
                            useWindowScroll
                            totalCount={entries.length}
                            components={{
                                List: VirtuosoListWrapper,
                            }}
                            computeItemKey={(index) => entries[index].id}
                            itemContent={(index) => <BulkAddEntry entry={entries[index]} />}
                        />
                    </Collapse>
                </OffsetComponentWithContainer>
            </Stack>
        );
    },
);
