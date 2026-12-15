import { ArrowRight, CheckCircle2, PlayCircle } from 'lucide-react'
import { useState } from 'react'
import ModalShell from '../dispatcher/ModalShell'
import Spinner from '../Spinner'
import { transitionTrip } from '../../api/trips.api'
import { formatServiceDate, formatServiceTime } from '../../utils/time'
import { getApiErrorMessage, getConflictMessage } from '../../utils/errors'

export default function DriverTransitionDialog({ trip, targetStatus, onClose, onCompleted }) {
  const [submitting, setSubmitting] = useState(false); const [error, setError] = useState('')
  const completing = targetStatus === 'COMPLETED'
  async function confirm() { setSubmitting(true); setError(''); try { await onCompleted(await transitionTrip(trip.id, { status: targetStatus, version: trip.version })) } catch (requestError) { setError(requestError.response?.status === 409 ? getConflictMessage(requestError) : getApiErrorMessage(requestError, `Trip could not be ${completing ? 'completed' : 'started'}.`)) } finally { setSubmitting(false) } }
  return <ModalShell title={completing ? 'Complete trip' : 'Start trip'} onClose={onClose}><div className="driver-transition-dialog"><div className="driver-transition-icon">{completing ? <CheckCircle2 size={24} /> : <PlayCircle size={24} />}</div><p className="driver-transition-question">{completing ? 'Complete this trip?' : 'Start this trip?'}</p><p className="driver-transition-copy">{trip.reference} · {trip.pickup} to {trip.dropoff}</p><div className="driver-transition-schedule"><span>Planned pickup</span><strong>{formatServiceDate(trip.scheduledStart)} · {formatServiceTime(trip.scheduledStart)}</strong></div></div>{error && <div className="form-error driver-transition-error" role="alert">{error}</div>}<div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Keep trip</button><button className="button-primary modal-submit" type="button" disabled={submitting} onClick={confirm}>{submitting ? <Spinner /> : <>{completing ? 'Complete trip' : 'Start trip'} <ArrowRight size={16} /></>}</button></div></ModalShell>
}
