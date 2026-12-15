/** What a person sees for a file's scan: the stored status plus why it is not clean, and whether a scan is running now. */
export interface ScanState {
  scan_status: 'pending' | 'clean' | 'infected' | 'failed';
  scan_reason?: 'encrypted' | 'limits' | 'integrity' | 'unavailable' | null;
  scan_lease_until?: string | null;
}

/** A file that can never pass: the owner has to send another one. */
export const needsReplacement = (d: ScanState) => d.scan_status === 'infected' || (d.scan_reason != null && d.scan_reason !== 'unavailable');

/** Message key under `documents.` */
export function scanLabelKey(d: ScanState, now: number = Date.now()): string {
  if (d.scan_status === 'clean') return 'scanClean';
  if (d.scan_status === 'infected') return 'scanInfected';
  if (d.scan_reason === 'encrypted') return 'scanEncrypted';
  if (needsReplacement(d)) return 'scanReplace';
  if (d.scan_lease_until && Date.parse(d.scan_lease_until) > now) return 'scanRunning';
  return d.scan_status === 'failed' ? 'scanFailed' : 'scanPending';
}
