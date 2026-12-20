/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

export type MutationQueue = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * Creates a FIFO async queue that serializes mutations while isolating errors
 * so a rejected task never stalls subsequent operations.
 */
export const createMutationQueue = (): MutationQueue => {
    let tail: Promise<unknown> = Promise.resolve();

    return <T>(task: () => Promise<T>): Promise<T> => {
        const next = tail.then(task, task);
        tail = next.then(
            () => undefined,
            () => undefined,
        );
        return next;
    };
};
