const SERVICE_TIMEZONE = 'Asia/Colombo'
const dateFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: SERVICE_TIMEZONE, day: '2-digit', month: 'short', year: 'numeric' })
const timeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: SERVICE_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false })

export function formatServiceDate(value) { return value ? dateFormatter.format(new Date(value)) : '—' }
export function formatServiceTime(value) { return value ? `${timeFormatter.format(new Date(value))} Colombo` : '—' }
export function serviceDateValue(value) { if (!value) return ''; return new Intl.DateTimeFormat('en-CA', { timeZone: SERVICE_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value)) }
export function toColomboTimestamp(date, time) { return new Date(`${date}T${time}:00+05:30`).toISOString() }
export function splitDateTime(value) { return { date: serviceDateValue(value), time: value ? timeFormatter.format(new Date(value)) : '' } }
export function isValidDate(value) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const date = new Date(`${value}T00:00:00Z`); return date.toISOString().slice(0, 10) === value }
export { SERVICE_TIMEZONE }
