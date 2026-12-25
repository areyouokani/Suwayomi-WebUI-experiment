/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import { useLingui } from '@lingui/react/macro';
import type { FolderSortMode, FolderSortPrefs } from '@/features/folders/utils/folderTree.ts';

interface FolderPickerSortControlsProps {
    prefs: FolderSortPrefs;
    onModeChange: (mode: FolderSortMode) => void;
    onToggleReversed: () => void;
}

export const FolderPickerSortControls = ({ prefs, onModeChange, onToggleReversed }: FolderPickerSortControlsProps) => {
    const { t } = useLingui();
    // Default direction: A→Z for names, newest first for dates.
    const isAscending = prefs.mode === 'alphabetical' ? !prefs.reversed : prefs.reversed;

    return (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
            <FormControl size="small" fullWidth>
                <InputLabel id="folder-picker-sort-label">{t`Sort folders`}</InputLabel>
                <Select
                    labelId="folder-picker-sort-label"
                    label={t`Sort folders`}
                    value={prefs.mode}
                    onChange={(e) => onModeChange(e.target.value as FolderSortMode)}
                >
                    <MenuItem value="alphabetical">{t`Alphabetical`}</MenuItem>
                    <MenuItem value="updated">{t`Last updated`}</MenuItem>
                    <MenuItem value="created">{t`Last created`}</MenuItem>
                </Select>
            </FormControl>
            <IconButton
                size="small"
                onClick={onToggleReversed}
                aria-label={t`Reverse sort order`}
                title={t`Reverse sort order`}
            >
                {isAscending ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />}
            </IconButton>
        </Stack>
    );
};

interface FolderPinButtonProps {
    pinned: boolean;
    onToggle: () => void;
}

export const FolderPinButton = ({ pinned, onToggle }: FolderPinButtonProps) => {
    const { t } = useLingui();
    const label = pinned ? t`Unpin folder` : t`Pin folder to top`;

    return (
        <IconButton
            size="small"
            edge="end"
            aria-label={label}
            title={label}
            onClick={(e) => {
                e.stopPropagation();
                onToggle();
            }}
        >
            {pinned ? <PushPinIcon fontSize="small" color="primary" /> : <PushPinOutlinedIcon fontSize="small" />}
        </IconButton>
    );
};
