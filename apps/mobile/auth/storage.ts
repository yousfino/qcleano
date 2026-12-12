import * as SecureStore from 'expo-secure-store';
import { readSession, type Session } from './client';

const key = 'qcleano.customer.session';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function loadSession(origin: string): Promise<Session | undefined> {
  const value = await SecureStore.getItemAsync(key, options);
  if (!value) return;
  try {
    const saved = JSON.parse(value);
    const session = saved?.origin === origin ? readSession(saved?.session) : undefined;
    if (session) return session;
  } catch {
    // Discard corrupted storage.
  }
  await clearSession();
}

export function saveSession(origin: string, session: Session): Promise<void> {
  return SecureStore.setItemAsync(key, JSON.stringify({ origin, session }), options);
}

export function clearSession(): Promise<void> {
  return SecureStore.deleteItemAsync(key, options);
}
