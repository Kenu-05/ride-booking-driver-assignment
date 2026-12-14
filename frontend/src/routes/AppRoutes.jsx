import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from '../components/auth/ProtectedRoute'
import DashboardLayout from '../layouts/DashboardLayout'
import LoginPage from '../pages/LoginPage'
import NotFoundPage from '../pages/NotFoundPage'
import DispatcherDashboard from '../pages/dispatcher/DispatcherDashboard'
import DriverDashboard from '../pages/driver/DriverDashboard'
import { useAuth } from '../hooks/useAuth'

function RootRedirect() { const { isAuthenticated, isInitializing, user } = useAuth(); if (isInitializing) return null; if (!isAuthenticated) return <Navigate to="/login" replace />; return <Navigate to={user.role === 'DISPATCHER' ? '/dispatcher' : '/driver'} replace /> }
export default function AppRoutes() { return <Routes><Route path="/login" element={<LoginPage />} /><Route element={<ProtectedRoute role="DISPATCHER" />}><Route element={<DashboardLayout role="DISPATCHER" title="Dispatch board" navLabel="Dispatch board" />}><Route path="/dispatcher" element={<DispatcherDashboard />} /></Route></Route><Route element={<ProtectedRoute role="DRIVER" />}><Route element={<DashboardLayout role="DRIVER" title="My trips" navLabel="My trips" />}><Route path="/driver" element={<DriverDashboard />} /></Route></Route><Route path="/" element={<RootRedirect />} /><Route path="*" element={<NotFoundPage />} /></Routes> }
