import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DriverDashboard from '../pages/driver/DriverDashboard'
import { AuthContext } from '../context/AuthContext'
import { listTrips, getTrip, getTripActivity, transitionTrip } from '../api/trips.api'

vi.mock('../api/trips.api', () => ({ listTrips: vi.fn(), getTrip: vi.fn(), getTripActivity: vi.fn(), transitionTrip: vi.fn() }))

const start = '2026-12-15T04:30:00.000Z'; const end = '2026-12-15T05:30:00.000Z'
const assigned = { id: 1, reference: 'TRP-001', pickup: 'Colombo Fort', dropoff: 'Airport', passengerCount: 2, scheduledStart: start, estimatedEnd: end, status: 'ASSIGNED', version: 2, driver: { id: 1, fullName: 'Demo Driver One' }, vehicle: { id: 1, registrationNumber: 'DEMO-001', vehicleType: 'SEDAN' }, startedAt: null, completedAt: null, cancelledAt: null, assignedAt: start }
const completed = { ...assigned, id: 2, reference: 'TRP-002', status: 'COMPLETED', version: 4, completedAt: end }
const cancelled = { ...assigned, id: 3, reference: 'TRP-003', status: 'CANCELLED', version: 3, cancelledAt: end }
const driver = { id: 3, fullName: 'Demo Driver One', username: 'driver1', role: 'DRIVER', driverId: 1 }

function renderDashboard() { return render(<MemoryRouter><AuthContext.Provider value={{ user: driver, isAuthenticated: true, isInitializing: false, logout: vi.fn() }}><DriverDashboard /></AuthContext.Provider></MemoryRouter>) }

beforeEach(() => { vi.clearAllMocks(); listTrips.mockResolvedValue([assigned, completed, cancelled]); getTrip.mockResolvedValue(assigned); getTripActivity.mockResolvedValue([]); transitionTrip.mockResolvedValue({ ...assigned, status: 'IN_PROGRESS', version: 3 }) })

describe('driver dashboard', () => {
  it('loads authorized trips and shows scoped status summaries', async () => { renderDashboard(); expect(await screen.findByText('TRP-001')).toBeInTheDocument(); expect(screen.getByText('Showing trips authorized for your driver account. Summary counts reflect the currently loaded accessible list.')).toBeInTheDocument(); expect(screen.getByText('Assigned')).toBeInTheDocument(); expect(screen.getByText('Completed')).toBeInTheDocument() })
  it('switches between active trips and history without fetching dispatcher data', async () => { renderDashboard(); await screen.findByText('TRP-001'); fireEvent.click(screen.getByRole('tab', { name: /Trip history/ })); expect(screen.getByText('TRP-002')).toBeInTheDocument(); expect(screen.queryByText('TRP-001')).not.toBeInTheDocument(); expect(listTrips).toHaveBeenCalledWith({}, expect.any(AbortSignal)) })
  it('shows an assigned cancelled trip in history and counts it as cancelled', async () => { renderDashboard(); await screen.findByText('TRP-001'); expect(screen.getByText('Cancelled')).toBeInTheDocument(); fireEvent.click(screen.getByRole('tab', { name: /Trip history/ })); expect(screen.getByText('TRP-003')).toBeInTheDocument() })
  it('sends date and status filters through GET /trips', async () => { renderDashboard(); await screen.findByText('TRP-001'); fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ASSIGNED' } }); fireEvent.change(screen.getByRole('textbox', { name: 'Service date' }), { target: { value: '15/12/2026' } }); await waitFor(() => expect(listTrips).toHaveBeenLastCalledWith({ status: 'ASSIGNED', date: '2026-12-15' }, expect.any(AbortSignal))) })
  it('confirms start and submits the current trip version', async () => { renderDashboard(); await screen.findByText('TRP-001'); fireEvent.click(screen.getByRole('button', { name: 'Start trip' })); expect(await screen.findByText('Start this trip?')).toBeInTheDocument(); fireEvent.click(screen.getAllByRole('button', { name: /Start trip/ })[1]); await waitFor(() => expect(transitionTrip).toHaveBeenCalledWith(1, { status: 'IN_PROGRESS', version: 2 })) })
  it('loads current trip activity in the driver details drawer', async () => { getTrip.mockResolvedValue(assigned); getTripActivity.mockResolvedValue([{ id: 1, eventType: 'STARTED', actor: { fullName: 'Demo Driver One', role: 'DRIVER' }, fromStatus: 'ASSIGNED', toStatus: 'IN_PROGRESS', createdAt: start, details: {} }]); renderDashboard(); await screen.findByText('TRP-001'); fireEvent.click(screen.getByRole('button', { name: 'View TRP-001' })); expect((await screen.findAllByText('Demo Driver One')).length).toBeGreaterThan(1); expect(screen.getByText('STARTED')).toBeInTheDocument() })
})
