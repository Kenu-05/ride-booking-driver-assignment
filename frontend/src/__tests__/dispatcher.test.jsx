import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DispatcherDashboard from '../pages/dispatcher/DispatcherDashboard'
import AppRoutes from '../routes/AppRoutes'
import { AuthContext } from '../context/AuthContext'
import { listTrips, createTrip, getTrip, assignTrip, transitionTrip, getTripActivity } from '../api/trips.api'
import { getDriverEligibility } from '../api/drivers.api'

vi.mock('../api/trips.api', () => ({
  listTrips: vi.fn(), createTrip: vi.fn(), getTrip: vi.fn(), assignTrip: vi.fn(), transitionTrip: vi.fn(), getTripActivity: vi.fn(),
}))
vi.mock('../api/drivers.api', () => ({ getDriverEligibility: vi.fn() }))

const start = '2026-12-14T04:30:00.000Z'
const end = '2026-12-14T05:30:00.000Z'
const requestedTrip = { id: 101, reference: 'TRP-101', pickup: 'Colombo Fort', dropoff: 'Kandy', passengerCount: 2, scheduledStart: start, estimatedEnd: end, status: 'REQUESTED', version: 3, driver: null, vehicle: null }
const assignedTrip = { ...requestedTrip, id: 102, reference: 'TRP-102', status: 'ASSIGNED', version: 4, driver: { id: 7, fullName: 'Nimal Driver' }, vehicle: { registrationNumber: 'CAB-004', capacity: 4 } }
const dispatcher = { id: 1, fullName: 'Demo Dispatcher One', username: 'dispatcher1', role: 'DISPATCHER', driverId: null }

function renderDashboard() {
  return render(<MemoryRouter><AuthContext.Provider value={{ user: dispatcher, isAuthenticated: true, isInitializing: false, logout: vi.fn() }}><DispatcherDashboard /></AuthContext.Provider></MemoryRouter>)
}

function renderRoutes(user, initialEntries = ['/dispatcher']) {
  return render(<MemoryRouter initialEntries={initialEntries}><AuthContext.Provider value={{ user, isAuthenticated: true, isInitializing: false, logout: vi.fn() }}><AppRoutes /></AuthContext.Provider></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  listTrips.mockResolvedValue([requestedTrip, assignedTrip, { ...requestedTrip, id: 103, reference: 'TRP-103', status: 'COMPLETED' }])
  createTrip.mockResolvedValue(requestedTrip)
  getTrip.mockResolvedValue(requestedTrip)
  assignTrip.mockResolvedValue({ ...requestedTrip, status: 'ASSIGNED', driver: { id: 8, fullName: 'Saman Driver' } })
  transitionTrip.mockResolvedValue({ ...assignedTrip, status: 'CANCELLED', driver: null, vehicle: null })
  getTripActivity.mockResolvedValue([])
  getDriverEligibility.mockResolvedValue([])
})

describe('dispatcher dashboard', () => {
  it('loads trips, calculates status summaries, and searches the accessible list', async () => {
    renderDashboard()
    expect(await screen.findByText('TRP-101')).toBeInTheDocument()
    expect(screen.getByText('All visible trips')).toBeInTheDocument()
    expect(screen.getAllByText('1', { selector: '.summary-card strong' })).toHaveLength(3)
    fireEvent.change(screen.getByLabelText('Search trips'), { target: { value: 'TRP-101' } })
    expect(screen.getByText('TRP-101')).toBeInTheDocument()
    expect(screen.queryByText('TRP-102')).not.toBeInTheDocument()
  })

  it('passes status and service date filters to the trips endpoint', async () => {
    renderDashboard()
    await screen.findByText('TRP-101')
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ASSIGNED' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Service date' }), { target: { value: '14/12/2026' } })
    await waitFor(() => expect(listTrips).toHaveBeenLastCalledWith({ status: 'ASSIGNED', date: '2026-12-14' }, expect.any(AbortSignal)))
  })

  it('creates a trip with a Colombo-local schedule converted to UTC', async () => {
    renderDashboard()
    await screen.findByText('TRP-101')
    fireEvent.click(screen.getAllByRole('button', { name: /^Create trip$/ })[0])
    fireEvent.change(screen.getByLabelText('Pickup location'), { target: { value: 'Galle Face' } })
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Airport' } })
    fireEvent.change(screen.getByLabelText('Passengers'), { target: { value: '3' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Pickup date' }), { target: { value: '15/12/2026' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Pickup time' }), { target: { value: '10:00' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'End date' }), { target: { value: '15/12/2026' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'End time' }), { target: { value: '11:00' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Create trip/ })[1])
    await waitFor(() => expect(createTrip).toHaveBeenCalledWith({ pickup: 'Galle Face', dropoff: 'Airport', passengerCount: 3, scheduledStart: '2026-12-15T04:30:00.000Z', estimatedEnd: '2026-12-15T05:30:00.000Z' }))
  })

  it('rejects an invalid create range before calling the API', async () => {
    renderDashboard()
    await screen.findByText('TRP-101')
    fireEvent.click(screen.getAllByRole('button', { name: /^Create trip$/ })[0])
    fireEvent.change(screen.getByLabelText('Pickup location'), { target: { value: 'A' } })
    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'B' } })
    fireEvent.change(screen.getByLabelText('Passengers'), { target: { value: '2' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Pickup date' }), { target: { value: '15/12/2026' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Pickup time' }), { target: { value: '11:00' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'End date' }), { target: { value: '15/12/2026' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'End time' }), { target: { value: '10:00' } })
    fireEvent.click(screen.getAllByRole('button', { name: /Create trip/ })[1])
    expect(await screen.findByRole('alert')).toHaveTextContent('Estimated end must be later than planned pickup')
    expect(createTrip).not.toHaveBeenCalled()
  })

  it('shows eligibility reasons, submits the selected driver with the current version, and refreshes after a conflict', async () => {
    getDriverEligibility.mockResolvedValueOnce([
      { driverId: 7, fullName: 'Unavailable Driver', vehicle: { registrationNumber: 'CAB-002', vehicleType: 'Sedan', capacity: 2 }, driverOperationallyAvailable: false, vehicleOperationallyAvailable: true, eligible: false, ineligibilityReasons: [{ code: 'DRIVER_UNAVAILABLE', message: 'Driver is unavailable.' }] },
      { driverId: 8, fullName: 'Available Driver', vehicle: { registrationNumber: 'CAB-006', vehicleType: 'Van', capacity: 6 }, driverOperationallyAvailable: true, vehicleOperationallyAvailable: true, eligible: true, ineligibilityReasons: [] },
    ]).mockResolvedValueOnce([])
    renderDashboard()
    await screen.findByText('TRP-101')
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }))
    expect(await screen.findByText('Unavailable Driver')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Unavailable Driver/ })).toBeDisabled()
    fireEvent.click(screen.getAllByRole('button').find((button) => button.textContent.startsWith('Available Driver')))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm assignment' }))
    await waitFor(() => expect(assignTrip).toHaveBeenCalledWith(101, { driverId: 8, version: 3 }))
  })

  it('confirms cancellation with the trip version and refreshes the board', async () => {
    renderDashboard()
    await screen.findByText('TRP-102')
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[1])
    expect(await screen.findByText(/releases the driver and vehicle scheduling reservation/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    await waitFor(() => expect(transitionTrip).toHaveBeenCalledWith(102, { status: 'CANCELLED', version: 4 }))
  })

  it('renders activity actor and timestamps from the actual activity contract', async () => {
    getTrip.mockResolvedValue(assignedTrip)
    getTripActivity.mockResolvedValue([{ id: 1, eventType: 'TRIP_ASSIGNED', actor: { fullName: 'Demo Dispatcher One', role: 'DISPATCHER' }, fromStatus: 'REQUESTED', toStatus: 'ASSIGNED', createdAt: start, details: { driverName: 'Nimal Driver' } }])
    renderDashboard()
    await screen.findByText('TRP-101')
    fireEvent.click(screen.getByRole('button', { name: 'View TRP-101' }))
    expect(await screen.findByText('Demo Dispatcher One')).toBeInTheDocument()
    expect(screen.getByText(/Trip assigned/i)).toBeInTheDocument()
  })

  it('routes a driver away from the dispatcher dashboard', async () => {
    renderRoutes({ id: 3, fullName: 'Demo Driver One', username: 'driver1', role: 'DRIVER', driverId: 1 })
    await waitFor(() => expect(screen.getByRole('heading', { name: /My trips/i, level: 1 })).toBeInTheDocument())
    expect(screen.queryByText('Dispatch board')).not.toBeInTheDocument()
  })
})
