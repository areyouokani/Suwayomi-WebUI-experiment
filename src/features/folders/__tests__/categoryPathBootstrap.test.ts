/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import { buildFolderSidecarFromCategoryPaths } from '@/features/folders/utils/categoryPathBootstrap.ts';
import { validateFolderSidecar } from '@/features/folders/sidecar/folderSidecar.ts';

describe('categoryPathBootstrap', () => {
    it('builds a valid nested schemaVersion 1 sidecar from "/" delimited category names without mutating server categories', () => {
        const categories = [
            { id: 1, name: 'Comics' },
            { id: 2, name: 'Comics / DC / Batman' },
            { id: 3, name: 'Comics/DC/Superman' },
            { id: 4, name: 'Marvel / X-Men' },
            { id: 5, name: 'Plain Category' },
        ];

        const mangasByCategoryId = new Map([
            [2, [{ id: 10, title: 'Batman (2016)', thumbnailUrl: '/10.png', sourceId: '1' }]],
            [3, [{ id: 20, title: 'Action Comics', thumbnailUrl: '/20.png', sourceId: '1' }]],
            [4, [{ id: 30, title: 'House of X', thumbnailUrl: '/30.png', sourceId: '1' }]],
        ]);

        const { sidecar, matchedCategoryCount } = buildFolderSidecarFromCategoryPaths(
            categories,
            mangasByCategoryId,
            { id: 1, name: 'Comics' },
            5000,
        );

        expect(matchedCategoryCount).toBe(3);
        expect(validateFolderSidecar(sidecar).ok).toBe(true);

        // "Comics / DC / Batman" strips leading "Comics" -> DC -> Batman & Superman; "Marvel / X-Men" -> Marvel -> X-Men
        expect(sidecar.folders.map((f) => f.name)).toEqual(['DC', 'Batman', 'Superman', 'Marvel', 'X-Men']);

        const dc = sidecar.folders.find((f) => f.name === 'DC')!;
        const bat = sidecar.folders.find((f) => f.name === 'Batman')!;
        const sup = sidecar.folders.find((f) => f.name === 'Superman')!;
        const marvel = sidecar.folders.find((f) => f.name === 'Marvel')!;
        const xmen = sidecar.folders.find((f) => f.name === 'X-Men')!;

        expect(dc.parentId).toBeNull();
        expect(bat.parentId).toBe(dc.id);
        expect(sup.parentId).toBe(dc.id);
        expect(marvel.parentId).toBeNull();
        expect(xmen.parentId).toBe(marvel.id);

        expect(sidecar.items.map((i) => [i.folderId, i.mangaId, i.categoryId])).toEqual([
            [bat.id, 10, 1],
            [sup.id, 20, 1],
            [xmen.id, 30, 1],
        ]);
    });
});
