"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { authService } from "@/services/auth.service";
import type {
  DevIdentity,
  RegistrationRequest,
  Session,
  User,
} from "@/types/auth";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  avatarObjectUrl: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  usesIdentityProvider: boolean;
  redirectUri: string;

  beginLogin: () => Promise<void>;
  completeCallback: (code: string, state: string) => Promise<User>;
  loginWithCredentials: (
    email: string,
    password: string,
    rememberMe?: boolean,
  ) => Promise<User>;
  loginForDevelopment: (subject: string) => Promise<void>;
  listDevelopmentIdentities: () => Promise<DevIdentity[]>;
  logout: () => Promise<void>;
  register: (request: RegistrationRequest) => Promise<{ reference: string; message: string }>;
  forgotPassword: (identifier: string) => Promise<{ acknowledged: boolean; message: string }>;
  updateProfile: (patch: { fullName?: string; jobTitle?: string; phone?: string }) => Promise<User>;
  refreshUser: () => Promise<User>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function computeRedirectUri(): string {
  if (typeof window === "undefined") return "";
  const url = new URL("/auth/callback", window.location.origin);
  return url.toString();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [avatarObjectUrl, setAvatarObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    authService.restoreSession().then((restored) => {
      if (!active) return;
      setSession(restored);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    const avatarUrl = session?.user?.avatarUrl;
    if (!userId || avatarUrl === null) {
      setAvatarObjectUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    authService
      .getAvatar(userId)
      .then((avatar) => {
        if (!active) return;
        if (!avatar) {
          setAvatarObjectUrl(null);
          return;
        }
        createdUrl = URL.createObjectURL(avatar.blob);
        setAvatarObjectUrl(createdUrl);
      })
      .catch(() => {
        if (active) setAvatarObjectUrl(null);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [session?.user?.id, session?.user?.avatarUrl]);

  useEffect(() => {
    if (!session) return;
    const remaining = session.expiresAt - Date.now();
    if (remaining > 60_000) return;
    let active = true;
    authService
      .refresh(session)
      .then((next) => {
        if (active) setSession(next);
      })
      .catch(() => {
        if (active) setSession(null);
      });
    return () => {
      active = false;
    };
  }, [session]);

  const beginLogin = useCallback(async () => {
    setError(null);
    try {
      const url = await authService.beginLogin(computeRedirectUri());
      window.location.assign(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in could not be started.");
      setIsLoading(false);
    }
  }, []);

  const completeCallback = useCallback(async (code: string, state: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await authService.completeCallback(code, state, computeRedirectUri());
      setSession(response.session);
      return response.user;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Sign-in could not be completed.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loginWithCredentials = useCallback(
    async (email: string, password: string, rememberMe = false) => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await authService.loginWithCredentials(
          email,
          password,
          rememberMe,
        );
        setSession(response.session);
        return response.user;
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : "Sign-in failed. Please try again.";
        setError(message);
        throw cause instanceof Error ? cause : new Error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  const loginForDevelopment = useCallback(async (subject: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await authService.loginForDevelopment(subject);
      setSession(response.session);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Sign-in failed.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const listDevelopmentIdentities = useCallback(() => authService.listDevelopmentIdentities(), []);

  const logout = useCallback(async () => {
    await authService.logout(session);
    setSession(null);
  }, [session]);

  const register = useCallback(async (request: RegistrationRequest) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await authService.register(request);
      return { reference: response.reference, message: response.message };
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Registration could not be submitted.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const forgotPassword = useCallback(async (identifier: string) => {
    setError(null);
    return authService.forgotPassword(identifier);
  }, []);

  const updateProfile = useCallback(
    async (patch: { fullName?: string; jobTitle?: string; phone?: string }) => {
      const updated = await authService.updateProfile(patch);
      setSession((current) => (current ? { ...current, user: updated } : current));
      return updated;
    },
    [],
  );

  const refreshUser = useCallback(async () => {
    const updated = await authService.refreshUser();
    setSession((current) => (current ? { ...current, user: updated } : current));
    return updated;
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      avatarObjectUrl,
      isAuthenticated: !!session,
      isLoading,
      error,
      usesIdentityProvider: authService.usesIdentityProvider(),
      redirectUri: computeRedirectUri(),
      beginLogin,
      completeCallback,
      loginWithCredentials,
      loginForDevelopment,
      listDevelopmentIdentities,
      logout,
      register,
      forgotPassword,
      updateProfile,
      refreshUser,
      clearError,
    }),
    [
      session,
      avatarObjectUrl,
      isLoading,
      error,
      beginLogin,
      completeCallback,
      loginWithCredentials,
      loginForDevelopment,
      listDevelopmentIdentities,
      logout,
      register,
      forgotPassword,
      updateProfile,
      refreshUser,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return value;
}