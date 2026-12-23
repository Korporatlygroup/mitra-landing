'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ClipboardEvent, type KeyboardEvent } from 'react';
import { createPortal, useFormStatus } from 'react-dom';
import { FormMessage, useRestoringAction } from '@/components/ActionForm';
import Icon from '@/components/ui/Icon';
import { prepareImage, uploadAttachment } from '@/lib/attachment-client';
import { DOCUMENT_ACCEPT, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_PER_MESSAGE, PHOTO_ACCEPT, extLabelOfMime, formatFileSize, precheckFile } from '@/lib/attachments';
import type { FormState } from '@/lib/form-state';

type Phase = 'preparing' | 'queued' | 'uploading' | 'ready' | 'error';
interface Item {
  key: string; sig: string; name: string; size: number; mime: string; category: 'image' | 'document';
  phase: Phase; percent: number; preview: string | null;
  id?: string; scanning?: boolean; errorKey?: string; retryable?: boolean;
  /** A file that can never be sent (wrong type, too big): shown with the reason, removed with one tap, never blocks Send. */
  permanent?: boolean;
}

const CONCURRENT_UPLOADS = 2;
let counter = 0;
const newKey = () => `f${Date.now().toString(36)}${(counter++).toString(36)}`;

function SendButton({ label, blocked }: { label: string; blocked: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary comp-send" disabled={pending || blocked} aria-busy={pending}>
      {label}
    </button>
  );
}

/**
 * The reply box of a conversation, with files. A person can attach photos (gallery or camera) and documents from a small menu, drop files on the
 * conversation, or paste a picture. Each file is checked here first (type and size, with a friendly reason), photos are made smaller, and every file
 * uploads on its own with visible progress; a failed one offers Retry. Nothing is part of the message until Send. The text field and Send work
 * without JavaScript exactly as before; the file tools need it.
 */
export default function MessageComposer({ action, enquiryId, sendKey, labels }: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  enquiryId: string;
  sendKey: string;
  labels: { composer: string; send: string };
}) {
  const t = useTranslations('deals');
  const locale = useLocale();
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const files = useRef(new Map<string, File>());
  const aborts = useRef(new Map<string, () => void>());
  const started = useRef(new Set<string>());
  const [notice, setNotice] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const touch = useSyncExternalStore(() => () => undefined, () => navigator.maxTouchPoints > 0, () => false);
  const [dragging, setDragging] = useState(false);
  const [zone, setZone] = useState<HTMLElement | null>(null);
  const markZone = useCallback((el: HTMLElement | null) => setZone(el?.closest<HTMLElement>('.dw-thread') ?? null), []);
  const photoRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const textId = useId();

  const update = useCallback((fn: (prev: Item[]) => Item[]) => {
    itemsRef.current = fn(itemsRef.current);
    setItems(itemsRef.current);
  }, []);
  const patch = useCallback((key: string, p: Partial<Item>) => update((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i))), [update]);

  // ---- preparing and uploading -----------------------------------------------------------------------------------------------------------
  const prepare = useCallback(async (key: string, original: File) => {
    const r = await prepareImage(original);
    if (!itemsRef.current.some((i) => i.key === key)) return;
    if (!r.file) {
      patch(key, { phase: 'error', errorKey: r.reason === 'too_large' ? 'photo_too_large' : 'unreadable', permanent: true });
      return;
    }
    files.current.set(key, r.file);
    patch(key, { phase: 'queued', size: r.file.size, mime: r.file.type || original.type, name: r.file.name });
  }, [patch]);

  const addFiles = useCallback((incoming: File[]) => {
    if (!incoming.length) return;
    setNotice(null);
    setMenuOpen(false);
    let room = MAX_ATTACHMENTS_PER_MESSAGE - itemsRef.current.filter((i) => !i.permanent).length;
    let overflow = false;
    const fresh: Item[] = [];
    const toPrepare: [string, File][] = [];
    for (const f of incoming) {
      const sig = `${f.name}|${f.size}|${f.lastModified}`;
      if (itemsRef.current.some((i) => i.sig === sig) || fresh.some((i) => i.sig === sig)) continue;
      const key = newKey();
      const base = { key, sig, name: f.name, size: f.size, mime: f.type, percent: 0, preview: null };
      const check = precheckFile(f);
      if (!check.ok) {
        fresh.push({ ...base, category: 'document', phase: 'error', errorKey: check.errorKey, permanent: true });
        continue;
      }
      if (room <= 0) { overflow = true; continue; }
      room--;
      files.current.set(key, f);
      if (check.category === 'image') {
        fresh.push({ ...base, category: 'image', phase: 'preparing', preview: URL.createObjectURL(f) });
        toPrepare.push([key, f]);
      } else fresh.push({ ...base, category: 'document', phase: 'queued' });
    }
    if (fresh.length) update((l) => [...l, ...fresh]);
    if (overflow) setNotice(t('attLimit', { max: MAX_ATTACHMENTS_PER_MESSAGE }));
    for (const [key, f] of toPrepare) void prepare(key, f);
  }, [prepare, t, update]);
  const addRef = useRef(addFiles);
  useEffect(() => { addRef.current = addFiles; });

  const start = useCallback((key: string) => {
    const file = files.current.get(key);
    if (!file) return;
    patch(key, { phase: 'uploading', percent: 0, errorKey: undefined });
    const up = uploadAttachment(enquiryId, file, (percent) => patch(key, { percent }));
    aborts.current.set(key, up.abort);
    void up.promise.then((res) => {
      aborts.current.delete(key);
      started.current.delete(key);
      const still = itemsRef.current.find((i) => i.key === key);
      if (!still) {
        // Taken away while it was uploading: do not leave the stored copy behind.
        if (res.ok) void fetch(`/api/v1/message-attachments/${res.file.id}`, { method: 'DELETE' }).catch(() => undefined);
        return;
      }
      if (res.ok) {
        patch(key, { phase: 'ready', percent: 100, id: res.file.id, scanning: res.file.status === 'scanning', size: res.file.size });
        setAnnounce(t('attUploadedAnnounce', { name: still.name }));
      } else if (res.errorKey !== 'aborted') {
        patch(key, { phase: 'error', errorKey: res.errorKey, retryable: res.retryable });
        setAnnounce(t('attFailedAnnounce', { name: still.name }));
      }
    });
  }, [enquiryId, patch, t]);

  useEffect(() => {
    let slots = CONCURRENT_UPLOADS - items.filter((i) => i.phase === 'uploading').length;
    for (const i of items) {
      if (slots <= 0) break;
      if (i.phase === 'queued' && !started.current.has(i.key)) {
        started.current.add(i.key);
        slots--;
        start(i.key);
      }
    }
  }, [items, start]);

  const retry = (key: string) => { started.current.delete(key); patch(key, { phase: 'queued', percent: 0, errorKey: undefined, retryable: false }); };
  const remove = (key: string) => {
    const it = itemsRef.current.find((i) => i.key === key);
    if (!it) return;
    aborts.current.get(key)?.();
    if (it.id) void fetch(`/api/v1/message-attachments/${it.id}`, { method: 'DELETE' }).catch(() => undefined);
    if (it.preview) URL.revokeObjectURL(it.preview);
    files.current.delete(key);
    started.current.delete(key);
    setNotice(null);
    update((l) => l.filter((i) => i.key !== key));
  };

  // A message that went through: the files belong to it now, so only the screen is cleared.
  const clearAll = useCallback(() => {
    for (const i of itemsRef.current) if (i.preview) URL.revokeObjectURL(i.preview);
    files.current.clear();
    started.current.clear();
    setNotice(null);
    update(() => []);
  }, [update]);
  const [state, formAction, formRef] = useRestoringAction(async (prev, fd) => {
    const result = await action(prev, fd);
    if (result.status === 'success') clearAll();
    return result;
  }, true);

  useEffect(() => {
    const live = aborts.current;
    return () => {
      for (const i of itemsRef.current) if (i.preview) URL.revokeObjectURL(i.preview);
      for (const abort of live.values()) abort();
    };
  }, []);

  // ---- phone or desktop, drop zone, menu ---------------------------------------------------------------------------------------------------
  useEffect(() => {
    if (!zone) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; setDragging(true); };
    const over = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; setDragging(false); addRef.current(Array.from(e.dataTransfer?.files ?? [])); };
    zone.addEventListener('dragenter', enter);
    zone.addEventListener('dragover', over);
    zone.addEventListener('dragleave', leave);
    zone.addEventListener('drop', drop);
    return () => {
      zone.removeEventListener('dragenter', enter);
      zone.removeEventListener('dragover', over);
      zone.removeEventListener('dragleave', leave);
      zone.removeEventListener('drop', drop);
    };
  }, [zone]);

  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node) && !menuBtnRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('pointerdown', away);
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => document.removeEventListener('pointerdown', away);
  }, [menuOpen]);

  const menuKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); setMenuOpen(false); menuBtnRef.current?.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(at + 1) % buttons.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); buttons[(at - 1 + buttons.length) % buttons.length]?.focus(); }
  };

  const pick = (input: HTMLInputElement | null) => { setMenuOpen(false); input?.click(); };
  const onPicked = (input: HTMLInputElement) => { addFiles(Array.from(input.files ?? [])); input.value = ''; };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData.files);
    if (!pasted.length) return;
    // A copied picture: take it as a file (named, because a clipboard image has only the name "image.png").
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    addFiles(pasted.map((f, n) => (/^image\.(png|jpe?g|webp)$/i.test(f.name) ? new File([f], `pasted-${stamp}${n ? `-${n + 1}` : ''}.${f.name.split('.').pop()}`, { type: f.type, lastModified: f.lastModified }) : f)));
    if (!e.clipboardData.getData('text/plain')) e.preventDefault();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); formRef.current?.requestSubmit(); }
  };

  // ---- what to show -----------------------------------------------------------------------------------------------------------------------
  const sendable = items.filter((i) => i.phase === 'ready');
  const working = items.some((i) => i.phase === 'preparing' || i.phase === 'queued' || i.phase === 'uploading');
  const failed = items.some((i) => i.phase === 'error' && !i.permanent);
  const hint = working ? t('attBusy') : failed ? t('attFixFirst') : null;
  const errorText = (key?: string) => (key && t.has(`attErr_${key}`) ? t(`attErr_${key}`) : t('attErr_internal'));
  const status = (i: Item) => {
    if (i.phase === 'preparing') return t('attPreparing');
    if (i.phase === 'queued') return t('attQueued');
    if (i.phase === 'uploading') return i.percent >= 100 ? t('attChecking') : t('attUploading', { percent: i.percent });
    if (i.phase === 'ready') return i.scanning ? t('attReadyScan') : t('attReady');
    return errorText(i.errorKey);
  };

  return (
    <form ref={formRef} action={formAction} className="form comp">
      <input type="hidden" name="enquiryId" value={enquiryId} />
      <input type="hidden" name="key" value={sendKey} />
      {sendable.map((i) => <input key={i.key} type="hidden" name="attachment" value={i.id} />)}

      {items.length ? (
        <div className="comp-tray-wrap">
          <ul className="comp-tray" aria-label={t('attTrayLabel')}>
            {items.map((i) => (
              <li key={i.key} className={`comp-file is-${i.phase}`} data-testid="comp-file" data-phase={i.phase}>
                <span className={`comp-thumb${i.preview ? ' has-img' : ''}`} data-ext={i.category === 'document' ? extLabelOfMime(i.mime || '') : undefined}>
                  {i.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local object URL of the chosen photo; nothing to optimise
                    <img src={i.preview} alt="" />
                  ) : (
                    <Icon name={i.phase === 'error' ? 'alert' : 'file'} size={20} />
                  )}
                </span>
                <span className="comp-info">
                  <span className="comp-name" title={i.name}>{i.name}</span>
                  <span className={`comp-meta${i.phase === 'error' ? ' is-error' : ''}`} role={i.phase === 'error' ? 'alert' : undefined}>
                    <span className="comp-size">{formatFileSize(i.size, locale)}</span>
                    <span className="comp-state">{status(i)}</span>
                  </span>
                  {i.phase === 'uploading' || i.phase === 'preparing' ? (
                    <span className={`comp-bar${i.phase === 'preparing' || i.percent >= 100 ? ' is-wait' : ''}`} role="progressbar" aria-label={i.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={i.phase === 'uploading' ? i.percent : undefined}>
                      <span style={{ width: i.phase === 'uploading' ? `${i.percent}%` : undefined }} />
                    </span>
                  ) : null}
                </span>
                {i.phase === 'error' && i.retryable ? (
                  <button type="button" className="comp-act" onClick={() => retry(i.key)} aria-label={t('attRetryFile', { name: i.name })}>
                    <Icon name="retry" size={16} /><span>{t('attRetry')}</span>
                  </button>
                ) : null}
                <button type="button" className="comp-x" onClick={() => remove(i.key)} aria-label={t('attRemove', { name: i.name })}>
                  <Icon name="x" size={16} />
                </button>
              </li>
            ))}
          </ul>
          {hint ? <p className="comp-hint mut" role="status">{hint}</p> : null}
        </div>
      ) : null}
      {notice ? <p className="comp-hint comp-notice" role="status">{notice}</p> : null}
      <span className="sr" role="status" aria-live="polite">{announce}</span>
      <span ref={markZone} hidden />

      <label htmlFor={textId}>{labels.composer}</label>
      <div className="comp-row">
        <div className="comp-attach">
          <button ref={menuBtnRef} type="button" className="comp-clip" aria-label={t('attAttach')} title={t('attAttach')} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <Icon name="paperclip" size={22} />
          </button>
          {menuOpen ? (
            <div ref={menuRef} className="comp-menu" role="menu" aria-label={t('attMenu')} onKeyDown={menuKeys}>
              <button type="button" role="menuitem" onClick={() => pick(photoRef.current)}>
                <span className="comp-menu-ico"><Icon name="image" size={20} /></span>
                <span><strong>{t('attPhoto')}</strong><small>{t('attPhotoHint')}</small></span>
              </button>
              <button type="button" role="menuitem" onClick={() => pick(docRef.current)}>
                <span className="comp-menu-ico"><Icon name="file" size={20} /></span>
                <span><strong>{t('attDocument')}</strong><small>{t('attDocumentHint')}</small></span>
              </button>
              {touch ? (
                <button type="button" role="menuitem" onClick={() => pick(camRef.current)}>
                  <span className="comp-menu-ico"><Icon name="camera" size={20} /></span>
                  <span><strong>{t('attCamera')}</strong><small>{t('attCameraHint')}</small></span>
                </button>
              ) : null}
              <p className="comp-menu-note"><Icon name="lock" size={14} /> {t('attPrivacy')}</p>
            </div>
          ) : null}
          <input ref={photoRef} type="file" accept={PHOTO_ACCEPT} multiple hidden tabIndex={-1} data-testid="pick-photo" onChange={(e) => onPicked(e.currentTarget)} />
          <input ref={docRef} type="file" accept={DOCUMENT_ACCEPT} multiple hidden tabIndex={-1} data-testid="pick-document" onChange={(e) => onPicked(e.currentTarget)} />
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden tabIndex={-1} data-testid="pick-camera" onChange={(e) => onPicked(e.currentTarget)} />
        </div>
        <textarea id={textId} name="body" maxLength={4000} required={sendable.length === 0} rows={1} placeholder={sendable.length ? t('attCaptionPlaceholder') : labels.composer} onPaste={onPaste} onKeyDown={onKey} />
        <SendButton label={labels.send} blocked={working || failed} />
      </div>
      <FormMessage state={state} />
      {zone && dragging ? createPortal(
        <div className="comp-drop" data-testid="comp-drop">
          <div className="comp-drop-card">
            <span className="comp-drop-ico"><Icon name="upload" size={28} /></span>
            <strong>{t('attDropTitle')}</strong>
            <span>{t('attDropHint', { max: MAX_ATTACHMENTS_PER_MESSAGE, size: formatFileSize(MAX_ATTACHMENT_BYTES, locale) })}</span>
          </div>
        </div>, zone) : null}
    </form>
  );
}
