/** Help & Feedback (migration 430): shapes, choices and limits shared by the server and the screens. */

export const SUPPORT_KINDS = ['problem', 'suggestion', 'question', 'complaint'] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];
export const SUPPORT_AREAS = ['login', 'profile', 'directory', 'marketplace', 'posts', 'messaging', 'quotations', 'programmes', 'news', 'membership', 'other'] as const;
export type SupportArea = (typeof SUPPORT_AREAS)[number];
export const SUPPORT_STATUSES = ['submitted', 'under_review', 'in_progress', 'awaiting_user', 'resolved', 'closed'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export const SUPPORT_PRIORITIES = ['urgent', 'high', 'normal', 'low'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export const SUPPORT_LIMITS = { files: 6, image: 10 * 1024 * 1024, document: 10 * 1024 * 1024, video: 25 * 1024 * 1024, subject: 150, text: 5000, steps: 3000 } as const;
export const SUPPORT_MEDIA_ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime';
export const SUPPORT_DOCUMENT_ACCEPT = '.pdf,.docx,.xlsx,.pptx,.txt,.csv';

/** The only technical details a report can carry. The database drops anything else. */
export const DIAGNOSTIC_KEYS = ['page', 'browser', 'os', 'device', 'screen', 'language', 'time', 'release', 'error'] as const;
export type Diagnostics = Partial<Record<(typeof DIAGNOSTIC_KEYS)[number], string>>;

export interface SupportFile {
  id: string;
  kind: 'image' | 'video' | 'document';
  mime_type: string;
  size_bytes: number;
  file_name: string;
  scan_status: 'pending' | 'clean' | 'infected' | 'failed';
}
export interface SupportMessage {
  id: string;
  from_staff: boolean;
  body: string;
  created_at: string;
  files: SupportFile[];
}
export interface TicketSummary {
  id: string;
  ref: string;
  kind: SupportKind;
  area: SupportArea;
  subject: string;
  status: SupportStatus;
  created_at: string;
  updated_at: string;
}
export interface Ticket extends TicketSummary {
  description: string;
  steps: string | null;
  diagnostics: Diagnostics | null;
  files: SupportFile[];
  messages: SupportMessage[];
}
export interface AdminTicketSummary extends TicketSummary {
  priority: SupportPriority;
  reporter: string | null;
  org_name: string | null;
  assigned_name: string | null;
  email_failed: boolean;
}
export interface AdminTicketList {
  total: number;
  counts: { all: number; problem: number; suggestion: number; support: number };
  tickets: AdminTicketSummary[];
}
export interface AdminTicket extends Omit<Ticket, 'messages'> {
  priority: SupportPriority;
  assigned_to: string | null;
  resolved_at: string | null;
  reporter: { name: string | null; email: string; language: string | null } | null;
  org_name: string | null;
  messages: (SupportMessage & { internal: boolean; author: string | null })[];
  events: { action: 'submitted' | 'status' | 'priority' | 'assigned' | 'reopened'; from: string | null; to: string | null; created_at: string; actor: string | null }[];
  emails: { id: string; kind: 'tech_new' | 'tech_update' | 'user_confirm'; status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'; attempts: number; last_error: string | null; delivery: string | null; sent_at: string | null; created_at: string }[];
  staff: { id: string; name: string }[];
}

export const statusTone = (s: SupportStatus): 'blue' | 'gold' | 'coral' | 'green' | 'gray' =>
  s === 'awaiting_user' ? 'coral' : s === 'resolved' ? 'green' : s === 'closed' ? 'gray' : s === 'submitted' ? 'blue' : 'gold';

export const isFinished = (s: SupportStatus) => s === 'resolved' || s === 'closed';

/** A page address that is safe to report: no query, no record ids, and only a path on this site. */
export function safePage(path: string | null | undefined): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
  return path.split(/[?#]/)[0]!.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').slice(0, 200);
}

/** "Chrome 140", "Android": plain names worked out from the browser's own description. */
export function describeAgent(ua: string): { browser: string; os: string } {
  const pick = (list: [RegExp, string][], fallback: string) => {
    for (const [re, name] of list) {
      const m = re.exec(ua);
      if (m) return m[1] ? `${name} ${m[1].replace(/_/g, '.')}` : name;
    }
    return fallback;
  };
  return {
    browser: pick([[/Edg(?:A|iOS)?\/(\d+)/, 'Edge'], [/SamsungBrowser\/(\d+)/, 'Samsung Internet'], [/OPR\/(\d+)/, 'Opera'], [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'], [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'], [/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari/, 'Safari']], 'Unknown'),
    os: pick([[/Android (\d+)/, 'Android'], [/(?:iPhone|iPad).*? OS (\d+(?:_\d+)?)/, 'iOS'], [/Windows/, 'Windows'], [/Mac OS X/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']], 'Unknown'),
  };
}

/** Video by its own bytes. HEIC and AVIF photos share the MP4 container, so the brand is checked too. */
export function supportVideoKind(b: Uint8Array): { ext: string; mime: string } | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length > 12 && text(4, 8) === 'ftyp') {
    const brand = text(8, 12);
    if (/^(heic|heix|hevc|heim|heis|mif1|msf1|avif|avis)$/.test(brand)) return null;
    return brand === 'qt  ' ? { ext: 'mov', mime: 'video/quicktime' } : { ext: 'mp4', mime: 'video/mp4' };
  }
  return b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 ? { ext: 'webm', mime: 'video/webm' } : null;
}
