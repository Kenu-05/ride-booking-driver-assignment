import { Clock3 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

function validTime(value) { const match = /^(\d{2}):(\d{2})$/.exec(value.trim()); return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 }

export default function TimeInput({ value, onChange, id, name, label }) {
  const pickerRef = useRef(null)
  const [text, setText] = useState(value || '')
  useEffect(() => { let active = true; Promise.resolve().then(() => { if (active) setText(value || '') }); return () => { active = false } }, [value])
  return <span className="date-time-control">
    <input aria-label={label} id={id} name={name} className="date-time-text" inputMode="numeric" autoComplete="off" pattern="[0-2][0-9]:[0-5][0-9]" value={text} placeholder="HH:MM" onChange={(event) => { const next = event.target.value; setText(next); if (validTime(next)) onChange({ target: { value: next } }) }} onBlur={() => setText(value || '')} />
    <button className="date-time-picker-button" type="button" aria-label={`Open ${label || 'time'} picker`} onClick={() => pickerRef.current?.showPicker?.() || pickerRef.current?.click()}><Clock3 size={17} aria-hidden="true" /></button>
    <input ref={pickerRef} className="date-time-native-picker" type="time" step="60" tabIndex="-1" aria-hidden="true" value={value} onChange={(event) => onChange(event)} />
  </span>
}
