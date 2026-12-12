import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  AuthError, type BookingQuote, type BookingReceipt, type BookingSelection,
  type CatalogService, type Property,
} from '../auth/client';

const aud = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const money = (cents: number) => aud.format(cents / 100);

export function BookingScreen({ property, catalog, quote, confirm, find, onBack, onUnauthorized }: {
  property: Property;
  catalog: () => Promise<CatalogService[]>;
  quote: (selections: BookingSelection[]) => Promise<BookingQuote>;
  confirm: (quoteId: string) => Promise<BookingReceipt>;
  find: (quoteId: string) => Promise<BookingReceipt>;
  onBack: () => void;
  onUnauthorized: () => Promise<void>;
}) {
  const [services, setServices] = useState<CatalogService[]>();
  const [selected, setSelected] = useState<string>();
  const [addOns, setAddOns] = useState<string[]>([]);
  const [rooms, setRooms] = useState('1');
  const [review, setReview] = useState<BookingQuote>();
  const [receipt, setReceipt] = useState<BookingReceipt>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function run(failure: string, operation: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (cause) {
      if (cause instanceof AuthError && [401, 403].includes(cause.status)) await onUnauthorized();
      else setError(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    void catalog().then((items) => {
      if (active) setServices(items);
    }).catch((cause: unknown) => {
      if (!active) return;
      if (cause instanceof AuthError && [401, 403].includes(cause.status)) void onUnauthorized();
      else setError('Could not load cleaning services.');
    });
    return () => { active = false; };
  }, [catalog, onUnauthorized]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pending.current) onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  function getQuote() {
    if (!selected || !/^\d{1,3}$/.test(rooms)) {
      setError('Choose a cleaning service and enter the number of rooms.');
      return;
    }
    void run('Could not get a quote. Check the service and try again.', async () => {
      setReview(await quote([
        { serviceId: selected, roomCount: Number(rooms) },
        ...addOns.map((serviceId) => ({ serviceId, roomCount: 0 })),
      ]));
    });
  }

  function confirmQuote() {
    if (!review) return;
    void run('Could not confirm the booking. Check your connection and retry this quote.', async () => {
      try {
        if (review.expiresAtMs <= Date.now()) {
          setReceipt(await find(review.id));
        } else {
          setReceipt(await confirm(review.id));
        }
      } catch (cause) {
        if (cause instanceof AuthError && [401, 403].includes(cause.status)) throw cause;
        try {
          setReceipt(await find(review.id));
        } catch (lookupError) {
          if (lookupError instanceof AuthError && lookupError.status === 404 &&
              (review.expiresAtMs <= Date.now() || (cause instanceof AuthError && cause.status === 409))) {
            setReview(undefined);
            setError('This quote is no longer available. Request a new quote.');
            return;
          }
          throw lookupError;
        }
      }
    });
  }

  const cleaning = services?.filter((service) => service.roomPriceCents > 0);
  const extras = services?.filter((service) => service.roomPriceCents === 0);

  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        {receipt ? 'Booking requested' : review ? 'Review booking' : 'Book cleaning'}
      </Text>
      <Text style={styles.body}>{property.label || 'Property'}</Text>
      {property.address && <Text style={styles.body}>
        {property.address.streetAddress}, {property.address.suburb} {property.address.state} {property.address.postcode}
      </Text>}
      {receipt ? (
        <>
          <Text style={styles.body}>Status: Pending</Text>
          <Text selectable style={styles.body}>Booking ID: {receipt.id}</Text>
        </>
      ) : review ? (
        <>
          {review.lines.map((line, index) => (
            <Text key={index} style={styles.body}>
              {line.name}{line.roomCount > 0 ? ` · ${line.roomCount} room(s)` : ''}{' · '}
              {money(line.basePriceCents + line.roomPriceCents * line.roomCount)}
            </Text>
          ))}
          <Text style={styles.body}>Service subtotal: {money(review.servicesTotalCents)}</Text>
          <Text style={styles.heading}>Maximum total: {money(review.maximumTotalCents)} AUD</Text>
          <Text style={styles.body}>This is the maximum quoted price, including the travel allowance.</Text>
          <Action label={busy ? 'Confirming…' : 'Confirm booking'} disabled={busy} onPress={confirmQuote} />
          <Action label="Change selections" disabled={busy} secondary onPress={() => { setReview(undefined); setError(''); }} />
        </>
      ) : (
        <>
          <Text accessibilityRole="header" style={styles.heading}>Cleaning type</Text>
          {!services && <Text style={styles.body}>{error ? 'Services unavailable.' : 'Loading services…'}</Text>}
          {cleaning?.length === 0 && <Text style={styles.body}>No cleaning services are available.</Text>}
          {cleaning?.map((service) => (
            <Action key={service.id} label={`${service.name} · ${money(service.basePriceCents)} base + ${money(service.roomPriceCents)}/room`}
              disabled={busy} secondary selected={selected === service.id} onPress={() => setSelected(service.id)} />
          ))}
          {!!cleaning?.length && <>
            <Text style={styles.body}>Number of rooms</Text>
            <TextInput accessibilityLabel="Number of rooms" style={styles.input} editable={!busy} value={rooms}
              keyboardType="number-pad" maxLength={3} onChangeText={(value) => setRooms(value.replace(/\D/g, ''))} />
          </>}
          {!!extras?.length && <Text accessibilityRole="header" style={styles.heading}>Add-ons</Text>}
          {extras?.map((service) => (
            <Action key={service.id} label={`${service.name} · ${money(service.basePriceCents)}`}
              disabled={busy} secondary selected={addOns.includes(service.id)} onPress={() => setAddOns((current) =>
                current.includes(service.id) ? current.filter((id) => id !== service.id) : [...current, service.id])} />
          ))}
          {services ? (
            <Action label={busy ? 'Getting quote…' : 'Review quote'} disabled={busy || !selected} onPress={getQuote} />
          ) : error && (
            <Action label="Retry services" disabled={busy} onPress={() =>
              void run('Could not load cleaning services.', async () => setServices(await catalog()))} />
          )}
        </>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Action label="Back to my properties" disabled={busy} onPress={onBack} secondary />
    </View>
  );
}

function Action({ label, onPress, disabled, secondary, selected }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }}
    onPress={onPress} disabled={disabled} style={[styles.action, secondary && styles.secondary,
      selected && styles.selected, disabled && styles.disabled]}>
    <Text style={[styles.actionText, secondary && styles.secondaryText]}>{selected ? '✓ ' : ''}{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { gap: 16 },
  title: { color: '#0f2342', fontSize: 28, fontWeight: '700' },
  heading: { color: '#0f2342', fontSize: 18, fontWeight: '700' },
  body: { color: '#43556d', fontSize: 15 },
  action: { minHeight: 48, borderRadius: 12, padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1e63f0' },
  actionText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondary: { borderWidth: 1, borderColor: '#a4b7cc', backgroundColor: '#eef4f8' },
  secondaryText: { color: '#0f2342' },
  selected: { borderColor: '#1e63f0', backgroundColor: '#dbe8ff' },
  disabled: { opacity: 0.55 },
  input: { borderWidth: 1, borderColor: '#a4b7cc', borderRadius: 12, padding: 16, color: '#0f2342' },
  error: { color: '#a02828', fontSize: 15 },
});
