import type { GuideDef } from '../types';

export const guide: GuideDef = {
  slug: 'account-settings', category: 'start', order: 2, tour: false, goTo: '/account', related: ['getting-started', 'troubleshooting'],
  shots: [
    { id: 'account', alt: 'The My account page.', caption: '1. Your details, password and second step.' },
  ],
  text: {
    en: {
      title: 'Account and settings', summary: 'Change your name, language and password, switch on the second step, and choose which e-mails you get.',
      steps: [
        'Open Settings in the side menu (or My account in the account menu at the top).',
        'Under Your details, change your name and language, then select Save.',
        'Under Change password, enter a new password of at least 10 characters with a capital letter, a small letter and a number.',
        'Under Second step, select Set up authenticator app and follow the instructions with an authenticator app on your phone.',
        'Choose whether you want marketing messages, and which e-mail notifications you receive. Account and security messages are always sent when needed.',
      ],
      outcome: 'Each section shows a "saved" message, and the second-step section says On once it is set up.',
      faq: [
        { q: 'Who must use the second step?', a: 'Partner organisation owners and INOK staff must. For everyone else it is optional but recommended.' },
        { q: 'Where are my privacy choices?', a: 'In the Privacy section of the same page, and in the privacy notice linked from the footer.' },
      ],
    },
    ms: {
      title: 'Akaun dan tetapan', summary: 'Tukar nama, bahasa dan kata laluan, hidupkan langkah kedua, dan pilih e-mel yang anda terima.',
      steps: [
        'Buka Tetapan dalam menu sisi (atau Akaun saya dalam menu akaun di atas).',
        'Di bawah Butiran anda, tukar nama dan bahasa, kemudian pilih Simpan.',
        'Di bawah Tukar kata laluan, masukkan kata laluan baharu sekurang-kurangnya 10 aksara dengan huruf besar, huruf kecil dan nombor.',
        'Di bawah Langkah kedua, pilih Sediakan aplikasi pengesah dan ikut arahan dengan aplikasi pengesah di telefon anda.',
        'Pilih sama ada anda mahu mesej pemasaran, dan pemberitahuan e-mel yang diterima. Mesej akaun dan keselamatan sentiasa dihantar apabila perlu.',
      ],
      outcome: 'Setiap bahagian menunjukkan mesej "disimpan", dan bahagian langkah kedua menyatakan Hidup selepas disediakan.',
      faq: [
        { q: 'Siapa yang mesti menggunakan langkah kedua?', a: 'Pemilik organisasi rakan kongsi dan kakitangan INOK mesti. Untuk yang lain ia pilihan tetapi disyorkan.' },
        { q: 'Di mana pilihan privasi saya?', a: 'Dalam bahagian Privasi pada halaman yang sama, dan dalam notis privasi di pautan kaki halaman.' },
      ],
    },
    ta: {
      title: 'கணக்கு மற்றும் அமைப்புகள்', summary: 'பெயர், மொழி, கடவுச்சொல்லை மாற்றவும், இரண்டாம் படியை இயக்கவும், எந்த மின்னஞ்சல்கள் வேண்டும் என்று தேர்ந்தெடுக்கவும்.',
      steps: [
        'பக்க மெனுவில் அமைப்புகளைத் திறக்கவும் (அல்லது மேலுள்ள கணக்கு மெனுவில் எனது கணக்கு).',
        'உங்கள் விவரங்கள் பகுதியில் பெயர், மொழியை மாற்றி சேமி என்பதைத் தேர்ந்தெடுக்கவும்.',
        'கடவுச்சொல்லை மாற்று பகுதியில் பெரிய எழுத்து, சிறிய எழுத்து, எண் உள்ள குறைந்தது 10 எழுத்துகள் கொண்ட புதிய கடவுச்சொல்லை உள்ளிடவும்.',
        'இரண்டாம் படி பகுதியில் அங்கீகரிப்புச் செயலியை அமை என்பதைத் தேர்ந்தெடுத்து, தொலைபேசியில் உள்ள அங்கீகரிப்புச் செயலியுடன் வழிமுறைகளைப் பின்பற்றவும்.',
        'சந்தைப்படுத்தல் செய்திகள் வேண்டுமா, எந்த மின்னஞ்சல் அறிவிப்புகள் வேண்டும் என்று தேர்ந்தெடுக்கவும். கணக்கு, பாதுகாப்புச் செய்திகள் தேவைப்படும்போது எப்போதும் அனுப்பப்படும்.',
      ],
      outcome: 'ஒவ்வொரு பகுதியும் "சேமிக்கப்பட்டது" என்று காட்டும்; இரண்டாம் படி அமைத்த பின் இயக்கத்தில் என்று காட்டும்.',
      faq: [
        { q: 'யார் இரண்டாம் படியைப் பயன்படுத்த வேண்டும்?', a: 'கூட்டாளி நிறுவன உரிமையாளர்களும் INOK ஊழியர்களும் கட்டாயம். மற்றவர்களுக்கு விருப்பம், ஆனால் பரிந்துரைக்கப்படுகிறது.' },
        { q: 'என் தனியுரிமைத் தேர்வுகள் எங்கே?', a: 'அதே பக்கத்தின் தனியுரிமை பகுதியிலும், அடிக்குறிப்பில் உள்ள தனியுரிமை அறிவிப்பிலும்.' },
      ],
    },
  },
};
