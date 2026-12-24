'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { prepareImage } from '@/lib/attachment-client';
import { declaredMimeFits, kindFromExtension } from '@/lib/attachments';
import { SUPPORT_LIMITS } from '@/lib/support';

export interface UploadItem {
  key: string;
  name: string;
  size: number;
  kind: 'image' | 'video' | 'document';
  phase: 'uploading' | 'done' | 'error';
  percent: number;
  id?: string;
  file?: File;
  /** Local preview of a photo or video. */
  url?: string;
  error?: string;
}

const VIDEO = /\.(mp4|mov|webm|m4v)$/i;
let counter = 0;

/** Files for a report or reply: each one uploads as soon as it is chosen, so sending the form is quick. */
export function useSupportFiles() {
  const t = useTranslations('support.files');
  const te = useTranslations('errors');
  const [items, setItems] = useState<UploadItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<UploadItem[]>([]);
  const requests = useRef(new Map<string, XMLHttpRequest>());

  const update = (fn: (l: UploadItem[]) => UploadItem[]) => {
    ref.current = fn(ref.current);
    setItems(ref.current);
  };
  const patch = (key: string, p: Partial<UploadItem>) => update((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));

  useEffect(() => {
    const running = requests.current;
    return () => {
      running.forEach((x) => x.abort());
      ref.current.forEach((i) => i.url && URL.revokeObjectURL(i.url));
    };
  }, []);

  function upload(key: string, file: File) {
    const xhr = new XMLHttpRequest();
    requests.current.set(key, xhr);
    const fail = (message: string) => patch(key, { phase: 'error', error: message });
    xhr.open('POST', '/api/v1/support-files');
    xhr.responseType = 'json';
    xhr.timeout = 5 * 60_000;
    xhr.upload.onprogress = (e) => e.lengthComputable && patch(key, { percent: Math.round((e.loaded / e.total) * 100) });
    xhr.onerror = () => fail(t('network'));
    xhr.ontimeout = () => fail(t('network'));
    xhr.onload = () => {
      requests.current.delete(key);
      const r = xhr.response as { ok?: boolean; id?: string; errorKey?: string } | null;
      if (r?.ok && r.id) patch(key, { phase: 'done', percent: 100, id: r.id, file: undefined });
      else fail(r?.errorKey && te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
    };
    patch(key, { phase: 'uploading', percent: 0, error: undefined });
    const form = new FormData();
    form.append('file', file, file.name);
    xhr.send(form);
  }

  async function add(chosen: File[]) {
    setError(null);
    for (const original of chosen) {
      if (ref.current.length >= SUPPORT_LIMITS.files) {
        setError(t('tooMany', { n: SUPPORT_LIMITS.files }));
        return;
      }
      const spec = kindFromExtension(original.name);
      const kind = original.type.startsWith('video/') || VIDEO.test(original.name) ? 'video' : original.type.startsWith('image/') || (spec && ['jpeg', 'png', 'webp'].includes(spec)) ? 'image' : 'document';
      if (kind === 'video' ? !VIDEO.test(original.name) : !spec || !declaredMimeFits(spec, original.type)) {
        setError(t('badType', { name: original.name }));
        continue;
      }
      const tooBig = () => setError(t('tooBig', { name: original.name, max: SUPPORT_LIMITS[kind] / 1048576 }));
      if (kind !== 'image' && original.size > SUPPORT_LIMITS[kind]) {
        tooBig();
        continue;
      }
      const key = `s${Date.now().toString(36)}${counter++}`;
      update((l) => [...l, { key, name: original.name, size: original.size, kind, phase: 'uploading', percent: 0 }]);
      let file = original;
      if (kind === 'image') {
        // Large phone photos are made smaller first.
        const r = await prepareImage(original);
        if (!r.file) {
          update((l) => l.filter((i) => i.key !== key));
          tooBig();
          continue;
        }
        file = r.file;
      }
      // Removed while the photo was being prepared.
      if (!ref.current.some((i) => i.key === key)) continue;
      patch(key, { file, name: file.name, size: file.size, url: kind === 'document' ? undefined : URL.createObjectURL(file) });
      upload(key, file);
    }
  }

  function remove(item: UploadItem) {
    requests.current.get(item.key)?.abort();
    requests.current.delete(item.key);
    if (item.url) URL.revokeObjectURL(item.url);
    if (item.id) void fetch(`/api/v1/support-files/${item.id}`, { method: 'DELETE' }).catch(() => undefined);
    update((l) => l.filter((i) => i.key !== item.key));
    setError(null);
  }

  return {
    items,
    error,
    add,
    remove,
    retry: (i: UploadItem) => i.file && upload(i.key, i.file),
    /** Forgets the files after they were sent (the server keeps them). */
    clear: () => {
      ref.current.forEach((i) => i.url && URL.revokeObjectURL(i.url));
      update(() => []);
    },
    ids: items.flatMap((i) => (i.id ? [i.id] : [])),
    uploading: items.some((i) => i.phase === 'uploading'),
    failed: items.some((i) => i.phase === 'error'),
  };
}
export type SupportFiles = ReturnType<typeof useSupportFiles>;
