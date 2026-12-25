/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useEffect } from 'react';
import { BulkAddPhase } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { BulkAddSetup } from '@/features/bulkAdd/screens/BulkAddSetup.tsx';
import { BulkAddSearch } from '@/features/bulkAdd/screens/BulkAddSearch.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { BrowseTab } from '@/features/browse/Browse.types.ts';
import { ReactRouter } from '@/lib/react-router/ReactRouter.ts';
import { SubpathUtil } from '@/lib/utils/SubpathUtil.ts';

export const BulkAdd = () => {
    const phase = BulkAddManager.usePhase();
    const isBulkAddPage = SubpathUtil.getPathname() === AppRoutes.bulkAdd.path;

    useEffect(() => {
        if (!isBulkAddPage && phase === BulkAddPhase.SEARCHING) {
            ReactRouter.navigate(AppRoutes.bulkAdd.path);
            return;
        }

        if (isBulkAddPage && phase === BulkAddPhase.IDLE) {
            ReactRouter.navigate(AppRoutes.browse.path(BrowseTab.BULK_ADD), { replace: true });
        }
    }, [isBulkAddPage, phase]);

    if (phase === BulkAddPhase.SEARCHING) {
        return <BulkAddSearch />;
    }

    return <BulkAddSetup />;
};
