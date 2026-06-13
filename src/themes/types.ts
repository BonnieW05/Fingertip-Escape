export type ThemeId = 'classic' | 'focus' | 'arcade' | 'paper'

export interface ThemeConfig {
  id: ThemeId
  label: string
  description: string
  statsLayout: 'cards' | 'inline'
  showEmoji: boolean
}
