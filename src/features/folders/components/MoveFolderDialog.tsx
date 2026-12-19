/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import FolderIcon from '@mui/icons-material/Folder';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Radio from '@mui/material/Radio';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import type { FolderRecord } from '@/features/folders/Folders.types.ts';
import {
    buildCategoryFolderTree,
    flattenFolderTree,
    getDescendantFolderIds,
} from '@/features/folders/utils/folderTree.ts';

interface MoveFolderDialogProps {
    open: boolean;
    folder: FolderRecord | null;
    categoryName: string;
    categoryFolders: readonly FolderRecord[];
    onClose: () => void;
    onConfirm: (targetParentId: string | null) => Promise<void>;
}

export const MoveFolderDialog = ({
    open,
    folder,
    categoryName,
    categoryFolders,
    onClose,
    onConfirm,
}: MoveFolderDialogProps) => {
    const { t } = useLingui();

    const [targetParentId, setTargetParentId] = useState<string | null>(null);
    const [isMoving, setIsMoving] = useState(false);

    useEffect(() => {
        if (open && folder) {
            setTargetParentId(folder.parentId);
            setIsMoving(false);
        }
    }, [open, folder]);

    const blockedIds = useMemo(() => {
        if (!folder) {
            return new Set<string>();
        }
        const descendants = getDescendantFolderIds(categoryFolders, folder.id);
        descendants.add(folder.id);
        return descendants;
    }, [categoryFolders, folder]);

    const flatTree = useMemo(() => {
        if (!folder) {
            return [];
        }
        return flattenFolderTree(buildCategoryFolderTree(categoryFolders, folder.categoryId));
    }, [categoryFolders, folder]);

    if (!folder) {
        return null;
    }

    const handleConfirm = async () => {
        if (isMoving) {
            return;
        }
        if (targetParentId === folder.parentId) {
            onClose();
            return;
        }

        setIsMoving(true);
        try {
            await onConfirm(targetParentId);
            onClose();
        } finally {
            setIsMoving(false);
        }
    };

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
            <DialogTitle>{t`Move folder "${folder.name}"`}</DialogTitle>
            <DialogContent>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    {t`Choose a new parent folder inside "${categoryName}".`}
                </Typography>

                <List dense sx={{ maxHeight: 300, overflowY: 'auto', p: 0 }}>
                    <ListItemButton selected={targetParentId === null} onClick={() => setTargetParentId(null)}>
                        <Radio size="small" checked={targetParentId === null} tabIndex={-1} disableRipple />
                        <ListItemIcon sx={{ minWidth: 32 }}>
                            <HomeOutlinedIcon fontSize="small" />
                        </ListItemIcon>
                        <ListItemText primary={t`${categoryName} (Top level)`} />
                    </ListItemButton>

                    {flatTree.map(({ folder: candidate, depth }) => {
                        const isBlocked = blockedIds.has(candidate.id);
                        const isSelected = targetParentId === candidate.id;

                        return (
                            <ListItemButton
                                key={candidate.id}
                                disabled={isBlocked}
                                selected={isSelected}
                                sx={{ pl: 2 + depth * 2 }}
                                onClick={() => setTargetParentId(candidate.id)}
                            >
                                <Radio size="small" checked={isSelected} tabIndex={-1} disableRipple />
                                <ListItemIcon sx={{ minWidth: 32 }}>
                                    <FolderIcon
                                        fontSize="small"
                                        sx={{
                                            color: isBlocked ? 'text.disabled' : (candidate.color ?? 'primary.main'),
                                        }}
                                    />
                                </ListItemIcon>
                                <ListItemText primary={candidate.name} />
                            </ListItemButton>
                        );
                    })}
                </List>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isMoving}>
                    {t`Cancel`}
                </Button>
                <Button
                    variant="contained"
                    onClick={() => void handleConfirm()}
                    disabled={isMoving || targetParentId === folder.parentId}
                >
                    {isMoving ? t`Moving…` : t`Move`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
