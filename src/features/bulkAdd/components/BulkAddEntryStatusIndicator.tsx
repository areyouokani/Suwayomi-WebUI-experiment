/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PriorityHighIcon from '@mui/icons-material/PriorityHigh';
import CheckIcon from '@mui/icons-material/Check';
import FavoriteIcon from '@mui/icons-material/Favorite';
import type { Theme } from '@mui/material/styles';
import type { SystemCssProperties } from '@mui/system/styleFunctionSx';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { BulkAddEntryStatus } from '@/features/bulkAdd/BulkAdd.types.ts';
import { useGetOptionForDirection } from '@/features/theme/services/ThemeCreator.ts';

const StatusIndicatorWrapper = ({
    backgroundColor,
    statusIcon,
}: {
    backgroundColor: SystemCssProperties<Theme>['backgroundColor'];
    statusIcon: ReactNode;
}) => {
    const isTabletWidth = MediaQuery.useIsTabletWidth();

    return (
        <Box
            sx={{
                display: 'inline-flex',
                backgroundColor,
                p: isTabletWidth ? 0.25 : 0.5,
                m: 0,
                borderRadius: isTabletWidth ? 100 : 2,
            }}
        >
            {statusIcon}
        </Box>
    );
};

export const BulkAddEntryStatusIndicator = ({
    status,
    hasSelectedMatch,
}: {
    status: BulkAddEntryStatus;
    hasSelectedMatch: boolean;
}) => {
    const isTabletWidth = MediaQuery.useIsTabletWidth();
    const getOptionForDirection = useGetOptionForDirection();
    const ArrowIcon = getOptionForDirection(ArrowForwardIcon, ArrowBackIcon);
    const iconSize = isTabletWidth ? 'small' : 'large';

    if ([BulkAddEntryStatus.SEARCHING, BulkAddEntryStatus.ADDING].includes(status)) {
        return <LoadingPlaceholder size={isTabletWidth ? 22 : 32} />;
    }

    if ([BulkAddEntryStatus.SEARCH_FAILED, BulkAddEntryStatus.ADD_FAILED].includes(status)) {
        return (
            <StatusIndicatorWrapper
                backgroundColor={(theme) => theme.palette.error.main}
                statusIcon={<PriorityHighIcon fontSize={iconSize} sx={{ color: 'error.contrastText' }} />}
            />
        );
    }

    if (
        [BulkAddEntryStatus.AMBIGUOUS, BulkAddEntryStatus.SEARCH_NO_MATCH, BulkAddEntryStatus.SEARCH_ABORTED].includes(
            status,
        )
    ) {
        return (
            <StatusIndicatorWrapper
                backgroundColor={(theme) => theme.palette.warning.main}
                statusIcon={<PriorityHighIcon fontSize={iconSize} sx={{ color: 'warning.contrastText' }} />}
            />
        );
    }

    if (status === BulkAddEntryStatus.ADDED) {
        return (
            <StatusIndicatorWrapper
                backgroundColor={(theme) => theme.palette.success.main}
                statusIcon={<CheckIcon fontSize={iconSize} sx={{ color: 'success.contrastText' }} />}
            />
        );
    }

    if (status === BulkAddEntryStatus.ALREADY_IN_LIBRARY) {
        return (
            <StatusIndicatorWrapper
                backgroundColor="action.selected"
                statusIcon={<FavoriteIcon fontSize={iconSize} color="primary" />}
            />
        );
    }

    if (hasSelectedMatch) {
        return (
            <StatusIndicatorWrapper
                backgroundColor="primary.dark"
                statusIcon={<ArrowIcon fontSize={iconSize} sx={{ color: 'primary.contrastText' }} />}
            />
        );
    }

    return null;
};
