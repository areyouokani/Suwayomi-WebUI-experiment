/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { Notifications } from '@/base/notification/Notifications.ts';

export const FolderNotifications = {
    success(message: string, description?: string): void {
        Notifications.success(message, description);
    },
    info(message: string, description?: string): void {
        Notifications.info(message, description);
    },
    warn(message: string, description?: string): void {
        Notifications.warn(message, description);
    },
    error(message: string, description?: string): void {
        Notifications.error(message, description);
    },
};
