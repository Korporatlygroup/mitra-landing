import type { ReactNode } from 'react';
import ScopedMessages from '@/components/ScopedMessages';

export default async function ExpressInterestLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <ScopedMessages area="express-interest" locale={locale}>
      <div className="auth-shell">
        <div className="auth-card">{children}</div>
      </div>
    </ScopedMessages>
  );
}
