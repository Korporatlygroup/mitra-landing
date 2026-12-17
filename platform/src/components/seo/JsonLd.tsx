import type { ReactNode } from 'react';
import { headers } from 'next/headers';

/** Emits structured data from reviewed public records. */
export default async function JsonLd({ data }: { data: Record<string, unknown> }): Promise<ReactNode> {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
