export type DifficultyKey = 'easy' | 'medium' | 'hard' | 'hell'

export interface DifficultyConfig {
  label: string
  policeSpeed: number
  minTypingSpeed: number
  color: string
  description: string
}

export const DIFFICULTY_CONFIG: Record<DifficultyKey, DifficultyConfig> = {
  easy: {
    label: '简单',
    policeSpeed: 1.5,
    minTypingSpeed: 8,
    color: 'green',
    description: '警察速度慢，适合新手',
  },
  medium: {
    label: '中等',
    policeSpeed: 3,
    minTypingSpeed: 12,
    color: 'yellow',
    description: '警察速度适中，有一定挑战',
  },
  hard: {
    label: '困难',
    policeSpeed: 5,
    minTypingSpeed: 18,
    color: 'red',
    description: '警察速度快，高手挑战',
  },
  hell: {
    label: '地狱',
    policeSpeed: 8,
    minTypingSpeed: 25,
    color: 'purple',
    description: '警察速度极快，终极挑战',
  },
}

export const DIFFICULTY_KEYS = Object.keys(DIFFICULTY_CONFIG) as DifficultyKey[]
