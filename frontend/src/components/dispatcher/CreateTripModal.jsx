import { ArrowRight, MapPin, Users } from 'lucide-react'
import { useState } from 'react'
import ModalShell from './ModalShell'
import Spinner from '../Spinner'
import Input from '../forms/Input'
import DateInput from '../forms/DateInput'
import TimeInput from '../forms/TimeInput'
import { createTrip } from '../../api/trips.api'
import { isValidDate, toColomboTimestamp } from '../../utils/time'
import { getApiErrorMessage } from '../../utils/errors'

const initialForm = { pickup: '', dropoff: '', passengerCount: '1', serviceDate: '', pickupTime: '', endDate: '', endTime: '' }

export default function CreateTripModal({ onClose, onCreated }) {
  const [form, setForm] = useState(initialForm)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  async function submit(event) {
    event.preventDefault()
    const passengers = Number(form.passengerCount)
    const start = form.serviceDate && form.pickupTime ? toColomboTimestamp(form.serviceDate, form.pickupTime) : ''
    const endDate = form.endDate || form.serviceDate
    const end = endDate && form.endTime ? toColomboTimestamp(endDate, form.endTime) : ''
    if (!form.pickup.trim() || !form.dropoff.trim()) return setError('Pickup and destination are required.')
    if (!Number.isInteger(passengers) || passengers < 1) return setError('Passenger count must be a positive whole number.')
    if (!isValidDate(form.serviceDate) || !form.pickupTime || !isValidDate(endDate) || !form.endTime) return setError('Enter a valid service date and time range.')
    if (new Date(end) <= new Date(start)) return setError('Estimated end must be later than planned pickup.')
    setError('')
    setSubmitting(true)
    try {
      await onCreated(await createTrip({ pickup: form.pickup.trim(), dropoff: form.dropoff.trim(), passengerCount: passengers, scheduledStart: start, estimatedEnd: end }))
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Trip could not be created.'))
    } finally {
      setSubmitting(false)
    }
  }

  return <ModalShell title="Create trip" onClose={onClose}>
    <form className="modal-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        <label className="form-field"><span>Pickup location</span><Input icon={MapPin} autoFocus value={form.pickup} onChange={(event) => update('pickup', event.target.value)} placeholder="e.g. Colombo Fort" /></label>
        <label className="form-field"><span>Destination</span><Input icon={MapPin} value={form.dropoff} onChange={(event) => update('dropoff', event.target.value)} placeholder="e.g. Airport" /></label>
      </div>
      <div className="passenger-row">
        <label className="form-field passenger-field"><span>Passengers</span><Input icon={Users} type="number" min="1" step="1" value={form.passengerCount} onChange={(event) => update('passengerCount', event.target.value)} /></label>
      </div>
      <div className="schedule-divider"><span>Pickup schedule</span></div>
      <div className="form-grid schedule-grid">
        <label className="form-field"><span>Pickup date</span><DateInput label="Pickup date" value={form.serviceDate} onChange={(event) => { update('serviceDate', event.target.value); if (!form.endDate) update('endDate', event.target.value) }} /></label>
        <label className="form-field"><span>Pickup time</span><TimeInput label="Pickup time" value={form.pickupTime} onChange={(event) => update('pickupTime', event.target.value)} /></label>
      </div>
      <p className="timezone-note">All times use Asia/Colombo (24-hour HH:MM).</p>
      <div className="schedule-divider"><span>Estimated end</span></div>
      <div className="form-grid schedule-grid">
        <label className="form-field"><span>End date</span><DateInput label="End date" value={form.endDate || form.serviceDate} onChange={(event) => update('endDate', event.target.value)} /></label>
        <label className="form-field"><span>End time</span><TimeInput label="End time" value={form.endTime} onChange={(event) => update('endTime', event.target.value)} /></label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="button-primary modal-submit" type="submit" disabled={submitting}>{submitting ? <Spinner /> : <>Create trip <ArrowRight size={16} /></>}</button></div>
    </form>
  </ModalShell>
}
