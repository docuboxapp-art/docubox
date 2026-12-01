'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createClient } from '../lib/supabase/client';
import { useSessionTimeout } from '../hooks/useSessionTimeout';
import { SessionLockPreferences } from '@/components/auth/SessionLockPreferences';

const AuthContext = createContext<any>({});

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

// ─── Session Timeout Warning Modal ───────────────────────────────────────────
function SessionTimeoutModal({
  expiresAt,
  onContinue,
  onSignOut,
  onPreferencesSaved,
  userId,
  lockMinutes,
  warningDismissed,
}: {
  expiresAt: number;
  onContinue: () => Promise<boolean | undefined>;
  onSignOut: () => Promise<void>;
  onPreferencesSaved: () => Promise<void>;
  userId?: string;
  lockMinutes?: number;
  warningDismissed?: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  const [actionPending, setActionPending] = useState<'continue' | 'signout' | null>(null);
  const pendingAction = useRef<typeof actionPending>(null);
  const [feedback, setFeedback] = useState<'unavailable' | 'continued' | 'signout-failed' | null>(
    null
  );

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;

  const handleContinue = async () => {
    if (pendingAction.current) return;
    pendingAction.current = 'continue';
    setActionPending('continue');
    setFeedback(null);
    try {
      const continued = await onContinue();
      if (pendingAction.current === 'continue') {
        setFeedback(continued ? 'continued' : 'unavailable');
      }
    } catch {
      if (pendingAction.current === 'continue') setFeedback('unavailable');
    } finally {
      if (pendingAction.current === 'continue') {
        pendingAction.current = null;
        setActionPending(null);
      }
    }
  };

  const handleSignOut = async () => {
    if (pendingAction.current === 'signout') return;
    pendingAction.current = 'signout';
    setActionPending('signout');
    setFeedback(null);
    try {
      await onSignOut();
    } catch {
      pendingAction.current = null;
      setActionPending(null);
      setFeedback('signout-failed');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-timeout-title"
    >
      <div className="max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 flex flex-col gap-4">
        {/* Icon */}
        <div className="flex items-center justify-center w-14 h-14 rounded-full bg-amber-100 mx-auto">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="w-7 h-7 text-amber-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
        </div>

        {/* Title */}
        <div className="text-center">
          <h2 id="session-timeout-title" className="text-lg font-700 text-foreground">
            ¿Sigues ahí?
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {remaining > 0 ? 'Tu sesión se cerrará en' : 'Verificando si tu sesión venció.'}
          </p>
          <p className="text-3xl font-700 text-amber-500 mt-1 tabular-nums">
            {mins}:{secs.toString().padStart(2, '0')}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 mt-2">
          <button
            type="button"
            onClick={handleContinue}
            disabled={actionPending !== null}
            className="w-full py-2.5 rounded-xl bg-primary text-white text-sm font-600 hover:bg-primary/90 transition-colors disabled:cursor-wait disabled:opacity-75"
          >
            {actionPending === 'continue' ? 'Validando sesión...' : 'Continuar sesión'}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={actionPending === 'signout'}
            className="w-full py-2.5 rounded-xl border border-border text-sm font-500 text-muted-foreground hover:bg-muted/50 transition-colors disabled:cursor-wait disabled:opacity-75"
          >
            {actionPending === 'signout' ? 'Cerrando sesión...' : 'Cerrar sesión ahora'}
          </button>
        </div>
        {feedback === 'unavailable' && (
          <p role="alert" className="text-sm text-red-600">
            No pudimos confirmar la continuación. Puedes reintentar o cerrar sesión.
          </p>
        )}
        {feedback === 'continued' && (
          <p role="status" className="text-sm text-muted-foreground">
            Registramos tu actividad. El límite máximo de la sesión sigue vigente.
          </p>
        )}
        {feedback === 'signout-failed' && (
          <p role="alert" className="text-sm text-red-600">
            No pudimos cerrar la sesión. Intenta de nuevo.
          </p>
        )}
        {userId && typeof lockMinutes === 'number' && (
          <SessionLockPreferences
            key={`${userId}-${lockMinutes}-${warningDismissed}`}
            compact
            userId={userId}
            currentMinutes={lockMinutes}
            currentDismissed={warningDismissed}
            disabled={actionPending !== null}
            onSaved={onPreferencesSaved}
          />
        )}
      </div>
    </div>
  );
}

// ─── Provider ─────────────────────────────────────────────────────────────────
export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<any>(null);
  const [session, setSession] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);

  // Session timeout modal state
  const [timeoutWarningExpiresAt, setTimeoutWarningExpiresAt] = useState<number | null>(null);

  const supabase = useMemo(() => createClient(), []);
  const loadedProfileUserRef = useRef<string | null>(null);

  const fetchUserProfile = useCallback(
    async (userId: string) => {
      try {
        let { data, error } = await supabase
          .from('user_profiles')
          .select(
            'id,email,full_name,nombre,apellido_paterno,apellido_materno,avatar_url,email_verified,session_lock_minutes,session_warning_dismissed'
          )
          .eq('id', userId)
          .single();
        if (error?.code === '42703' || error?.code === 'PGRST204') {
          ({ data, error } = await supabase
            .from('user_profiles')
            .select(
              'id,email,full_name,nombre,apellido_paterno,apellido_materno,avatar_url,email_verified'
            )
            .eq('id', userId)
            .single());
        }
        if (error) {
          setEmailVerified(false);
          setUserProfile(null);
          return;
        }
        setUserProfile(data || null);
        setEmailVerified(data?.email_verified === true);
      } catch {
        setEmailVerified(false);
        setUserProfile(null);
      }
    },
    [supabase]
  );

  useEffect(() => {
    const syncUserProfile = (userId: string, force = false) => {
      if (!force && loadedProfileUserRef.current === userId) return;
      loadedProfileUserRef.current = userId;
      void fetchUserProfile(userId);
    };

    // INITIAL_SESSION supplies the initial state. Calling getSession here as
    // well can start a second refresh while Auth is already degraded.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user?.id) {
        syncUserProfile(session.user.id, event === 'USER_UPDATED');
      } else {
        loadedProfileUserRef.current = null;
        setUserProfile(null);
        setEmailVerified(null);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, [fetchUserProfile, supabase]);

  // ── useSessionTimeout integration ─────────────────────────────────────────
  const showSessionTimeoutWarning = useCallback((expiresAt: number) => {
    setTimeoutWarningExpiresAt(expiresAt);
  }, []);
  const hideSessionTimeoutWarning = useCallback(() => setTimeoutWarningExpiresAt(null), []);
  const warningVisible =
    !!user && timeoutWarningExpiresAt !== null && userProfile?.session_warning_dismissed !== true;
  const { continueSession, signOutNow, signOutAfterPreferences } = useSessionTimeout(!!user, {
    onShowWarning: showSessionTimeoutWarning,
    onHideWarning: hideSessionTimeoutWarning,
    onBeforeSignOut: hideSessionTimeoutWarning,
    warningVisible,
  });

  // ── Auth methods ──────────────────────────────────────────────────────────

  const refreshEmailVerified = async () => {
    if (user?.id) {
      await fetchUserProfile(user.id);
    }
  };

  const refreshUserProfile = async () => {
    if (user?.id) await fetchUserProfile(user.id);
  };

  const signUp = async (email: string, password: string, metadata = {}) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: (metadata as any)?.fullName || '',
          avatar_url: (metadata as any)?.avatarUrl || '',
        },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw error;
    return data;
  };

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    window.location.href = '/login';
  };

  const getCurrentUser = async () => {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  };

  const isEmailVerified = () => {
    return emailVerified === true;
  };

  const getUserProfile = async () => {
    if (!user) return null;
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .single();
    if (error) throw error;
    return data;
  };

  const value = {
    user,
    userProfile,
    session,
    loading,
    emailVerified,
    refreshEmailVerified,
    refreshUserProfile,
    signUp,
    signIn,
    signOut,
    getCurrentUser,
    isEmailVerified,
    getUserProfile,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
      {warningVisible && timeoutWarningExpiresAt !== null && (
        <SessionTimeoutModal
          expiresAt={timeoutWarningExpiresAt}
          onContinue={continueSession}
          onSignOut={signOutNow}
          onPreferencesSaved={signOutAfterPreferences}
          userId={user?.id}
          lockMinutes={userProfile?.session_lock_minutes}
          warningDismissed={userProfile?.session_warning_dismissed}
        />
      )}
    </AuthContext.Provider>
  );
};
