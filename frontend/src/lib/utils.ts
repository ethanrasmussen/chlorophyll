import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { formatDistanceToNow, format, isToday, isYesterday, isWithinInterval, subDays } from 'date-fns'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function relativeTime(dateStr: string): string {
  return formatDistanceToNow(new Date(dateStr), { addSuffix: true })
}

export function conversationDateGroup(dateStr: string): string {
  const date = new Date(dateStr)
  if (isToday(date)) return 'Today'
  if (isYesterday(date)) return 'Yesterday'
  if (isWithinInterval(date, { start: subDays(new Date(), 7), end: new Date() })) return 'Last 7 Days'
  if (isWithinInterval(date, { start: subDays(new Date(), 30), end: new Date() })) return 'Last 30 Days'
  return 'Older'
}

export function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str
  const truncated = str.slice(0, maxLen)
  const lastSpace = truncated.lastIndexOf(' ')
  return (lastSpace > maxLen * 0.7 ? truncated.slice(0, lastSpace) : truncated) + '…'
}

export function formatAbsoluteTime(dateStr: string): string {
  return format(new Date(dateStr), 'MMM d, yyyy h:mm a')
}

export type DateGroup = 'Today' | 'Yesterday' | 'Last 7 Days' | 'Last 30 Days' | 'Older'

export const DATE_GROUP_ORDER: DateGroup[] = [
  'Today', 'Yesterday', 'Last 7 Days', 'Last 30 Days', 'Older'
]
