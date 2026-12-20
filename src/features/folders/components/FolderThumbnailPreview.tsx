/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import FolderIcon from '@mui/icons-material/Folder';
import Box from '@mui/material/Box';
import type { FolderThumbnailStyle } from '@/features/folders/Folders.types.ts';
import { DEFAULT_FOLDER_THUMBNAIL_STYLE } from '@/features/folders/utils/folderThumbnailStyle.ts';

export interface FolderThumbnailPreviewProps {
    thumbnails: readonly string[];
    accentColor: string | null;
    style?: FolderThumbnailStyle;
    compact?: boolean;
}

export const FolderThumbnailPreview = ({
    thumbnails,
    accentColor,
    style = DEFAULT_FOLDER_THUMBNAIL_STYLE,
    compact = false,
}: FolderThumbnailPreviewProps) => {
    if (thumbnails.length === 0) {
        return (
            <Box
                data-thumbnail-style={style}
                sx={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: 'action.hover',
                    color: accentColor ?? 'text.secondary',
                }}
            >
                <FolderIcon sx={{ fontSize: compact ? 32 : 56, opacity: 0.75 }} />
            </Box>
        );
    }

    if (thumbnails.length === 1) {
        return (
            <Box
                data-thumbnail-style={style}
                sx={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}
            >
                <Box
                    component="img"
                    src={thumbnails[0]}
                    alt=""
                    loading="lazy"
                    sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                    }}
                />
            </Box>
        );
    }

    if (style === 'grid') {
        if (thumbnails.length === 2) {
            return (
                <Box
                    data-thumbnail-style={style}
                    sx={{
                        width: '100%',
                        height: '100%',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, 1fr)',
                        gap: '2px',
                        bgcolor: 'transparent',
                    }}
                >
                    {thumbnails.slice(0, 2).map((src) => (
                        <Box
                            key={src}
                            component="img"
                            src={src}
                            alt=""
                            loading="lazy"
                            sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                    ))}
                </Box>
            );
        }

        if (thumbnails.length === 3) {
            return (
                <Box
                    data-thumbnail-style={style}
                    sx={{
                        width: '100%',
                        height: '100%',
                        display: 'grid',
                        gridTemplateColumns: '1.15fr 1fr',
                        gridTemplateRows: 'repeat(2, 1fr)',
                        gap: '2px',
                        bgcolor: 'transparent',
                    }}
                >
                    <Box
                        component="img"
                        src={thumbnails[0]}
                        alt=""
                        loading="lazy"
                        sx={{
                            gridRow: '1 / span 2',
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                        }}
                    />
                    <Box
                        component="img"
                        src={thumbnails[1]}
                        alt=""
                        loading="lazy"
                        sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    <Box
                        component="img"
                        src={thumbnails[2]}
                        alt=""
                        loading="lazy"
                        sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                </Box>
            );
        }

        return (
            <Box
                data-thumbnail-style={style}
                sx={{
                    width: '100%',
                    height: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gridTemplateRows: 'repeat(2, 1fr)',
                    gap: '2px',
                    bgcolor: 'transparent',
                }}
            >
                {thumbnails.slice(0, 4).map((src) => (
                    <Box
                        key={src}
                        component="img"
                        src={src}
                        alt=""
                        loading="lazy"
                        sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                ))}
            </Box>
        );
    }

    const borderRadius = compact ? 0.5 : 1;

    if (style === 'deck_stack') {
        const layers =
            thumbnails.length === 2
                ? [
                      {
                          src: thumbnails[1],
                          className: 'folder-stack-back',
                          sx: {
                              width: '78%',
                              height: '78%',
                              top: '4%',
                              left: '11%',
                              filter: 'brightness(0.86)',
                              zIndex: 1,
                          },
                      },
                      {
                          src: thumbnails[0],
                          className: 'folder-stack-front',
                          sx: {
                              width: '84%',
                              height: '84%',
                              bottom: '3%',
                              left: '8%',
                              zIndex: 2,
                          },
                      },
                  ]
                : [
                      {
                          src: thumbnails[2],
                          className: 'folder-stack-far',
                          sx: {
                              width: '72%',
                              height: '72%',
                              top: '3%',
                              left: '14%',
                              filter: 'brightness(0.76)',
                              zIndex: 1,
                          },
                      },
                      {
                          src: thumbnails[1],
                          className: 'folder-stack-back',
                          sx: {
                              width: '78%',
                              height: '78%',
                              top: '9%',
                              left: '11%',
                              filter: 'brightness(0.88)',
                              zIndex: 2,
                          },
                      },
                      {
                          src: thumbnails[0],
                          className: 'folder-stack-front',
                          sx: {
                              width: '84%',
                              height: '84%',
                              bottom: '2%',
                              left: '8%',
                              zIndex: 3,
                          },
                      },
                  ];

        return (
            <Box
                data-thumbnail-style={style}
                sx={{
                    position: 'relative',
                    width: '100%',
                    height: '100%',
                    overflow: 'hidden',
                    bgcolor: 'transparent',
                    '@media (hover: hover) and (pointer: fine)': {
                        '&:hover .folder-stack-far': { transform: 'translateY(-3px)' },
                        '&:hover .folder-stack-back': { transform: 'translateY(-1.5px)' },
                        '&:hover .folder-stack-front': { transform: 'translateY(1px)' },
                    },
                }}
            >
                {layers.map((layer) => (
                    <Box
                        key={`${layer.className}-${layer.src}`}
                        component="img"
                        src={layer.src}
                        alt=""
                        loading="lazy"
                        className={layer.className}
                        sx={{
                            position: 'absolute',
                            objectFit: 'cover',
                            objectPosition: 'top center',
                            display: 'block',
                            borderRadius,
                            border: 1,
                            borderColor: 'divider',
                            boxShadow: compact ? 2 : 4,
                            transition: 'transform 180ms ease',
                            ...layer.sx,
                        }}
                    />
                ))}
            </Box>
        );
    }

    // Default: 'comic_stack' — front cover prominent with 2nd & 3rd covers fanned behind it
    const comicLayers =
        thumbnails.length === 2
            ? [
                  {
                      src: thumbnails[1],
                      className: 'folder-comic-back',
                      sx: {
                          width: '72%',
                          height: '72%',
                          top: '8%',
                          right: '7%',
                          transform: 'rotate(5deg)',
                          filter: 'brightness(0.88)',
                          zIndex: 1,
                      },
                  },
                  {
                      src: thumbnails[0],
                      className: 'folder-comic-front',
                      sx: {
                          width: '76%',
                          height: '76%',
                          bottom: '6%',
                          left: '8%',
                          transform: 'rotate(-2deg)',
                          zIndex: 2,
                      },
                  },
              ]
            : [
                  {
                      src: thumbnails[2],
                      className: 'folder-comic-far',
                      sx: {
                          width: '68%',
                          height: '68%',
                          top: '6%',
                          right: '7%',
                          transform: 'rotate(6deg)',
                          filter: 'brightness(0.78)',
                          zIndex: 1,
                      },
                  },
                  {
                      src: thumbnails[1],
                      className: 'folder-comic-back',
                      sx: {
                          width: '72%',
                          height: '72%',
                          top: '11%',
                          left: '15%',
                          transform: 'rotate(2.5deg)',
                          filter: 'brightness(0.9)',
                          zIndex: 2,
                      },
                  },
                  {
                      src: thumbnails[0],
                      className: 'folder-comic-front',
                      sx: {
                          width: '76%',
                          height: '76%',
                          bottom: '6%',
                          left: '8%',
                          transform: 'rotate(-2.5deg)',
                          zIndex: 3,
                      },
                  },
              ];

    return (
        <Box
            data-thumbnail-style={style}
            sx={{
                position: 'relative',
                width: '100%',
                height: '100%',
                overflow: 'hidden',
                bgcolor: 'transparent',
                '@media (hover: hover) and (pointer: fine)': {
                    '&:hover .folder-comic-far': { transform: 'rotate(9deg) translate(3px, -2px)' },
                    '&:hover .folder-comic-back': { transform: 'rotate(4.5deg) translate(1.5px, -1px)' },
                    '&:hover .folder-comic-front': { transform: 'rotate(-4deg) translate(-2px, -2px)' },
                },
            }}
        >
            {comicLayers.map((layer) => (
                <Box
                    key={`${layer.className}-${layer.src}`}
                    component="img"
                    src={layer.src}
                    alt=""
                    loading="lazy"
                    className={layer.className}
                    sx={{
                        position: 'absolute',
                        objectFit: 'cover',
                        objectPosition: 'top center',
                        display: 'block',
                        borderRadius,
                        border: 1,
                        borderColor: 'divider',
                        boxShadow: compact ? 2 : 5,
                        transition: 'transform 180ms ease',
                        ...layer.sx,
                    }}
                />
            ))}
        </Box>
    );
};
