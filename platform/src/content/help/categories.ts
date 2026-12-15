import type { HelpCategory } from './types';

export const CATEGORIES: HelpCategory[] = [
  {
    id: 'start',
    order: 1,
    title: { en: 'Getting started', ms: 'Mula di sini', ta: 'தொடங்குவது' },
    summary: {
      en: 'Create your account, find your way around and fix common problems.',
      ms: 'Buat akaun, kenali menu dan selesaikan masalah biasa.',
      ta: 'கணக்கை உருவாக்கி, பக்கங்களைத் தெரிந்துகொண்டு, பொதுவான சிக்கல்களைத் தீர்க்கவும்.',
    },
  },
  {
    id: 'business',
    order: 2,
    title: { en: 'Your business', ms: 'Perniagaan anda', ta: 'உங்கள் வணிகம்' },
    summary: {
      en: 'Set up your page, send it for review, add products and manage your team.',
      ms: 'Sediakan halaman anda, hantar untuk semakan, tambah produk dan urus pasukan.',
      ta: 'உங்கள் பக்கத்தை அமைத்து, மதிப்பாய்வுக்கு அனுப்பி, பொருட்களைச் சேர்த்து, குழுவை நிர்வகிக்கவும்.',
    },
  },
  {
    id: 'trade',
    order: 3,
    title: { en: 'Find, buy and sell', ms: 'Cari, beli dan jual', ta: 'தேடு, வாங்கு, விற்பனை செய்', },
    summary: {
      en: 'Search the directory, send messages, post requests and handle quotations.',
      ms: 'Cari dalam direktori, hantar mesej, siarkan permintaan dan urus sebut harga.',
      ta: 'அடைவில் தேடி, செய்திகள் அனுப்பி, கோரிக்கைகள் இட்டு, விலைப்புள்ளிகளைக் கையாளவும்.',
    },
  },
  {
    id: 'growth',
    order: 4,
    title: { en: 'Grow your business', ms: 'Kembangkan perniagaan', ta: 'வணிகத்தை வளர்க்க' },
    summary: {
      en: 'Government assistance programmes and sourcing from India.',
      ms: 'Program bantuan kerajaan dan sumber dari India.',
      ta: 'அரசு உதவித் திட்டங்கள் மற்றும் இந்தியாவிலிருந்து பொருள் பெறுதல்.',
    },
  },
];
