import type { HelpLang, L10n } from './types';

const UI = {
  en: {
    centre: 'Help & Guides', home: 'Help & Guides', intro: 'Short, step-by-step guides for using INOK. Pick a topic or search.',
    draftNote: 'This translation is a machine draft and is waiting for review by a native speaker. The English guide is the reference.',
    searchLabel: 'Search the guides', searchHint: 'For example: upload, halal, invite', searchNone: 'No guide matches. Try a different word.', results: 'Results', topics: 'Topics',
    breadcrumb: 'Breadcrumb', allGuides: 'guides', steps: 'Steps', outcome: 'What you should see', faq: 'Common questions', related: 'Related guides',
    startTour: 'Start interactive guide', goTo: 'Go to feature', signInToStart: 'Sign in to use this feature', howTo: 'How to use this page', screenshot: 'Screenshot',
    shotNote: 'Screenshots show the English screens with sample data.', guideCount: '{n} guides',
  },
  ms: {
    centre: 'Bantuan & Panduan', home: 'Bantuan & Panduan', intro: 'Panduan ringkas langkah demi langkah untuk menggunakan INOK. Pilih topik atau cari.',
    draftNote: 'Terjemahan ini ialah draf mesin dan menunggu semakan penutur asli. Panduan Bahasa Inggeris ialah rujukan.',
    searchLabel: 'Cari dalam panduan', searchHint: 'Contoh: muat naik, halal, jemput', searchNone: 'Tiada panduan sepadan. Cuba perkataan lain.', results: 'Keputusan', topics: 'Topik',
    breadcrumb: 'Laluan halaman', allGuides: 'panduan', steps: 'Langkah', outcome: 'Apa yang patut anda lihat', faq: 'Soalan lazim', related: 'Panduan berkaitan',
    startTour: 'Mulakan panduan interaktif', goTo: 'Pergi ke ciri ini', signInToStart: 'Log masuk untuk menggunakan ciri ini', howTo: 'Cara guna halaman ini', screenshot: 'Tangkapan skrin',
    shotNote: 'Tangkapan skrin menunjukkan skrin Bahasa Inggeris dengan data contoh.', guideCount: '{n} panduan',
  },
  ta: {
    centre: 'உதவி & வழிகாட்டிகள்', home: 'உதவி & வழிகாட்டிகள்', intro: 'INOK ஐப் பயன்படுத்த படிப்படியான சிறு வழிகாட்டிகள். தலைப்பைத் தேர்ந்தெடுக்கவும் அல்லது தேடவும்.',
    draftNote: 'இந்த மொழிபெயர்ப்பு இயந்திர வரைவு; தாய்மொழி அறிந்தவரின் மதிப்பாய்வுக்குக் காத்திருக்கிறது. ஆங்கில வழிகாட்டியே அடிப்படை.',
    searchLabel: 'வழிகாட்டிகளில் தேடு', searchHint: 'எ.கா: பதிவேற்றம், ஹலால், அழை', searchNone: 'பொருந்தும் வழிகாட்டி இல்லை. வேறு சொல்லை முயலவும்.', results: 'முடிவுகள்', topics: 'தலைப்புகள்',
    breadcrumb: 'பக்கப் பாதை', allGuides: 'வழிகாட்டிகள்', steps: 'படிகள்', outcome: 'நீங்கள் காண வேண்டியது', faq: 'அடிக்கடி கேட்கப்படும் கேள்விகள்', related: 'தொடர்புடைய வழிகாட்டிகள்',
    startTour: 'ஊடாடும் வழிகாட்டியைத் தொடங்கு', goTo: 'இந்த வசதிக்குச் செல்', signInToStart: 'இந்த வசதியைப் பயன்படுத்த உள்நுழையவும்', howTo: 'இந்தப் பக்கத்தை எப்படிப் பயன்படுத்துவது', screenshot: 'திரைப்படம்',
    shotNote: 'திரைப்படங்கள் மாதிரித் தரவுடன் ஆங்கிலத் திரைகளைக் காட்டுகின்றன.', guideCount: '{n} வழிகாட்டிகள்',
  },
} satisfies L10n<Record<string, string>>;

export type HelpUi = (typeof UI)['en'];
export const helpLang = (locale: string): HelpLang => (locale === 'ms' || locale === 'ta' ? locale : 'en');
export const helpUi = (locale: string): HelpUi => UI[helpLang(locale)];
