/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import { useLingui } from '@lingui/react/macro';
import { BulkAddPhase } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { AppRoutes } from '@/base/AppRoute.constants.ts';

export const BulkAddFABIndicator = () => {
    const { t } = useLingui();
    const navigate = useNavigate();
    const location = useLocation();

    const phase = BulkAddManager.usePhase();
    const progress = BulkAddManager.useProgress();
    const isAdding = BulkAddManager.useIsAdding();

    const [isVisible, setIsVisible] = useState(true);

    useLayoutEffect(() => {
        setIsVisible(true);
    }, [phase]);

    const isOnBulkAddRoute = location.pathname.startsWith(AppRoutes.bulkAdd.path);
    const isComplete = progress.total > 0 && progress.completed === progress.total && !isAdding;

    if (!isVisible || phase !== BulkAddPhase.SEARCHING || progress.total === 0 || isOnBulkAddRoute) {
        return null;
    }

    const label = (() => {
        if (isAdding) {
            return t`Bulk adding…`;
        }
        if (isComplete) {
            return t`Bulk add (${progress.matched} ready)`;
        }
        return t`Bulk searching (${progress.completed}/${progress.total})`;
    })();

    return (
        <Chip
            icon={isComplete ? <DoneAllIcon /> : <CircularProgress size={16} color="inherit" />}
            label={label}
            color="primary"
            onClick={() => navigate(AppRoutes.bulkAdd.path)}
            sx={{
                position: 'fixed',
                bottom: (theme) => theme.spacing(2),
                right: (theme) => theme.spacing(2),
                zIndex: (theme) => theme.zIndex.fab,
                cursor: 'pointer',
            }}
            onDelete={() => setIsVisible(false)}
        />
    );
};
