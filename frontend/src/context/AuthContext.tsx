import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";
import { refreshSocketAuth } from "../lib/socket";
import type { PlayerProfile, User } from "../types/api";

interface AuthContextValue {
  token: string | null;
  user: User | null;
  isAdmin: boolean;
  playerProfile: PlayerProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, claimGuestPlayerId?: string) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  setPlayerProfile: React.Dispatch<React.SetStateAction<PlayerProfile | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("pitchside_token"));
  const [user, setUser] = useState<User | null>(null);
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshProfile = useCallback(async () => {
    const storedToken = localStorage.getItem("pitchside_token");
    if (!storedToken) {
      setUser(null);
      setPlayerProfile(null);
      setLoading(false);
      return;
    }

    try {
      const meRes = await api.get<{ user: User }>("/auth/me");
      setUser(meRes.data.user);

      try {
        const profileRes = await api.get<{ player: PlayerProfile }>("/players/profile");
        setPlayerProfile(profileRes.data.player);
      } catch {
        setPlayerProfile(null);
      }
    } catch {
      localStorage.removeItem("pitchside_token");
      setToken(null);
      setUser(null);
      setPlayerProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>("/auth/login", { email, password });
    localStorage.setItem("pitchside_token", res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    refreshSocketAuth();
    await refreshProfile();
  };

  const register = async (name: string, email: string, password: string, claimGuestPlayerId?: string) => {
    const res = await api.post<{ token: string; user: User }>("/auth/register", {
      name,
      email,
      password,
      ...(claimGuestPlayerId ? { claim_guest_player_id: claimGuestPlayerId } : {}),
    });
    localStorage.setItem("pitchside_token", res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    refreshSocketAuth();
    await refreshProfile();
  };

  const logout = () => {
    localStorage.removeItem("pitchside_token");
    setToken(null);
    setUser(null);
    setPlayerProfile(null);
    refreshSocketAuth();
  };

  const isAdmin = Boolean(
    user?.is_admin || user?.email?.trim().toLowerCase() === "pangulurilokesh7@gmail.com"
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAdmin,
        playerProfile,
        loading,
        login,
        register,
        logout,
        refreshProfile,
        setPlayerProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
