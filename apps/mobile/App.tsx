import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

export default function App() {
  const origin = process.env.EXPO_PUBLIC_API_ORIGIN;
  const [status, setStatus] = useState('Checking API…');

  useEffect(() => {
    if (!origin) {
      setStatus('API address is missing');
      return;
    }
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 3000);
    fetch(new URL('/health', origin).toString(), { signal: request.signal })
      .then((response) => setStatus(response.ok ? 'API connected' : 'API unavailable'))
      .catch(() => setStatus('API unavailable'))
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      request.abort();
    };
  }, [origin]);

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header">Qcleano</Text>
      <Text accessibilityLiveRegion="polite">{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
