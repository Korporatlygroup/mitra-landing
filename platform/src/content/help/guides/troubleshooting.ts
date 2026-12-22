import type { GuideDef } from '../types';

export const guide: GuideDef = {
  slug: 'troubleshooting', category: 'start', order: 3, tour: false, goTo: '/complaints', related: ['getting-started', 'verification', 'approval'],
  shots: [
    { id: 'help-search', alt: 'The Help & Guides page with a search for the word upload.', caption: '1. Type a word to find the guide that mentions it.' },
  ],
  text: {
    en: {
      title: 'Troubleshooting and common questions', summary: 'Quick answers when something does not work as you expect.',
      steps: [
        'No confirmation e-mail: check the spam folder, wait a few minutes, then ask for a new link from the sign-in page.',
        'Link no longer valid: links expire. Sign in, or ask for a new link or password reset.',
        'Too many attempts: wait a few minutes before trying again. This protects your account.',
        'You cannot send your page for review: add a headline (at least 10 characters), a description (at least 30 characters), your state or region and at least one service, then try again.',
        'Your business is not in the directory: only pages that INOK staff have approved and that are published appear. Check the status under Manage listings.',
        'A menu item is missing: menus depend on your role. A viewer or staff member sees fewer items than an owner or manager.',
        'A document says it is waiting for a scan: see the guide on documents and verification. You can send for review while it waits.',
        'For anything else, use Help & support (complaints) to contact INOK.',
      ],
      outcome: 'You know what to try next, or how to reach INOK.',
      faq: [
        { q: 'Why can I not post another request?', a: 'You can have at most 5 open requests and send at most 10 requests a day. Close an old one or try tomorrow.' },
        { q: 'I forgot my password.', a: 'On the sign-in page choose Forgot password and follow the e-mail link.' },
      ],
    },
    ms: {
      title: 'Penyelesaian masalah dan soalan lazim', summary: 'Jawapan pantas apabila sesuatu tidak berfungsi seperti dijangka.',
      steps: [
        'Tiada e-mel pengesahan: semak folder spam, tunggu beberapa minit, kemudian minta pautan baharu dari halaman log masuk.',
        'Pautan tidak sah lagi: pautan tamat tempoh. Log masuk, atau minta pautan baharu atau set semula kata laluan.',
        'Terlalu banyak percubaan: tunggu beberapa minit sebelum cuba lagi. Ini melindungi akaun anda.',
        '"Halaman tidak lengkap" semasa menghantar untuk semakan: buka halaman awam anda dan isi item yang disenaraikan (negeri atau wilayah, tajuk, penerangan dan sekurang-kurangnya satu perkhidmatan).',
        'Perniagaan anda tiada dalam direktori: hanya halaman yang diluluskan kakitangan INOK dan diterbitkan akan muncul. Semak status di bawah Penyenaraian.',
        'Item menu tiada: menu bergantung pada peranan anda. Pemerhati atau kakitangan melihat lebih sedikit item berbanding pemilik atau pengurus.',
        'Dokumen menyatakan menunggu imbasan: lihat panduan dokumen dan pengesahan. Anda boleh menghantar untuk semakan sementara menunggu.',
        'Untuk perkara lain, gunakan Bantuan & sokongan (aduan) untuk menghubungi INOK.',
      ],
      outcome: 'Anda tahu apa yang boleh dicuba seterusnya, atau cara menghubungi INOK.',
      faq: [
        { q: 'Mengapa saya tidak boleh siarkan permintaan lagi?', a: 'Anda boleh ada paling banyak 5 permintaan terbuka dan menghantar paling banyak 10 permintaan sehari. Tutup yang lama atau cuba esok.' },
        { q: 'Saya lupa kata laluan.', a: 'Di halaman log masuk pilih Lupa kata laluan dan ikut pautan e-mel.' },
      ],
    },
    ta: {
      title: 'சிக்கல் தீர்வு மற்றும் பொதுவான கேள்விகள்', summary: 'ஏதாவது எதிர்பார்த்தபடி வேலை செய்யாதபோது விரைவான பதில்கள்.',
      steps: [
        'உறுதிப்படுத்தும் மின்னஞ்சல் வரவில்லை: ஸ்பேம் கோப்புறையைப் பார்க்கவும், சில நிமிடம் காத்திருந்து, உள்நுழைவுப் பக்கத்தில் புதிய இணைப்பைக் கேளுங்கள்.',
        'இணைப்பு செல்லாது: இணைப்புகள் காலாவதியாகும். உள்நுழையவும் அல்லது புதிய இணைப்பு அல்லது கடவுச்சொல் மீட்டமைப்பைக் கேளுங்கள்.',
        'பல முயற்சிகள்: மீண்டும் முயல சில நிமிடம் காத்திருக்கவும். இது உங்கள் கணக்கைப் பாதுகாக்கிறது.',
        'மதிப்பாய்வுக்கு அனுப்பும்போது "பக்கம் முழுமையாக இல்லை": பொதுப் பக்கத்தைத் திறந்து பட்டியலிடப்பட்டவற்றை நிரப்பவும் (மாநிலம் அல்லது பகுதி, தலைப்பு, விளக்கம், குறைந்தது ஒரு சேவை).',
        'உங்கள் வணிகம் அடைவில் இல்லை: INOK ஊழியர்கள் அங்கீகரித்து வெளியிடப்பட்ட பக்கங்கள் மட்டுமே தோன்றும். பட்டியல் பகுதியில் நிலையைப் பாருங்கள்.',
        'மெனு உருப்படி இல்லை: மெனு உங்கள் பங்கைப் பொறுத்தது. பார்வையாளர் அல்லது ஊழியர் உரிமையாளரை விடக் குறைவாகவே காண்பார்.',
        'ஆவணம் ஸ்கேனுக்குக் காத்திருக்கிறது: ஆவணங்கள் மற்றும் சரிபார்ப்பு வழிகாட்டியைப் பாருங்கள். காத்திருக்கும்போதே மதிப்பாய்வுக்கு அனுப்பலாம்.',
        'மற்றவற்றுக்கு, INOK ஐத் தொடர்பு கொள்ள உதவி & ஆதரவு (புகார்கள்) பகுதியைப் பயன்படுத்துங்கள்.',
      ],
      outcome: 'அடுத்து என்ன முயல வேண்டும், அல்லது INOK ஐ எப்படித் தொடர்பு கொள்வது என்று தெரியும்.',
      faq: [
        { q: 'மேலும் ஒரு கோரிக்கையை ஏன் இட முடியவில்லை?', a: 'அதிகபட்சம் 5 திறந்த கோரிக்கைகள், ஒரு நாளில் 10 கோரிக்கைகள் மட்டுமே. பழையதை மூடவும் அல்லது நாளை முயலவும்.' },
        { q: 'கடவுச்சொல்லை மறந்துவிட்டேன்.', a: 'உள்நுழைவுப் பக்கத்தில் கடவுச்சொல்லை மறந்துவிட்டேன் என்பதைத் தேர்ந்தெடுத்து மின்னஞ்சல் இணைப்பைப் பின்பற்றவும்.' },
      ],
    },
  },
};
