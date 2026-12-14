import { Navigate, Outlet, useLocation } from 'react-router-dom'
import Spinner from '../Spinner'
import { useAuth } from '../../hooks/useAuth'
export default function ProtectedRoute({ role }) { const { isAuthenticated, isInitializing, user } = useAuth(); const location = useLocation(); if (isInitializing) return <div className="loading-screen"><Spinner /></div>; if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />; if (role && user.role !== role) return <Navigate to={user.role === 'DISPATCHER' ? '/dispatcher' : '/driver'} replace />; return <Outlet /> }
