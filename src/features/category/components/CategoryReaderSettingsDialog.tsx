/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { MessageDescriptor } from '@lingui/core';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Notifications } from '@/base/notification/Notifications.ts';
import type { CategoryMetadataInfo, CategoryNameInfo } from '@/features/category/Category.types.ts';
import { saveCategoryReaderSettings } from '@/features/category/services/CategoryMetadata.ts';
import type { CategoryReaderSettings } from '@/features/category/utils/categoryReaderSettings.ts';
import {
    countCategoryReaderSettingOverrides,
    parseCategoryReaderSettingsFromMeta,
} from '@/features/category/utils/categoryReaderSettings.ts';
import {
    PAGE_SCALE_VALUE_TO_DISPLAY_DATA,
    READER_PAGE_SCALE_MODE_VALUES,
    READING_DIRECTION_VALUE_TO_DISPLAY_DATA,
    READING_DIRECTION_VALUES,
    READING_MODE_VALUE_TO_DISPLAY_DATA,
    READING_MODE_VALUES,
} from '@/features/reader/settings/ReaderSettings.constants.tsx';
import { TapZoneLayouts } from '@/features/reader/tap-zones/TapZoneLayout.types.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';

const INHERIT_VALUE = 'default';

const parseBooleanTriState = (value: string): boolean | undefined => {
    if (value === 'true') {
        return true;
    }
    if (value === 'false') {
        return false;
    }
    return undefined;
};

const toBooleanTriStateValue = (value: boolean | undefined): string => {
    if (value === true) {
        return 'true';
    }
    if (value === false) {
        return 'false';
    }
    return INHERIT_VALUE;
};

const toInvertModeSelectValue = (mode: CategoryReaderSettings['tapZoneInvertMode']): string => {
    if (!mode) {
        return INHERIT_VALUE;
    }
    if (mode.horizontal && mode.vertical) {
        return 'both';
    }
    if (mode.horizontal) {
        return 'horizontal';
    }
    if (mode.vertical) {
        return 'vertical';
    }
    return 'none';
};

const parseInvertModeSelectValue = (value: string): CategoryReaderSettings['tapZoneInvertMode'] => {
    switch (value) {
        case 'none':
            return { horizontal: false, vertical: false };
        case 'horizontal':
            return { horizontal: true, vertical: false };
        case 'vertical':
            return { horizontal: false, vertical: true };
        case 'both':
            return { horizontal: true, vertical: true };
        default:
            return undefined;
    }
};

const toWidthModeSelectValue = (width: CategoryReaderSettings['readerWidth']): string => {
    if (!width) {
        return INHERIT_VALUE;
    }
    return width.enabled ? 'custom' : 'disabled';
};

export const CategoryReaderSettingsDialog = ({
    open,
    category,
    onClose,
}: {
    open: boolean;
    category: (CategoryMetadataInfo & Partial<CategoryNameInfo>) | null;
    onClose: () => void;
}) => {
    const { t } = useLingui();
    const [draft, setDraft] = useState<CategoryReaderSettings>({});
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (open && category) {
            setDraft(parseCategoryReaderSettingsFromMeta(category.meta));
            setIsSaving(false);
        }
    }, [open, category]);

    if (!category) {
        return null;
    }

    const formatDisplayTitle = (label: string | MessageDescriptor) => (typeof label === 'string' ? label : t(label));

    const overrideCount = countCategoryReaderSettingOverrides(draft);
    const title = category.name ? t`Default reader settings — ${category.name}` : t`Default reader settings`;

    const updateDraft = <K extends keyof CategoryReaderSettings>(key: K, value: CategoryReaderSettings[K]) => {
        setDraft((prev) => {
            const next = { ...prev };
            if (value === undefined) {
                delete next[key];
            } else {
                next[key] = value;
            }
            return next;
        });
    };

    const handleSave = async () => {
        if (isSaving) {
            return;
        }
        setIsSaving(true);
        try {
            await saveCategoryReaderSettings(category, draft);
            Notifications.success(t`Saved category reader settings`);
            onClose();
        } catch (error) {
            Notifications.error(t`Failed to save changes`, getErrorMessage(error));
        } finally {
            setIsSaving(false);
        }
    };

    const widthMode = toWidthModeSelectValue(draft.readerWidth);

    return (
        <Dialog open={open} onClose={isSaving ? undefined : onClose} fullWidth maxWidth="sm">
            <DialogTitle>{title}</DialogTitle>
            <DialogContent dividers>
                <Stack sx={{ gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">
                        {t`Series in this category inherit these settings unless overridden per series. Settings left as Default inherit from global reader settings.`}
                    </Typography>

                    <TextField
                        id="category-reader-mode"
                        select
                        fullWidth
                        size="small"
                        label={t`Reading mode`}
                        value={draft.readingMode !== undefined ? String(draft.readingMode) : INHERIT_VALUE}
                        onChange={(e) =>
                            updateDraft(
                                'readingMode',
                                e.target.value === INHERIT_VALUE ? undefined : Number(e.target.value),
                            )
                        }
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        {READING_MODE_VALUES.map((mode) => (
                            <MenuItem key={mode} value={String(mode)}>
                                {t(READING_MODE_VALUE_TO_DISPLAY_DATA[mode].title)}
                            </MenuItem>
                        ))}
                    </TextField>

                    <TextField
                        id="category-reader-direction"
                        select
                        fullWidth
                        size="small"
                        label={t`Reading direction`}
                        value={draft.readingDirection !== undefined ? String(draft.readingDirection) : INHERIT_VALUE}
                        onChange={(e) =>
                            updateDraft(
                                'readingDirection',
                                e.target.value === INHERIT_VALUE ? undefined : Number(e.target.value),
                            )
                        }
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        {READING_DIRECTION_VALUES.map((direction) => (
                            <MenuItem key={direction} value={String(direction)}>
                                {formatDisplayTitle(READING_DIRECTION_VALUE_TO_DISPLAY_DATA[direction].title)}
                            </MenuItem>
                        ))}
                    </TextField>

                    <TextField
                        id="category-reader-scale-mode"
                        select
                        fullWidth
                        size="small"
                        label={t`Page scale mode`}
                        value={draft.pageScaleMode !== undefined ? String(draft.pageScaleMode) : INHERIT_VALUE}
                        onChange={(e) =>
                            updateDraft(
                                'pageScaleMode',
                                e.target.value === INHERIT_VALUE ? undefined : Number(e.target.value),
                            )
                        }
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        {READER_PAGE_SCALE_MODE_VALUES.map((scaleMode) => (
                            <MenuItem key={scaleMode} value={String(scaleMode)}>
                                {formatDisplayTitle(PAGE_SCALE_VALUE_TO_DISPLAY_DATA[scaleMode].title)}
                            </MenuItem>
                        ))}
                    </TextField>

                    <Divider />

                    <TextField
                        id="category-reader-tap-zones"
                        select
                        fullWidth
                        size="small"
                        label={t`Tap zones`}
                        value={draft.tapZoneLayout !== undefined ? String(draft.tapZoneLayout) : INHERIT_VALUE}
                        onChange={(e) =>
                            updateDraft(
                                'tapZoneLayout',
                                e.target.value === INHERIT_VALUE ? undefined : Number(e.target.value),
                            )
                        }
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        <MenuItem value={String(TapZoneLayouts.EDGE)}>{t`Edge`}</MenuItem>
                        <MenuItem value={String(TapZoneLayouts.KINDLE)}>{t`Kindle`}</MenuItem>
                        <MenuItem value={String(TapZoneLayouts.L_SHAPE)}>{t`L-Shape`}</MenuItem>
                        <MenuItem value={String(TapZoneLayouts.RIGHT_LEFT)}>{t`Right and left`}</MenuItem>
                        <MenuItem value={String(TapZoneLayouts.DISABLED)}>{t`Disabled`}</MenuItem>
                    </TextField>

                    <TextField
                        id="category-reader-tap-invert"
                        select
                        fullWidth
                        size="small"
                        label={t`Invert tap zones`}
                        value={toInvertModeSelectValue(draft.tapZoneInvertMode)}
                        onChange={(e) => updateDraft('tapZoneInvertMode', parseInvertModeSelectValue(e.target.value))}
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        <MenuItem value="none">{t`None`}</MenuItem>
                        <MenuItem value="horizontal">{t`Horizontal`}</MenuItem>
                        <MenuItem value="vertical">{t`Vertical`}</MenuItem>
                        <MenuItem value="both">{t`Horizontal & Vertical`}</MenuItem>
                    </TextField>

                    <TextField
                        id="category-reader-stretch"
                        select
                        fullWidth
                        size="small"
                        label={t`Stretch small pages`}
                        value={toBooleanTriStateValue(draft.shouldStretchPage)}
                        onChange={(e) => updateDraft('shouldStretchPage', parseBooleanTriState(e.target.value))}
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        <MenuItem value="true">{t`Enabled`}</MenuItem>
                        <MenuItem value="false">{t`Disabled`}</MenuItem>
                    </TextField>

                    <TextField
                        id="category-reader-offset-spreads"
                        select
                        fullWidth
                        size="small"
                        label={t`Offset double spreads`}
                        value={toBooleanTriStateValue(draft.shouldOffsetDoubleSpreads)}
                        onChange={(e) => updateDraft('shouldOffsetDoubleSpreads', parseBooleanTriState(e.target.value))}
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        <MenuItem value="true">{t`Enabled`}</MenuItem>
                        <MenuItem value="false">{t`Disabled`}</MenuItem>
                    </TextField>

                    <TextField
                        id="category-reader-page-gap"
                        select
                        fullWidth
                        size="small"
                        label={t`Page gap (px)`}
                        value={draft.pageGap !== undefined ? String(draft.pageGap) : INHERIT_VALUE}
                        onChange={(e) =>
                            updateDraft(
                                'pageGap',
                                e.target.value === INHERIT_VALUE ? undefined : Number(e.target.value),
                            )
                        }
                    >
                        <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                        {Array.from({ length: 21 }, (_, value) => (
                            <MenuItem key={value} value={String(value)}>
                                {value} px
                            </MenuItem>
                        ))}
                    </TextField>

                    <Stack direction="row" sx={{ gap: 1.5, alignItems: 'flex-start' }}>
                        <TextField
                            id="category-reader-width-mode"
                            select
                            fullWidth
                            size="small"
                            label={t`Reader width`}
                            value={widthMode}
                            onChange={(e) => {
                                if (e.target.value === INHERIT_VALUE) {
                                    updateDraft('readerWidth', undefined);
                                } else if (e.target.value === 'disabled') {
                                    updateDraft('readerWidth', {
                                        value: draft.readerWidth?.value ?? 50,
                                        enabled: false,
                                    });
                                } else {
                                    updateDraft('readerWidth', {
                                        value: draft.readerWidth?.value ?? 50,
                                        enabled: true,
                                    });
                                }
                            }}
                        >
                            <MenuItem value={INHERIT_VALUE}>{t`Default (inherit)`}</MenuItem>
                            <MenuItem value="disabled">{t`Disabled`}</MenuItem>
                            <MenuItem value="custom">{t`Custom (%)`}</MenuItem>
                        </TextField>

                        {widthMode === 'custom' && (
                            <TextField
                                id="category-reader-width-value"
                                type="number"
                                size="small"
                                label={t`Width (%)`}
                                value={draft.readerWidth?.value ?? 50}
                                slotProps={{ htmlInput: { min: 10, max: 100, step: 5 } }}
                                sx={{ width: 140, flexShrink: 0 }}
                                onChange={(e) => {
                                    const parsed = Number(e.target.value);
                                    if (Number.isFinite(parsed)) {
                                        updateDraft('readerWidth', {
                                            value: Math.min(100, Math.max(10, Math.round(parsed))),
                                            enabled: true,
                                        });
                                    }
                                }}
                            />
                        )}
                    </Stack>
                </Stack>
            </DialogContent>
            <DialogActions sx={{ justifyContent: 'space-between' }}>
                <Button color="warning" disabled={isSaving || overrideCount === 0} onClick={() => setDraft({})}>
                    {t`Reset all`}
                </Button>
                <Stack direction="row" sx={{ gap: 1 }}>
                    <Button onClick={onClose} disabled={isSaving}>
                        {t`Cancel`}
                    </Button>
                    <Button variant="contained" onClick={() => void handleSave()} disabled={isSaving}>
                        {isSaving ? t`Saving…` : t`Save`}
                    </Button>
                </Stack>
            </DialogActions>
        </Dialog>
    );
};
