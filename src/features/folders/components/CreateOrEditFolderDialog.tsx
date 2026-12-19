/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import CheckIcon from '@mui/icons-material/Check';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import type { FolderLiveMangaInfo, FolderRecord } from '@/features/folders/Folders.types.ts';

const FOLDER_COLOR_SWATCHES = ['#1976d2', '#2e7d32', '#ed6c02', '#d32f2f', '#7b1fa2', '#00838f', '#546e7a'] as const;

export interface CreateOrEditFolderFormValues {
    name: string;
    description: string | null;
    color: string | null;
    coverMangaId: number | null;
}

interface CreateOrEditFolderDialogProps {
    open: boolean;
    folder?: FolderRecord | null;
    categoryName?: string | null;
    locationPath?: string | null;
    coverCandidates?: readonly FolderLiveMangaInfo[];
    onClose: () => void;
    onSubmit: (values: CreateOrEditFolderFormValues) => Promise<void>;
}

export const CreateOrEditFolderDialog = ({
    open,
    folder,
    categoryName,
    locationPath,
    coverCandidates = [],
    onClose,
    onSubmit,
}: CreateOrEditFolderDialogProps) => {
    const { t } = useLingui();

    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [color, setColor] = useState<string | null>(null);
    const [coverMangaId, setCoverMangaId] = useState<number | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!open) {
            return;
        }

        setName(folder?.name ?? '');
        setDescription(folder?.description ?? '');
        setColor(folder?.color ?? null);
        setCoverMangaId(folder?.coverMangaId ?? null);
        setIsSaving(false);
    }, [open, folder]);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        if (!trimmedName || isSaving) {
            return;
        }

        setIsSaving(true);
        try {
            await onSubmit({
                name: trimmedName,
                description: description.trim() || null,
                color,
                coverMangaId,
            });
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    const isEditing = Boolean(folder);

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
            <form onSubmit={(e) => void handleSubmit(e)}>
                <DialogTitle>{isEditing ? t`Edit folder` : t`New folder`}</DialogTitle>
                <DialogContent>
                    <Stack sx={{ gap: 2, pt: 1 }}>
                        {!isEditing && locationPath && (
                            <Typography variant="caption" color="text.secondary">
                                {t`Location: ${locationPath}`}
                            </Typography>
                        )}
                        {!isEditing && !locationPath && categoryName && (
                            <Typography variant="caption" color="text.secondary">
                                {t`Category: ${categoryName}`}
                            </Typography>
                        )}
                        {isEditing && categoryName && (
                            <Typography variant="caption" color="text.secondary">
                                {t`Category: ${categoryName}`}
                            </Typography>
                        )}

                        <TextField
                            autoFocus
                            required
                            size="small"
                            fullWidth
                            label={t`Folder name`}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder={t`e.g. Batman, Krakoa Era, One-Shots`}
                        />

                        <TextField
                            size="small"
                            fullWidth
                            multiline
                            minRows={2}
                            label={t`Description (optional)`}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                        />

                        <Stack sx={{ gap: 0.75 }}>
                            <Typography variant="caption" color="text.secondary">
                                {t`Accent color (optional)`}
                            </Typography>
                            <Stack sx={{ flexDirection: 'row', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                                <Button
                                    size="small"
                                    variant={color === null ? 'contained' : 'outlined'}
                                    onClick={() => setColor(null)}
                                >
                                    {t`None`}
                                </Button>
                                {FOLDER_COLOR_SWATCHES.map((swatch) => (
                                    <Box
                                        key={swatch}
                                        component="button"
                                        type="button"
                                        aria-label={t`Color ${swatch}`}
                                        onClick={() => setColor(swatch)}
                                        sx={{
                                            width: 28,
                                            height: 28,
                                            borderRadius: '50%',
                                            border: 2,
                                            borderColor: color === swatch ? 'text.primary' : 'transparent',
                                            backgroundColor: swatch,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#fff',
                                            p: 0,
                                        }}
                                    >
                                        {color === swatch && <CheckIcon sx={{ fontSize: 16 }} />}
                                    </Box>
                                ))}
                            </Stack>
                        </Stack>

                        {isEditing && coverCandidates.length > 0 && (
                            <FormControl size="small" fullWidth>
                                <InputLabel id="folder-cover-select-label">{t`Folder cover`}</InputLabel>
                                <Select
                                    labelId="folder-cover-select-label"
                                    label={t`Folder cover`}
                                    value={coverMangaId === null ? '' : String(coverMangaId)}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setCoverMangaId(val === '' ? null : Number(val));
                                    }}
                                >
                                    <MenuItem value="">{t`Auto (folder preview)`}</MenuItem>
                                    {coverCandidates.map((manga) => (
                                        <MenuItem key={manga.id} value={String(manga.id)}>
                                            {manga.title}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        )}
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={onClose} disabled={isSaving}>
                        {t`Cancel`}
                    </Button>
                    <Button type="submit" variant="contained" disabled={!name.trim() || isSaving}>
                        {isEditing ? t`Save` : t`Create`}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
};
