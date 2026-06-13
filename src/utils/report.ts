import type { DifficultyKey } from '../data/difficulty'
import type { GameResult, GameStats, TextSource, TypingMode } from '../types'

export interface TypingErrorEvent {
  position: number
  expected: string
  typed: string
  context: string
  timeSeconds: number
}

export interface ErrorPattern {
  expected: string
  typed: string
  count: number
}

export interface DifficultCharacter {
  char: string
  errorCount: number
}

export interface ErrorReportMeta {
  generatedAt: string
  gameResult: GameResult
  difficulty: DifficultyKey
  typingMode: TypingMode
  textSource: TextSource
  passageTitle: string
  durationSeconds: number
}

export interface ErrorReportSummary extends GameStats {
  backspaceCount: number
  errorCount: number
  completionPercent: number
  finalSafeDistance: number
}

export interface ErrorReport {
  meta: ErrorReportMeta
  summary: ErrorReportSummary
  errorPatterns: ErrorPattern[]
  difficultCharacters: DifficultCharacter[]
  errors: TypingErrorEvent[]
  aiPromptSuggestion: string
}

export function getErrorContext(text: string, position: number, radius = 12) {
  const start = Math.max(0, position - radius)
  const end = Math.min(text.length, position + radius + 1)
  const before = text.slice(start, position)
  const target = text[position] ?? ''
  const after = text.slice(position + 1, end)
  return `${before}[${target}]${after}`
}

export function buildErrorPatterns(errors: TypingErrorEvent[]): ErrorPattern[] {
  const counts = new Map<string, number>()

  for (const error of errors) {
    const key = `${error.expected}→${error.typed}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  return [...counts.entries()]
    .map(([key, count]) => {
      const [expected, typed] = key.split('→')
      return { expected, typed, count }
    })
    .sort((a, b) => b.count - a.count)
}

export function buildDifficultCharacters(errors: TypingErrorEvent[]): DifficultCharacter[] {
  const counts = new Map<string, number>()

  for (const error of errors) {
    counts.set(error.expected, (counts.get(error.expected) ?? 0) + 1)
  }

  return [...counts.entries()]
    .map(([char, errorCount]) => ({ char, errorCount }))
    .sort((a, b) => b.errorCount - a.errorCount)
}

export function buildErrorReport(input: {
  errors: TypingErrorEvent[]
  backspaceCount: number
  stats: GameStats
  result: GameResult
  difficulty: DifficultyKey
  typingMode: TypingMode
  textSource: TextSource
  passageTitle: string
  completionPercent: number
  finalSafeDistance: number
}): ErrorReport {
  const errorPatterns = buildErrorPatterns(input.errors)
  const difficultCharacters = buildDifficultCharacters(input.errors)

  const summary: ErrorReportSummary = {
    ...input.stats,
    backspaceCount: input.backspaceCount,
    errorCount: input.errors.length,
    completionPercent: input.completionPercent,
    finalSafeDistance: input.finalSafeDistance,
  }

  const meta: ErrorReportMeta = {
    generatedAt: new Date().toISOString(),
    gameResult: input.result,
    difficulty: input.difficulty,
    typingMode: input.typingMode,
    textSource: input.textSource,
    passageTitle: input.passageTitle,
    durationSeconds: input.stats.timeElapsed,
  }

  const topPatterns = errorPatterns
    .slice(0, 5)
    .map((item) => `「${displayChar(item.expected)}」打成「${displayChar(item.typed)}」${item.count} 次`)
    .join('；')

  const aiPromptSuggestion = [
    '请根据以下打字错误报告，分析我的打字习惯、常见按错规律和薄弱环节，并给出具体的纠正方法与练习建议。',
    `本局结果：${input.result === 'caught' ? '被抓住' : '成功逃脱'}；模式：${input.typingMode === 'real' ? '真实打字' : '闯关'}；难度：${input.difficulty}。`,
    `完成度 ${input.completionPercent}%，准确率 ${input.stats.accuracy}%，WPM ${input.stats.wpm}，共 ${input.errors.length} 次按键错误，退格 ${input.backspaceCount} 次。`,
    topPatterns ? `高频错误：${topPatterns}。` : '本局没有记录到按键错误。',
    '请重点分析：常见字符混淆、左右手配合、标点/大小写问题，并推荐针对性练习文本或训练方法。',
  ].join('\n')

  return {
    meta,
    summary,
    errorPatterns,
    difficultCharacters,
    errors: input.errors,
    aiPromptSuggestion,
  }
}

export function reportToMarkdown(report: ErrorReport) {
  const lines = [
    '# 打字错误分析报告',
    '',
    '## 基本信息',
    `- 生成时间：${report.meta.generatedAt}`,
    `- 游戏结果：${report.meta.gameResult === 'caught' ? '小偷被抓住' : '小偷成功逃脱'}`,
    `- 难度：${report.meta.difficulty}`,
    `- 打字模式：${report.meta.typingMode === 'real' ? '真实打字模式' : '闯关模式'}`,
    `- 文本来源：${report.meta.textSource}`,
    `- 练习文本：${report.meta.passageTitle}`,
    `- 用时：${report.summary.timeElapsed} 秒`,
    '',
    '## 成绩摘要',
    `- WPM：${report.summary.wpm}`,
    `- 准确率：${report.summary.accuracy}%`,
    `- 正确字符：${report.summary.correctChars} / ${report.summary.totalChars}`,
    `- 完成度：${report.summary.completionPercent}%`,
    `- 总按键次数：${report.summary.totalKeystrokes ?? 0}`,
    `- 按键错误次数：${report.summary.errorCount}`,
    `- 退格次数：${report.summary.backspaceCount}`,
    `- 最终安全距离：${report.summary.finalSafeDistance}%（小偷位置减去警察位置，越小越危险）`,
    '',
    '## 高频错误模式（期望字符 → 实际按键）',
  ]

  if (report.errorPatterns.length === 0) {
    lines.push('- 无')
  } else {
    for (const item of report.errorPatterns.slice(0, 20)) {
      lines.push(`- \`${displayChar(item.expected)}\` → \`${displayChar(item.typed)}\`：${item.count} 次`)
    }
  }

  lines.push('', '## 容易打错的字符')
  if (report.difficultCharacters.length === 0) {
    lines.push('- 无')
  } else {
    for (const item of report.difficultCharacters.slice(0, 15)) {
      lines.push(`- \`${displayChar(item.char)}\`：${item.errorCount} 次`)
    }
  }

  lines.push('', '## 错误明细（全部记录）')
  if (report.errors.length === 0) {
    lines.push('- 无')
  } else {
    for (const error of report.errors) {
      lines.push(
        `- 位置 ${error.position + 1}，第 ${error.timeSeconds}s：期望 \`${displayChar(error.expected)}\`，实际 \`${displayChar(error.typed)}\`，上下文：\`${error.context}\``,
      )
    }
  }

  lines.push('', '## 给 AI 的分析提示', '', '```text', report.aiPromptSuggestion, '```', '')

  return lines.join('\n')
}

export function reportToJson(report: ErrorReport) {
  return JSON.stringify(report, null, 2)
}

function displayChar(char: string) {
  if (char === ' ') return '(空格)'
  if (char === '\n') return '(换行)'
  if (char === '\t') return '(制表符)'
  return char
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export async function saveReportFile(report: ErrorReport, format: 'json' | 'markdown') {
  const timestamp = report.meta.generatedAt.replace(/[:.]/g, '-')
  const extension = format === 'json' ? 'json' : 'md'
  const filename = `typing-report-${timestamp}.${extension}`
  const content = format === 'json' ? reportToJson(report) : reportToMarkdown(report)
  const mimeType = format === 'json' ? 'application/json' : 'text/markdown'
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })

  const savePicker = window.showSaveFilePicker
  if (savePicker) {
    try {
      const handle = await savePicker({
        suggestedName: filename,
        types: [
          {
            description: format === 'json' ? 'JSON Report' : 'Markdown Report',
            accept: {
              [mimeType]: [`.${extension}`],
            },
          },
        ],
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return { saved: true, filename: handle.name }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return { saved: false, filename }
      }
    }
  }

  downloadBlob(blob, filename)
  return { saved: true, filename }
}

export async function copyReportToClipboard(report: ErrorReport) {
  const markdown = reportToMarkdown(report)
  await navigator.clipboard.writeText(markdown)
  return markdown
}

declare global {
  interface Window {
    showSaveFilePicker?: (options?: {
      suggestedName?: string
      types?: Array<{
        description?: string
        accept: Record<string, string[]>
      }>
    }) => Promise<FileSystemFileHandle>
  }
}

interface FileSystemFileHandle {
  name: string
  createWritable: () => Promise<FileSystemWritableFileStream>
}

interface FileSystemWritableFileStream {
  write: (data: Blob | string) => Promise<void>
  close: () => Promise<void>
}
