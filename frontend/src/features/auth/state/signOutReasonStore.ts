import { useSyncExternalStore } from 'react'
import type { SignOutReason } from '../types/auth.types'

/**
 * Remembers why the user was last sent to the sign-in page, so the page can
 * say "You have been signed out" or "Your session has expired". In memory
 * only: no browser storage, nothing about the session itself.
 */
let currentReason: SignOutReason | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

export const signOutReasonStore = {
  set(reason: SignOutReason): void {
    currentReason = reason
    emit()
  },
  clear(): void {
    if (currentReason === null) return
    currentReason = null
    emit()
  },
  get(): SignOutReason | null {
    return currentReason
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

export function useSignOutReason(): SignOutReason | null {
  return useSyncExternalStore(signOutReasonStore.subscribe, signOutReasonStore.get, signOutReasonStore.get)
}
