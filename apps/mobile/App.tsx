import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { apiOrigin, AuthError, createAuthClient, type Property, type PropertyInput, type Session } from './auth/client';
import { clearSession, loadSession, saveSession } from './auth/storage';
import { BookingScreen } from './bookings/BookingScreen';
import { PropertiesScreen } from './properties/PropertiesScreen';

const origin = apiOrigin(process.env.EXPO_PUBLIC_API_ORIGIN, __DEV__);
const client = origin ? createAuthClient(origin) : undefined;

function errorMessage(error: unknown): string {
  if (error instanceof AuthError) {
    if (error.status === 401) return 'That code is incorrect or has expired.';
    if (error.status === 400) return 'Check the details you entered and try again.';
    if (error.status === 429) return 'Too many requests. Wait before requesting another code.';
    if (error.status === 503) return 'SMS sign-in is temporarily unavailable.';
  }
  return 'Something went wrong. Check your connection and try again.';
}

function Button({ label, onPress, disabled, secondary }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

export default function App() {
  const [phase, setPhase] = useState<'loading' | 'retry' | 'phone' | 'code' | 'signed-in'>('loading');
  const [session, setSession] = useState<Session>();
  const [bookingProperty, setBookingProperty] = useState<Property>();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const restore = useCallback(async (showLoading = true) => {
    if (inFlight.current) return;
    setError('');
    if (showLoading) setPhase('loading');
    if (!origin || !client) {
      setError('The sign-in server has not been configured.');
      setPhase('retry');
      return;
    }
    inFlight.current = true;
    try {
      const saved = await loadSession(origin);
      if (saved) {
        try {
          await client.validate(saved);
          setSession((current) => current?.accessToken === saved.accessToken ? current : saved);
          setPhase('signed-in');
          return;
        } catch (cause) {
          if (!(cause instanceof AuthError) || ![401, 403].includes(cause.status)) throw cause;
          await clearSession();
        }
      }
      setSession(undefined);
      setBookingProperty(undefined);
      setPhase('phone');
    } catch {
      setError('Could not check your session. Try again when connected.');
      setPhase('retry');
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => { void restore(); }, [restore]);

  useEffect(() => {
    if (phase !== 'code') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'signed-in' || !session || busy) return;
    const verifyOnResume = AppState.addEventListener('change', (state) => {
      if (state === 'active') void restore(false);
    });
    const timer = setTimeout(() => void restore(), Math.max(0, session.expiresAt - Date.now()));
    return () => {
      verifyOnResume.remove();
      clearTimeout(timer);
    };
  }, [phase, session, restore, busy]);

  async function submit(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function requestCode() {
    if (!client || busy) return;
    void submit(async () => {
      const seconds = await client.requestCode(phone.trim());
      const timestamp = Date.now();
      setNow(timestamp);
      setResendAt(timestamp + seconds * 1000);
      setCode('');
      setPhase('code');
    });
  }

  function verifyCode() {
    if (!client || !origin || busy) return;
    void submit(async () => {
      const signedIn = await client.verifyCode(phone.trim(), code);
      try {
        await saveSession(origin, signedIn);
      } catch {
        await client.logout(signedIn).catch(() => {});
        throw new Error('Secure storage unavailable.');
      }
      setSession(signedIn);
      setCode('');
      setPhone('');
      setPhase('signed-in');
    });
  }

  function logout() {
    if (!client || !session || busy) return;
    void submit(async () => {
      await client.logout(session);
      await clearSession();
      setSession(undefined);
      setBookingProperty(undefined);
      setPhase('phone');
    });
  }

  const loadProperties = useCallback(() => {
    if (!client || !session) return Promise.reject(new Error('Missing session.'));
    return client.listProperties(session);
  }, [session]);

  const createProperty = useCallback((property: PropertyInput) => {
    if (!client || !session) return Promise.reject(new Error('Missing session.'));
    return client.createProperty(session, property);
  }, [session]);

  const loadCatalog = useCallback(() => {
    if (!client || !session) return Promise.reject(new Error('Missing session.'));
    return client.listServices(session);
  }, [session]);

  const closeBooking = useCallback(() => setBookingProperty(undefined), []);

  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));

  return (
    <KeyboardAvoidingView style={[styles.page, phase === 'signed-in' && styles.propertyPage]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, phase === 'signed-in' && styles.propertyContent]} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          {phase !== 'signed-in' && <Text style={styles.brand}>Qcleano</Text>}
          {phase === 'loading' && <Text style={styles.description}>Checking your session…</Text>}
          {phase === 'retry' && <Button label="Try again" onPress={() => void restore()} />}
          {phase === 'phone' && (
            <>
              <Text accessibilityRole="header" style={styles.heading}>Sign in</Text>
              <Text style={styles.description}>Enter your mobile number to receive a verification code.</Text>
              <Text style={styles.label}>Mobile number</Text>
              <TextInput
                accessibilityLabel="Mobile number" value={phone} onChangeText={setPhone}
                editable={!busy} maxLength={40} placeholder="04XX XXX XXX" placeholderTextColor="#64748b"
                keyboardType="phone-pad" autoComplete="tel" style={styles.input}
              />
              <Button label={busy ? 'Sending…' : 'Send code'} onPress={requestCode} disabled={busy || !phone.trim()} />
            </>
          )}
          {phase === 'code' && (
            <>
              <Text accessibilityRole="header" style={styles.heading}>Verify your number</Text>
              <Text style={styles.description}>Enter the six-digit code sent to the number ending in {phone.replace(/\D/g, '').slice(-4)}.</Text>
              <Text style={styles.label}>Verification code</Text>
              <TextInput
                accessibilityLabel="Verification code" value={code} onChangeText={(value) => setCode(value.replace(/\D/g, ''))}
                editable={!busy} maxLength={6} keyboardType="number-pad"
                autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
                style={styles.input}
              />
              <Button label={busy ? 'Please wait…' : 'Verify code'} onPress={verifyCode} disabled={busy || code.length !== 6} />
              <Button label={resendSeconds ? `Resend in ${resendSeconds}s` : 'Resend code'} onPress={requestCode} disabled={busy || resendSeconds > 0} secondary />
              <Button label="Change number" disabled={busy} onPress={() => { setCode(''); setError(''); setPhase('phone'); }} secondary />
            </>
          )}
          {phase === 'signed-in' && client && session && (bookingProperty ? (
            <BookingScreen property={bookingProperty} catalog={loadCatalog} onBack={closeBooking}
              quote={(selections) => client.quoteBooking(session, bookingProperty.id, selections)}
              confirm={(id) => client.confirmBooking(session, bookingProperty.id, id)}
              find={(id) => client.findBooking(session, id)} onUnauthorized={restore} />
          ) : (
            <PropertiesScreen load={loadProperties} create={createProperty} onUnauthorized={restore}
              onSignOut={logout} signingOut={busy} onBook={setBookingProperty} />
          ))}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  propertyPage: { backgroundColor: '#fff' },
  propertyContent: { justifyContent: 'flex-start' },
  page: { flex: 1, backgroundColor: '#f0f7f5' },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 64 },
  card: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 12 },
  brand: { fontSize: 24, fontWeight: '800', color: '#08614d', marginBottom: 12 },
  heading: { fontSize: 32, lineHeight: 38, color: '#142b26', fontWeight: '800' },
  description: { fontSize: 16, lineHeight: 23, color: '#3b504a' },
  label: { fontSize: 15, fontWeight: '600', color: '#142b26', marginTop: 8 },
  input: { backgroundColor: '#fff', borderColor: '#8baba1', borderWidth: 1, borderRadius: 12, minHeight: 52, padding: 12, fontSize: 17, color: '#142b26' },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, padding: 12, backgroundColor: '#08614d' },
  buttonText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  secondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#8baba1' },
  secondaryText: { color: '#08614d' },
  disabled: { opacity: 0.55 },
  error: { color: '#a02828', fontSize: 15 },
});
