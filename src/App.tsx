import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  Clock,
  Download,
  FileText,
  Gauge,
  Keyboard,
  Palette,
  Play,
  RotateCcw,
  Settings,
  Shuffle,
  Target,
} from 'lucide-react'
import { DIFFICULTY_CONFIG, DIFFICULTY_KEYS } from './data/difficulty'
import type { DifficultyKey } from './data/difficulty'
import { TEXT_PASSAGES } from './data/passages'
import type { CharState, GameResult, GameStats, GameStatus, TextSource, TypingMode } from './types'
import type { ErrorReport, TypingErrorEvent } from './utils/report'
import {
  buildErrorReport,
  copyReportToClipboard,
  getErrorContext,
  saveReportFile,
} from './utils/report'
import {
  CUSTOM_TEXT_STORAGE_KEY,
  getConfirmedIndex,
  getPassagePreview,
  MAX_TEXT_LENGTH,
  MIN_TEXT_LENGTH,
  normalizeCustomText,
  validateCustomText,
} from './utils/text'
import { loadTheme, saveTheme, THEMES } from './themes'
import type { ThemeId } from './themes/types'
import './App.css'
import './themes/themes.css'

const SPEED_CHECK_INTERVAL = 3000
const THIEF_START = 25
const POLICE_START = 0
const FINISH_LINE = 90

const INITIAL_STATS: GameStats = {
  wpm: 0,
  accuracy: 0,
  timeElapsed: 0,
  correctChars: 0,
  totalChars: 0,
  totalKeystrokes: 0,
}

function calculateThiefPosition(correctChars: number, totalChars: number) {
  const progress = totalChars > 0 ? correctChars / totalChars : 0
  return THIEF_START + progress * (FINISH_LINE - THIEF_START)
}

function createClassicChars(passage: string): CharState[] {
  return passage.split('').map((char, index) => ({
    char,
    status: index === 0 ? 'current' : 'pending',
    index,
  }))
}

function loadSavedCustomText() {
  try {
    return localStorage.getItem(CUSTOM_TEXT_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function App() {
  const [status, setStatus] = useState<GameStatus>('idle')
  const [difficulty, setDifficulty] = useState<DifficultyKey>('easy')
  const [textSource, setTextSource] = useState<TextSource>('random')
  const [typingMode, setTypingMode] = useState<TypingMode>('classic')
  const [selectedPassageId, setSelectedPassageId] = useState(TEXT_PASSAGES[0].id)
  const [customText, setCustomText] = useState(loadSavedCustomText)
  const [textError, setTextError] = useState('')

  const [text, setText] = useState('')
  const [chars, setChars] = useState<CharState[]>([])
  const [typedInput, setTypedInput] = useState('')
  const [currentIndex, setCurrentIndex] = useState(0)
  const [totalKeystrokes, setTotalKeystrokes] = useState(0)

  const [policePosition, setPolicePosition] = useState(POLICE_START)
  const [thiefPosition, setThiefPosition] = useState(THIEF_START)
  const [timeElapsed, setTimeElapsed] = useState(0)
  const [stats, setStats] = useState<GameStats>(INITIAL_STATS)
  const [result, setResult] = useState<GameResult>(null)
  const [errorReport, setErrorReport] = useState<ErrorReport | null>(null)
  const [reportMessage, setReportMessage] = useState('')
  const [activePassageTitle, setActivePassageTitle] = useState('')
  const [theme, setTheme] = useState<ThemeId>(loadTheme)

  const themeConfig = THEMES.find((t) => t.id === theme) ?? THEMES[0]

  const errorsRef = useRef<TypingErrorEvent[]>([])
  const backspaceCountRef = useRef(0)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const policeRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLDivElement>(null)

  const config = DIFFICULTY_CONFIG[difficulty]
  const confirmedIndex = typingMode === 'real' ? getConfirmedIndex(text, typedInput) : currentIndex

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (policeRef.current) {
      clearInterval(policeRef.current)
      policeRef.current = null
    }
  }, [])

  const resolvePassage = useCallback(() => {
    if (textSource === 'random') {
      const passage = TEXT_PASSAGES[Math.floor(Math.random() * TEXT_PASSAGES.length)]
      return { text: passage.text, title: passage.title }
    }

    if (textSource === 'preset') {
      const passage = TEXT_PASSAGES.find((item) => item.id === selectedPassageId) ?? TEXT_PASSAGES[0]
      return { text: passage.text, title: passage.title }
    }

    const validation = validateCustomText(customText)
    if (!validation.valid) {
      setTextError(validation.error)
      return null
    }

    return { text: validation.normalized, title: '自定义文本' }
  }, [textSource, selectedPassageId, customText])

  const recordError = useCallback(
    (position: number, expected: string, typed: string) => {
      errorsRef.current.push({
        position,
        expected,
        typed,
        context: getErrorContext(text, position),
        timeSeconds: timeElapsed,
      })
    },
    [text, timeElapsed],
  )

  const finishGame = useCallback(
    (
      caught: boolean,
      options?: {
        correctCount?: number
        total?: number
        elapsed?: number
        keystrokes?: number
        thiefPos?: number
        policePos?: number
      },
    ) => {
      setStatus('finished')
      setResult(caught ? 'caught' : 'escaped')
      clearTimers()

      const correctCount =
        options?.correctCount ??
        (typingMode === 'real'
          ? getConfirmedIndex(text, typedInput)
          : chars.filter((c) => c.status === 'correct').length)
      const total = options?.total ?? text.length
      const elapsed = options?.elapsed ?? timeElapsed
      const keystrokes = options?.keystrokes ?? totalKeystrokes
      const thiefPos = options?.thiefPos ?? thiefPosition
      const policePos = options?.policePos ?? policePosition
      const finalSafeDistance = Math.max(0, Math.round(thiefPos - policePos))
      const completionPercent = total > 0 ? Math.round((correctCount / total) * 100) : 0
      const minutes = elapsed / 60
      const wpm = minutes > 0 ? Math.round(correctCount / 5 / minutes) : 0
      const accuracy =
        typingMode === 'real'
          ? keystrokes > 0
            ? Math.round((correctCount / keystrokes) * 100)
            : 0
          : total > 0
            ? Math.round((correctCount / total) * 100)
            : 0

      const finalStats: GameStats = {
        wpm,
        accuracy,
        timeElapsed: elapsed,
        correctChars: correctCount,
        totalChars: total,
        totalKeystrokes: keystrokes,
        backspaceCount: backspaceCountRef.current,
        errorCount: errorsRef.current.length,
        completionPercent,
        finalSafeDistance,
      }

      setStats(finalStats)
      setErrorReport(
        buildErrorReport({
          errors: errorsRef.current,
          backspaceCount: backspaceCountRef.current,
          stats: finalStats,
          result: caught ? 'caught' : 'escaped',
          difficulty,
          typingMode,
          textSource,
          passageTitle: activePassageTitle,
          completionPercent,
          finalSafeDistance,
        }),
      )
      setReportMessage('')
    },
    [
      typingMode,
      text,
      typedInput,
      chars,
      timeElapsed,
      totalKeystrokes,
      thiefPosition,
      policePosition,
      clearTimers,
      difficulty,
      textSource,
      activePassageTitle,
    ],
  )

  const initGame = useCallback(
    (passage: string) => {
      setText(passage)
      setChars(createClassicChars(passage))
      setTypedInput('')
      setCurrentIndex(0)
      setTotalKeystrokes(0)
      setPolicePosition(POLICE_START)
      setThiefPosition(THIEF_START)
      setTimeElapsed(0)
      setResult(null)
      setStats(INITIAL_STATS)
      setTextError('')
      setErrorReport(null)
      setReportMessage('')
      errorsRef.current = []
      backspaceCountRef.current = 0
    },
    [],
  )

  const startGame = useCallback(() => {
    const resolved = resolvePassage()
    if (!resolved) return

    setActivePassageTitle(resolved.title)
    initGame(resolved.text)
    setStatus('playing')

    timerRef.current = setInterval(() => {
      setTimeElapsed((prev) => prev + 1)
    }, 1000)

    policeRef.current = setInterval(() => {
      setPolicePosition((prev) => Math.min(prev + config.policeSpeed / 20, FINISH_LINE))
    }, 200)

    containerRef.current?.focus()
  }, [resolvePassage, initGame, config.policeSpeed])

  const resetGame = useCallback(() => {
    clearTimers()
    setStatus('idle')
    setResult(null)
    setTextError('')
    setErrorReport(null)
    setReportMessage('')
    errorsRef.current = []
    backspaceCountRef.current = 0
  }, [clearTimers])

  const updateThiefPosition = useCallback(
    (correctCount: number, totalChars: number) => {
      setThiefPosition(calculateThiefPosition(correctCount, totalChars))
    },
    [],
  )

  const getCompletion = useCallback(() => {
    const correctCount =
      typingMode === 'real' ? getConfirmedIndex(text, typedInput) : chars.filter((c) => c.status === 'correct').length
    return text.length > 0 ? Math.round((correctCount / text.length) * 100) : 0
  }, [typingMode, text, typedInput, chars])

  const getSafeDistance = () => Math.max(0, Math.round(thiefPosition - policePosition))

  const handleClassicKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const currentChar = chars[currentIndex]
      if (!currentChar) return

      event.preventDefault()
      const isCorrect = event.key === currentChar.char

      setChars((prev) => {
        const next = [...prev]
        next[currentIndex] = {
          ...next[currentIndex],
          status: isCorrect ? 'correct' : 'incorrect',
        }
        if (currentIndex + 1 < next.length) {
          next[currentIndex + 1] = {
            ...next[currentIndex + 1],
            status: 'current',
          }
        }
        return next
      })

      setTotalKeystrokes((prev) => prev + 1)

      if (!isCorrect) {
        recordError(currentIndex, currentChar.char, event.key)
      }

      if (isCorrect) {
        const nextIndex = currentIndex + 1
        setCurrentIndex(nextIndex)

        const correctCount =
          chars.filter((c, i) => i <= currentIndex && c.status === 'correct').length + 1
        updateThiefPosition(correctCount, chars.length)

        if (nextIndex >= chars.length) {
          setTimeout(() => finishGame(false), 100)
        }
      }
    },
    [chars, currentIndex, finishGame, updateThiefPosition, recordError],
  )

  const handleRealKeyDown = useCallback(
    (event: KeyboardEvent) => {
      event.preventDefault()

      if (event.key === 'Backspace') {
        backspaceCountRef.current += 1
        setTypedInput((prev) => {
          const next = prev.slice(0, -1)
          updateThiefPosition(getConfirmedIndex(text, next), text.length)
          return next
        })
        return
      }

      if (event.key.length !== 1) return

      setTotalKeystrokes((prev) => prev + 1)
      setTypedInput((prev) => {
        const position = prev.length
        const expected = text[position] ?? ''
        if (event.key !== expected) {
          recordError(position, expected, event.key)
        }

        const next = prev + event.key
        const confirmed = getConfirmedIndex(text, next)
        updateThiefPosition(confirmed, text.length)

        if (confirmed >= text.length) {
          setTimeout(() => finishGame(false, { correctCount: confirmed, total: text.length }), 100)
        }

        return next
      })
    },
    [text, finishGame, updateThiefPosition, recordError],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (status !== 'playing') return

      if (typingMode === 'real') {
        handleRealKeyDown(event)
      } else {
        handleClassicKeyDown(event)
      }
    },
    [status, typingMode, handleRealKeyDown, handleClassicKeyDown],
  )

  const blockClipboard = useCallback((event: Event) => {
    event.preventDefault()
  }, [])

  useEffect(() => {
    if (status !== 'playing') return

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('copy', blockClipboard)
    document.addEventListener('paste', blockClipboard)
    document.addEventListener('cut', blockClipboard)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('copy', blockClipboard)
      document.removeEventListener('paste', blockClipboard)
      document.removeEventListener('cut', blockClipboard)
    }
  }, [status, handleKeyDown, blockClipboard])

  useEffect(() => {
    if (status === 'playing' && policePosition >= thiefPosition - 1) {
      finishGame(true)
    }
  }, [status, policePosition, thiefPosition, finishGame])

  useEffect(() => {
    if (status !== 'playing') return

    const speedCheck = setInterval(() => {
      const correctCount =
        typingMode === 'real' ? getConfirmedIndex(text, typedInput) : chars.filter((c) => c.status === 'correct').length
      const charsPerSecond = correctCount / (timeElapsed || 1)
      if (timeElapsed > 10 && charsPerSecond < config.minTypingSpeed / 60) {
        finishGame(true)
      }
    }, SPEED_CHECK_INTERVAL)

    return () => clearInterval(speedCheck)
  }, [status, typingMode, text, typedInput, chars, timeElapsed, config.minTypingSpeed, finishGame])

  useEffect(() => {
    if (status !== 'playing') return

    const scrollIndex = typingMode === 'real' ? confirmedIndex : currentIndex
    if (scrollIndex <= 0) return

    const container = textRef.current
    const el = container?.children[scrollIndex] as HTMLElement | undefined
    if (!container || !el) return

    const containerRect = container.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()
    const isAbove = elRect.top < containerRect.top + 4
    const isBelow = elRect.bottom > containerRect.bottom - 4

    if (isAbove || isBelow) {
      el.scrollIntoView({ behavior: 'auto', block: 'nearest' })
    }
  }, [confirmedIndex, currentIndex, status, typingMode])

  useEffect(() => {
    saveTheme(theme)
  }, [theme])

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_TEXT_STORAGE_KEY, customText)
    } catch {
      // ignore storage failures
    }
  }, [customText])

  useEffect(() => () => clearTimers(), [clearTimers])

  const customValidation = validateCustomText(customText)
  const canStart =
    textSource !== 'custom' || customValidation.valid

  const statusMessage =
    status === 'idle'
      ? '选择难度、文本和打字模式，然后点击开始游戏！'
      : status === 'playing'
        ? typingMode === 'real'
          ? '真实打字模式：打错的字会显示出来，用退格键删除后再继续。'
          : '闯关模式：快速准确地打字，必须完成所有文本才能到达终点！'
        : result === 'caught'
          ? '小偷被抓住了！'
          : '小偷成功逃脱！'

  const difficultyBadgeClass =
    difficulty === 'easy'
      ? 'badge-easy'
      : difficulty === 'medium'
        ? 'badge-medium'
        : difficulty === 'hard'
          ? 'badge-hard'
          : 'badge-hell'

  const renderClassicText = () =>
    chars.map((item, index) => (
      <span key={`${text}-${index}`} className={`character ${item.status}`}>
        {item.char === ' ' ? ' ' : item.char}
      </span>
    ))

  const renderRealText = () =>
    text.split('').map((targetChar, index) => {
      let status: CharState['status'] = 'pending'
      let displayChar = targetChar

      if (index < typedInput.length) {
        displayChar = typedInput[index]
        status = typedInput[index] === targetChar ? 'correct' : 'incorrect'
      } else if (index === typedInput.length) {
        status = 'current'
      }

      return (
        <span key={`${text}-${index}`} className={`character ${status}`}>
          {displayChar === ' ' ? ' ' : displayChar}
        </span>
      )
    })

  const liveAccuracy =
    typingMode === 'real' && totalKeystrokes > 0
      ? Math.round((confirmedIndex / totalKeystrokes) * 100)
      : getCompletion()

  const accuracyLabel = typingMode === 'real' ? '按键准确率' : '准确率'

  const handleSaveReport = async (format: 'json' | 'markdown') => {
    if (!errorReport) return
    const resultInfo = await saveReportFile(errorReport, format)
    if (resultInfo.saved) {
      setReportMessage(`报告已保存：${resultInfo.filename}`)
    } else {
      setReportMessage('已取消保存，报告仍保留在当前页面。')
    }
  }

  const handleCopyReport = async () => {
    if (!errorReport) return
    try {
      await copyReportToClipboard(errorReport)
      setReportMessage('报告已复制到剪贴板，可直接粘贴给 AI 分析。')
    } catch {
      setReportMessage('复制失败，请改用下载报告。')
    }
  }

  return (
    <div
      className="page"
      data-theme={theme}
      data-stats-layout={themeConfig.statsLayout}
      data-show-emoji={themeConfig.showEmoji ? '1' : '0'}
    >
      <div ref={containerRef} className="game-container" tabIndex={0}>
        <div className="top-bar">
          <span className="brand-mini">指尖逃亡</span>
          <div className="theme-picker">
            <Palette size={14} />
            <span className="theme-picker-label">主题</span>
            {THEMES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`theme-btn ${theme === item.id ? 'active' : ''}`}
                title={item.description}
                onClick={() => setTheme(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <header className="header">
          <h1>
            <span className="title-emoji">🚔 </span>
            指尖逃亡
            <span className="title-emoji"> 🏃‍♂️</span>
          </h1>
          <p>{statusMessage}</p>
        </header>

        {status === 'idle' && (
          <>
            <section className="settings-section">
              <div className="settings-label">
                <BookOpen size={20} />
                <span>选择文本：</span>
              </div>
              <div className="option-tabs">
                <button
                  type="button"
                  className={`option-tab ${textSource === 'random' ? 'active' : ''}`}
                  onClick={() => {
                    setTextSource('random')
                    setTextError('')
                  }}
                >
                  <Shuffle size={16} />
                  随机
                </button>
                <button
                  type="button"
                  className={`option-tab ${textSource === 'preset' ? 'active' : ''}`}
                  onClick={() => {
                    setTextSource('preset')
                    setTextError('')
                  }}
                >
                  <FileText size={16} />
                  选择文本
                </button>
                <button
                  type="button"
                  className={`option-tab ${textSource === 'custom' ? 'active' : ''}`}
                  onClick={() => {
                    setTextSource('custom')
                    setTextError('')
                  }}
                >
                  <Keyboard size={16} />
                  自定义
                </button>
              </div>

              {textSource === 'random' && (
                <p className="settings-hint">从内置 8 段英文文本中随机抽取一段。</p>
              )}

              {textSource === 'preset' && (
                <div className="passage-list">
                  {TEXT_PASSAGES.map((passage) => (
                    <button
                      key={passage.id}
                      type="button"
                      className={`passage-item ${selectedPassageId === passage.id ? 'active' : ''}`}
                      onClick={() => setSelectedPassageId(passage.id)}
                    >
                      <div className="passage-title">{passage.title}</div>
                      <div className="passage-preview">{getPassagePreview(passage.text)}</div>
                      <div className="passage-meta">{passage.text.length} 字符</div>
                    </button>
                  ))}
                </div>
              )}

              {textSource === 'custom' && (
                <div className="custom-text-panel">
                  <textarea
                    className="custom-text-input"
                    value={customText}
                    onChange={(event) => {
                      setCustomText(event.target.value)
                      setTextError('')
                    }}
                    placeholder="在这里粘贴或输入你想练习的文本..."
                    rows={6}
                  />
                  <div className="custom-text-footer">
                    <span className={customValidation.valid ? 'text-ok' : 'text-warn'}>
                      {normalizeCustomText(customText).length} / {MAX_TEXT_LENGTH} 字符
                      {!customValidation.valid && customValidation.error ? ` · ${customValidation.error}` : ''}
                    </span>
                    <span className="settings-hint-inline">至少 {MIN_TEXT_LENGTH} 字符，会自动保存到本地</span>
                  </div>
                </div>
              )}
            </section>

            <section className="settings-section">
              <div className="settings-label">
                <Keyboard size={20} />
                <span>打字模式：</span>
              </div>
              <div className="mode-selector">
                <button
                  type="button"
                  className={`mode-option ${typingMode === 'classic' ? 'active' : ''}`}
                  onClick={() => setTypingMode('classic')}
                >
                  <div className="mode-option-title">闯关模式</div>
                  <div className="mode-option-desc">打错不前进，直到输入正确字符才继续</div>
                </button>
                <button
                  type="button"
                  className={`mode-option ${typingMode === 'real' ? 'active' : ''}`}
                  onClick={() => setTypingMode('real')}
                >
                  <div className="mode-option-title">真实打字模式</div>
                  <div className="mode-option-desc">打错的字会显示，可用退格键删除，只有正确字符计入进度</div>
                </button>
              </div>
            </section>

            <section className="difficulty-section">
              <div className="difficulty-label">
                <Settings size={20} />
                <span>选择难度：</span>
              </div>
              <div className="speed-selector">
                {DIFFICULTY_KEYS.map((key) => {
                  const item = DIFFICULTY_CONFIG[key]
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`speed-option ${key} ${difficulty === key ? 'active' : ''}`}
                      onClick={() => setDifficulty(key)}
                    >
                      <div className="speed-option-label">{item.label}</div>
                      <div className="speed-option-desc">{item.description}</div>
                    </button>
                  )
                })}
              </div>
              <p className="difficulty-hint">
                当前设置：警察速度 {config.policeSpeed}/10，最低打字要求 {config.minTypingSpeed} 字符/分钟
              </p>
              {difficulty === 'hell' && (
                <div className="hell-warning">
                  <div>警察速度是困难模式的1.6倍！需要极快的打字速度才能逃脱！</div>
                </div>
              )}
            </section>
          </>
        )}

        <div className="actions">
          {status === 'idle' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={startGame}
              disabled={!canStart}
            >
              <Play size={20} />
              开始游戏
            </button>
          )}
          {(status === 'playing' || status === 'finished') && (
            <button type="button" className="btn btn-secondary" onClick={resetGame}>
              <RotateCcw size={20} />
              重新开始
            </button>
          )}
        </div>

        {textError && status === 'idle' && <p className="form-error">{textError}</p>}

        {status !== 'idle' && (
          <div className="play-layout">
            <div className="current-difficulty">
              <span className={`difficulty-badge ${difficultyBadgeClass}`}>
                当前难度：{config.label} · {typingMode === 'real' ? '真实打字模式' : '闯关模式'}
              </span>
            </div>

            <div className="stats-grid">
              <div className="stat-card stat-time">
                <div className="stat-header">
                  <Clock size={20} />
                  <span>时间</span>
                </div>
                <div className="stat-value">{timeElapsed}s</div>
              </div>
              <div className="stat-card stat-wpm">
                <div className="stat-header">
                  <Gauge size={20} />
                  <span>WPM</span>
                </div>
                <div className="stat-value">{status === 'finished' ? stats.wpm : 0}</div>
              </div>
              <div className="stat-card stat-accuracy">
                <div className="stat-header">
                  <Target size={20} />
                  <span>{accuracyLabel}</span>
                </div>
                <div className="stat-value">
                  {status === 'finished' ? `${stats.accuracy}%` : `${liveAccuracy}%`}
                </div>
              </div>
              <div className="stat-card stat-progress">
                <div className="stat-header">
                  <span>📝</span>
                  <span>进度</span>
                </div>
                <div className="stat-value">
                  {confirmedIndex}/{text.length}
                </div>
              </div>
              <div className="stat-card stat-completion">
                <div className="stat-header">
                  <span>📊</span>
                  <span>完成度</span>
                </div>
                <div className="stat-value">{getCompletion()}%</div>
              </div>
            </div>

            <section className="track-section">
              <div className="track">
                <div className="track-road" />
                <div className="track-marker start">🚩 起点</div>
                <div className="track-marker thief-start" style={{ left: `${THIEF_START}%` }}>
                  🏃‍♂️ 小偷起点
                </div>
                <div
                  className={`police ${difficulty === 'hell' ? 'police-hell' : ''}`}
                  style={{ left: `${Math.min(policePosition, FINISH_LINE)}%` }}
                />
                <div
                  className="thief"
                  style={{ left: `${Math.min(thiefPosition, FINISH_LINE)}%` }}
                />
                <div className="finish-line" style={{ left: `${FINISH_LINE}%` }} />
                <div className="track-marker finish" style={{ left: `${FINISH_LINE + 1}%` }}>
                  🏁 终点
                </div>
              </div>
              <p className="track-info">
                安全距离: {getSafeDistance()}%
                {getSafeDistance() < 15 && <span className="danger"> ⚠️ 危险！</span>}
                <span className="track-info-extra">警察速度: {config.policeSpeed}/10</span>
                {difficulty === 'hell' && <span className="hell-tag"> 🔥 地狱模式</span>}
              </p>
              <p className="track-note">
                注意：必须完成所有文本输入才能到达终点！当前完成度：{getCompletion()}%
                {typingMode === 'real' && ' · 支持退格键删除错字'}
              </p>
            </section>

            <div ref={textRef} className="text-display">
              {typingMode === 'real' ? renderRealText() : renderClassicText()}
            </div>
          </div>
        )}

        {status === 'finished' && (
          <section className={`game-over ${result === 'caught' ? 'caught' : 'escaped'}`}>
            <div className="game-over-icon">{result === 'caught' ? '🚔' : '🎉'}</div>
            <h2>{result === 'caught' ? '小偷被抓住了！' : '小偷成功逃脱！'}</h2>
            <p>
              难度：
              <span className={`result-difficulty ${difficulty}`}>{config.label}</span>
              <span className="result-mode"> · {typingMode === 'real' ? '真实打字模式' : '闯关模式'}</span>
              {difficulty === 'hell' && <span> 🔥</span>}
            </p>
            <div className="final-stats">
              <div>
                <div className="final-value">{stats.timeElapsed}s</div>
                <div className="final-label">用时</div>
              </div>
              <div>
                <div className="final-value">{stats.wpm}</div>
                <div className="final-label">WPM</div>
              </div>
              <div>
                <div className="final-value">{stats.accuracy}%</div>
                <div className="final-label">{accuracyLabel}</div>
              </div>
              <div>
                <div className="final-value">
                  {stats.correctChars}/{stats.totalChars}
                </div>
                <div className="final-label">正确字符</div>
              </div>
              <div>
                <div className="final-value">{stats.finalSafeDistance ?? 0}%</div>
                <div className="final-label">最终安全距离</div>
              </div>
            </div>
            {typingMode === 'real' && (
              <p className="final-extra">
                总按键 {stats.totalKeystrokes ?? 0} 次 · 错误 {stats.errorCount ?? 0} 次 · 退格 {stats.backspaceCount ?? 0} 次 · 完成度 {stats.completionPercent ?? 0}%
              </p>
            )}
            {typingMode === 'real' && (
              <p className="final-note">
                真实打字模式下，准确率 = 正确字符 / 总按键次数；完成度 = 正确字符 / 文本总长度。
              </p>
            )}
            {errorReport && (
              <section className="report-panel">
                <h3>错误分析报告</h3>
                <p className="report-summary">
                  本局记录 {errorReport.summary.errorCount} 次按键错误，退格 {errorReport.summary.backspaceCount} 次。
                  {errorReport.errorPatterns.length > 0 && (
                    <>
                      {' '}最常见错误：
                      {errorReport.errorPatterns.slice(0, 3).map((item) => (
                        <span key={`${item.expected}-${item.typed}`} className="report-tag">
                          {item.expected === ' ' ? '(空格)' : item.expected}→{item.typed === ' ' ? '(空格)' : item.typed} ×{item.count}
                        </span>
                      ))}
                    </>
                  )}
                </p>
                <div className="report-actions">
                  <button type="button" className="btn btn-report" onClick={() => handleSaveReport('markdown')}>
                    <Download size={18} />
                    保存 Markdown 报告
                  </button>
                  <button type="button" className="btn btn-report" onClick={() => handleSaveReport('json')}>
                    <FileText size={18} />
                    保存 JSON 报告
                  </button>
                  <button type="button" className="btn btn-report-secondary" onClick={handleCopyReport}>
                    复制给 AI 分析
                  </button>
                </div>
                <p className="report-hint">
                  报告仅保留在当前页面。点击保存可选择路径下载；不保存并点「重新开始」后报告会自动销毁。
                </p>
                {reportMessage && <p className="report-message">{reportMessage}</p>}
              </section>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

export default App
