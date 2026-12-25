/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { memo } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import Button from '@mui/material/Button';
import CardActionArea from '@mui/material/CardActionArea';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useLingui } from '@lingui/react/macro';
import type { BulkAddMatch } from '@/features/bulkAdd/BulkAdd.types.ts';
import { BulkAddManager } from '@/features/bulkAdd/BulkAddManager.ts';
import { MigrationEntryCard } from '@/features/migration/components/migration-entry/MigrationEntryCard.tsx';
import { MigrationEntryCardContent } from '@/features/migration/components/migration-entry/MigrationEntryCardContent.tsx';
import { MigrationEntryMetadataText } from '@/features/migration/components/migration-entry/MigrationEntryMetadataText.tsx';
import { MigrationEntryThumbnail } from '@/features/migration/components/migration-entry/MigrationEntryThumbnail.tsx';
import { TypographyMaxLines } from '@/base/components/texts/TypographyMaxLines.tsx';
import { AppRoutes } from '@/base/AppRoute.constants.ts';
import { MUIUtil } from '@/lib/mui/MUI.util.ts';

export const BulkAddMatchedEntry = memo(
    ({ entryId, match, isSelected = false }: { entryId: string; match: BulkAddMatch; isSelected?: boolean }) => {
        const { t } = useLingui();

        const reasonLabel = (() => {
            switch (match.matchReason) {
                case 'exact':
                    return t`Exact`;
                case 'base_title':
                    return t`Same title`;
                case 'manual':
                    return t`Manual`;
                default:
                    return null;
            }
        })();

        const handleSelectSingle = (e: React.MouseEvent) => {
            e.stopPropagation();
            BulkAddManager.selectMatch(entryId, match.id, match.sourceId);
        };

        const handleToggle = () => {
            BulkAddManager.toggleMatchSelection(entryId, match.id, match.sourceId);
        };

        return (
            <MigrationEntryCard sx={{ mb: 1 }}>
                <CardActionArea component="div" onClick={handleToggle}>
                    <MigrationEntryCardContent>
                        <Checkbox
                            size="small"
                            checked={isSelected}
                            slotProps={{
                                input: { 'aria-label': t`Select ${match.title}` },
                            }}
                            onClick={(e) => {
                                e.stopPropagation();
                                handleToggle();
                            }}
                        />
                        <MigrationEntryThumbnail entry={{ ...match, missingChapters: undefined }} height={80} />
                        <Stack sx={{ minWidth: 0, flex: 1 }}>
                            <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                                <Typography variant="overline" color="textSecondary">
                                    {match.sourceTitle ?? match.sourceId}
                                </Typography>
                                {reasonLabel && (
                                    <Chip
                                        size="small"
                                        label={reasonLabel}
                                        color={match.matchReason === 'exact' ? 'success' : 'default'}
                                        variant="outlined"
                                        sx={{ height: 20 }}
                                    />
                                )}
                                {match.inLibrary && (
                                    <Chip
                                        size="small"
                                        label={t`In library`}
                                        color="primary"
                                        variant="outlined"
                                        sx={{ height: 20 }}
                                    />
                                )}
                            </Stack>
                            <Link
                                component={RouterLink}
                                to={AppRoutes.manga.path(match.id)}
                                sx={{ textDecoration: 'none', color: 'inherit', width: 'fit-content' }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <TypographyMaxLines variant="h6" component="h3" title={match.title}>
                                    {match.title}
                                </TypographyMaxLines>
                            </Link>
                            {(match.author || match.artist || (match.latestChapterNumber ?? 0) > 0) && (
                                <MigrationEntryMetadataText
                                    artist={match.artist}
                                    author={match.author}
                                    latestChapterNumber={match.latestChapterNumber}
                                    missingChapters={undefined}
                                />
                            )}
                        </Stack>
                        <Button
                            variant={isSelected ? 'contained' : 'outlined'}
                            {...MUIUtil.preventRippleProp({
                                onClick: handleSelectSingle,
                            })}
                        >
                            {isSelected ? t`Selected` : t`Select`}
                        </Button>
                    </MigrationEntryCardContent>
                </CardActionArea>
            </MigrationEntryCard>
        );
    },
);
