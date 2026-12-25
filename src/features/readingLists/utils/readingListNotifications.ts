/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { Notifications as AppNotifications } from '@/base/notification/Notifications.ts';

export const Notifications = {
    success: (message: string, description?: string) => AppNotifications.success(message, description),
    info: (message: string, description?: string) => AppNotifications.info(message, description),
    warn: (message: string, description?: string) => AppNotifications.warn(message, description),
    error: (message: string, description?: string) => AppNotifications.error(message, description),
};
