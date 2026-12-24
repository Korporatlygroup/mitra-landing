'use client';

import { usePathname } from 'next/navigation';
import { useRouter } from '@/i18n/navigation';

/** Where a signed-out visitor goes when they try to act: sign in, then come back to this page. */
export function useSignIn() {
  const pathname = usePathname();
  const router = useRouter();
  const href = `/login?next=${encodeURIComponent(pathname)}`;
  return { href, next: pathname, go: () => router.push(href) };
}
