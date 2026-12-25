/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import Typography from '@mui/material/Typography';
import { SeriesReadingStatus } from '@/features/library/utils/readingStatus.ts';

export const READING_STATUS_TO_TRANSLATION: Record<SeriesReadingStatus, MessageDescriptor> = {
    [SeriesReadingStatus.UNREAD]: msg`Unread`,
    [SeriesReadingStatus.IN_PROGRESS]: msg`In Progress`,
    [SeriesReadingStatus.FINISHED]: msg`Finished`,
    [SeriesReadingStatus.ABANDONED]: msg`Abandoned`,
};

const READING_STATUS_COLORS: Record<SeriesReadingStatus, { backgroundColor: string; color: string }> = {
    [SeriesReadingStatus.UNREAD]: {
        backgroundColor: 'grey.700',
        color: 'common.white',
    },
    [SeriesReadingStatus.IN_PROGRESS]: {
        backgroundColor: 'warning.main',
        color: 'warning.contrastText',
    },
    [SeriesReadingStatus.FINISHED]: {
        backgroundColor: 'success.main',
        color: 'success.contrastText',
    },
    [SeriesReadingStatus.ABANDONED]: {
        backgroundColor: 'error.main',
        color: 'error.contrastText',
    },
};

export const ReadingStatusBadge = ({ status }: { status: SeriesReadingStatus }) => {
    const { t } = useLingui();
    const colorSx = READING_STATUS_COLORS[status];

    return (
        <Typography
            component="span"
            variant="caption"
            data-reading-status={status}
            sx={{
                ...colorSx,
                display: 'inline-flex',
                alignItems: 'center',
                fontWeight: 600,
                lineHeight: 1.4,
                px: 0.6,
                py: 0.1,
                borderRadius: 1,
                whiteSpace: 'nowrap',
            }}
        >
            {t(READING_STATUS_TO_TRANSLATION[status])}
        </Typography>
    );
};
