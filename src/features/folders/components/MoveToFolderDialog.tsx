/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import AddIcon from '@mui/icons-material/Add';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOffOutlinedIcon from '@mui/icons-material/FolderOffOutlined';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { AwaitableComponentProps } from 'awaitable-component';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { plural } from '@lingui/core/macro';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { Categories } from '@/features/category/services/Categories.ts';
import { GET_CATEGORIES_BASE } from '@/lib/graphql/category/CategoryQuery.ts';
import type {
    GetCategoriesBaseQuery,
    GetCategoriesBaseQueryVariables,
    GetMangaCategoriesQuery,
    GetMangaCategoriesQueryVariables,
} from '@/lib/graphql/generated/graphql.ts';
import { GET_MANGA_CATEGORIES } from '@/lib/graphql/manga/MangaQuery.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import type { FolderMangaSnapshotInput } from '@/features/folders/Folders.types.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import {
    planSeriesCategoryMembershipSync,
    resolveSelectableCategoriesAndDefault,
    resolveSharedSingleFolderId,
} from '@/features/folders/utils/folderCategoryContext.ts';
import { FolderNotifications } from '@/features/folders/utils/folderNotifications.ts';
import { FolderPickerSortControls, FolderPinButton } from '@/features/folders/components/FolderPickerControls.tsx';
import { useFolderPickerPrefs } from '@/features/folders/hooks/useFolderPickerPrefs.ts';
import type { FolderPickerEntry } from '@/features/folders/utils/folderTree.ts';
import { buildFolderPickerList } from '@/features/folders/utils/folderTree.ts';

export interface MoveToFolderDialogProps extends AwaitableComponentProps<void> {
    mangas: FolderMangaSnapshotInput[];
    defaultCategoryId?: number;
}

const getTabParamFromUrl = (): number | undefined => {
    if (typeof window === 'undefined') {
        return undefined;
    }
    const raw = new URLSearchParams(window.location.search).get('tab');
    if (raw === null) {
        return undefined;
    }
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
};

export const MoveToFolderDialog = (props: MoveToFolderDialogProps) => {
    const { isVisible, onSubmit, onDismiss, onExitComplete, mangas, defaultCategoryId } = props;
    const { t } = useLingui();

    const folders = useFoldersStore((state) => state.folders);
    const items = useFoldersStore((state) => state.items);
    const activeLibraryCategoryId = useFoldersStore((state) => state.activeLibraryCategoryId);
    const hasLoaded = useFoldersStore((state) => state.hasLoaded);
    const loadAll = useFoldersStore((state) => state.loadAll);
    const createFolder = useFoldersStore((state) => state.createFolder);
    const moveMangasToFolder = useFoldersStore((state) => state.moveMangasToFolder);
    const setMangasFolders = useFoldersStore((state) => state.setMangasFolders);

    const singleManga = mangas.length === 1 ? mangas[0] : null;
    const urlTabCategoryId = getTabParamFromUrl();

    const categoriesResponse = requestManager.useGetCategories<GetCategoriesBaseQuery, GetCategoriesBaseQueryVariables>(
        GET_CATEGORIES_BASE,
    );
    const mangaCategoriesResponse = requestManager.useGetManga<
        GetMangaCategoriesQuery,
        GetMangaCategoriesQueryVariables
    >(GET_MANGA_CATEGORIES, singleManga?.mangaId ?? -1, {
        skip: !singleManga,
    });

    const allCategories = categoriesResponse.data?.categories.nodes ?? STABLE_EMPTY_ARRAY;
    const singleMangaCategoryIds = useMemo(() => {
        if (!singleManga) {
            return null;
        }
        if (!mangaCategoriesResponse.data) {
            return mangaCategoriesResponse.error ? [] : null;
        }
        return Categories.getIds(mangaCategoriesResponse.data.manga.categories.nodes);
    }, [singleManga, mangaCategoriesResponse.data, mangaCategoriesResponse.error]);

    const {
        isReady: isCategoryContextReady,
        selectableCategories,
        defaultCategoryId: resolvedDefaultCategoryId,
    } = useMemo(
        () =>
            resolveSelectableCategoriesAndDefault({
                allCategories,
                isSingleManga: Boolean(singleManga),
                singleMangaCategoryIds,
                explicitDefaultCategoryId: defaultCategoryId,
                activeLibraryCategoryId,
                urlTabCategoryId,
            }),
        [
            allCategories,
            singleManga,
            singleMangaCategoryIds,
            defaultCategoryId,
            activeLibraryCategoryId,
            urlTabCategoryId,
        ],
    );

    const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
    const [multiMode, setMultiMode] = useState(false);
    const [selectedSingleFolderId, setSelectedSingleFolderId] = useState<string | null>(null);
    const [selectedMultiFolderIds, setSelectedMultiFolderIds] = useState<string[]>([]);
    const [newFolderName, setNewFolderName] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [initializedCategoryKey, setInitializedCategoryKey] = useState<string>('');

    useEffect(() => {
        if (!hasLoaded) {
            void loadAll();
        }
    }, [hasLoaded, loadAll]);

    useEffect(() => {
        if (!isCategoryContextReady || selectableCategories.length === 0) {
            return;
        }

        const isCurrentValid =
            selectedCategoryId !== null && selectableCategories.some((cat) => cat.id === selectedCategoryId);
        if (isCurrentValid) {
            return;
        }

        setSelectedCategoryId(resolvedDefaultCategoryId ?? selectableCategories[0].id);
    }, [isCategoryContextReady, selectableCategories, selectedCategoryId, resolvedDefaultCategoryId]);

    const selectedCategory = useMemo(
        () => selectableCategories.find((cat) => cat.id === selectedCategoryId) ?? null,
        [selectableCategories, selectedCategoryId],
    );

    const { prefs: sortPrefs, setMode, toggleReversed, togglePinned } = useFolderPickerPrefs();

    const { pinned: pinnedEntries, tree: treeEntries } = useMemo(() => {
        if (selectedCategoryId === null) {
            return { pinned: [], tree: [] };
        }
        return buildFolderPickerList(folders, selectedCategoryId, sortPrefs);
    }, [folders, selectedCategoryId, sortPrefs]);

    // Pre-populate current assignment when category changes
    useEffect(() => {
        if (!hasLoaded || selectedCategoryId === null) {
            return;
        }

        const initKey = `${selectedCategoryId}:${mangas.map((m) => m.mangaId).join(',')}`;
        if (initializedCategoryKey === initKey) {
            return;
        }

        if (singleManga) {
            const existingFolderIds = items
                .filter((item) => item.categoryId === selectedCategoryId && item.mangaId === singleManga.mangaId)
                .map((item) => item.folderId);
            const uniqueExisting = [...new Set(existingFolderIds)];

            if (uniqueExisting.length > 1) {
                setMultiMode(true);
                setSelectedMultiFolderIds(uniqueExisting);
                setSelectedSingleFolderId(uniqueExisting[0]);
            } else {
                setMultiMode(false);
                setSelectedSingleFolderId(uniqueExisting[0] ?? null);
                setSelectedMultiFolderIds(uniqueExisting);
            }
        } else {
            const sharedFolderId = resolveSharedSingleFolderId(
                items,
                selectedCategoryId,
                mangas.map((manga) => manga.mangaId),
            );
            setMultiMode(false);
            setSelectedSingleFolderId(sharedFolderId);
            setSelectedMultiFolderIds(sharedFolderId ? [sharedFolderId] : []);
        }

        setInitializedCategoryKey(initKey);
    }, [hasLoaded, selectedCategoryId, singleManga, mangas, items, initializedCategoryKey]);

    const handleToggleMultiMode = (nextMulti: boolean) => {
        setMultiMode(nextMulti);
        if (nextMulti) {
            setSelectedMultiFolderIds((prev) => {
                if (prev.length > 0) {
                    return prev;
                }
                return selectedSingleFolderId ? [selectedSingleFolderId] : [];
            });
        } else {
            setSelectedSingleFolderId((prev) => selectedMultiFolderIds[0] ?? prev);
        }
    };

    const handleToggleMultiFolder = (folderId: string) => {
        setSelectedMultiFolderIds((prev) =>
            prev.includes(folderId) ? prev.filter((id) => id !== folderId) : [...prev, folderId],
        );
    };

    const handleCreateInlineFolder = async () => {
        const trimmed = newFolderName.trim();
        if (!trimmed || selectedCategory === null || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            const parentId = !multiMode ? selectedSingleFolderId : null;
            const created = await createFolder({
                categoryId: selectedCategory.id,
                categoryNameSnapshot: selectedCategory.name,
                parentId,
                name: trimmed,
            });
            setNewFolderName('');
            if (multiMode) {
                setSelectedMultiFolderIds((prev) => [...prev, created.id]);
            } else {
                setSelectedSingleFolderId(created.id);
            }
            FolderNotifications.success(t`Folder created`);
        } catch (err) {
            FolderNotifications.error(t`Failed to create folder`, getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    const categorySync = useMemo(
        () => ({
            sourceCategoryId: resolvedDefaultCategoryId,
            singleMangaCategoryIds,
        }),
        [resolvedDefaultCategoryId, singleMangaCategoryIds],
    );

    const willChangeServerCategory = useMemo(() => {
        if (selectedCategoryId === null) {
            return false;
        }
        const plan = planSeriesCategoryMembershipSync({
            mangaIds: mangas.map((m) => m.mangaId),
            targetCategoryId: selectedCategoryId,
            sourceCategoryId: categorySync.sourceCategoryId,
            singleMangaCategoryIds: categorySync.singleMangaCategoryIds,
        });
        return plan.addToTarget.length > 0 || plan.removeFromCategoryIds.length > 0;
    }, [selectedCategoryId, mangas, categorySync]);

    const handleConfirm = async () => {
        if (selectedCategoryId === null || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            if (multiMode) {
                await setMangasFolders(selectedCategoryId, selectedMultiFolderIds, mangas, categorySync);
                FolderNotifications.success(t`Folder assignments updated`);
            } else {
                await moveMangasToFolder(selectedCategoryId, selectedSingleFolderId, mangas, categorySync);
                FolderNotifications.success(selectedSingleFolderId ? t`Moved to folder` : t`Moved to category root`);
            }
            onSubmit();
        } catch (err) {
            FolderNotifications.error(t`Failed to update folders`, getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    const isLoadingCategories =
        !isCategoryContextReady &&
        (categoriesResponse.loading || (Boolean(singleManga) && mangaCategoriesResponse.loading));

    const targetDescription = singleManga
        ? t`Organize "${singleManga.seriesTitle}"`
        : plural(mangas.length, {
              one: 'Organize # series',
              other: 'Organize # series',
          });

    const submitLabel = (() => {
        if (isSaving) {
            return t`Saving…`;
        }
        return multiMode ? t`Save` : t`Move`;
    })();

    const renderFolderRow = ({ folder, depth, pathLabel }: FolderPickerEntry, section: 'pinned' | 'tree') => {
        const isChecked = multiMode ? selectedMultiFolderIds.includes(folder.id) : selectedSingleFolderId === folder.id;

        return (
            <ListItemButton
                key={`${section}:${folder.id}`}
                selected={isChecked}
                sx={{ pl: 2 + depth * 2 }}
                onClick={() => {
                    if (multiMode) {
                        handleToggleMultiFolder(folder.id);
                    } else {
                        setSelectedSingleFolderId(folder.id);
                    }
                }}
            >
                {multiMode ? (
                    <Checkbox size="small" checked={isChecked} tabIndex={-1} disableRipple />
                ) : (
                    <Radio size="small" checked={isChecked} tabIndex={-1} disableRipple />
                )}
                <ListItemIcon sx={{ minWidth: 32 }}>
                    <FolderIcon fontSize="small" sx={{ color: folder.color ?? 'primary.main' }} />
                </ListItemIcon>
                <ListItemText primary={folder.name} secondary={pathLabel} />
                <FolderPinButton pinned={folder.pinned === true} onToggle={() => togglePinned(folder)} />
            </ListItemButton>
        );
    };

    return (
        <Dialog
            open={isVisible}
            onClose={onDismiss}
            slotProps={{
                transition: {
                    onExited: onExitComplete,
                },
            }}
            fullWidth
            maxWidth="xs"
        >
            <DialogTitle>{t`Move to Folder`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 1.5, pt: 0.5 }}>
                    <Typography variant="body2" color="text.secondary">
                        {targetDescription}
                    </Typography>

                    {selectableCategories.length === 1 && selectedCategory && (
                        <Typography variant="caption" color="text.secondary">
                            {t`Category: ${selectedCategory.name}`}
                        </Typography>
                    )}

                    <FolderPickerSortControls
                        prefs={sortPrefs}
                        onModeChange={setMode}
                        onToggleReversed={toggleReversed}
                    />

                    {selectableCategories.length > 1 && selectedCategoryId !== null && (
                        <FormControl size="small" fullWidth>
                            <InputLabel id="move-to-folder-category-label">{t`Category`}</InputLabel>
                            <Select
                                labelId="move-to-folder-category-label"
                                label={t`Category`}
                                value={String(selectedCategoryId)}
                                onChange={(e) => setSelectedCategoryId(Number(e.target.value))}
                            >
                                {selectableCategories.map((cat) => (
                                    <MenuItem key={cat.id} value={String(cat.id)}>
                                        {cat.name}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                    )}

                    {willChangeServerCategory && selectedCategory && (
                        <Typography variant="caption" color="text.secondary">
                            {singleManga
                                ? t`Also moves this series to the "${selectedCategory.name}" category.`
                                : t`Also moves selected series to the "${selectedCategory.name}" category.`}
                        </Typography>
                    )}

                    <FormControlLabel
                        control={
                            <Switch
                                size="small"
                                checked={multiMode}
                                onChange={(e) => handleToggleMultiMode(e.target.checked)}
                            />
                        }
                        label={t`Place in multiple folders`}
                    />

                    {isLoadingCategories || !isCategoryContextReady ? (
                        <Stack sx={{ py: 3, alignItems: 'center' }}>
                            <CircularProgress size={24} />
                        </Stack>
                    ) : (
                        <List dense sx={{ maxHeight: 260, overflowY: 'auto', p: 0 }}>
                            {!multiMode && (
                                <ListItemButton
                                    selected={selectedSingleFolderId === null}
                                    onClick={() => setSelectedSingleFolderId(null)}
                                >
                                    <Radio
                                        size="small"
                                        checked={selectedSingleFolderId === null}
                                        tabIndex={-1}
                                        disableRipple
                                    />
                                    <ListItemIcon sx={{ minWidth: 32 }}>
                                        <FolderOffOutlinedIcon fontSize="small" />
                                    </ListItemIcon>
                                    <ListItemText
                                        primary={
                                            selectedCategory
                                                ? t`${selectedCategory.name} (Category root)`
                                                : t`Category root (Unfiled)`
                                        }
                                    />
                                </ListItemButton>
                            )}

                            {treeEntries.length === 0 && (
                                <Typography variant="body2" color="text.secondary" sx={{ py: 1, px: 1 }}>
                                    {t`No folders in this category yet. Create one below.`}
                                </Typography>
                            )}

                            {pinnedEntries.length > 0 && (
                                <>
                                    <Typography variant="caption" color="text.secondary" sx={{ px: 2, pt: 1 }}>
                                        {t`Pinned`}
                                    </Typography>
                                    {pinnedEntries.map((entry) => renderFolderRow(entry, 'pinned'))}
                                    <Divider sx={{ my: 0.5 }} />
                                </>
                            )}
                            {treeEntries.map((entry) => renderFolderRow(entry, 'tree'))}
                        </List>
                    )}

                    <Divider />

                    <Stack sx={{ flexDirection: 'row', gap: 1, alignItems: 'center' }}>
                        <TextField
                            size="small"
                            fullWidth
                            label={
                                !multiMode && selectedSingleFolderId ? t`New subfolder inside selected` : t`New folder`
                            }
                            value={newFolderName}
                            onChange={(e) => setNewFolderName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleCreateInlineFolder();
                                }
                            }}
                        />
                        <Button
                            variant="outlined"
                            size="small"
                            startIcon={<AddIcon />}
                            disabled={!newFolderName.trim() || selectedCategory === null || isSaving}
                            onClick={() => void handleCreateInlineFolder()}
                        >
                            {t`Create`}
                        </Button>
                    </Stack>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onDismiss} disabled={isSaving}>
                    {t`Cancel`}
                </Button>
                <Button
                    variant="contained"
                    onClick={() => void handleConfirm()}
                    disabled={selectedCategoryId === null || isSaving}
                >
                    {submitLabel}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
