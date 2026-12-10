import type { ReactNode } from 'react';

export const metadata = { title: 'Qcleano Admin' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en-AU"><body>{children}</body></html>;
}
