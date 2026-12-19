/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CloseIcon from '@mui/icons-material/Close';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { Notifications } from '@/features/readingLists/utils/readingListNotifications.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    ReadingListItemRecord,
    ReadingListSidecarV1,
    ResolvedReadingListItem,
} from '@/features/readingLists/ReadingLists.types.ts';
import { resolveReadingListItems } from '@/features/readingLists/resolver/readingListResolver.ts';
import { getReadingListDataSource } from '@/features/readingLists/services/readingListService.ts';
import type { SidecarValidationError } from '@/features/readingLists/sidecar/readingListSidecar.ts';
import { parseAndValidateReadingListSidecar } from '@/features/readingLists/sidecar/readingListSidecar.ts';
import type { ReadingListImportMode } from '@/features/readingLists/storage/readingListDb.ts';
import { useReadingListsStore } from '@/features/readingLists/stores/useReadingListsStore.ts';
import { computeReadingListStats, toUnresolvedPlaceholder } from '@/features/readingLists/utils/readingListFilters.ts';

interface ImportReviewDrawerProps {
    open: boolean;
    onClose: () => void;
    onImported?: (importedListIds: string[]) => void;
}

interface PreviewRow {
    listId: string;
    listName: string;
    resolved: ResolvedReadingListItem;
}

const flattenSidecarItems = (sidecar: ReadingListSidecarV1): Array<{ listName: string; item: ReadingListItemRecord }> =>
    sidecar.lists.flatMap((list) =>
        list.items.map((item) => ({
            listName: list.name,
            item: {
                ...item,
                listId: list.id,
            },
        })),
    );

const getStatusColor = (status: ResolvedReadingListItem['status']): 'success' | 'warning' | 'error' => {
    if (status === 'resolved') {
        return 'success';
    }

    if (status === 'ambiguous') {
        return 'warning';
    }

    return 'error';
};

export const ImportReviewDrawer = ({ open, onClose, onImported }: ImportReviewDrawerProps) => {
    const { t } = useLingui();
    const importSidecar = useReadingListsStore((state) => state.importSidecar);

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [rawJson, setRawJson] = useState('');
    const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
    const [importMode, setImportMode] = useState<ReadingListImportMode>('merge');
    const [previewFilter, setPreviewFilter] = useState<'all' | 'issues'>('all');
    const [isResolvingPreview, setIsResolvingPreview] = useState(false);
    const [resolutionError, setResolutionError] = useState<string | null>(null);
    const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
    const [isImporting, setIsImporting] = useState(false);

    const validation = useMemo(() => {
        if (!rawJson.trim()) {
            return null;
        }

        return parseAndValidateReadingListSidecar(rawJson);
    }, [rawJson]);

    const validatedSidecar: ReadingListSidecarV1 | null = validation?.ok ? validation.data : null;
    const validationErrors: SidecarValidationError[] = validation && !validation.ok ? validation.errors : [];

    useEffect(() => {
        if (!open) {
            setRawJson('');
            setSelectedFileName(null);
            setImportMode('merge');
            setPreviewFilter('all');
            setPreviewRows([]);
            setResolutionError(null);
            setIsResolvingPreview(false);
            setIsImporting(false);
        }
    }, [open]);

    useEffect(() => {
        if (!validatedSidecar) {
            setPreviewRows([]);
            setResolutionError(null);
            setIsResolvingPreview(false);
            return undefined;
        }

        let cancelled = false;
        const flattened = flattenSidecarItems(validatedSidecar);
        const listNameByItemId = new Map(flattened.map(({ item, listName }) => [item.id, listName]));
        const items = flattened.map(({ item }) => item);

        setIsResolvingPreview(true);
        setResolutionError(null);

        resolveReadingListItems(items, getReadingListDataSource())
            .then((resolved) => {
                if (cancelled) {
                    return;
                }

                setPreviewRows(
                    resolved.map((entry) => ({
                        listId: entry.item.listId,
                        listName: listNameByItemId.get(entry.item.id) ?? '',
                        resolved: entry,
                    })),
                );
                setIsResolvingPreview(false);
            })
            .catch((err) => {
                if (cancelled) {
                    return;
                }

                setResolutionError(getErrorMessage(err));
                setPreviewRows(
                    items.map((item) => ({
                        listId: item.listId,
                        listName: listNameByItemId.get(item.id) ?? '',
                        resolved: toUnresolvedPlaceholder(item),
                    })),
                );
                setIsResolvingPreview(false);
            });

        return () => {
            cancelled = true;
        };
    }, [validatedSidecar]);

    const previewStats = useMemo(() => computeReadingListStats(previewRows.map((row) => row.resolved)), [previewRows]);

    const visiblePreviewRows = useMemo(() => {
        if (previewFilter === 'issues') {
            return previewRows.filter((row) => row.resolved.status !== 'resolved');
        }

        return previewRows;
    }, [previewRows, previewFilter]);

    const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }

        try {
            const text = await file.text();
            setRawJson(text);
            setSelectedFileName(file.name);
        } catch (err) {
            Notifications.error(t`Could not read file`, getErrorMessage(err));
        } finally {
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleConfirmImport = async () => {
        if (!validatedSidecar || isImporting) {
            return;
        }

        setIsImporting(true);
        try {
            const summary = await importSidecar(validatedSidecar, importMode);
            Notifications.success(
                plural(summary.importedListIds.length, {
                    one: 'Imported # reading list',
                    other: 'Imported # reading lists',
                }),
            );
            onImported?.(summary.importedListIds);
            onClose();
        } catch (err) {
            Notifications.error(t`Failed to import reading lists`, getErrorMessage(err));
        } finally {
            setIsImporting(false);
        }
    };

    const getStatusLabel = (entry: ResolvedReadingListItem): string => {
        if (entry.status === 'resolved') {
            return entry.matchMethod === 'exact_id' ? t`Resolved (ID)` : t`Resolved (Match)`;
        }

        if (entry.status === 'ambiguous') {
            const count = entry.candidates.length;
            return t`Ambiguous (${count})`;
        }

        return t`Missing`;
    };

    return (
        <Drawer
            anchor="right"
            open={open}
            onClose={onClose}
            slotProps={{
                paper: {
                    sx: {
                        width: { xs: '100vw', sm: 540 },
                        maxWidth: '100vw',
                        display: 'flex',
                        flexDirection: 'column',
                    },
                },
            }}
        >
            <Stack sx={{ px: 2, py: 1.5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography variant="h6" component="h2">
                    {t`Import Reading Lists (JSON v1)`}
                </Typography>
                <IconButton aria-label={t`Close`} onClick={onClose}>
                    <CloseIcon />
                </IconButton>
            </Stack>
            <Divider />

            <Stack sx={{ p: 2, gap: 2, flexGrow: 1, overflowY: 'auto' }}>
                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        hidden
                        onChange={handleFileSelect}
                    />
                    <Button
                        variant="outlined"
                        startIcon={<UploadFileIcon />}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        {t`Choose JSON file`}
                    </Button>
                    {selectedFileName && (
                        <Typography variant="body2" color="text.secondary" noWrap>
                            {selectedFileName}
                        </Typography>
                    )}
                </Stack>

                <TextField
                    label={t`Or paste schemaVersion: 1 JSON sidecar`}
                    value={rawJson}
                    onChange={(e) => {
                        setRawJson(e.target.value);
                        setSelectedFileName(null);
                    }}
                    multiline
                    minRows={4}
                    maxRows={8}
                    fullWidth
                    placeholder='{"schemaVersion": 1, "exportedAt": 1730000000000, "lists": []}'
                />

                {validationErrors.length > 0 && (
                    <Alert severity="error">
                        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                            {t`Invalid reading list sidecar`}
                        </Typography>
                        <Stack sx={{ gap: 0.5 }}>
                            {validationErrors.slice(0, 8).map((err) => (
                                <Typography key={`${err.path}-${err.code}-${err.message}`} variant="caption">
                                    {`${err.path} (${err.code}): ${err.message}`}
                                </Typography>
                            ))}
                            {validationErrors.length > 8 && (
                                <Typography variant="caption">
                                    {t`...and ${validationErrors.length - 8} more errors`}
                                </Typography>
                            )}
                        </Stack>
                    </Alert>
                )}

                {validatedSidecar && (
                    <>
                        <Paper variant="outlined" sx={{ p: 1.5 }}>
                            <Stack sx={{ gap: 1 }}>
                                <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                    <Typography variant="subtitle2">
                                        {plural(validatedSidecar.lists.length, {
                                            one: '# reading list ready to import',
                                            other: '# reading lists ready to import',
                                        })}
                                    </Typography>
                                    {isResolvingPreview && <CircularProgress size={16} />}
                                </Stack>
                                <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap' }}>
                                    <Chip size="small" label={t`Items: ${previewStats.total}`} />
                                    <Chip
                                        size="small"
                                        color="success"
                                        variant="outlined"
                                        label={t`Resolved: ${previewStats.resolved}`}
                                    />
                                    <Chip
                                        size="small"
                                        color="warning"
                                        variant="outlined"
                                        label={t`Ambiguous: ${previewStats.ambiguous}`}
                                    />
                                    <Chip
                                        size="small"
                                        color="error"
                                        variant="outlined"
                                        label={t`Missing: ${previewStats.missing}`}
                                    />
                                </Stack>
                            </Stack>
                        </Paper>

                        {resolutionError && (
                            <Alert severity="warning">
                                {t`Could not resolve against server (${resolutionError}). You can still import now and relink later.`}
                            </Alert>
                        )}

                        <FormControl>
                            <RadioGroup
                                row
                                value={importMode}
                                onChange={(e) => setImportMode(e.target.value as ReadingListImportMode)}
                            >
                                <FormControlLabel
                                    value="merge"
                                    control={<Radio size="small" />}
                                    label={t`Merge with local lists`}
                                />
                                <FormControlLabel
                                    value="replace"
                                    control={<Radio size="small" />}
                                    label={t`Replace all local lists`}
                                />
                            </RadioGroup>
                        </FormControl>

                        {importMode === 'replace' && (
                            <Alert severity="warning">
                                {t`Replace mode clears all existing local reading lists in IndexedDB before importing.`}
                            </Alert>
                        )}

                        {previewRows.length > 0 && (
                            <Stack sx={{ gap: 1, flexGrow: 1, minHeight: 240 }}>
                                <Stack
                                    sx={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                    }}
                                >
                                    <Typography variant="subtitle2">{t`Resolution preview`}</Typography>
                                    <ToggleButtonGroup
                                        size="small"
                                        exclusive
                                        value={previewFilter}
                                        onChange={(_e, next) => {
                                            if (next) {
                                                setPreviewFilter(next);
                                            }
                                        }}
                                    >
                                        <ToggleButton value="all">{t`All`}</ToggleButton>
                                        <ToggleButton value="issues">
                                            {t`Issues (${previewStats.missing + previewStats.ambiguous})`}
                                        </ToggleButton>
                                    </ToggleButtonGroup>
                                </Stack>

                                <Paper variant="outlined" sx={{ flexGrow: 1, minHeight: 220 }}>
                                    {visiblePreviewRows.length === 0 ? (
                                        <Box sx={{ p: 2, textAlign: 'center' }}>
                                            <Typography variant="body2" color="text.secondary">
                                                {t`All imported entries resolved cleanly.`}
                                            </Typography>
                                        </Box>
                                    ) : (
                                        <Virtuoso
                                            style={{ height: 260 }}
                                            totalCount={visiblePreviewRows.length}
                                            computeItemKey={(index) => visiblePreviewRows[index].resolved.item.id}
                                            itemContent={(index) => {
                                                const row = visiblePreviewRows[index];
                                                const { item } = row.resolved;
                                                const issueSuffix = item.issueNumber ? ` #${item.issueNumber}` : '';

                                                return (
                                                    <Box
                                                        sx={{
                                                            px: 1.5,
                                                            py: 1,
                                                            borderBottom: 1,
                                                            borderColor: 'divider',
                                                        }}
                                                    >
                                                        <Stack
                                                            sx={{
                                                                flexDirection: 'row',
                                                                alignItems: 'center',
                                                                justifyContent: 'space-between',
                                                                gap: 1,
                                                            }}
                                                        >
                                                            <Box sx={{ minWidth: 0 }}>
                                                                <Typography variant="body2" noWrap>
                                                                    {`${item.seriesTitle}${issueSuffix}`}
                                                                </Typography>
                                                                <Typography
                                                                    variant="caption"
                                                                    color="text.secondary"
                                                                    noWrap
                                                                >
                                                                    {row.listName}
                                                                    {item.chapterName ? ` — ${item.chapterName}` : ''}
                                                                </Typography>
                                                            </Box>
                                                            <Chip
                                                                size="small"
                                                                color={getStatusColor(row.resolved.status)}
                                                                label={getStatusLabel(row.resolved)}
                                                            />
                                                        </Stack>
                                                    </Box>
                                                );
                                            }}
                                        />
                                    )}
                                </Paper>
                            </Stack>
                        )}
                    </>
                )}
            </Stack>

            <Divider />
            <Stack sx={{ p: 2, flexDirection: 'row', justifyContent: 'flex-end', gap: 1 }}>
                <Button onClick={onClose} disabled={isImporting}>
                    {t`Cancel`}
                </Button>
                <Button variant="contained" onClick={handleConfirmImport} disabled={!validatedSidecar || isImporting}>
                    {isImporting ? t`Importing…` : t`Confirm import`}
                </Button>
            </Stack>
        </Drawer>
    );
};
