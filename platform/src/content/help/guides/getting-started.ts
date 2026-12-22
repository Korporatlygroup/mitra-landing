import type { GuideDef } from '../types';

export const guide: GuideDef = {
  slug: 'getting-started', category: 'start', order: 1, tour: true, goTo: '/', related: ['business-profile', 'account-settings', 'troubleshooting'],
  shots: [
    { id: 'home-checklist', alt: 'The Home page with the Getting started checklist for a new business.', caption: '1. Your checklist shows what to do next.' },
  ],
  text: {
    en: {
      title: 'Getting started', summary: 'Create your account, say whether you sell, buy or both, and learn where things are.',
      steps: [
        'Choose Create account. Enter your name, e-mail and a password of at least 10 characters with a capital letter, a small letter and a number, and accept the two consents.',
        'Open the confirmation e-mail and select the link. You are signed in.',
        'Say what you want to do: list your business, buy, or join as a partner. This creates your organisation (you can add another later).',
        'If you list a business, the quick start asks for your basics and sends your public page for review. Everything else can wait.',
        'Find your way around: on a computer use the side menu; on a phone use the tabs at the bottom and the More tab. Use the organisation switcher at the top if you belong to more than one.',
      ],
      outcome: 'You are signed in, you have an organisation, and Home shows your next step.',
      faq: [
        { q: 'Do I need a business to use INOK?', a: 'No. You can search the directory and read guides without one. Messaging and requests need an organisation (a buyer organisation is enough).' },
        { q: 'Can I change my language?', a: 'Yes. Use the language switcher in the top bar, or save it under My account.' },
      ],
    },
    ms: {
      title: 'Mula di sini', summary: 'Buat akaun, pilih sama ada anda menjual, membeli atau kedua-duanya, dan kenali di mana semuanya.',
      steps: [
        'Pilih Buat akaun. Masukkan nama, e-mel dan kata laluan sekurang-kurangnya 10 aksara dengan huruf besar, huruf kecil dan nombor, kemudian terima dua persetujuan.',
        'Buka e-mel pengesahan dan pilih pautan. Anda akan log masuk.',
        'Pilih apa yang anda mahu buat: senaraikan perniagaan, beli, atau sertai sebagai rakan kongsi. Ini mencipta organisasi anda.',
        'Jika anda menyenaraikan perniagaan, mula pantas meminta maklumat asas dan menghantar halaman awam anda untuk semakan. Yang lain boleh menunggu.',
        'Kenali menu: di komputer gunakan menu sisi; di telefon gunakan tab bawah dan tab Lagi. Gunakan penukar organisasi di atas jika anda dalam lebih daripada satu.',
      ],
      outcome: 'Anda telah log masuk, mempunyai organisasi, dan Laman Utama menunjukkan langkah seterusnya.',
      faq: [
        { q: 'Adakah saya perlu ada perniagaan untuk guna INOK?', a: 'Tidak. Anda boleh mencari dalam direktori dan membaca panduan tanpa perniagaan. Mesej dan permintaan memerlukan organisasi (organisasi pembeli sudah memadai).' },
        { q: 'Boleh saya tukar bahasa?', a: 'Boleh. Gunakan penukar bahasa di bar atas, atau simpan di Akaun saya.' },
      ],
    },
    ta: {
      title: 'தொடங்குவது', summary: 'கணக்கை உருவாக்கி, விற்பனை, வாங்குதல் அல்லது இரண்டையும் தேர்ந்தெடுத்து, எல்லாம் எங்கே உள்ளது என்று அறியுங்கள்.',
      steps: [
        'கணக்கை உருவாக்கு என்பதைத் தேர்ந்தெடுக்கவும். பெயர், மின்னஞ்சல், பெரிய எழுத்து, சிறிய எழுத்து, எண் உள்ள குறைந்தது 10 எழுத்துகள் கொண்ட கடவுச்சொல்லை உள்ளிட்டு இரண்டு ஒப்புதல்களை ஏற்கவும்.',
        'உறுதிப்படுத்தும் மின்னஞ்சலைத் திறந்து இணைப்பைத் தேர்ந்தெடுக்கவும். நீங்கள் உள்நுழைவீர்கள்.',
        'என்ன செய்ய விரும்புகிறீர்கள் என்று தேர்ந்தெடுக்கவும்: வணிகத்தைப் பட்டியலிடு, வாங்கு, அல்லது கூட்டாளியாகச் சேர். இது உங்கள் நிறுவனத்தை உருவாக்கும்.',
        'வணிகத்தைப் பட்டியலிட்டால், விரைவுத் தொடக்கம் அடிப்படைத் தகவலைக் கேட்டு உங்கள் பொதுப் பக்கத்தை மதிப்பாய்வுக்கு அனுப்பும். மற்றவை பிறகு செய்யலாம்.',
        'கணினியில் பக்க மெனுவையும், தொலைபேசியில் கீழ் தாவல்களையும் மேலும் தாவலையும் பயன்படுத்துங்கள். ஒன்றுக்கு மேற்பட்ட நிறுவனங்கள் இருந்தால் மேலே உள்ள நிறுவன மாற்றியைப் பயன்படுத்துங்கள்.',
      ],
      outcome: 'நீங்கள் உள்நுழைந்துள்ளீர்கள், உங்களுக்கு நிறுவனம் உள்ளது, முகப்பு அடுத்த படியைக் காட்டும்.',
      faq: [
        { q: 'INOK ஐப் பயன்படுத்த வணிகம் வேண்டுமா?', a: 'இல்லை. வணிகம் இல்லாமலே அடைவில் தேடி வழிகாட்டிகளைப் படிக்கலாம். செய்திகள், கோரிக்கைகளுக்கு நிறுவனம் தேவை (வாங்குபவர் நிறுவனம் போதும்).' },
        { q: 'மொழியை மாற்றலாமா?', a: 'ஆம். மேல் பட்டியில் உள்ள மொழி மாற்றியைப் பயன்படுத்துங்கள் அல்லது எனது கணக்கில் சேமியுங்கள்.' },
      ],
    },
  },
};
