import { CalendarClock, CarFront, Eye, MapPin, Users } from 'lucide-react'
import TripStatusBadge from '../dispatcher/TripStatusBadge'
import { formatServiceDate, formatServiceTime } from '../../utils/time'

export default function DriverTripCard({ trip, onView, onTransition }) {
  return <article className="driver-trip-card">
    <div className="driver-trip-card-header"><button className="reference-button" type="button" onClick={() => onView(trip)}>{trip.reference}</button><TripStatusBadge status={trip.status} /></div>
    <div className="driver-trip-route"><div><MapPin size={15} /><strong>{trip.pickup}</strong></div><span className="route-arrow">→</span><div><MapPin size={15} /><strong>{trip.dropoff}</strong></div></div>
    <div className="driver-trip-meta"><span><CalendarClock size={15} />{formatServiceDate(trip.scheduledStart)} · {formatServiceTime(trip.scheduledStart)}</span><span><Users size={15} />{trip.passengerCount} passenger{trip.passengerCount === 1 ? '' : 's'}</span><span><CarFront size={15} />{trip.vehicle?.registrationNumber || 'Vehicle unavailable'}</span></div>
    <div className="driver-trip-footer"><span className="driver-trip-end">Ends {formatServiceDate(trip.estimatedEnd)} · {formatServiceTime(trip.estimatedEnd)}</span><div className="driver-trip-actions"><button className="icon-button" type="button" aria-label={`View ${trip.reference}`} onClick={() => onView(trip)}><Eye size={16} /></button>{trip.status === 'ASSIGNED' && <button className="button-primary small-button" type="button" onClick={() => onTransition(trip, 'IN_PROGRESS')}>Start trip</button>}{trip.status === 'IN_PROGRESS' && <button className="button-primary small-button" type="button" onClick={() => onTransition(trip, 'COMPLETED')}>Complete trip</button>}</div></div>
  </article>
}
