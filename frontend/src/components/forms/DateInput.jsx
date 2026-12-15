import { CalendarDays } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

function displayDate(value) {
  if (!value) return ''
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}/${month}/${year}` : ''
}

function parseDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim())
  if (!match) return ''
  const [, day, month, year] = match
  const candidate = `${year}-${month}-${day}`
  const date = new Date(`${candidate}T00:00:00Z`)
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) && date.getUTCDate() === Number(day) ? candidate : ''
}

export default function DateInput({ value, onChange, id, name, label }) {
  const pickerRef = useRef(null)
  const [text, setText] = useState(displayDate(value))
  useEffect(() => { let active = true; Promise.resolve().then(() => { if (active) setText(displayDate(value)) }); return () => { active = false } }, [value])
  function commit(nextText) { const parsed = parseDate(nextText); if (parsed) onChange({ target: { value: parsed } }) }
  return <span className="date-time-control">
    <input aria-label={label} id={id} name={name} className="date-time-text" inputMode="numeric" autoComplete="off" value={text} placeholder="DD/MM/YYYY" onChange={(event) => { setText(event.target.value); commit(event.target.value) }} onBlur={() => setText(displayDate(value))} />
    <button className="date-time-picker-button" type="button" aria-label={`Open ${label || 'date'} picker`} onClick={() => pickerRef.current?.showPicker?.() || pickerRef.current?.click()}><CalendarDays size={17} aria-hidden="true" /></button>
    <input ref={pickerRef} className="date-time-native-picker" type="date" tabIndex="-1" aria-hidden="true" value={value} onChange={(event) => onChange(event)} />
  </span>
}
