/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import type { CssVarsThemeOptions, Shadows } from '@mui/material/styles';
import { alpha } from '@mui/material/styles';

export const MODERN_THEME_TOKENS = {
    spacing: 7,
    borderRadius: 8,
    toolbarHeightMobile: 48,
    toolbarHeightDesktop: 52,
    sidebarItemGap: 10,
    fontFamily: 'system-ui, ui-sans-serif, sans-serif',
} as const;

const MODERN_SHADOWS: Shadows = [
    'none',
    '0 1px 2px rgba(0, 0, 0, 0.05)',
    '0 1px 3px rgba(0, 0, 0, 0.07), 0 1px 2px rgba(0, 0, 0, 0.04)',
    '0 2px 6px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04)',
    '0 4px 10px rgba(0, 0, 0, 0.10), 0 1px 3px rgba(0, 0, 0, 0.05)',
    '0 6px 14px rgba(0, 0, 0, 0.11), 0 2px 4px rgba(0, 0, 0, 0.05)',
    '0 8px 18px rgba(0, 0, 0, 0.12), 0 2px 6px rgba(0, 0, 0, 0.06)',
    '0 10px 22px rgba(0, 0, 0, 0.13), 0 3px 6px rgba(0, 0, 0, 0.06)',
    '0 12px 26px rgba(0, 0, 0, 0.14), 0 4px 8px rgba(0, 0, 0, 0.07)',
    '0 14px 30px rgba(0, 0, 0, 0.15), 0 4px 10px rgba(0, 0, 0, 0.07)',
    '0 16px 34px rgba(0, 0, 0, 0.16), 0 5px 12px rgba(0, 0, 0, 0.08)',
    '0 18px 38px rgba(0, 0, 0, 0.17), 0 6px 14px rgba(0, 0, 0, 0.08)',
    '0 20px 42px rgba(0, 0, 0, 0.18), 0 6px 16px rgba(0, 0, 0, 0.09)',
    '0 22px 46px rgba(0, 0, 0, 0.19), 0 7px 16px rgba(0, 0, 0, 0.09)',
    '0 24px 50px rgba(0, 0, 0, 0.20), 0 8px 18px rgba(0, 0, 0, 0.10)',
    '0 24px 52px rgba(0, 0, 0, 0.21), 0 8px 18px rgba(0, 0, 0, 0.10)',
    '0 26px 54px rgba(0, 0, 0, 0.22), 0 9px 20px rgba(0, 0, 0, 0.10)',
    '0 28px 56px rgba(0, 0, 0, 0.22), 0 9px 20px rgba(0, 0, 0, 0.11)',
    '0 28px 58px rgba(0, 0, 0, 0.23), 0 10px 22px rgba(0, 0, 0, 0.11)',
    '0 30px 60px rgba(0, 0, 0, 0.24), 0 10px 22px rgba(0, 0, 0, 0.11)',
    '0 30px 62px rgba(0, 0, 0, 0.24), 0 10px 24px rgba(0, 0, 0, 0.12)',
    '0 32px 64px rgba(0, 0, 0, 0.25), 0 11px 24px rgba(0, 0, 0, 0.12)',
    '0 32px 66px rgba(0, 0, 0, 0.26), 0 11px 26px rgba(0, 0, 0, 0.12)',
    '0 34px 68px rgba(0, 0, 0, 0.26), 0 12px 26px rgba(0, 0, 0, 0.13)',
    '0 36px 72px rgba(0, 0, 0, 0.28), 0 12px 28px rgba(0, 0, 0, 0.14)',
];

export const modernThemeOptions: Omit<CssVarsThemeOptions, 'activeMode'> = {
    spacing: MODERN_THEME_TOKENS.spacing,
    shape: {
        borderRadius: MODERN_THEME_TOKENS.borderRadius,
    },
    shadows: MODERN_SHADOWS,
    mixins: {
        toolbar: {
            minHeight: MODERN_THEME_TOKENS.toolbarHeightMobile,
            '@media (min-width:600px)': {
                minHeight: MODERN_THEME_TOKENS.toolbarHeightDesktop,
            },
        },
    },
    typography: {
        fontFamily: MODERN_THEME_TOKENS.fontFamily,
        fontSize: 13,
        h4: {
            fontWeight: 600,
            letterSpacing: '-0.02em',
            lineHeight: 1.25,
        },
        h5: {
            fontSize: '1.15rem',
            fontWeight: 600,
            letterSpacing: '-0.015em',
            lineHeight: 1.3,
        },
        h6: {
            fontSize: '0.98rem',
            fontWeight: 600,
            letterSpacing: '-0.01em',
            lineHeight: 1.35,
        },
        subtitle1: {
            fontWeight: 600,
            letterSpacing: '-0.005em',
            lineHeight: 1.4,
        },
        subtitle2: {
            fontWeight: 600,
            lineHeight: 1.4,
        },
        body1: {
            lineHeight: 1.45,
        },
        body2: {
            lineHeight: 1.43,
        },
        button: {
            textTransform: 'none',
            fontWeight: 500,
            letterSpacing: '0em',
        },
        caption: {
            lineHeight: 1.35,
            letterSpacing: '0.01em',
        },
        overline: {
            fontWeight: 600,
            letterSpacing: '0.06em',
            lineHeight: 1.5,
        },
    },
    components: {
        MuiCssBaseline: {
            styleOverrides: {
                html: {
                    fontSynthesisWeight: 'none',
                    textRendering: 'optimizeLegibility',
                    WebkitFontSmoothing: 'antialiased',
                    MozOsxFontSmoothing: 'grayscale',
                },
                body: {
                    fontFeatureSettings: '"cv02", "cv03", "cv04", "cv11"',
                },
                '*::-webkit-scrollbar': {
                    width: '10px',
                    height: '10px',
                },
                '*::-webkit-scrollbar-thumb': {
                    border: '3px solid rgba(0, 0, 0, 0)',
                    backgroundClip: 'padding-box',
                    borderRadius: '9999px',
                },
                '*::-webkit-scrollbar-thumb:hover': {
                    borderWidth: '2px',
                },
            },
        },
        MuiPaper: {
            styleOverrides: {
                root: {
                    backgroundImage: 'none',
                    '& > .MuiStack-root > .MuiListItemButton-root > .MuiListItem-root': {
                        justifyContent: 'center',
                        padding: '6px 4px',
                    },
                    '& > .MuiStack-root > .MuiListItemButton-root > .MuiListItem-root > .MuiListItemText-root': {
                        display: 'none',
                    },
                },
                outlined: ({ theme }) => ({
                    borderColor: theme.palette.divider,
                }),
            },
        },
        MuiAppBar: {
            defaultProps: {
                elevation: 0,
            },
            styleOverrides: {
                root: ({ theme }) => ({
                    backgroundImage: 'none',
                    boxShadow: 'none',
                    backgroundColor: alpha(theme.palette.background.paper, 0.92),
                    backdropFilter: 'blur(10px)',
                    color: theme.palette.text.primary,
                    borderBottom: `1px solid ${theme.palette.divider}`,
                    '&.MuiAppBar-root .MuiInputBase-root.MuiInput-underline::before': {
                        borderBottomColor: theme.palette.divider,
                    },
                    '&.MuiAppBar-root .MuiInputBase-root.MuiInput-underline:hover:not(.Mui-disabled, .Mui-error)::before':
                        {
                            borderBottomColor: theme.palette.text.secondary,
                        },
                    '&.MuiAppBar-root .MuiInputBase-root.MuiInput-underline::after': {
                        borderBottomColor: theme.palette.primary.main,
                    },
                    '&.MuiAppBar-root .MuiInputAdornment-root .MuiIconButton-root': {
                        color: theme.palette.text.secondary,
                    },
                    '&.MuiAppBar-root .MuiChip-root': {
                        backgroundColor: theme.palette.action.selected,
                        color: theme.palette.text.primary,
                        border: `1px solid ${theme.palette.divider}`,
                    },
                }),
                colorPrimary: ({ theme }) => ({
                    backgroundColor: alpha(theme.palette.background.paper, 0.92),
                    color: theme.palette.text.primary,
                }),
            },
        },
        MuiToolbar: {
            styleOverrides: {
                root: ({ theme }) => ({
                    minHeight: MODERN_THEME_TOKENS.toolbarHeightMobile,
                    paddingLeft: theme.spacing(1.5),
                    paddingRight: theme.spacing(1.5),
                    [theme.breakpoints.up('sm')]: {
                        minHeight: MODERN_THEME_TOKENS.toolbarHeightDesktop,
                        paddingLeft: theme.spacing(2),
                        paddingRight: theme.spacing(2),
                    },
                }),
            },
        },
        MuiDrawer: {
            styleOverrides: {
                paper: ({ theme }) => ({
                    backgroundImage: 'none',
                    backgroundColor: theme.palette.background.paper,
                    borderColor: theme.palette.divider,
                    '& .MuiList-root:has(> .MuiListItemButton-root > .MuiListItem-root)': {
                        display: 'flex',
                        flexDirection: 'column',
                        gap: `${MODERN_THEME_TOKENS.sidebarItemGap}px`,
                    },
                    '& .MuiList-dense > .MuiListItemButton-root > .MuiListItem-root': {
                        justifyContent: 'center',
                        minHeight: 40,
                        padding: '8px 4px',
                    },
                    '& .MuiList-dense > .MuiListItemButton-root > .MuiListItem-root > .MuiListItemText-root': {
                        display: 'none',
                    },
                }),
            },
        },
        MuiCard: {
            defaultProps: {
                elevation: 0,
            },
            styleOverrides: {
                root: ({ theme }) => ({
                    backgroundImage: 'none',
                    borderRadius: theme.shape.borderRadius,
                    border: `1px solid ${theme.palette.divider}`,
                    boxShadow: 'none',
                    transition: theme.transitions.create(['border-color', 'background-color'], {
                        duration: theme.transitions.duration.shortest,
                    }),
                }),
            },
        },
        MuiCardHeader: {
            styleOverrides: {
                root: {
                    padding: '10px 14px 6px',
                },
            },
        },
        MuiCardContent: {
            styleOverrides: {
                root: {
                    padding: '10px 14px',
                    '&:last-child': {
                        paddingBottom: '10px',
                    },
                },
            },
        },
        MuiCardActions: {
            styleOverrides: {
                root: {
                    padding: '6px 12px 10px',
                    gap: '6px',
                },
            },
        },
        MuiList: {
            styleOverrides: {
                padding: {
                    paddingTop: 4,
                    paddingBottom: 4,
                },
            },
        },
        MuiListItem: {
            styleOverrides: {
                root: {
                    paddingTop: 6,
                    paddingBottom: 6,
                    paddingLeft: 14,
                    paddingRight: 14,
                },
            },
        },
        MuiListItemButton: {
            styleOverrides: {
                root: ({ theme }) => ({
                    borderRadius: 7,
                    paddingTop: 6,
                    paddingBottom: 6,
                    paddingLeft: 10,
                    paddingRight: 10,
                    transition: theme.transitions.create(['background-color', 'color'], {
                        duration: theme.transitions.duration.shortest,
                    }),
                    '&.Mui-selected': {
                        backgroundColor: theme.palette.action.selected,
                        '&:hover': {
                            backgroundColor: theme.palette.action.focus,
                        },
                    },
                }),
            },
        },
        MuiListItemIcon: {
            styleOverrides: {
                root: ({ theme }) => ({
                    minWidth: 36,
                    color: theme.palette.text.secondary,
                }),
            },
        },
        MuiListItemText: {
            styleOverrides: {
                root: {
                    marginTop: 2,
                    marginBottom: 2,
                },
                multiline: {
                    marginTop: 3,
                    marginBottom: 3,
                },
                secondary: ({ theme }) => ({
                    color: theme.palette.text.secondary,
                }),
            },
        },
        MuiListSubheader: {
            styleOverrides: {
                root: ({ theme }) => ({
                    lineHeight: '34px',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: theme.palette.text.secondary,
                    backgroundColor: 'transparent',
                    paddingLeft: 14,
                    paddingRight: 14,
                }),
            },
        },
        MuiTabs: {
            styleOverrides: {
                root: {
                    minHeight: 38,
                },
                indicator: ({ theme }) => ({
                    height: 2,
                    borderRadius: '2px 2px 0 0',
                    backgroundColor: theme.palette.primary.main,
                }),
            },
        },
        MuiTab: {
            styleOverrides: {
                root: ({ theme }) => ({
                    minHeight: 38,
                    minWidth: 'auto',
                    padding: '6px 14px',
                    textTransform: 'none',
                    fontWeight: 500,
                    fontSize: '0.84rem',
                    color: theme.palette.text.secondary,
                    transition: theme.transitions.create(['color', 'background-color'], {
                        duration: theme.transitions.duration.shortest,
                    }),
                    '&:hover': {
                        color: theme.palette.text.primary,
                        backgroundColor: theme.palette.action.hover,
                    },
                    '&.Mui-selected': {
                        color: theme.palette.text.primary,
                        fontWeight: 600,
                    },
                }),
            },
        },
        MuiButton: {
            defaultProps: {
                disableElevation: true,
            },
            styleOverrides: {
                root: ({ theme }) => ({
                    textTransform: 'none',
                    fontWeight: 500,
                    borderRadius: theme.shape.borderRadius,
                    padding: '5px 12px',
                    minHeight: 32,
                    transition: theme.transitions.create(['background-color', 'border-color', 'color'], {
                        duration: theme.transitions.duration.shortest,
                    }),
                }),
                sizeSmall: {
                    padding: '3px 9px',
                    minHeight: 28,
                    fontSize: '0.78rem',
                },
                sizeLarge: {
                    padding: '7px 16px',
                    minHeight: 38,
                    fontSize: '0.9rem',
                },
                outlined: ({ theme }) => ({
                    borderColor: theme.palette.divider,
                    '&:hover': {
                        borderColor: theme.palette.text.secondary,
                        backgroundColor: theme.palette.action.hover,
                    },
                    '&.MuiButton-colorPrimary': {
                        borderColor: alpha(theme.palette.primary.main, 0.32),
                        '&:hover': {
                            borderColor: theme.palette.primary.main,
                            backgroundColor: theme.palette.action.hover,
                        },
                    },
                }),
            },
        },
        MuiIconButton: {
            styleOverrides: {
                root: ({ theme }) => ({
                    borderRadius: theme.shape.borderRadius,
                    padding: 6,
                    transition: theme.transitions.create(['background-color', 'color'], {
                        duration: theme.transitions.duration.shortest,
                    }),
                }),
                sizeSmall: {
                    padding: 4,
                },
            },
        },
        MuiFab: {
            styleOverrides: {
                root: ({ theme }) => ({
                    textTransform: 'none',
                    fontWeight: 500,
                    borderRadius: 14,
                    boxShadow: theme.shadows[4],
                    '&:hover': {
                        boxShadow: theme.shadows[6],
                    },
                }),
            },
        },
        MuiChip: {
            styleOverrides: {
                root: {
                    borderRadius: 6,
                    fontWeight: 500,
                    fontSize: '0.75rem',
                    height: 26,
                },
                sizeSmall: {
                    height: 22,
                    fontSize: '0.72rem',
                    '& .MuiChip-label': {
                        paddingLeft: 6,
                        paddingRight: 6,
                    },
                },
                label: {
                    paddingLeft: 8,
                    paddingRight: 8,
                },
                outlined: ({ theme }) => ({
                    borderColor: theme.palette.divider,
                }),
                filled: ({ theme }) => ({
                    backgroundColor: theme.palette.action.selected,
                    '&.MuiChip-colorPrimary': {
                        backgroundColor: theme.palette.primary.main,
                        color: theme.palette.primary.contrastText,
                    },
                }),
            },
        },
        MuiOutlinedInput: {
            styleOverrides: {
                root: ({ theme }) => ({
                    borderRadius: theme.shape.borderRadius,
                    '& .MuiOutlinedInput-notchedOutline': {
                        borderColor: theme.palette.divider,
                        transition: theme.transitions.create('border-color', {
                            duration: theme.transitions.duration.shortest,
                        }),
                    },
                    '&:hover .MuiOutlinedInput-notchedOutline': {
                        borderColor: theme.palette.text.secondary,
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderWidth: 1.5,
                        borderColor: theme.palette.primary.main,
                    },
                }),
                sizeSmall: {
                    '& .MuiOutlinedInput-input': {
                        padding: '6px 10px',
                    },
                },
                input: {
                    padding: '8px 12px',
                },
                multiline: {
                    padding: '8px 12px',
                },
            },
        },
        MuiInputLabel: {
            styleOverrides: {
                outlined: {
                    transform: 'translate(12px, 9px) scale(1)',
                    '&.MuiInputLabel-sizeSmall': {
                        transform: 'translate(10px, 6px) scale(1)',
                    },
                    '&.MuiInputLabel-shrink': {
                        transform: 'translate(12px, -8px) scale(0.75)',
                    },
                },
            },
        },
        MuiSelect: {
            styleOverrides: {
                select: {
                    paddingTop: '8px',
                    paddingBottom: '8px',
                },
            },
        },
        MuiDialog: {
            styleOverrides: {
                paper: ({ theme }) => ({
                    borderRadius: 12,
                    border: `1px solid ${theme.palette.divider}`,
                    backgroundImage: 'none',
                    boxShadow: theme.shadows[12],
                }),
            },
        },
        MuiDialogTitle: {
            styleOverrides: {
                root: {
                    padding: '14px 18px 10px',
                    fontSize: '1.05rem',
                    fontWeight: 600,
                    letterSpacing: '-0.01em',
                },
            },
        },
        MuiDialogContent: {
            styleOverrides: {
                root: {
                    padding: '10px 18px 14px',
                    '.MuiDialogTitle-root + &': {
                        paddingTop: '6px',
                    },
                },
            },
        },
        MuiDialogActions: {
            styleOverrides: {
                root: ({ theme }) => ({
                    padding: '10px 18px 14px',
                    gap: theme.spacing(1),
                    borderTop: `1px solid ${theme.palette.divider}`,
                }),
            },
        },
        MuiMenu: {
            styleOverrides: {
                paper: ({ theme }) => ({
                    borderRadius: 10,
                    border: `1px solid ${theme.palette.divider}`,
                    backgroundImage: 'none',
                    boxShadow: theme.shadows[8],
                    minWidth: 168,
                }),
                list: {
                    padding: '4px',
                },
            },
        },
        MuiMenuItem: {
            styleOverrides: {
                root: ({ theme }) => ({
                    borderRadius: 6,
                    minHeight: 34,
                    padding: '6px 10px',
                    fontSize: '0.84rem',
                    gap: theme.spacing(1),
                    transition: theme.transitions.create('background-color', {
                        duration: theme.transitions.duration.shortest,
                    }),
                    '&.Mui-selected': {
                        backgroundColor: theme.palette.action.selected,
                        fontWeight: 500,
                        '&:hover': {
                            backgroundColor: theme.palette.action.focus,
                        },
                    },
                }),
            },
        },
        MuiSwitch: {
            styleOverrides: {
                root: {
                    width: 40,
                    height: 24,
                    padding: 0,
                    margin: 4,
                    display: 'flex',
                },
                switchBase: ({ theme }) => ({
                    padding: 3,
                    transitionDuration: '180ms',
                    '&.Mui-checked': {
                        transform: 'translateX(16px)',
                        color: theme.palette.primary.contrastText,
                        '& .MuiSwitch-thumb': {
                            backgroundColor: theme.palette.primary.contrastText,
                        },
                        '& + .MuiSwitch-track': {
                            backgroundColor: theme.palette.primary.main,
                            opacity: 1,
                            border: 0,
                        },
                        '&.Mui-disabled + .MuiSwitch-track': {
                            opacity: 0.45,
                        },
                    },
                    '&.Mui-disabled .MuiSwitch-thumb': {
                        color: theme.palette.text.disabled,
                    },
                    '&.Mui-disabled + .MuiSwitch-track': {
                        opacity: 0.35,
                    },
                }),
                thumb: ({ theme }) => ({
                    boxSizing: 'border-box',
                    width: 18,
                    height: 18,
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.22)',
                    backgroundColor: theme.palette.common.white,
                }),
                track: ({ theme }) => ({
                    borderRadius: 999,
                    backgroundColor: alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.24 : 0.22),
                    opacity: 1,
                    transition: theme.transitions.create(['background-color'], {
                        duration: 180,
                    }),
                }),
            },
        },
        MuiCheckbox: {
            styleOverrides: {
                root: {
                    padding: 6,
                },
            },
        },
        MuiRadio: {
            styleOverrides: {
                root: {
                    padding: 6,
                },
            },
        },
        MuiTooltip: {
            styleOverrides: {
                tooltip: ({ theme }) => ({
                    borderRadius: 6,
                    padding: '4px 8px',
                    fontSize: '0.74rem',
                    fontWeight: 500,
                    backgroundColor: theme.palette.mode === 'dark' ? theme.palette.grey[800] : theme.palette.grey[900],
                    color: theme.palette.common.white,
                    border: theme.palette.mode === 'dark' ? `1px solid ${theme.palette.divider}` : 'none',
                    boxShadow: theme.shadows[4],
                }),
            },
        },
        MuiAccordion: {
            styleOverrides: {
                root: ({ theme }) => ({
                    backgroundImage: 'none',
                    boxShadow: 'none',
                    border: `1px solid ${theme.palette.divider}`,
                    borderRadius: `${theme.shape.borderRadius}px !important`,
                    '&::before': {
                        display: 'none',
                    },
                }),
            },
        },
        MuiAccordionSummary: {
            styleOverrides: {
                root: {
                    minHeight: 40,
                    padding: '0 14px',
                    '&.Mui-expanded': {
                        minHeight: 40,
                    },
                },
                content: {
                    margin: '8px 0',
                    '&.Mui-expanded': {
                        margin: '8px 0',
                    },
                },
            },
        },
        MuiAccordionDetails: {
            styleOverrides: {
                root: {
                    padding: '4px 14px 12px',
                },
            },
        },
        MuiDivider: {
            styleOverrides: {
                root: ({ theme }) => ({
                    borderColor: theme.palette.divider,
                }),
            },
        },
        MuiLinearProgress: {
            styleOverrides: {
                root: ({ theme }) => ({
                    height: 4,
                    borderRadius: 999,
                    backgroundColor: theme.palette.action.selected,
                }),
                bar: {
                    borderRadius: 999,
                },
            },
        },
        MuiAlert: {
            styleOverrides: {
                root: ({ theme }) => ({
                    borderRadius: theme.shape.borderRadius,
                    padding: '6px 12px',
                    border: `1px solid ${theme.palette.divider}`,
                }),
            },
        },
        MuiTableCell: {
            styleOverrides: {
                root: ({ theme }) => ({
                    padding: '8px 12px',
                    borderBottomColor: theme.palette.divider,
                }),
                head: ({ theme }) => ({
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    color: theme.palette.text.secondary,
                }),
            },
        },
        MuiBadge: {
            styleOverrides: {
                badge: {
                    height: 18,
                    minWidth: 18,
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    padding: '0 5px',
                },
            },
        },
    },
};
