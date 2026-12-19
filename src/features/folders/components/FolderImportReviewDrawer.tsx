/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CloseIcon from '@mui/icons-material/Close';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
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
import type { ChangeEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    FolderImportResolutionPreview,
    FolderLiveMangaInfo,
    ResolvedFolderItemEntry,
} from '@/features/folders/Folders.types.ts';
import { resolveFolderSidecarImport } from '@/features/folders/resolver/folderSidecarResolver.ts';
import { createSuwayomiFolderGraphQLDataSource } from '@/features/folders/resolver/suwayomiFolderGraphQLDataSource.ts';
import { parseAndValidateFolderSidecar } from '@/features/folders/sidecar/folderSidecar.ts';
import type { FolderImportMode } from '@/features/folders/storage/folderDb.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import { buildFolderSidecarFromCategoryPaths } from '@/features/folders/utils/categoryPathBootstrap.ts';
import { FolderNotifications } from '@/features/folders/utils/folderNotifications.ts';

interface FolderImportReviewDrawerProps {
    open: boolean;
    activeCategoryId: number;
    activeCategoryName: string;
    onClose: () => void;
}

const getItemStatusColor = (entry: ResolvedFolderItemEntry): 'success' | 'info' | 'warning' | 'error' => {
    if (entry.status === 'resolved' && entry.isInResolvedCategory) {
        return 'success';
    }
    if (entry.status === 'resolved') {
        return 'info';
    }
    if (entry.status === 'ambiguous') {
        return 'warning';
    }
    return 'error';
};

export const FolderImportReviewDrawer = ({
    open,
    activeCategoryId,
    activeCategoryName,
    onClose,
}: FolderImportReviewDrawerProps) => {
    const { t } = useLingui();
    const fileInputRef = useRef<HTMLInputElement>(null);

    const importSidecar = useFoldersStore((state) => state.importSidecar);

    const [rawJson, setRawJson] = useState('');
    const [fileName, setFileName] = useState<string | null>(null);
    const [importMode, setImportMode] = useState<FolderImportMode>('merge');
    const [previewFilter, setPreviewFilter] = useState<'all' | 'issues'>('all');
    const [preview, setPreview] = useState<FolderImportResolutionPreview | null>(null);
    const [isResolving, setIsResolving] = useState(false);
    const [isBootstrapping, setIsBootstrapping] = useState(false);
    const [resolutionError, setResolutionError] = useState<string | null>(null);
    const [isImporting, setIsImporting] = useState(false);

    useEffect(() => {
        if (!open) {
            return;
        }
        setRawJson('');
        setFileName(null);
        setImportMode('merge');
        setPreviewFilter('all');
        setPreview(null);
        setIsResolving(false);
        setIsBootstrapping(false);
        setResolutionError(null);
        setIsImporting(false);
    }, [open]);

    const validation = useMemo(() => {
        if (!rawJson.trim()) {
            return null;
        }
        return parseAndValidateFolderSidecar(rawJson);
    }, [rawJson]);

    useEffect(() => {
        if (!open || !validation?.ok) {
            setPreview(null);
            setResolutionError(null);
            setIsResolving(false);
            return undefined;
        }

        let cancelled = false;
        setIsResolving(true);
        setResolutionError(null);

        const dataSource = createSuwayomiFolderGraphQLDataSource();
        resolveFolderSidecarImport(validation.data, dataSource)
            .then((result) => {
                if (cancelled) {
                    return;
                }
                setPreview(result);
                setIsResolving(false);
            })
            .catch((err) => {
                if (cancelled) {
                    return;
                }
                setResolutionError(getErrorMessage(err));
                setPreview(null);
                setIsResolving(false);
            });

        return () => {
            cancelled = true;
        };
    }, [open, validation]);

    const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }

        try {
            const text = await file.text();
            setFileName(file.name);
            setRawJson(text);
        } catch (err) {
            FolderNotifications.error(t`Failed to read JSON file`, getErrorMessage(err));
        } finally {
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleSeedFromCategoryPaths = async () => {
        if (isBootstrapping) {
            return;
        }

        setIsBootstrapping(true);
        try {
            const dataSource = createSuwayomiFolderGraphQLDataSource();
            const [categories, libraryMangas] = await Promise.all([
                dataSource.getCategories(),
                dataSource.getLibraryMangas(),
            ]);

            const slashCategories = categories.filter((cat) => cat.name.includes('/'));
            if (slashCategories.length === 0) {
                FolderNotifications.info(t`No categories containing "/" path separators were found`);
                return;
            }

            const mangaById = new Map(libraryMangas.map((manga) => [manga.id, manga]));
            const mangasByCategoryId = new Map<number, FolderLiveMangaInfo[]>();

            await Promise.all(
                slashCategories.map(async (cat) => {
                    const ids = await dataSource.getCategoryMangaIds(cat.id);
                    const matched = ids
                        .map((id) => mangaById.get(id))
                        .filter((manga): manga is FolderLiveMangaInfo => Boolean(manga));
                    mangasByCategoryId.set(cat.id, matched);
                }),
            );

            const { sidecar, matchedCategoryCount } = buildFolderSidecarFromCategoryPaths(
                slashCategories,
                mangasByCategoryId,
                { id: activeCategoryId, name: activeCategoryName },
            );

            if (matchedCategoryCount === 0 || sidecar.folders.length === 0) {
                FolderNotifications.info(t`No nested folder paths could be generated from category names`);
                return;
            }

            setFileName(t`Generated from "/" category names`);
            setRawJson(JSON.stringify(sidecar, null, 2));
            FolderNotifications.success(
                plural(sidecar.folders.length, {
                    one: 'Generated # folder preview (server categories untouched)',
                    other: 'Generated # folders preview (server categories untouched)',
                }),
            );
        } catch (err) {
            FolderNotifications.error(t`Failed to scan server categories`, getErrorMessage(err));
        } finally {
            setIsBootstrapping(false);
        }
    };

    const visibleItems = useMemo(() => {
        if (!preview) {
            return [];
        }
        if (previewFilter === 'issues') {
            return preview.items.filter((entry) => entry.status !== 'resolved' || !entry.isInResolvedCategory);
        }
        return preview.items;
    }, [preview, previewFilter]);

    const folderNameById = useMemo(() => {
        const source = preview?.resolvedSidecar.folders ?? (validation?.ok ? validation.data.folders : []);
        return new Map(source.map((folder) => [folder.id, folder.name]));
    }, [preview, validation]);

    const handleConfirmImport = async () => {
        if (!validation?.ok || isImporting) {
            return;
        }

        setIsImporting(true);
        try {
            const sidecarToImport = preview?.resolvedSidecar ?? validation.data;
            const result = await importSidecar(sidecarToImport, importMode);
            FolderNotifications.success(
                t`Imported ${result.importedFolderCount} folders and ${result.importedItemCount} assignments`,
            );
            onClose();
        } catch (err) {
            FolderNotifications.error(t`Failed to import folders`, getErrorMessage(err));
        } finally {
            setIsImporting(false);
        }
    };

    const getItemStatusLabel = (entry: ResolvedFolderItemEntry): string => {
        if (entry.status === 'resolved' && entry.isInResolvedCategory) {
            return t`Resolved`;
        }
        if (entry.status === 'resolved') {
            return t`Dormant`;
        }
        if (entry.status === 'ambiguous') {
            return t`Ambiguous (${entry.candidates.length})`;
        }
        return t`Missing`;
    };

    const issueCount = preview
        ? preview.stats.dormantItems + preview.stats.missingItems + preview.stats.ambiguousItems
        : 0;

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
            <Stack
                sx={{
                    px: 2,
                    py: 1.5,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                }}
            >
                <Typography variant="h6">{t`Import Folders JSON`}</Typography>
                <IconButton aria-label={t`Close`} onClick={onClose}>
                    <CloseIcon />
                </IconButton>
            </Stack>

            <Divider />

            <Stack sx={{ p: 2, gap: 2, flexGrow: 1, overflowY: 'auto' }}>
                <Stack sx={{ flexDirection: 'row', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,application/json"
                        hidden
                        onChange={(e) => void handleFileSelected(e)}
                    />
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<UploadFileIcon />}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        {t`Choose JSON file`}
                    </Button>
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<AccountTreeIcon />}
                        disabled={isBootstrapping}
                        onClick={() => void handleSeedFromCategoryPaths()}
                    >
                        {isBootstrapping ? t`Scanning…` : t`Seed from "/" categories`}
                    </Button>
                    {fileName && (
                        <Typography variant="caption" color="text.secondary" noWrap>
                            {fileName}
                        </Typography>
                    )}
                </Stack>

                <TextField
                    label={t`Or paste schemaVersion: 1 folders JSON sidecar`}
                    multiline
                    minRows={5}
                    maxRows={9}
                    fullWidth
                    value={rawJson}
                    onChange={(e) => setRawJson(e.target.value)}
                    placeholder='{ "schemaVersion": 1, "exportedAt": 1700000000000, "folders": [], "items": [] }'
                />

                {validation && !validation.ok && (
                    <Alert severity="error">
                        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                            {t`Validation failed`}
                        </Typography>
                        <Stack sx={{ gap: 0.25 }}>
                            {validation.errors.slice(0, 8).map((err) => (
                                <Typography key={`${err.path}-${err.message}`} variant="caption">
                                    {`${err.path}: ${err.message}`}
                                </Typography>
                            ))}
                        </Stack>
                    </Alert>
                )}

                {resolutionError && (
                    <Alert severity="warning">
                        {t`Could not resolve against server (${resolutionError}). Raw sidecar entries can still be imported.`}
                    </Alert>
                )}

                {validation?.ok && (
                    <>
                        <Alert severity="success">
                            {t`${validation.data.folders.length} folders and ${validation.data.items.length} series assignments ready to import`}
                        </Alert>

                        {isResolving && (
                            <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                                <CircularProgress size={16} />
                                <Typography variant="body2" color="text.secondary">
                                    {t`Resolving categories and series against server…`}
                                </Typography>
                            </Stack>
                        )}

                        {preview && (
                            <Stack sx={{ gap: 1.25 }}>
                                <Stack sx={{ flexDirection: 'row', gap: 0.75, flexWrap: 'wrap' }}>
                                    <Chip
                                        size="small"
                                        color="success"
                                        variant="outlined"
                                        label={t`Categories resolved: ${preview.stats.resolvedCategories}`}
                                    />
                                    {preview.stats.missingCategories > 0 && (
                                        <Chip
                                            size="small"
                                            color="error"
                                            variant="outlined"
                                            label={t`Categories missing: ${preview.stats.missingCategories}`}
                                        />
                                    )}
                                    <Chip
                                        size="small"
                                        color="success"
                                        variant="outlined"
                                        label={t`Series resolved: ${preview.stats.resolvedItems}`}
                                    />
                                    {preview.stats.dormantItems > 0 && (
                                        <Chip
                                            size="small"
                                            color="info"
                                            variant="outlined"
                                            label={t`Dormant: ${preview.stats.dormantItems}`}
                                        />
                                    )}
                                    {preview.stats.missingItems > 0 && (
                                        <Chip
                                            size="small"
                                            color="error"
                                            variant="outlined"
                                            label={t`Missing: ${preview.stats.missingItems}`}
                                        />
                                    )}
                                    {preview.stats.ambiguousItems > 0 && (
                                        <Chip
                                            size="small"
                                            color="warning"
                                            variant="outlined"
                                            label={t`Ambiguous: ${preview.stats.ambiguousItems}`}
                                        />
                                    )}
                                </Stack>

                                {preview.items.length > 0 && (
                                    <>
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
                                            <ToggleButton value="all">{t`All (${preview.items.length})`}</ToggleButton>
                                            <ToggleButton value="issues">{t`Issues (${issueCount})`}</ToggleButton>
                                        </ToggleButtonGroup>

                                        <Paper variant="outlined">
                                            {visibleItems.length === 0 ? (
                                                <Box sx={{ p: 2, textAlign: 'center' }}>
                                                    <Typography variant="body2" color="text.secondary">
                                                        {t`All folder series resolved cleanly in their target categories.`}
                                                    </Typography>
                                                </Box>
                                            ) : (
                                                <Virtuoso
                                                    style={{ height: 220 }}
                                                    totalCount={visibleItems.length}
                                                    computeItemKey={(index) => visibleItems[index].item.id}
                                                    itemContent={(index) => {
                                                        const entry = visibleItems[index];
                                                        const folderName =
                                                            folderNameById.get(entry.item.folderId) ??
                                                            entry.item.folderId;

                                                        return (
                                                            <Box
                                                                sx={{
                                                                    px: 1.5,
                                                                    py: 0.75,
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
                                                                            {entry.manga?.title ??
                                                                                entry.item.seriesTitle}
                                                                        </Typography>
                                                                        <Typography
                                                                            variant="caption"
                                                                            color="text.secondary"
                                                                            noWrap
                                                                            sx={{ display: 'block' }}
                                                                        >
                                                                            {t`Folder: ${folderName}`}
                                                                        </Typography>
                                                                    </Box>
                                                                    <Chip
                                                                        size="small"
                                                                        color={getItemStatusColor(entry)}
                                                                        label={getItemStatusLabel(entry)}
                                                                    />
                                                                </Stack>
                                                            </Box>
                                                        );
                                                    }}
                                                />
                                            )}
                                        </Paper>
                                    </>
                                )}
                            </Stack>
                        )}

                        <RadioGroup
                            value={importMode}
                            onChange={(e) => setImportMode(e.target.value as FolderImportMode)}
                        >
                            <FormControlLabel
                                value="merge"
                                control={<Radio size="small" />}
                                label={t`Merge with existing local folders`}
                            />
                            <FormControlLabel
                                value="replace"
                                control={<Radio size="small" />}
                                label={t`Replace all local folders`}
                            />
                        </RadioGroup>
                    </>
                )}
            </Stack>

            <Divider />

            <Stack sx={{ p: 2, flexDirection: 'row', justifyContent: 'flex-end', gap: 1 }}>
                <Button onClick={onClose} disabled={isImporting}>
                    {t`Cancel`}
                </Button>
                <Button
                    variant="contained"
                    disabled={!validation?.ok || isImporting}
                    onClick={() => void handleConfirmImport()}
                >
                    {isImporting ? t`Importing…` : t`Confirm import`}
                </Button>
            </Stack>
        </Drawer>
    );
};
