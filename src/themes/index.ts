import type { ThemeConfig, ThemeId } from './types'

export const THEME_STORAGE_KEY = 'fingertip-escape-theme'

export const THEMES: ThemeConfig[] = [
  {
    id: 'classic',
    label: '经典',
    description: '明亮活泼，保留原版游戏感',
    statsLayout: 'cards',
    showEmoji: true,
  },
  {
    id: 'focus',
    label: '专注',
    description: '克制安静，打字区为主角',
    statsLayout: 'inline',
    showEmoji: false,
  },
  {
    id: 'arcade',
    label: '街机',
    description: '深色 HUD，紧张追逐氛围',
    statsLayout: 'inline',
    showEmoji: false,
  },
  {
    id: 'paper',
    label: '稿纸',
    description: '暖色纸感，复古编辑风',
    statsLayout: 'cards',
    showEmoji: false,
  },
]

export function isThemeId(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}

export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'flow') return 'classic'
    if (saved && isThemeId(saved)) return saved
  } catch {
    // ignore
  }
  return 'classic'
}

export function saveTheme(theme: ThemeId) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // ignore
  }
}
