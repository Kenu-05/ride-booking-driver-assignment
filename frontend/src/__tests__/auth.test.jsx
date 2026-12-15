import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../routes/AppRoutes'
import { AuthProvider } from '../context/AuthProvider'
import { loginRequest, currentUserRequest } from '../api/auth.api'

vi.mock('../api/auth.api', () => ({ loginRequest: vi.fn(), currentUserRequest: vi.fn() }))

function renderApp(initialEntries = ['/login']) { return render(<MemoryRouter initialEntries={initialEntries}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>) }

describe('frontend authentication', () => {
  beforeEach(() => { sessionStorage.clear(); vi.clearAllMocks(); currentUserRequest.mockResolvedValue({ id: 1, fullName: 'Demo Dispatcher One', username: 'dispatcher1', role: 'DISPATCHER', driverId: null }) })

  it('validates required login fields', async () => { renderApp(); fireEvent.click(screen.getByRole('button', { name: /sign in/i })); expect(await screen.findByRole('alert')).toHaveTextContent('Username and password are required') })
  it('logs in a dispatcher and redirects to the dispatcher dashboard', async () => { loginRequest.mockResolvedValue({ token: 'test-token', user: { id: 1, fullName: 'Demo Dispatcher One', username: 'dispatcher1', role: 'DISPATCHER', driverId: null } }); renderApp(); fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'dispatcher1' } }); fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } }); fireEvent.click(screen.getByRole('button', { name: /sign in/i })); expect(await screen.findByRole('heading', { name: 'Dispatch board', level: 1 })).toBeInTheDocument(); expect(sessionStorage.getItem('ridedispatch.token')).toBe('test-token') })
  it('logs in a driver and redirects to the driver dashboard', async () => { const driver = { id: 3, fullName: 'Demo Driver One', username: 'driver1', role: 'DRIVER', driverId: 1 }; currentUserRequest.mockResolvedValue(driver); loginRequest.mockResolvedValue({ token: 'driver-token', user: driver }); renderApp(); fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'driver1' } }); fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } }); fireEvent.click(screen.getByRole('button', { name: /sign in/i })); expect(await screen.findByRole('heading', { name: /My trips/i, level: 1 })).toBeInTheDocument() })
  it('toggles password visibility and reports invalid credentials', async () => { loginRequest.mockRejectedValue({ response: { status: 401 } }); renderApp(); const password = screen.getByLabelText('Password'); expect(password).toHaveAttribute('type', 'password'); fireEvent.click(screen.getByRole('button', { name: 'Show password' })); expect(password).toHaveAttribute('type', 'text'); fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'wrong' } }); fireEvent.change(password, { target: { value: 'wrong' } }); fireEvent.click(screen.getByRole('button', { name: /sign in/i })); expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password') })
  it('does not expose protected pages to unauthenticated users', async () => { renderApp(['/dispatcher']); await waitFor(() => expect(screen.getByText('Welcome back')).toBeInTheDocument()) })
})
