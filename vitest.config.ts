/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname, './src'),
        },
    },
    test: {
        environment: 'node',
        include: [
            'src/features/serverMeta/**/*.test.ts',
            'src/features/readingLists/**/*.test.ts',
            'src/features/folders/**/*.test.ts',
            'src/features/history/**/*.test.ts',
            'src/features/library/**/*.test.ts',
            'src/features/theme/**/*.test.ts',
            'src/features/bulkAdd/**/*.test.ts',
        ],
    },
});
