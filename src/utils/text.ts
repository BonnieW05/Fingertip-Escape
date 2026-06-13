export const CUSTOM_TEXT_STORAGE_KEY = 'type-to-escape-custom-text'
export const MIN_TEXT_LENGTH = 20
export const MAX_TEXT_LENGTH = 3000

export function normalizeCustomText(raw: string) {
  return raw.replace(/\r\n/g, '\n').trim()
}

export function validateCustomText(text: string) {
  const normalized = normalizeCustomText(text)

  if (normalized.length < MIN_TEXT_LENGTH) {
    return {
      valid: false,
      normalized,
      error: `文本至少需要 ${MIN_TEXT_LENGTH} 个字符`,
    }
  }

  if (normalized.length > MAX_TEXT_LENGTH) {
    return {
      valid: false,
      normalized,
      error: `文本不能超过 ${MAX_TEXT_LENGTH} 个字符`,
    }
  }

  return { valid: true, normalized, error: '' }
}

export function getConfirmedIndex(target: string, typed: string) {
  let index = 0
  const limit = Math.min(target.length, typed.length)

  while (index < limit && target[index] === typed[index]) {
    index += 1
  }

  return index
}

export function getPassagePreview(text: string, maxLength = 72) {
  const compact = text.replace(/\s+/g, ' ').trim()
  if (compact.length <= maxLength) return compact
  return `${compact.slice(0, maxLength)}...`
}
