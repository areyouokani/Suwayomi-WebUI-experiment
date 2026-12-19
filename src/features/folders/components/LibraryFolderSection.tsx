/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { DragEndEvent } from '@dnd-kit/core';
import { closestCenter, DndContext } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useCallback, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { GridLayout } from '@/base/Base.types.ts';
import { DndKitUtil } from '@/lib/dnd-kit/DndKitUtil.ts';
import { DndOverlayItem } from '@/lib/dnd-kit/DndOverlayItem.tsx';
import { getErrorMessage } from '@/lib/HelperFunctions.ts';
import type {
    FolderDeleteMode,
    FolderLiveMangaInfo,
    FolderRecord,
    FolderStats,
} from '@/features/folders/Folders.types.ts';
import { CreateOrEditFolderDialog } from '@/features/folders/components/CreateOrEditFolderDialog.tsx';
import { DeleteFolderDialog } from '@/features/folders/components/DeleteFolderDialog.tsx';
import { FolderCard } from '@/features/folders/components/FolderCard.tsx';
import { FolderImportReviewDrawer } from '@/features/folders/components/FolderImportReviewDrawer.tsx';
import {
    FOLDER_BREADCRUMB_DROPPABLE_PREFIX,
    LibraryFolderBar,
} from '@/features/folders/components/LibraryFolderBar.tsx';
import { MoveFolderDialog } from '@/features/folders/components/MoveFolderDialog.tsx';
import { PruneDormantDialog } from '@/features/folders/components/PruneDormantDialog.tsx';
import { FOLDER_NEST_DROPPABLE_PREFIX, SortableFolderCard } from '@/features/folders/components/SortableFolderCard.tsx';
import { downloadFolderSidecar } from '@/features/folders/services/folderService.ts';
import { useFoldersStore } from '@/features/folders/stores/useFoldersStore.ts';
import { FolderNotifications } from '@/features/folders/utils/folderNotifications.ts';
import { findDormantFolderItems } from '@/features/folders/utils/folderTree.ts';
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
    const {
        settings: { gridLayout, mangaGridItemWidth, showUnreadBadge },
    } = useMetadataServerSettings();

    const allFolders = useFoldersStore((state) => state.folders);
    const allItems = useFoldersStore((state) => state.items);
    const createFolder = useFoldersStore((state) => state.createFolder);
    const updateFolder = useFoldersStore((state) => state.updateFolder);
    const moveFolder = useFoldersStore((state) => state.moveFolder);
    const deleteFolder = useFoldersStore((state) => state.deleteFolder);
    const pruneDormantItems = useFoldersStore((state) => state.pruneDormantItems);
    const exportSidecar = useFoldersStore((state) => state.exportSidecar);

    const [createParentFolder, setCreateParentFolder] = useState<FolderRecord | null | undefined>(undefined);
    const [editingFolder, setEditingFolder] = useState<FolderRecord | null>(null);
    const [movingFolder, setMovingFolder] = useState<FolderRecord | null>(null);
    const [deletingFolder, setDeletingFolder] = useState<FolderRecord | null>(null);
    const [isImportDrawerOpen, setIsImportDrawerOpen] = useState(false);
    const [isPruneDialogOpen, setIsPruneDialogOpen] = useState(false);
    const [activeDragFolder, setActiveDragFolder] = useState<FolderRecord | null>(null);

    const dndSensors = DndKitUtil.useSensorsForDevice();
    const isDragDisabled = isSearching || flatView;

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
    const visibleSubfolderIds = useMemo(() => visibleSubfolders.map((folder) => folder.id), [visibleSubfolders]);

    const isCreateOpen = createParentFolder !== undefined;
    const isDialogOpen = isCreateOpen || editingFolder !== null;

    const effectiveGridLayout = gridLayout ?? GridLayout.Compact;
    const minCardWidth = Math.max(120, Math.round(mangaGridItemWidth * 0.75));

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

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            const { active, over } = event;
            setActiveDragFolder(null);

            if (!over || isDragDisabled) {
                return;
            }

            const activeId = String(active.id);
            const overId = String(over.id);

            if (overId.startsWith(FOLDER_NEST_DROPPABLE_PREFIX)) {
                const targetParentId = overId.slice(FOLDER_NEST_DROPPABLE_PREFIX.length);
                if (targetParentId === activeId) {
                    return;
                }
                moveFolder(activeId, targetParentId)
                    .then(() => FolderNotifications.success(t`Folder moved`))
                    .catch((err) => FolderNotifications.error(t`Failed to move folder`, getErrorMessage(err)));
                return;
            }

            if (overId.startsWith(FOLDER_BREADCRUMB_DROPPABLE_PREFIX)) {
                const rawTarget = overId.slice(FOLDER_BREADCRUMB_DROPPABLE_PREFIX.length);
                const targetParentId = rawTarget === 'root' ? null : rawTarget;
                if (targetParentId === (activeFolder?.id ?? null)) {
                    return;
                }
                moveFolder(activeId, targetParentId)
                    .then(() => FolderNotifications.success(t`Folder moved`))
                    .catch((err) => FolderNotifications.error(t`Failed to move folder`, getErrorMessage(err)));
                return;
            }

            if (overId === activeId) {
                return;
            }

            const targetIndex = visibleSubfolders.findIndex((folder) => folder.id === overId);
            if (targetIndex === -1) {
                return;
            }

            moveFolder(activeId, activeFolder?.id ?? null, targetIndex).catch((err) => {
                FolderNotifications.error(t`Failed to reorder folders`, getErrorMessage(err));
            });
        },
        [activeFolder?.id, isDragDisabled, moveFolder, t, visibleSubfolders],
    );

    const handleMoveFolderConfirm = useCallback(
        async (targetParentId: string | null) => {
            if (!movingFolder) {
                return;
            }

            try {
                await moveFolder(movingFolder.id, targetParentId);
                FolderNotifications.success(t`Folder moved`);
            } catch (err) {
                FolderNotifications.error(t`Failed to move folder`, getErrorMessage(err));
                throw err;
            }
        },
        [moveFolder, movingFolder, t],
    );

    const deletingStats = deletingFolder ? statsByFolderId[deletingFolder.id] : undefined;

    const showEmptyFolderMessage =
        Boolean(activeFolder) && !flatView && visibleSubfolders.length === 0 && !hasVisibleMangas && !isSearching;

    const sortedCoverCandidates = useMemo(
        () => [...liveCategoryMangas].sort((a, b) => a.title.localeCompare(b.title)),
        [liveCategoryMangas],
    );

    return (
        <>
            <DndContext
                sensors={dndSensors}
                collisionDetection={closestCenter}
                onDragStart={(event) => {
                    const found = visibleSubfolders.find((folder) => folder.id === event.active.id) ?? null;
                    setActiveDragFolder(found);
                }}
                onDragEnd={handleDragEnd}
                onDragCancel={() => setActiveDragFolder(null)}
                onDragAbort={() => setActiveDragFolder(null)}
            >
                <LibraryFolderBar
                    categoryName={categoryName}
                    ancestors={ancestors}
                    activeFolderId={activeFolder?.id ?? null}
                    categoryHasFolders={categoryHasFolders}
                    hasAnyFolders={hasAnyFolders}
                    includeSubfolders={includeSubfolders}
                    flatView={flatView}
                    dormantCount={dormantCount}
                    isDraggingFolder={activeDragFolder !== null}
                    onNavigateFolder={onNavigateFolder}
                    onToggleIncludeSubfolders={onToggleIncludeSubfolders}
                    onToggleFlatView={onToggleFlatView}
                    onCreateFolder={() => setCreateParentFolder(flatView ? null : activeFolder)}
                    onImportJson={() => setIsImportDrawerOpen(true)}
                    onExportJson={() => void handleExportCategoryOrAll()}
                    onOpenPruneDormant={() => setIsPruneDialogOpen(true)}
                />

                {visibleSubfolders.length > 0 && (
                    <Box sx={{ px: 1.25, pt: 1.25, pb: hasVisibleMangas ? 0.5 : 2 }}>
                        <SortableContext
                            items={visibleSubfolderIds}
                            strategy={
                                effectiveGridLayout === GridLayout.List
                                    ? verticalListSortingStrategy
                                    : rectSortingStrategy
                            }
                        >
                            {effectiveGridLayout === GridLayout.List ? (
                                <Stack sx={{ gap: 1 }}>
                                    {visibleSubfolders.map((folder) => (
                                        <SortableFolderCard
                                            key={folder.id}
                                            folder={folder}
                                            stats={statsByFolderId[folder.id]}
                                            gridLayout={effectiveGridLayout}
                                            showUnreadBadge={showUnreadBadge}
                                            isDragDisabled={isDragDisabled}
                                            activeDragFolderId={activeDragFolder?.id ?? null}
                                            onOpen={handleOpenFolder}
                                            onCreateSubfolder={(parent) => setCreateParentFolder(parent)}
                                            onEdit={setEditingFolder}
                                            onMove={setMovingFolder}
                                            onExport={(target) => void handleExportSingleFolder(target)}
                                            onDelete={setDeletingFolder}
                                        />
                                    ))}
                                </Stack>
                            ) : (
                                <Box
                                    sx={{
                                        display: 'grid',
                                        gridTemplateColumns: `repeat(auto-fill, minmax(min(${minCardWidth}px, 45%), 1fr))`,
                                        gap: 1,
                                    }}
                                >
                                    {visibleSubfolders.map((folder) => (
                                        <SortableFolderCard
                                            key={folder.id}
                                            folder={folder}
                                            stats={statsByFolderId[folder.id]}
                                            gridLayout={effectiveGridLayout}
                                            showUnreadBadge={showUnreadBadge}
                                            isDragDisabled={isDragDisabled}
                                            activeDragFolderId={activeDragFolder?.id ?? null}
                                            onOpen={handleOpenFolder}
                                            onCreateSubfolder={(parent) => setCreateParentFolder(parent)}
                                            onEdit={setEditingFolder}
                                            onMove={setMovingFolder}
                                            onExport={(target) => void handleExportSingleFolder(target)}
                                            onDelete={setDeletingFolder}
                                        />
                                    ))}
                                </Box>
                            )}
                        </SortableContext>

                        {hasVisibleMangas && <Divider sx={{ mt: 1.5 }} />}
                    </Box>
                )}

                <DndOverlayItem isActive={activeDragFolder !== null}>
                    {activeDragFolder && (
                        <Box sx={{ width: effectiveGridLayout === GridLayout.List ? 320 : minCardWidth }}>
                            <FolderCard
                                folder={activeDragFolder}
                                stats={statsByFolderId[activeDragFolder.id]}
                                gridLayout={effectiveGridLayout}
                                showUnreadBadge={showUnreadBadge}
                                isDragging
                                onOpen={handleOpenFolder}
                                onCreateSubfolder={() => undefined}
                                onEdit={() => undefined}
                                onExport={() => undefined}
                                onDelete={() => undefined}
                            />
                        </Box>
                    )}
                </DndOverlayItem>
            </DndContext>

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
                parentFolderName={createParentFolder?.name ?? null}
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
                categoryName={categoryName}
                categoryFolders={categoryFolders}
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
        </>
    );
};
