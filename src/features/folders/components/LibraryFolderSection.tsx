/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { GridLayout } from '@/base/Base.types.ts';
import { useResizeObserver } from '@/base/hooks/useResizeObserver.tsx';
import { useLocalStorage } from '@/base/hooks/useStorage.tsx';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import { GET_CATEGORIES_BASE } from '@/lib/graphql/category/CategoryQuery.ts';
import type { GetCategoriesBaseQuery, GetCategoriesBaseQueryVariables } from '@/lib/graphql/generated/graphql.ts';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { useNavBarContext } from '@/features/navigation-bar/NavbarContext.tsx';
import type {
    FolderDeleteMode,
    FolderLiveMangaInfo,
    FolderRecord,
    FolderStats,
    FolderThumbnailStyle,
} from '@/features/folders/Folders.types.ts';
import { CreateOrEditFolderDialog } from '@/features/folders/components/CreateOrEditFolderDialog.tsx';
import { DeleteFolderDialog } from '@/features/folders/components/DeleteFolderDialog.tsx';
import { FolderCard } from '@/features/folders/components/FolderCard.tsx';
import { FolderImportReviewDrawer } from '@/features/folders/components/FolderImportReviewDrawer.tsx';
import { LibraryFolderBar } from '@/features/folders/components/LibraryFolderBar.tsx';
import { MoveFolderDialog } from '@/features/folders/components/MoveFolderDialog.tsx';
import { PruneDormantDialog } from '@/features/folders/components/PruneDormantDialog.tsx';
import { ReorderFolderSeriesDialog } from '@/features/folders/components/ReorderFolderSeriesDialog.tsx';
import { downloadFolderSidecar } from '@/features/folders/services/folderService.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import { FolderNotifications } from '@/features/folders/utils/folderNotifications.ts';
import {
    DEFAULT_FOLDER_THUMBNAIL_STYLE,
    FOLDER_THUMBNAIL_STYLE_STORAGE_KEY,
    normalizeFolderThumbnailStyle,
} from '@/features/folders/utils/folderThumbnailStyle.ts';
import {
    findDormantFolderItems,
    getFolderAncestors,
    sortFolderMangasByItemPosition,
} from '@/features/folders/utils/folderTree.ts';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';

interface LibraryFolderSectionProps {
    categoryId: number;
    categoryName: string;
    ancestors: readonly FolderRecord[];
    activeFolder: FolderRecord | null;
    visibleSubfolders: readonly FolderRecord[];
    statsByFolderId: Readonly<Record<string, FolderStats>>;
    liveCategoryMangas: readonly FolderLiveMangaInfo[];
    hasVisibleMangas: boolean;
    categoryHasFolders: boolean;
    hasAnyFolders: boolean;
    includeSubfolders: boolean;
    flatView: boolean;
    dormantCount: number;
    isSearching: boolean;
    onNavigateFolder: (folderId: string | null) => void;
    onToggleIncludeSubfolders: () => void;
    onToggleFlatView: () => void;
}

export const LibraryFolderSection = ({
    categoryId,
    categoryName,
    ancestors,
    activeFolder,
    visibleSubfolders,
    statsByFolderId,
    liveCategoryMangas,
    hasVisibleMangas,
    categoryHasFolders,
    hasAnyFolders,
    includeSubfolders,
    flatView,
    dormantCount,
    isSearching,
    onNavigateFolder,
    onToggleIncludeSubfolders,
    onToggleFlatView,
}: LibraryFolderSectionProps) => {
    const { t } = useLingui();
    const { navBarWidth } = useNavBarContext();
    const {
        settings: { gridLayout, mangaGridItemWidth, showUnreadBadge },
    } = useMetadataServerSettings();

    const gridWrapperRef = useRef<HTMLDivElement>(null);
    const [dimensions, setDimensions] = useState(
        () => gridWrapperRef.current?.offsetWidth ?? Math.max(0, document.documentElement.offsetWidth - navBarWidth),
    );

    useResizeObserver(
        gridWrapperRef,
        useCallback(() => {
            const gridWidth = gridWrapperRef.current?.offsetWidth;
            setDimensions(gridWidth || Math.max(0, document.documentElement.offsetWidth - navBarWidth));
        }, [navBarWidth]),
    );

    const allFolders = useFoldersStore((state) => state.folders);
    const allItems = useFoldersStore((state) => state.items);
    const createFolder = useFoldersStore((state) => state.createFolder);
    const updateFolder = useFoldersStore((state) => state.updateFolder);
    const moveFolder = useFoldersStore((state) => state.moveFolder);
    const moveFolderToCategory = useFoldersStore((state) => state.moveFolderToCategory);
    const categoriesResponse = requestManager.useGetCategories<GetCategoriesBaseQuery, GetCategoriesBaseQueryVariables>(
        GET_CATEGORIES_BASE,
    );
    const allCategories = categoriesResponse.data?.categories.nodes ?? STABLE_EMPTY_ARRAY;
    const deleteFolder = useFoldersStore((state) => state.deleteFolder);
    const reorderFolderItems = useFoldersStore((state) => state.reorderFolderItems);
    const pruneDormantItems = useFoldersStore((state) => state.pruneDormantItems);
    const exportSidecar = useFoldersStore((state) => state.exportSidecar);

    const [createParentFolder, setCreateParentFolder] = useState<FolderRecord | null | undefined>(undefined);
    const [editingFolder, setEditingFolder] = useState<FolderRecord | null>(null);
    const [movingFolder, setMovingFolder] = useState<FolderRecord | null>(null);
    const [deletingFolder, setDeletingFolder] = useState<FolderRecord | null>(null);
    const [isImportDrawerOpen, setIsImportDrawerOpen] = useState(false);
    const [isPruneDialogOpen, setIsPruneDialogOpen] = useState(false);
    const [isReorderDialogOpen, setIsReorderDialogOpen] = useState(false);
    const [rawThumbnailStyle, setRawThumbnailStyle] = useLocalStorage<FolderThumbnailStyle>(
        FOLDER_THUMBNAIL_STYLE_STORAGE_KEY,
        DEFAULT_FOLDER_THUMBNAIL_STYLE,
    );
    const thumbnailStyle = useMemo(() => normalizeFolderThumbnailStyle(rawThumbnailStyle), [rawThumbnailStyle]);

    const categoryFolders = useMemo(
        () => allFolders.filter((folder) => folder.categoryId === categoryId),
        [allFolders, categoryId],
    );
    const dormantItems = useMemo(() => {
        const liveMap = new Map<number, ReadonlySet<number>>([
            [categoryId, new Set(liveCategoryMangas.map((manga) => manga.id))],
        ]);
        return findDormantFolderItems(allItems, liveMap);
    }, [allItems, categoryId, liveCategoryMangas]);

    const directActiveFolderSeries = useMemo(() => {
        if (!activeFolder) {
            return [];
        }
        const folderItems = allItems.filter(
            (item) => item.categoryId === categoryId && item.folderId === activeFolder.id,
        );
        const mangaIdSet = new Set(folderItems.map((item) => item.mangaId));
        const liveInFolder = liveCategoryMangas.filter((manga) => mangaIdSet.has(manga.id));
        return sortFolderMangasByItemPosition(liveInFolder, folderItems);
    }, [activeFolder, allItems, categoryId, liveCategoryMangas]);

    const handleToggleManualSort = useCallback(async () => {
        if (!activeFolder) {
            return;
        }
        try {
            await updateFolder(activeFolder.id, { manualSort: !activeFolder.manualSort });
        } catch (err) {
            FolderNotifications.error(t`Failed to update folder`, getErrorMessage(err));
        }
    }, [activeFolder, updateFolder, t]);

    const isCreateOpen = createParentFolder !== undefined;
    const isDialogOpen = isCreateOpen || editingFolder !== null;

    const effectiveGridLayout = gridLayout ?? GridLayout.Compact;
    const isListLayout = effectiveGridLayout === GridLayout.List;
    const itemsPerRow = Math.max(1, Math.ceil((dimensions || mangaGridItemWidth) / mangaGridItemWidth));

    const handleOpenFolder = useCallback(
        (folder: FolderRecord) => {
            onNavigateFolder(folder.id);
        },
        [onNavigateFolder],
    );

    const handleExportCategoryOrAll = useCallback(async () => {
        try {
            const sidecar = await exportSidecar();
            downloadFolderSidecar(sidecar, 'suwayomi-folders');
            FolderNotifications.success(t`Folders exported`);
        } catch (err) {
            FolderNotifications.error(t`Failed to export folders`, getErrorMessage(err));
        }
    }, [exportSidecar, t]);

    const handleExportSingleFolder = useCallback(
        async (folder: FolderRecord) => {
            try {
                const sidecar = await exportSidecar({ folderIds: [folder.id] });
                downloadFolderSidecar(sidecar, folder.name);
                FolderNotifications.success(t`Folder exported`);
            } catch (err) {
                FolderNotifications.error(t`Failed to export folder`, getErrorMessage(err));
            }
        },
        [exportSidecar, t],
    );

    const handleCreateSubfolder = useCallback((parent: FolderRecord) => {
        setCreateParentFolder(parent);
    }, []);

    const handleExportFolderClick = useCallback(
        (target: FolderRecord) => {
            void handleExportSingleFolder(target);
        },
        [handleExportSingleFolder],
    );

    const renderFolderCard = (folder: FolderRecord) => (
        <FolderCard
            key={folder.id}
            folder={folder}
            stats={statsByFolderId[folder.id]}
            gridLayout={effectiveGridLayout}
            thumbnailStyle={thumbnailStyle}
            showUnreadBadge={showUnreadBadge}
            onOpen={handleOpenFolder}
            onCreateSubfolder={handleCreateSubfolder}
            onEdit={setEditingFolder}
            onMove={setMovingFolder}
            onExport={handleExportFolderClick}
            onDelete={setDeletingFolder}
        />
    );

    const handleDeleteConfirm = useCallback(
        async (mode: FolderDeleteMode) => {
            if (!deletingFolder) {
                return;
            }
            const target = deletingFolder;
            try {
                await deleteFolder(target.id, mode);
                if (activeFolder?.id === target.id) {
                    onNavigateFolder(target.parentId);
                }
                FolderNotifications.info(t`Folder deleted`);
            } catch (err) {
                FolderNotifications.error(t`Failed to delete folder`, getErrorMessage(err));
            }
        },
        [activeFolder?.id, deleteFolder, deletingFolder, onNavigateFolder, t],
    );

    const handleMoveFolderConfirm = useCallback(
        async (targetCategoryId: number, targetParentId: string | null) => {
            if (!movingFolder) {
                return;
            }

            try {
                if (targetCategoryId === movingFolder.categoryId) {
                    await moveFolder(movingFolder.id, targetParentId);
                } else {
                    await moveFolderToCategory(
                        movingFolder.id,
                        targetCategoryId,
                        targetParentId,
                        new Set(liveCategoryMangas.map((manga) => manga.id)),
                    );
                    if (activeFolder && activeFolder.id === movingFolder.id) {
                        onNavigateFolder(movingFolder.parentId);
                    }
                }
                FolderNotifications.success(t`Folder moved`);
            } catch (err) {
                FolderNotifications.error(t`Failed to move folder`, getErrorMessage(err));
                throw err;
            }
        },
        [activeFolder, liveCategoryMangas, moveFolder, moveFolderToCategory, movingFolder, onNavigateFolder, t],
    );

    const deletingStats = deletingFolder ? statsByFolderId[deletingFolder.id] : undefined;

    const showEmptyFolderMessage =
        Boolean(activeFolder) && !flatView && visibleSubfolders.length === 0 && !hasVisibleMangas && !isSearching;

    const sortedCoverCandidates = useMemo(
        () => [...liveCategoryMangas].sort((a, b) => a.title.localeCompare(b.title)),
        [liveCategoryMangas],
    );

    const createLocationPath = useMemo(() => {
        if (!createParentFolder) {
            return null;
        }
        const parentTrail = getFolderAncestors(categoryFolders, createParentFolder.id).map((node) => node.name);
        return [categoryName, ...parentTrail].join(' › ');
    }, [categoryFolders, categoryName, createParentFolder]);

    return (
        <>
            <LibraryFolderBar
                categoryName={categoryName}
                ancestors={ancestors}
                activeFolderId={activeFolder?.id ?? null}
                categoryHasFolders={categoryHasFolders}
                hasAnyFolders={hasAnyFolders}
                includeSubfolders={includeSubfolders}
                flatView={flatView}
                isManualSort={activeFolder?.manualSort === true}
                canReorderSeries={directActiveFolderSeries.length >= 2}
                thumbnailStyle={thumbnailStyle}
                dormantCount={dormantCount}
                onNavigateFolder={onNavigateFolder}
                onToggleIncludeSubfolders={onToggleIncludeSubfolders}
                onToggleFlatView={onToggleFlatView}
                onToggleManualSort={() => void handleToggleManualSort()}
                onOpenReorderSeries={() => setIsReorderDialogOpen(true)}
                onChangeThumbnailStyle={setRawThumbnailStyle}
                onCreateFolder={() => setCreateParentFolder(flatView ? null : activeFolder)}
                onImportJson={() => setIsImportDrawerOpen(true)}
                onExportJson={() => void handleExportCategoryOrAll()}
                onOpenPruneDormant={() => setIsPruneDialogOpen(true)}
            />

            {visibleSubfolders.length > 0 && (
                <Box
                    ref={gridWrapperRef}
                    sx={{
                        position: 'relative',
                        zIndex: 0,
                        isolation: 'isolate',
                        p: 1,
                        pb: hasVisibleMangas ? 0.5 : 2,
                    }}
                >
                    {isListLayout ? (
                        <Stack sx={{ gap: 1 }}>{visibleSubfolders.map(renderFolderCard)}</Stack>
                    ) : (
                        <Box
                            sx={{
                                display: 'grid',
                                gridTemplateColumns: `repeat(${itemsPerRow}, minmax(0, 1fr))`,
                                gap: 1,
                            }}
                        >
                            {visibleSubfolders.map(renderFolderCard)}
                        </Box>
                    )}

                    {hasVisibleMangas && <Divider sx={{ mt: 1.5 }} />}
                </Box>
            )}

            {showEmptyFolderMessage && (
                <Stack sx={{ py: 8, px: 2, alignItems: 'center', gap: 1.5, textAlign: 'center' }}>
                    <Typography variant="h6" color="text.secondary">
                        {t`This folder is empty`}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                        {t`Create a subfolder or use "Move to Folder…" on any series in this category.`}
                    </Typography>
                    <Button
                        variant="outlined"
                        size="small"
                        startIcon={<CreateNewFolderIcon />}
                        onClick={() => setCreateParentFolder(activeFolder)}
                    >
                        {t`New subfolder`}
                    </Button>
                </Stack>
            )}

            <CreateOrEditFolderDialog
                open={isDialogOpen}
                folder={editingFolder}
                categoryName={categoryName}
                locationPath={createLocationPath}
                coverCandidates={sortedCoverCandidates}
                onClose={() => {
                    setCreateParentFolder(undefined);
                    setEditingFolder(null);
                }}
                onSubmit={async (values) => {
                    try {
                        if (editingFolder) {
                            await updateFolder(editingFolder.id, {
                                ...values,
                                categoryNameSnapshot: categoryName,
                            });
                            FolderNotifications.success(t`Folder updated`);
                            return;
                        }

                        await createFolder({
                            categoryId,
                            categoryNameSnapshot: categoryName,
                            parentId: createParentFolder?.id ?? null,
                            ...values,
                        });
                        FolderNotifications.success(t`Folder created`);
                    } catch (err) {
                        FolderNotifications.error(
                            editingFolder ? t`Failed to update folder` : t`Failed to create folder`,
                            getErrorMessage(err),
                        );
                        throw err;
                    }
                }}
            />

            <MoveFolderDialog
                open={movingFolder !== null}
                folder={movingFolder}
                categories={allCategories}
                allFolders={allFolders}
                onClose={() => setMovingFolder(null)}
                onConfirm={handleMoveFolderConfirm}
            />

            <DeleteFolderDialog
                open={deletingFolder !== null}
                folder={deletingFolder}
                subfolderCount={deletingStats?.directSubfolderCount ?? 0}
                seriesCount={deletingStats?.recursiveSeriesCount ?? 0}
                onClose={() => setDeletingFolder(null)}
                onConfirm={handleDeleteConfirm}
            />

            <FolderImportReviewDrawer
                open={isImportDrawerOpen}
                activeCategoryId={categoryId}
                activeCategoryName={categoryName}
                onClose={() => setIsImportDrawerOpen(false)}
            />

            <PruneDormantDialog
                open={isPruneDialogOpen}
                categoryName={categoryName}
                categoryFolders={categoryFolders}
                dormantItems={dormantItems}
                onClose={() => setIsPruneDialogOpen(false)}
                onPrune={async (itemIds) => {
                    try {
                        const removed = await pruneDormantItems(itemIds);
                        FolderNotifications.info(t`Pruned ${removed} dormant folder entries`);
                    } catch (err) {
                        FolderNotifications.error(t`Failed to prune dormant entries`, getErrorMessage(err));
                        throw err;
                    }
                }}
            />

            <ReorderFolderSeriesDialog
                open={isReorderDialogOpen}
                folder={activeFolder}
                series={directActiveFolderSeries}
                onClose={() => setIsReorderDialogOpen(false)}
                onSave={async (orderedMangaIds) => {
                    if (!activeFolder) {
                        return;
                    }
                    try {
                        await reorderFolderItems(activeFolder.id, orderedMangaIds);
                        FolderNotifications.success(t`Series order saved`);
                    } catch (err) {
                        FolderNotifications.error(t`Failed to save series order`, getErrorMessage(err));
                        throw err;
                    }
                }}
            />
        </>
    );
};
