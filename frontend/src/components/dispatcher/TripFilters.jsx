import { Filter, RotateCcw, Search } from 'lucide-react'
import Input from '../forms/Input'
import DateInput from '../forms/DateInput'

export default function TripFilters({ filters, onChange, onClear, onRefresh, isLoading }) {
  return <div className="filters-card">
    <div className="filters-heading"><div><Filter size={17} /><span>Filter dispatch board</span></div><button className="text-button" type="button" onClick={onRefresh} disabled={isLoading}><RotateCcw size={15} className={isLoading ? 'spin-icon' : ''} />Refresh</button></div>
    <div className="filters-row">
      <label className="filter-field"><span>Status</span><select value={filters.status} onChange={(event) => onChange({ status: event.target.value })}><option value="">All statuses</option><option value="REQUESTED">Requested</option><option value="ASSIGNED">Assigned</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select></label>
      <label className="filter-field"><span>Service date</span><DateInput label="Service date" value={filters.date} onChange={(event) => onChange({ date: event.target.value })} /></label>
      <label className="filter-field search-field"><span>Search trips</span><Input icon={Search} type="search" placeholder="Reference, pickup, destination" value={filters.search} onChange={(event) => onChange({ search: event.target.value })} /></label>
      <button className="clear-button" type="button" onClick={onClear}>Clear filters</button>
    </div>
  </div>
}
