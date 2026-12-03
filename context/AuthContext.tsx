import { supabase } from '@/lib/supabase';
import { createAuthRedirectUrl, parseAuthCallbackUrl } from '@/lib/authRedirect';
import * as WebBrowser from 'expo-web-browser';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';

WebBrowser.maybeCompleteAuthSession();

type AuthContextType = {
  session: Session | null;
  user: User | null;
  isLoaded: boolean;
  isSignedIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string, fullName?: string) => Promise<{
    session: Session | null;
    user: User | null;
  }>;
  resendVerificationEmail: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const refreshUser = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      console.error('Failed to load auth user:', error);
      setUser(null);
      return;
    }
    setUser(data.user ?? null);
  };

  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      const [{ data: sessionData }, userResult] = await Promise.all([
        supabase.auth.getSession(),
        supabase.auth.getUser(),
      ]);

      if (!mounted) return;

      setSession(sessionData.session ?? null);
      setUser(userResult.data.user ?? null);
      setIsLoaded(true);
    };

    bootstrap().catch((error) => {
      console.error('Failed to bootstrap auth state:', error);
      if (!mounted) return;
      setIsLoaded(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);

      if (event === 'SIGNED_OUT' || !nextSession) {
        setUser(null);
        setIsLoaded(true);
        return;
      }

      setIsLoaded(true);
      void refreshUser();
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextType>(() => ({
    session,
    user,
    isLoaded,
    isSignedIn: !!session,
    signInWithGoogle: async () => {
      const redirectTo = createAuthRedirectUrl('oauth-native-callback');
      const isNative = Platform.OS !== 'web';
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: isNative,
        },
      });

      if (error) {
        throw error;
      }

      if (isNative && data?.url) {
        const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (result.type === 'cancel' || result.type === 'dismiss') {
          throw new Error('Authentication was cancelled.');
        }
        if (result.type !== 'success') {
          throw new Error('Authentication did not complete successfully.');
        }

        const { code, accessToken, refreshToken, error: callbackError } = parseAuthCallbackUrl(result.url);
        if (callbackError) {
          throw new Error(callbackError);
        }

        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            throw exchangeError;
          }
          await WebBrowser.dismissBrowser();
          return;
        }

        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sessionError) {
            throw sessionError;
          }
          await WebBrowser.dismissBrowser();
        }
      }
    },
    signInWithPassword: async (email: string, password: string) => {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        throw error;
      }
    },
    signUpWithPassword: async (email: string, password: string, fullName?: string) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: createAuthRedirectUrl('main/chats'),
          data: fullName?.trim()
            ? {
                full_name: fullName.trim(),
                name: fullName.trim(),
              }
            : undefined,
        },
      });

      if (error) {
        throw error;
      }

      return {
        session: data.session ?? null,
        user: data.user ?? null,
      };
    },
    resendVerificationEmail: async (email: string) => {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: createAuthRedirectUrl('main/chats'),
        },
      });

      if (error) {
        throw error;
      }
    },
    sendPasswordReset: async (email: string) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: createAuthRedirectUrl('auth/reset-password'),
      });

      if (error) {
        throw error;
      }
    },
    updatePassword: async (password: string) => {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) {
        throw error;
      }
    },
    signOut: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) {
        throw error;
      }
    },
    refreshUser,
  }), [isLoaded, session, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function useUser() {
  const { user } = useAuth();
  return { user };
}

export function useSession() {
  const { session, isLoaded } = useAuth();
  return { session, isLoaded };
}
