import type { CSSProperties } from 'react'

export type ThemeMode = 'light' | 'dark'

export interface Palette {
  bg: string
  sidebarBg: string
  border: string
  text: string
  textSecondary: string
  accent: string
  hover: string
  selected: string
  userBubble: string
  errorBg: string
  errorText: string
  /** Светло-зелёный фон для приоритетных и бесплатных моделей. */
  goodBg: string
  goodText: string
  inputBg: string
  disabledBtn: string
  disabledIcon: string
}

export const palettes: Record<ThemeMode, Palette> = {
  light: {
    bg: '#ffffff',
    sidebarBg: '#f7f7f5',
    border: '#e6e6e3',
    text: '#1f1f1d',
    textSecondary: '#8a8a86',
    accent: '#6c3d98',
    hover: '#ececea',
    selected: '#e7e7e4',
    userBubble: '#f1f1ef',
    errorBg: '#fdecea',
    errorText: '#b3261e',
    goodBg: '#dff3e4',
    goodText: '#186b31',
    inputBg: '#ffffff',
    disabledBtn: '#e4e4e1',
    disabledIcon: '#9a9a96'
  },
  dark: {
    bg: '#191a1e',
    sidebarBg: '#202127',
    border: '#2e2f36',
    text: '#e8e8ea',
    textSecondary: '#93949c',
    accent: '#6c3d98',
    hover: '#26272e',
    selected: '#2c2d35',
    userBubble: '#26272e',
    errorBg: '#3a2320',
    errorText: '#f2b8b5',
    goodBg: '#20432e',
    goodText: '#9ce0ad',
    inputBg: '#202127',
    disabledBtn: '#2c2d35',
    disabledIcon: '#6a6b73'
  }
}

export const THEME_KEY = 'milutti-theme'
export const ACCENT_KEY = 'milutti-accent-color'
export const SIDEBAR_WIDTH_KEY = 'milutti-sidebar-width'
export const SIDEBAR_MIN = 220
export const SIDEBAR_MAX = 560
export const BROWSER_WIDTH_KEY = 'milutti-browser-width'
export const BROWSER_MIN = 320
export const BROWSER_MAX = 900

export const navItemBase: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: 'calc(100% - 16px)',
  margin: '0 8px',
  padding: '8px 10px',
  borderRadius: 8,
  border: 'none',
  background: 'transparent',
  fontSize: 13.5,
  fontFamily: 'inherit',
  textAlign: 'left',
  cursor: 'pointer'
}

/**Переносит значение из старого ключа localStorage в новый, если он пуст.*/
export function migrateStorageKey(oldKey: string, newKey: string): void {
  const old = localStorage.getItem(oldKey)
  if (old !== null && localStorage.getItem(newKey) === null) {
    localStorage.setItem(newKey, old)
    localStorage.removeItem(oldKey)
  }
}

migrateStorageKey('svoy-theme', THEME_KEY)
migrateStorageKey('svoy-accent-color', ACCENT_KEY)
