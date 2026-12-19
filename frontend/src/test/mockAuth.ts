import { ReactNode } from "react";
import { vi } from "vitest";
import { User } from "../types";

interface AuthValue {
  user: User | null;
  loading: boolean;
  login: ReturnType<typeof vi.fn>;
  register: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
}

export const TEST_USER: User = { id: "u1", email: "ann@example.com", name: "Ann" };

export const authState: { current: AuthValue } = {
  current: createAuthValue(null),
};

function createAuthValue(user: User | null, loading = false): AuthValue {
  return { user, loading, login: vi.fn(), register: vi.fn(), logout: vi.fn() };
}

export function setAuth(user: User | null, loading = false): AuthValue {
  authState.current = createAuthValue(user, loading);
  return authState.current;
}

export const authModule = {
  useAuth: () => authState.current,
  AuthProvider: ({ children }: { children: ReactNode }) => children,
};
