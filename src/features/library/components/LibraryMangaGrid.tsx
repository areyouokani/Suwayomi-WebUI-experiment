/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { useLingui } from '@lingui/react/macro';
import { GridLayout } from '@/base/Base.types.ts';
import { STABLE_EMPTY_ARRAY } from '@/base/Base.constants.ts';
import type { IMangaGridProps } from '@/features/manga/components/MangaGrid.tsx';
import { MANGA_GRID_SNAPSHOT_KEY, MangaGrid } from '@/features/manga/components/MangaGrid.tsx';
import { useMetadataServerSettings } from '@/features/settings/services/ServerSettingsMetadata.ts';

interface LibraryMangaGridProps
    extends
        Required<Pick<IMangaGridProps, 'isSelectModeActive' | 'selectedMangaIds' | 'handleSelection' | 'mangas'>>,
        Pick<IMangaGridProps, 'retry' | 'message' | 'messageExtra'> {
    fuzzyMangas?: IMangaGridProps['mangas'];
    searchQuery?: string | null;
    showFilteredOutMessage: boolean;
    isLoading: boolean;
}

const loadMoreNoop = () => undefined;
const MANGA_GRID_FUZZY_SNAPSHOT_KEY = `${MANGA_GRID_SNAPSHOT_KEY}-fuzzy`;

export const LibraryMangaGrid: React.FC<LibraryMangaGridProps> = ({
    fuzzyMangas = STABLE_EMPTY_ARRAY,
    searchQuery,
    showFilteredOutMessage,
    message,
    messageExtra,
    mangas,
    isLoading,
    ...gridProps
}) => {
    const { t } = useLingui();

    const {
        settings: { gridLayout },
    } = useMetadataServerSettings();

    const [isSimilarExpanded, setIsSimilarExpanded] = useState(true);

    useEffect(() => {
        setIsSimilarExpanded(true);
    }, [searchQuery]);

    useLayoutEffect(() => {
        document.body.style.overflowY = gridLayout === GridLayout.List ? 'auto' : 'scroll';
        return () => {
            document.body.style.overflowY = 'auto';
        };
    }, []);

    const hasFuzzyMatches = fuzzyMangas.length > 0;
    const hasExactMatches = mangas.length > 0;

    if (!hasFuzzyMatches) {
        return (
            <MangaGrid
                gridWrapperProps={{ sx: { p: 1 } }}
                {...gridProps}
                mangas={mangas}
                isLoading={isLoading}
                hasNextPage={false}
                loadMore={loadMoreNoop}
                message={showFilteredOutMessage ? t`No manga matches this filter` : message}
                messageExtra={showFilteredOutMessage ? undefined : messageExtra}
                gridLayout={gridLayout}
            />
        );
    }

    return (
        <Box>
            {hasExactMatches && (
                <>
                    <Stack
                        sx={{
                            px: 2,
                            pt: 1,
                            pb: 0.25,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 1.5,
                        }}
                    >
                        <Typography variant="subtitle2" color="text.secondary" sx={{ fontWeight: 600 }}>
                            {t`Exact matches (${mangas.length})`}
                        </Typography>
                        <Divider sx={{ flexGrow: 1 }} />
                    </Stack>

                    <MangaGrid
                        gridWrapperProps={{ sx: { p: 1 } }}
                        {...gridProps}
                        mangas={mangas}
                        isLoading={isLoading}
                        hasNextPage={false}
                        loadMore={loadMoreNoop}
                        message={message}
                        messageExtra={messageExtra}
                        gridLayout={gridLayout}
                    />
                </>
            )}

            <Box sx={{ px: 2, pt: hasExactMatches ? 2 : 1, pb: 0.5 }}>
                <ButtonBase
                    onClick={() => setIsSimilarExpanded((prev) => !prev)}
                    aria-expanded={isSimilarExpanded}
                    sx={{
                        width: '100%',
                        py: 0.75,
                        px: 0.5,
                        borderRadius: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        textAlign: 'left',
                        '&:hover': {
                            bgcolor: 'action.hover',
                        },
                    }}
                >
                    {isSimilarExpanded ? (
                        <KeyboardArrowDownIcon fontSize="small" color="action" />
                    ) : (
                        <KeyboardArrowRightIcon fontSize="small" color="action" />
                    )}
                    <Typography variant="subtitle2" color="text.secondary" sx={{ fontWeight: 600 }}>
                        {hasExactMatches
                            ? t`Similar matches (${fuzzyMangas.length})`
                            : t`No exact matches — Similar matches (${fuzzyMangas.length})`}
                    </Typography>
                    <Divider sx={{ flexGrow: 1 }} />
                </ButtonBase>
            </Box>

            {isSimilarExpanded && (
                <MangaGrid
                    gridWrapperProps={{ sx: { p: 1 } }}
                    {...gridProps}
                    persistKey={MANGA_GRID_FUZZY_SNAPSHOT_KEY}
                    mangas={fuzzyMangas}
                    isLoading={false}
                    hasNextPage={false}
                    loadMore={loadMoreNoop}
                    message={message}
                    messageExtra={messageExtra}
                    gridLayout={gridLayout}
                />
            )}
        </Box>
    );
};
