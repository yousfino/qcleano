import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { AuthError, type Property, type PropertyInput } from '../auth/client';

const types = { HOUSE: 'House', UNIT: 'Unit', TOWNHOUSE: 'Townhouse', APARTMENT: 'Apartment', OTHER: 'Other' };
const states: Record<string, string> = {
  ACT: 'Australian Capital Territory', NSW: 'New South Wales', NT: 'Northern Territory',
  QLD: 'Queensland', SA: 'South Australia', TAS: 'Tasmania', VIC: 'Victoria', WA: 'Western Australia',
};
const initial = { label: '', propertyType: 'HOUSE', streetAddress: '', suburb: '', state: '', postcode: '' };
type Fields = typeof initial;
type Coordinates = { latitude: number; longitude: number };

export function PropertiesScreen({ load, create, onUnauthorized, onSignOut, signingOut, onBook }: {
  load: () => Promise<Property[]>;
  create: (property: PropertyInput) => Promise<void>;
  onUnauthorized: () => Promise<void>;
  onSignOut: () => void;
  signingOut: boolean;
  onBook: (property: Property) => void;
}) {
  const [properties, setProperties] = useState<Property[]>();
  const [adding, setAdding] = useState(false);
  const [fields, setFields] = useState(initial);
  const [coordinates, setCoordinates] = useState<Coordinates>();
  const [choice, setChoice] = useState<'propertyType' | 'state'>();
  const [error, setError] = useState('');
  const [working, setWorking] = useState<'load' | 'location' | 'save'>();
  const pending = useRef(false);

  function update<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((previous) => ({ ...previous, [key]: value }));
  }

  async function run(task: NonNullable<typeof working>, fallback: string, action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setWorking(task);
    setError('');
    try {
      await action();
    } catch (cause) {
      if (cause instanceof AuthError && [401, 403].includes(cause.status)) {
        await onUnauthorized();
      } else {
        setError(fallback);
      }
    } finally {
      pending.current = false;
      setWorking(undefined);
    }
  }

  useEffect(() => {
    let active = true;
    void load().then((result) => {
      if (active) setProperties(result);
    }).catch((cause: unknown) => {
      if (!active) return;
      if (cause instanceof AuthError && [401, 403].includes(cause.status)) void onUnauthorized();
      else setError('Could not load your properties. Try again.');
    });
    return () => { active = false; };
  }, [load, onUnauthorized]);

  function closeForm() {
    if (pending.current) return;
    setAdding(false);
    setFields(initial);
    setChoice(undefined);
    setCoordinates(undefined);
    setError('');
  }

  useEffect(() => {
    if (!adding) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeForm();
      return true;
    });
    return () => subscription.remove();
  }, [adding]);

  function locate() {
    void run('location', 'Could not get your location. Check location services and try again.', async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setError('Allow location access in Settings, then try again.');
        return;
      }
      const { coords: { latitude, longitude } } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setCoordinates({ latitude, longitude });
      const [address] = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => []);
      if (!address || address.isoCountryCode !== 'AU') return;
      const region = address.region?.toUpperCase();
      const state = Object.keys(states).find((key) => key === region || states[key].toUpperCase() === region);
      setFields((previous) => ({
        ...previous,
        streetAddress: [address.streetNumber, address.street].filter(Boolean).join(' ') || previous.streetAddress,
        suburb: address.district || address.city || address.subregion || previous.suburb,
        state: state || previous.state,
        postcode: /^\d{4}$/.test(address.postalCode ?? '') ? address.postalCode! : previous.postcode,
      }));
    });
  }

  function save() {
    const label = fields.label.trim();
    const streetAddress = fields.streetAddress.trim();
    const suburb = fields.suburb.trim();
    if (!coordinates || !label || !streetAddress || !suburb || !fields.state || !/^\d{4}$/.test(fields.postcode)) {
      setError('Set your location and complete the address, including a four-digit postcode.');
      return;
    }
    void run('save', 'Could not save the property. Check your address and try again.', async () => {
      await create({
        label, propertyType: fields.propertyType,
        address: { streetAddress, suburb, state: fields.state, postcode: fields.postcode, ...coordinates },
      });
      setAdding(false);
      setFields(initial);
      setChoice(undefined);
      setCoordinates(undefined);
      setProperties(undefined);
      try {
        setProperties(await load());
      } catch (cause) {
        if (cause instanceof AuthError && [401, 403].includes(cause.status)) throw cause;
        setError('Property saved. Refresh to see it in your list.');
      }
    });
  }

  const locked = !!working || signingOut;
  const input = (key: 'label' | 'streetAddress' | 'suburb' | 'postcode', label: string, maxLength: number) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} editable={!locked} value={fields[key]}
        maxLength={maxLength} keyboardType={key === 'postcode' ? 'number-pad' : 'default'}
        onChangeText={(value) => update(key, key === 'postcode' ? value.replace(/\D/g, '') : value)} />
    </View>
  );
  const select = (key: 'propertyType' | 'state', label: string, options: Record<string, string>) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Action text={options[fields[key]] ?? `Select ${label.toLowerCase()}`} disabled={locked}
        onPress={() => setChoice(choice === key ? undefined : key)} secondary />
      {choice === key && Object.entries(options).map(([value, name]) => (
        <Action key={value} text={name} disabled={locked} secondary onPress={() => {
          update(key, value);
          setChoice(undefined);
        }} />
      ))}
    </View>
  );

  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>{adding ? 'Add property' : 'My properties'}</Text>
      {adding ? (
        <>
          <Action text={working === 'location' ? 'Finding location…' : coordinates ? 'Location set · Update' : 'Use current location'}
            disabled={locked} onPress={locate} secondary />
          {input('label', 'Property label', 100)}
          {select('propertyType', 'Property type', types)}
          {input('streetAddress', 'Street address', 255)}
          {input('suburb', 'Suburb', 120)}
          {select('state', 'State', states)}
          {input('postcode', 'Postcode', 4)}
          <Action text={working === 'save' ? 'Saving…' : 'Save property'} disabled={locked} onPress={save} />
          <Action text="Back to my properties" disabled={locked} onPress={closeForm} secondary />
        </>
      ) : (
        <>
          <Text style={styles.body}>Manage the properties you want cleaned.</Text>
          {!properties && <Text style={styles.body}>{error ? 'Your property list is unavailable.' : 'Loading properties…'}</Text>}
          {properties?.length === 0 && <Text style={styles.body}>You haven’t added a property yet.</Text>}
          {properties?.map((property) => (
            <View key={property.id} style={styles.card}>
              <Text style={styles.name}>{property.label || 'Property'}</Text>
              <Text style={styles.body}>{types[property.propertyType as keyof typeof types] ?? property.propertyType}</Text>
              {property.address && <Text style={styles.body}>
                {property.address.streetAddress}, {property.address.suburb} {property.address.state} {property.address.postcode}
              </Text>}
              {!property.active && <Text style={styles.body}>Inactive</Text>}
              {property.active && property.address?.latitude != null && property.address.longitude != null &&
                <Action text="Book cleaning" disabled={locked} onPress={() => onBook(property)} secondary />}
            </View>
          ))}
          {error && <Action text="Refresh properties" disabled={locked} secondary
            onPress={() => void run('load', 'Could not load your properties. Try again.', async () => setProperties(await load()))} />}
          <Action text="Add property" disabled={locked} onPress={() => { setError(''); setAdding(true); }} />
          <Action text={signingOut ? 'Signing out…' : 'Sign out'} disabled={locked} onPress={onSignOut} secondary />
        </>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

function Action({ text, onPress, disabled, secondary }: {
  text: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      style={[styles.action, secondary && styles.secondary, disabled && styles.disabled]} onPress={onPress}>
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{text}</Text>
    </Pressable>
  );
}

const blue = '#1e63f0';
const navy = '#0f2342';
const paleBlue = '#eef4f8';

const styles = StyleSheet.create({
  screen: { gap: 16 },
  title: { color: navy, fontSize: 28, fontWeight: '700' },
  body: { color: '#43556d', fontSize: 15 },
  card: { backgroundColor: paleBlue, borderRadius: 12, padding: 16, gap: 6 },
  name: { color: navy, fontSize: 17, fontWeight: '700' },
  field: { gap: 6 },
  label: { color: navy, fontSize: 15, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#a4b7cc', borderRadius: 12, padding: 16, color: navy, fontSize: 16 },
  action: { backgroundColor: blue, borderRadius: 12, minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondary: { backgroundColor: paleBlue, borderWidth: 1, borderColor: '#a4b7cc' },
  secondaryText: { color: navy },
  disabled: { opacity: 0.55 },
  error: { color: '#a02828', fontSize: 15 },
});
