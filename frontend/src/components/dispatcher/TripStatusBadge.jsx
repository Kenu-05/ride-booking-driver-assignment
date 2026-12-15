const statusClass = { REQUESTED: 'status-requested', ASSIGNED: 'status-assigned', IN_PROGRESS: 'status-progress', COMPLETED: 'status-completed', CANCELLED: 'status-cancelled' }
export default function TripStatusBadge({ status }) { return <span className={`status-badge ${statusClass[status] || 'status-requested'}`}>{status?.replace('_', ' ')}</span> }
