"use client";

import { getCurrentUser } from "@/data/services/auth.api";
import { useQuery } from "@/hooks/use-query";
import { UserMeResponse } from "@calamo/shared";
import { createContext, useContext, ReactNode } from "react";

interface UserContextType {
  user: UserMeResponse | null;
  setUser: (user: Partial<UserMeResponse> | null) => void;
  isAuthenticated: boolean;
  isLoading: boolean;
  refreshUser: () => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
  const {
    data: user,
    isLoading,
    refetch,
    setData,
  } = useQuery(async () => {
    const result = await getCurrentUser();
    return result.data ?? null;
  });

  const setUser = (partial: Partial<UserMeResponse> | null) => {
    if (partial === null) {
      setData(null);
      return;
    }
    setData((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  const value: UserContextType = {
    user,
    setUser,
    isAuthenticated: !!user,
    isLoading,
    async refreshUser() {
      await refetch();
    },
  };

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
}
