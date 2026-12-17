import type { ReactNode } from 'react';

/** Emits structured data from reviewed public records. */
export default function JsonLd({ data }: { data: Record<string, unknown> }): ReactNode {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
