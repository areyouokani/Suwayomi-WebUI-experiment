/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import IconButton from '@mui/material/IconButton';
import Chip from '@mui/material/Chip';
import DragHandleIcon from '@mui/icons-material/DragHandle';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { ListCardContent } from '@/base/components/lists/cards/ListCardContent.tsx';
import type { CategoryIdInfo, CategoryNameInfo } from '@/features/category/Category.types.ts';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { Notifications } from '@/base/notification/Notifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';

export const CategorySettingsCard = ({
    category,
    onEdit,
    onEditReaderSettings,
    readerSettingsCount = 0,
}: {
    category: CategoryIdInfo & CategoryNameInfo;
    onEdit: () => void;
    onEditReaderSettings?: () => void;
    readerSettingsCount?: number;
}) => {
    const { t } = useLingui();

    const deleteCategory = async () => {
        await Confirmation.show({
            title: t`Are you sure?`,
            message: t`You are about to delete category "${category.name}"`,
        });

        try {
            await requestManager.deleteCategory(category.id).response;
        } catch (e) {
            Notifications.error(t`Could not delete category`, getErrorMessage(e));
        }
    };

    return (
        <Box sx={{ p: 1, pb: 0 }}>
            <Card>
                <ListCardContent sx={{ gap: 2 }}>
                    <DragHandleIcon />
                    <Stack sx={{ flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Typography variant="h6" component="h2">
                            {category.name}
                        </Typography>
                        {readerSettingsCount > 0 && (
                            <Chip
                                size="small"
                                variant="outlined"
                                color="primary"
                                label={plural(readerSettingsCount, {
                                    one: '# reader override',
                                    other: '# reader overrides',
                                })}
                            />
                        )}
                    </Stack>
                    <Stack sx={{ flexDirection: 'row' }}>
                        {onEditReaderSettings && (
                            <CustomTooltip title={t`Default reader settings`}>
                                <IconButton
                                    component={Box}
                                    aria-label={t`Default reader settings`}
                                    color={readerSettingsCount > 0 ? 'primary' : 'default'}
                                    onClick={onEditReaderSettings}
                                >
                                    <MenuBookIcon />
                                </IconButton>
                            </CustomTooltip>
                        )}
                        <CustomTooltip title={t`Edit`}>
                            <IconButton component={Box} onClick={onEdit}>
                                <EditIcon />
                            </IconButton>
                        </CustomTooltip>
                        <CustomTooltip title={t`Delete`}>
                            <IconButton component={Box} onClick={deleteCategory}>
                                <DeleteIcon />
                            </IconButton>
                        </CustomTooltip>
                    </Stack>
                </ListCardContent>
            </Card>
        </Box>
    );
};
