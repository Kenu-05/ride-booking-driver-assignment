import { useCallback, useEffect, useMemo, useState } from 'react'
import { currentUserRequest, loginRequest } from '../api/auth.api'
import { AuthContext } from './AuthContext'

const TOKEN_KEY = 'ridedispatch.token'
const USER_KEY = 'ridedispatch.user'
function clearStoredSession() { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(USER_KEY) }

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY)); const [isInitializing, setIsInitializing] = useState(true); const [sessionError, setSessionError] = useState('')
  useEffect(() => { let active = true; async function restoreSession() { if (!token) { if (active) setIsInitializing(false); return } try { const restoredUser = await currentUserRequest(); if (active) { setUser(restoredUser); sessionStorage.setItem(USER_KEY, JSON.stringify(restoredUser)); setSessionError('') } } catch (error) { if (!active) return; if (error.response?.status === 401) { clearStoredSession(); setToken(null); setUser(null) } else setSessionError('The backend is temporarily unavailable. Retry to restore your session.') } finally { if (active) setIsInitializing(false) } } restoreSession(); return () => { active = false } }, [token])
  const login = useCallback(async (credentials) => { const result = await loginRequest(credentials); sessionStorage.setItem(TOKEN_KEY, result.token); sessionStorage.setItem(USER_KEY, JSON.stringify(result.user)); setToken(result.token); setUser(result.user); setSessionError(''); return result.user }, [])
  const logout = useCallback(() => { clearStoredSession(); setToken(null); setUser(null); setSessionError('') }, [])
  const value = useMemo(() => ({ user, token, isAuthenticated: Boolean(user && token), isInitializing, sessionError, login, logout }), [user, token, isInitializing, sessionError, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
