export type GameStatus = 'idle' | 'playing' | 'finished'
export type GameResult = 'caught' | 'escaped' | null
export type CharStatus = 'pending' | 'current' | 'correct' | 'incorrect'
export type TextSource = 'random' | 'preset' | 'custom'
export type TypingMode = 'classic' | 'real'

export interface CharState {
  char: string
  status: CharStatus
  index: number
}

export interface GameStats {
  wpm: number
  accuracy: number
  timeElapsed: number
  correctChars: number
  totalChars: number
  totalKeystrokes?: number
  backspaceCount?: number
  errorCount?: number
  completionPercent?: number
  finalSafeDistance?: number
}
