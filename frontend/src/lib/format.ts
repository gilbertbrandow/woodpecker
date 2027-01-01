import { formatNumber } from './utils'

function trimmed(value: number, digits: number): string {
  const rounded = parseFloat(value.toFixed(digits))
  return String(rounded === 0 ? 0 : rounded)
}

function sign(value: number): string {
  return value > 0 ? '+' : ''
}

export function formatDecimal(value: number, digits = 1): string {
  return trimmed(value, digits)
}

export function formatSignedDecimal(value: number, digits = 1): string {
  const text = trimmed(value, digits)
  return `${sign(parseFloat(text))}${text}`
}

export function formatPercent(value: number, digits = 1): string {
  return `${trimmed(value, digits)}%`
}

export function formatSignedPercent(value: number, digits = 1): string {
  const text = trimmed(value, digits)
  return `${sign(parseFloat(text))}${text}%`
}

function twoDigits(n: number): string {
  return String(n).padStart(2, '0')
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${twoDigits(whole % 60)}`
}

export function formatClockMs(ms: number): string {
  return formatClock(ms / 1000)
}

export function formatSignedClockMs(ms: number): string {
  const seconds = Math.sign(ms) * Math.round(Math.abs(ms) / 1000)
  const text = formatClock(Math.abs(seconds))
  if (seconds > 0) return `+${text}`
  if (seconds < 0) return `-${text}`
  return text
}

export function formatTimer(tenths: number, showTenths = true): string {
  const whole = Math.floor(Math.min(Math.max(0, tenths), 6_000))
  const clock = `${Math.floor(whole / 600)}:${twoDigits(Math.floor((whole % 600) / 10))}`
  return showTenths ? `${clock}.${whole % 10}` : clock
}

export function formatIsoDay(date: Date): string {
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`
}

export interface PuzzleTally {
  held: string
  target: string | null
}

export function puzzleTally(held: number, target: number): PuzzleTally {
  return {
    held: formatNumber(held),
    target: held === target ? null : `/ ${formatNumber(target)}`,
  }
}
