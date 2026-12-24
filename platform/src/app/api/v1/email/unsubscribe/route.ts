import type { NextRequest } from 'next/server';
import * as priv from '@/server/privileged';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEXT = {
  en: { ask: 'Stop INOK news and programme emails?', button: 'Unsubscribe', done: 'You will not receive these emails any more. Account and order emails are not affected.', later: 'Something went wrong. Please try again shortly.', bad: 'This link is not valid. You can change email choices in your account.' },
  ms: { ask: 'Hentikan e-mel berita dan program INOK?', button: 'Berhenti melanggan', done: 'Anda tidak akan menerima e-mel ini lagi. E-mel akaun dan pesanan tidak terjejas.', later: 'Berlaku ralat. Sila cuba lagi sebentar lagi.', bad: 'Pautan ini tidak sah. Anda boleh menukar pilihan e-mel dalam akaun anda.' },
  'zh-Hans': { ask: '停止接收 INOK 新闻和计划邮件？', button: '退订', done: '您将不再收到这些邮件。账户和客服邮件不受影响。', later: '出了点问题，请稍后再试。', bad: '此链接无效。您可以在账户中更改邮件设置。' },
  ta: { ask: 'INOK செய்தி மற்றும் திட்ட மின்னஞ்சல்களை நிறுத்தவா?', button: 'சந்தாவை நிறுத்து', done: 'இந்த மின்னஞ்சல்கள் இனி வராது. கணக்கு மற்றும் ஆர்டர் மின்னஞ்சல்கள் பாதிக்கப்படாது.', later: 'பிழை ஏற்பட்டது. சிறிது நேரத்தில் மீண்டும் முயற்சிக்கவும்.', bad: 'இந்த இணைப்பு செல்லாது. உங்கள் கணக்கில் மின்னஞ்சல் விருப்பங்களை மாற்றலாம்.' },
};

const ACTIVITY = {
  en: { ask: 'Stop INOK activity summary emails?', done: 'You will not receive activity summaries any more. You still see everything in the app. Account and support emails are not affected.' },
  ms: { ask: 'Hentikan e-mel ringkasan aktiviti INOK?', done: 'Anda tidak akan menerima ringkasan aktiviti lagi. Semuanya masih boleh dilihat dalam aplikasi. E-mel akaun dan sokongan tidak terjejas.' },
  'zh-Hans': { ask: '停止接收 INOK 动态摘要邮件？', done: '您将不再收到动态摘要。您仍可在应用内查看所有内容。账户和客服邮件不受影响。' },
  ta: { ask: 'INOK செயல்பாட்டுச் சுருக்க மின்னஞ்சல்களை நிறுத்தவா?', done: 'செயல்பாட்டுச் சுருக்கங்கள் இனி வராது. எல்லாவற்றையும் செயலியில் பார்க்கலாம். கணக்கு, உதவி மின்னஞ்சல்கள் பாதிக்கப்படாது.' },
};

function params(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const lang: keyof typeof TEXT = (['ms', 'ta', 'zh-Hans'] as const).find((l) => l === q.get('lang')) ?? 'en';
  const token = q.get('token') ?? '';
  return { lang, t: { ...TEXT[lang], ...(q.get('list') === 'activity' ? ACTIVITY[lang] : {}) }, token: UUID.test(token) ? token : null };
}

// Fixed strings only: nothing from the request is written into the page.
const page = (lang: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>INOK</title><body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.25rem">INOK</h1>${body}</body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );

/** Shows a confirmation button. A GET never changes anything. */
export async function GET(request: NextRequest) {
  const { lang, t, token } = params(request);
  if (!token) return page(lang, `<p>${t.bad}</p>`, 400);
  return page(lang, `<p>${t.ask}</p><form method="post"><button style="padding:.6rem 1.2rem;font-size:1rem">${t.button}</button></form>`);
}

/** The button, or a mail program's one-click unsubscribe (RFC 8058). The unguessable token is the authorisation. */
export async function POST(request: NextRequest) {
  const { lang, t, token } = params(request);
  if (!token) return page(lang, `<p>${t.bad}</p>`, 400);
  const r = await priv.emailRpc('email_unsubscribe', { p_token: token });
  // A temporary failure answers 503, so a mail program tries again instead of treating the link as dead.
  if (r.error) return page(lang, `<p>${t.later}</p>`, 503);
  return r.data === true ? page(lang, `<p>${t.done}</p>`) : page(lang, `<p>${t.bad}</p>`, 400);
}
