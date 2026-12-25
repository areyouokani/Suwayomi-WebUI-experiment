/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import FolderIcon from '@mui/icons-material/Folder';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import Select from '@mui/material/Select';
import Typography from '@mui/material/Typography';
import Divider from '@mui/material/Divider';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { FolderPickerSortControls, FolderPinButton } from '@/features/folders/components/FolderPickerControls.tsx';
import { useFolderPickerPrefs } from '@/features/folders/hooks/useFolderPickerPrefs.ts';
import type { FolderLiveCategoryInfo, FolderRecord } from '@/features/folders/Folders.types.ts';
import type { FolderPickerEntry } from '@/features/folders/utils/folderTree.ts';
import { buildFolderPickerList, getDescendantFolderIds } from '@/features/folders/utils/folderTree.ts';

interface MoveFolderDialogProps {
    open: boolean;
    folder: FolderRecord | null;
    categories: readonly FolderLiveCategoryInfo[];
    allFolders: readonly FolderRecord[];
    onClose: () => void;
    onConfirm: (targetCategoryId: number, targetParentId: string | null) => Promise<void>;
}

export const MoveFolderDialog = ({
    open,
    folder,
    categories,
    allFolders,
    onClose,
    onConfirm,
}: MoveFolderDialogProps) => {
    const { t } = useLingui();

    const [targetCategoryId, setTargetCategoryId] = useState<number | null>(null);
    const [targetParentId, setTargetParentId] = useState<string | null>(null);
    const [isMoving, setIsMoving] = useState(false);

    useEffect(() => {
        if (open && folder) {
            setTargetCategoryId(folder.categoryId);
            setTargetParentId(folder.parentId);
            setIsMoving(false);
        }
    }, [open, folder]);

    const effectiveTargetCategoryId = targetCategoryId ?? folder?.categoryId ?? 0;
    const isCrossCategory = folder !== null && effectiveTargetCategoryId !== folder.categoryId;
    const targetCategoryName =
        categories.find((category) => category.id === effectiveTargetCategoryId)?.name ??
        folder?.categoryNameSnapshot ??
        '';

    const blockedIds = useMemo(() => {
        if (!folder || isCrossCategory) {
            return new Set<string>();
        }
        const descendants = getDescendantFolderIds(allFolders, folder.id);
        descendants.add(folder.id);
        return descendants;
    }, [allFolders, folder, isCrossCategory]);

    const { prefs: sortPrefs, setMode, toggleReversed, togglePinned } = useFolderPickerPrefs();

    const { pinned: pinnedEntries, tree: treeEntries } = useMemo(() => {
        if (!folder) {
            return { pinned: [], tree: [] };
        }
        return buildFolderPickerList(allFolders, effectiveTargetCategoryId, sortPrefs);
    }, [allFolders, folder, effectiveTargetCategoryId, sortPrefs]);

    const subtreeFolderCount = useMemo(
        () => (folder ? getDescendantFolderIds(allFolders, folder.id).size + 1 : 0),
        [allFolders, folder],
    );

    if (!folder) {
        return null;
    }

    const handleConfirm = async () => {
        if (isMoving) {
            return;
        }
        if (!isCrossCategory && targetParentId === folder.parentId) {
            onClose();
            return;
        }

        setIsMoving(true);
        try {
            await onConfirm(effectiveTargetCategoryId, targetParentId);
            onClose();
        } finally {
            setIsMoving(false);
        }
    };

    const renderCandidateRow = (
        { folder: candidate, depth, pathLabel }: FolderPickerEntry,
        section: 'pinned' | 'tree',
    ) => {
        const isBlocked = blockedIds.has(candidate.id);
        const isSelected = targetParentId === candidate.id;

        return (
            <ListItemButton
                key={`${section}:${candidate.id}`}
                disabled={isBlocked}
                selected={isSelected}
                sx={{ pl: 2 + depth * 2 }}
                onClick={() => setTargetParentId(candidate.id)}
            >
                <Radio size="small" checked={isSelected} tabIndex={-1} disableRipple />
                <ListItemIcon sx={{ minWidth: 32 }}>
                    <FolderIcon
                        fontSize="small"
                        sx={{ color: isBlocked ? 'text.disabled' : (candidate.color ?? 'primary.main') }}
                    />
                </ListItemIcon>
                <ListItemText primary={candidate.name} secondary={pathLabel} />
                <FolderPinButton pinned={candidate.pinned === true} onToggle={() => togglePinned(candidate)} />
            </ListItemButton>
        );
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
            <DialogTitle>{t`Move folder "${folder.name}"`}</DialogTitle>
            <DialogContent>
                <FormControl fullWidth size="small" sx={{ mt: 1, mb: 1.5 }}>
                    <InputLabel id="move-folder-category-label">{t`Category`}</InputLabel>
                    <Select
                        labelId="move-folder-category-label"
                        label={t`Category`}
                        value={effectiveTargetCategoryId}
                        disabled={isMoving}
                        onChange={(event) => {
                            setTargetCategoryId(Number(event.target.value));
                            setTargetParentId(null);
                        }}
                    >
                        {categories.map((category) => (
                            <MenuItem key={category.id} value={category.id}>
                                {category.name}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>

                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    {isCrossCategory
                        ? t`Choose where to place this folder inside "${targetCategoryName}". Its ${subtreeFolderCount} folder(s) and all filed series move with it.`
                        : t`Choose a new parent folder inside "${targetCategoryName}".`}
                </Typography>

                <Box sx={{ mb: 1 }}>
                    <FolderPickerSortControls
                        prefs={sortPrefs}
                        onModeChange={setMode}
                        onToggleReversed={toggleReversed}
                    />
                </Box>

                <List dense sx={{ maxHeight: 300, overflowY: 'auto', p: 0 }}>
                    <ListItemButton selected={targetParentId === null} onClick={() => setTargetParentId(null)}>
                        <Radio size="small" checked={targetParentId === null} tabIndex={-1} disableRipple />
                        <ListItemIcon sx={{ minWidth: 32 }}>
                            <HomeOutlinedIcon fontSize="small" />
                        </ListItemIcon>
                        <ListItemText primary={t`${targetCategoryName} (Top level)`} />
                    </ListItemButton>

                    {pinnedEntries.length > 0 && (
                        <>
                            <Typography variant="caption" color="text.secondary" sx={{ px: 2, pt: 1 }}>
                                {t`Pinned`}
                            </Typography>
                            {pinnedEntries.map((entry) => renderCandidateRow(entry, 'pinned'))}
                            <Divider sx={{ my: 0.5 }} />
                        </>
                    )}
                    {treeEntries.map((entry) => renderCandidateRow(entry, 'tree'))}
                </List>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isMoving}>
                    {t`Cancel`}
                </Button>
                <Button
                    variant="contained"
                    onClick={() => void handleConfirm()}
                    disabled={isMoving || (!isCrossCategory && targetParentId === folder.parentId)}
                >
                    {isMoving ? t`Moving…` : t`Move`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
