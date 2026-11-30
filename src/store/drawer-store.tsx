"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface DrawerContextValue {
  newGuaranteeOpen: boolean;
  openNewGuarantee: () => void;
  closeNewGuarantee: () => void;
}

const DrawerContext = createContext<DrawerContextValue | null>(null);

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [newGuaranteeOpen, setNewGuaranteeOpen] = useState(false);

  const openNewGuarantee = useCallback(() => setNewGuaranteeOpen(true), []);
  const closeNewGuarantee = useCallback(() => setNewGuaranteeOpen(false), []);

  const value = useMemo(
    () => ({ newGuaranteeOpen, openNewGuarantee, closeNewGuarantee }),
    [newGuaranteeOpen, openNewGuarantee, closeNewGuarantee],
  );

  return <DrawerContext.Provider value={value}>{children}</DrawerContext.Provider>;
}

export function useNewGuaranteeDrawer(): DrawerContextValue {
  const ctx = useContext(DrawerContext);
  if (!ctx) {
    throw new Error("useNewGuaranteeDrawer must be used inside DrawerProvider.");
  }
  return ctx;
}
