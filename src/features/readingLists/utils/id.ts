/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const sessionPrefix = Math.random().toString(36).slice(2, 10);
let fallbackCounter = 0;

export const createReadingListId = (): string => {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }

    fallbackCounter += 1;
    return `rl-${Date.now().toString(36)}-${sessionPrefix}-${fallbackCounter.toString(36)}`;
};
