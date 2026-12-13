import type { LegalDocument } from '@/lib/legal';

export const governmentDisclaimer: LegalDocument = {
  title: 'Notis Bantuan Kerajaan',
  intro:
    'INOK membantu perniagaan menemui program bantuan kerajaan dan peluang berkaitan. Notis ini menerangkan apa yang dilakukan dan tidak dilakukan oleh panduan kami.',
  sections: [
    {
      id: 'independent',
      title: 'INOK adalah bebas',
      blocks: [
        { p: 'INOK bukan agensi kerajaan. Ia tidak bergabung dengan, tidak disokong oleh dan tidak bertindak bagi pihak mana-mana kementerian, agensi atau penyedia program melainkan dinyatakan dengan jelas dengan kebenaran organisasi itu. Nama agensi dan program digunakan hanya untuk mengenal pasti mereka.' },
      ],
    },
    {
      id: 'sources',
      title: 'Sumber dan ketepatan',
      blocks: [
        { p: 'Maklumat program diambil daripada sumber rasmi, yang dipautkan pada setiap halaman program, dan disemak sebelum diterbitkan. Setiap halaman menunjukkan bila maklumat itu terakhir disahkan.' },
        { p: 'Syarat kelayakan, jumlah, dokumen dan tarikh boleh berubah tanpa notis. Sahkan syarat semasa dan ketersediaan dengan sumber rasmi sebelum bergantung padanya. Jika kami tidak dapat mengesahkan bahawa sesuatu program dibuka, kami tidak memaparkannya sebagai dibuka.' },
      ],
    },
    {
      id: 'recommendations',
      title: 'Cadangan diperibadikan',
      blocks: [
        { p: 'Cadangan mungkin diperibadikan berdasarkan profil perniagaan dan jawapan anda, dibandingkan dengan kriteria program yang diterbitkan. Padanan atau kedudukan ialah panduan awal. Ia bukan keputusan kelayakan dan tidak menjamin kelulusan atau pembiayaan. Ketiadaan padanan bukan penolakan.' },
      ],
    },
    {
      id: 'applications',
      title: 'Permohonan dan fi',
      blocks: [
        { p: 'Permohonan tertakluk kepada syarat rasmi penyedia dan mesti dibuat melalui saluran rasminya. Penyedia program membuat keputusan muktamad. INOK tidak meluluskan geran atau pembiayaan dan tidak bertindak bagi pihak anda di hadapan agensi.' },
        { p: 'INOK tidak mengenakan fi permohonan kerajaan dan tidak akan menawarkan untuk mendapatkan kelulusan dengan bayaran. Berhati-hati dengan sesiapa yang berbuat demikian.' },
      ],
    },
    {
      id: 'corrections',
      title: 'Pembetulan',
      blocks: [
        { p: 'Jika anda menemui maklumat yang salah atau lapuk, hantar nama program dan sumber rasminya kepada {contact}. Program yang anda simpan, nota dan penjejakan permohonan tidak diumumkan.' },
      ],
    },
  ],
};
