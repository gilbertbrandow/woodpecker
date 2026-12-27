import { createContext, useCallback, use, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import * as Sentry from '@sentry/react'
import { api, type AuthUser, type OnboardingState, type WaitlistedState } from '../lib/api'
import { usePresencePing } from '../hooks/usePresencePing'

export interface AuthContextValue {
  user: AuthUser | null
  onboarding: OnboardingState | null
  waitlisted: WaitlistedState | null
  loading: boolean
  logout: () => Promise<void>
  updateUser: (updated: AuthUser) => void
  setWaitlisted: (state: WaitlistedState) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)
AuthContext.displayName = 'AuthContext'

function PresencePing(): null {
  usePresencePing()
  return null
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null)
  const [waitlisted, setWaitlisted] = useState<WaitlistedState | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.auth
      .me()
      .then((state) => {
        if (state.status === 'active') {
          setUser(state)
          Sentry.setUser({ id: state.id })
        } else if (state.status === 'onboarding') {
          setOnboarding(state)
        } else {
          setWaitlisted(state)
        }
      })
      .catch(() => {
        setUser(null)
        setOnboarding(null)
        setWaitlisted(null)
      })
      .finally(() => { setLoading(false); })
  }, [])

  const logout = useCallback(async (): Promise<void> => {
    await api.auth.logout()
    Sentry.setUser(null)
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- callers navigate right after logout, so the router must already see the cleared user
    flushSync(() => {
      setUser(null)
      setOnboarding(null)
      setWaitlisted(null)
    })
  }, [])

  const updateUser = useCallback((updated: AuthUser): void => {
    setUser(updated)
    Sentry.setUser({ id: updated.id })
    setOnboarding(null)
    setWaitlisted(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, onboarding, waitlisted, loading, logout, updateUser, setWaitlisted }),
    [user, onboarding, waitlisted, loading, logout, updateUser],
  )

  return (
    <AuthContext value={value}>
      {user && <PresencePing />}
      {children}
    </AuthContext>
  )
}

export function useAuth(): AuthContextValue {
  const context = use(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
