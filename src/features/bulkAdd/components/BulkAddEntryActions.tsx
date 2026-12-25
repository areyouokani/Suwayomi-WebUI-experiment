/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import Button from '@mui/material/Button';
import ButtonGroup from '@mui/material/ButtonGroup';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import SearchIcon from '@mui/icons-material/Search';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import RemoveCircleOutlineOutlinedIcon from '@mui/icons-material/RemoveCircleOutlineOutlined';
import AddCircleOutlineOutlinedIcon from '@mui/icons-material/AddCircleOutlineOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { MediaQuery } from '@/base/utils/MediaQuery.tsx';
import { CustomTooltip } from '@/base/components/CustomTooltip.tsx';
import { CustomIconButton } from '@/base/components/buttons/CustomIconButton.tsx';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';

export const BulkAddEntryActions = ({
    entryId,
    query,
    hasSelectedMatch,
    otherResultsCount,
    isExpanded,
    setIsExpanded,
    isExcluded,
    isAbortable,
    isAddedOrAdding,
}: {
    entryId: string;
    query: string;
    hasSelectedMatch: boolean;
    otherResultsCount: number;
    isExpanded: boolean;
    setIsExpanded: (expanded: boolean) => void;
    isExcluded: boolean;
    isAbortable: boolean;
    isAddedOrAdding: boolean;
}) => {
    const { t } = useLingui();
    const isTabletWidth = MediaQuery.useIsTabletWidth();

    if (isAddedOrAdding) {
        return null;
    }

    if (isTabletWidth) {
        return (
            <ButtonGroup variant="contained">
                {!!otherResultsCount && (
                    <Button
                        sx={{ flexGrow: 1 }}
                        startIcon={isExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                        onClick={() => setIsExpanded(!isExpanded)}
                    >
                        {hasSelectedMatch
                            ? plural(otherResultsCount, {
                                  one: '# more match',
                                  other: '# more matches',
                              })
                            : plural(otherResultsCount, {
                                  one: '# match',
                                  other: '# matches',
                              })}
                    </Button>
                )}
                {!isExpanded && (
                    <CustomTooltip title={t`Manual search`}>
                        <CustomIconButton
                            sx={{ flexGrow: Number(!otherResultsCount) }}
                            onClick={() => BulkAddManager.openManualSearch(entryId, query)}
                        >
                            <SearchIcon />
                        </CustomIconButton>
                    </CustomTooltip>
                )}
                {hasSelectedMatch && (
                    <CustomTooltip title={isExcluded ? t`Include` : t`Exclude`}>
                        <CustomIconButton
                            sx={{ flexGrow: Number(!otherResultsCount) }}
                            onClick={() =>
                                isExcluded ? BulkAddManager.includeEntry(entryId) : BulkAddManager.excludeEntry(entryId)
                            }
                        >
                            {isExcluded ? <AddCircleOutlineOutlinedIcon /> : <RemoveCircleOutlineOutlinedIcon />}
                        </CustomIconButton>
                    </CustomTooltip>
                )}
                {isAbortable && (
                    <CustomTooltip title={t`Stop`}>
                        <CustomIconButton
                            sx={{ flexGrow: Number(!otherResultsCount) }}
                            onClick={() => BulkAddManager.abortEntry(entryId)}
                        >
                            <CancelOutlinedIcon />
                        </CustomIconButton>
                    </CustomTooltip>
                )}
            </ButtonGroup>
        );
    }

    return (
        <Stack sx={{ gap: 1, justifyContent: 'center' }}>
            {isAbortable && (
                <CustomTooltip title={t`Stop`} placement="auto">
                    <IconButton onClick={() => BulkAddManager.abortEntry(entryId)}>
                        <CancelOutlinedIcon />
                    </IconButton>
                </CustomTooltip>
            )}
            {hasSelectedMatch && (
                <CustomTooltip title={isExcluded ? t`Include` : t`Exclude`} placement="auto">
                    <IconButton
                        onClick={() =>
                            isExcluded ? BulkAddManager.includeEntry(entryId) : BulkAddManager.excludeEntry(entryId)
                        }
                    >
                        {isExcluded ? <AddCircleOutlineOutlinedIcon /> : <RemoveCircleOutlineOutlinedIcon />}
                    </IconButton>
                </CustomTooltip>
            )}
            <CustomTooltip title={t`Manual search`} placement="auto">
                <IconButton onClick={() => BulkAddManager.openManualSearch(entryId, query)}>
                    <SearchIcon />
                </IconButton>
            </CustomTooltip>
        </Stack>
    );
};
