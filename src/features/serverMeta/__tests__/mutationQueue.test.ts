/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from 'vitest';
import { createMutationQueue } from '@/features/serverMeta/mutationQueue.ts';

describe('createMutationQueue', () => {
    it('executes queued async tasks strictly in FIFO order', async () => {
        const enqueue = createMutationQueue();
        const events: string[] = [];

        const first = enqueue(async () => {
            events.push('start-1');
            await new Promise<void>((resolve) => {
                setTimeout(resolve, 20);
            });
            events.push('end-1');
            return 'r1';
        });

        const second = enqueue(async () => {
            events.push('start-2');
            events.push('end-2');
            return 'r2';
        });

        const [r1, r2] = await Promise.all([first, second]);
        expect(r1).toBe('r1');
        expect(r2).toBe('r2');
        expect(events).toEqual(['start-1', 'end-1', 'start-2', 'end-2']);
    });

    it('isolates rejected tasks so subsequent queued operations still run', async () => {
        const enqueue = createMutationQueue();

        const failing = enqueue(async () => {
            throw new Error('boom');
        });

        const succeeding = enqueue(async () => 'recovered');

        await expect(failing).rejects.toThrow('boom');
        await expect(succeeding).resolves.toBe('recovered');
    });
});
