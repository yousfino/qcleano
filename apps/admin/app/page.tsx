export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const origin = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
  const healthy = await fetch(new URL('/health', origin), {
    cache: 'no-store',
    signal: AbortSignal.timeout(3000),
  }).then((response) => response.ok).catch(() => false);

  return (
    <main>
      <h1>Qcleano Admin</h1>
      <p role="status">{healthy ? 'API connected' : 'API unavailable'}</p>
    </main>
  );
}
