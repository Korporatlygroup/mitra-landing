import type { ReactNode } from 'react';
import ScopedMessages from '@/components/ScopedMessages';
import WorkspaceShell from '@/components/workspace/WorkspaceShell';

/**
 * Wraps every business-help page. (The independence sentence is no longer shown here by owner decision; the government notice page keeps the legal text.)
 * Signed-in users see these pages inside their workspace; visitors see them on the public site.
 */
export default async function BusinessHelpLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <ScopedMessages area="business-help" locale={locale}>
      <WorkspaceShell locale={locale}>
        <div className="catalogue-wide">
          {children}
        </div>
      </WorkspaceShell>
    </ScopedMessages>
  );
}
