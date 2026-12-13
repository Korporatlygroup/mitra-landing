import type { LegalDocument } from '@/lib/legal';

export const complaints: LegalDocument = {
  title: 'Aduan dan Standard Komuniti',
  intro:
    'Standard ini terpakai kepada semua pengguna INOK. Halaman ini juga menerangkan cara melaporkan masalah dan apa yang mungkin berlaku selepas itu.',
  sections: [
    {
      id: 'standards',
      title: 'Standard komuniti',
      blocks: [
        { p: 'Perkara berikut tidak dibenarkan di INOK:' },
        {
          table: {
            head: ['Kelakuan', 'Contoh'],
            rows: [
              ['Penipuan dan identiti palsu', 'Perniagaan rekaan, penyamaran, permintaan kod keselamatan'],
              ['Salah nyata', 'Kelayakan, pensijilan atau sokongan palsu'],
              ['Penyenaraian mengelirukan', 'Penerangan, harga atau imej tidak tepat, ulasan rekaan'],
              ['Komunikasi kesat', 'Ugutan, gangguan atau ucapan kebencian'],
              ['Spam dan penuaian data', 'Mesej pukal tidak diminta, mengumpul butiran hubungan tanpa kuasa'],
              ['Pelanggaran harta intelek', 'Barang tiruan, penggunaan nama, tanda atau imej tanpa kebenaran'],
              ['Salah laku komersial', 'Menyalahgunakan sebut harga atau perjanjian, sengaja tidak menunaikan komitmen'],
              ['Tawaran haram atau tidak selamat', 'Barang dan perkhidmatan terlarang, dicuri atau tidak berlesen'],
            ],
          },
        },
      ],
    },
    {
      id: 'report',
      title: 'Cara melaporkan masalah',
      blocks: [
        {
          table: {
            head: ['Perkara', 'Cara melaporkan'],
            rows: [
              ['Penyenaraian, produk, ulasan atau permintaan', 'Log masuk dan gunakan pilihan lapor pada halaman itu'],
              ['Masalah dengan perjanjian', 'Buka perjanjian dan pilih "Laporkan isu" semasa kerja sedang berjalan atau menunggu pengesahan'],
              ['Aduan privasi atau permintaan data', 'Akaun saya, "Permintaan data anda", atau e-mel {contact}'],
              ['Penipuan, pertikaian, harta intelek atau perkara lain', 'E-mel {contact} dengan alamat halaman, nama pihak terlibat dan apa yang berlaku'],
            ],
          },
        },
        { p: 'Simpan mesej dan rekod yang berkaitan. Jangan hantar imej kad pengenalan atau butiran bank.' },
      ],
    },
    {
      id: 'review',
      title: 'Semakan dan penyederhanaan',
      blocks: [
        { p: 'Kami menyemak laporan berdasarkan maklumat yang ada di Platform dan boleh meminta maklumat lanjut daripada pihak terlibat. Semasa atau selepas semakan, kami boleh menyembunyikan atau membuang kandungan, meminta pembetulan, menarik balik pengesahan, atau mengehadkan, menggantung atau menutup akaun.' },
        { p: 'Kami akan memaklumkan keputusan jika sesuai. Kami mungkin tidak dapat berkongsi butiran tindakan terhadap pengguna lain.' },
      ],
    },
    {
      id: 'appeals',
      title: 'Rayuan',
      blocks: [
        { p: 'Jika kandungan atau akaun anda disekat, anda boleh meminta keputusan itu disemak semula dengan menulis kepada {contact} berserta sebab dan bukti sokongan.' },
      ],
    },
    {
      id: 'disputes',
      title: 'Pertikaian dan eskalasi',
      blocks: [
        { p: 'INOK tidak memegang bayaran antara pengguna, tidak boleh memerintahkan bayaran balik atau pelaksanaan dan tidak memutuskan pertikaian komersial. Bagi pertikaian bayaran atau penghantaran, tulis kepada pihak satu lagi terlebih dahulu. Bergantung pada perkara itu, anda juga boleh merujuk kepada Kementerian Perdagangan Dalam Negeri dan Kos Sara Hidup (KPDN), Tribunal Tuntutan Pengguna, bank anda atau polis.' },
        { p: 'Kami boleh melaporkan penipuan, ugutan, barang haram atau insiden keselamatan yang disyaki kepada pihak berkuasa yang berkenaan dan memenuhi permintaan sah mereka.' },
      ],
    },
  ],
};
