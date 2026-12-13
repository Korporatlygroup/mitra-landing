import type { LegalDocument } from '@/lib/legal';

export const marketplacePolicy: LegalDocument = {
  title: 'Dasar Pembeli, Penjual dan Pembekal',
  intro:
    'Dasar ini menetapkan standard yang diharapkan oleh INOK daripada Pembeli, Penjual dan Pembekal, serta peranan yang dimainkan oleh INOK. Ia merupakan sebahagian daripada Terma Perkhidmatan.',
  sections: [
    {
      id: 'role',
      title: 'Peranan INOK',
      blocks: [
        { p: 'INOK ialah platform untuk penemuan perniagaan, komunikasi, perolehan dan perjanjian komersial. Kontrak barang dan perkhidmatan dibuat secara terus antara Pembeli dengan Penjual atau Pembekal. Pada masa ini INOK tidak memegang wang pelanggan, tidak mengendalikan eskrow dan tidak menjamin sebarang transaksi.' },
      ],
    },
    {
      id: 'sellers',
      title: 'Kewajipan Penjual',
      blocks: [
        {
          ul: [
            'Berikan maklumat perniagaan yang tepat, termasuk nama perniagaan berdaftar dan butiran pendaftaran jika anda berdaftar.',
            'Kemas kini butiran hubungan dan balas pertanyaan dalam masa yang munasabah.',
            'Tawarkan hanya barang dan perkhidmatan tulen yang anda berhak jual, dan pegang lesen serta pensijilan yang diperlukan.',
            'Tunjukkan harga penuh, termasuk penghantaran, cukai dan caj lain, apabila memberikan sebut harga.',
            'Nyatakan tarikh, jangkaan deposit dan syarat pembatalan dengan jujur. Untuk mengubah terma yang diterima, persetujui sebut harga baharu.',
            'Maklumkan Pembeli dengan segera jika anda tidak dapat menunaikan komitmen.',
          ],
        },
      ],
    },
    {
      id: 'buyers',
      title: 'Kewajipan Pembeli',
      blocks: [
        {
          ul: [
            'Hantar pertanyaan dan permintaan yang tulen dan tepat, serta berkomunikasi dengan hormat.',
            'Terima sebut harga hanya apabila anda berniat meneruskannya, selepas membaca termanya.',
            'Bayar sebagaimana dipersetujui dengan Penjual atau Pembekal.',
            'Laporkan masalah dengan jujur, dengan sebab dan penerangan yang tepat.',
            'Jangan gunakan butiran hubungan perniagaan untuk pemasaran yang tidak berkaitan.',
          ],
        },
      ],
    },
    {
      id: 'suppliers',
      title: 'Kewajipan Pembekal dan rakan kongsi',
      blocks: [
        { p: 'Selain kewajipan Penjual, Pembekal dan rakan kongsi antarabangsa mesti menyatakan dengan jelas:' },
        {
          ul: [
            'harga, mata wang, tempoh sah, kuantiti pesanan minimum dan tempoh penyediaan;',
            'kaedah penghantaran, tanggungjawab penghantaran dan bila risiko berpindah;',
            'tambang, insurans, duti, cukai, kos sampel dan caj bank;',
            'kaedah bayaran yang diterima; dan',
            'syarat import, eksport, keselamatan produk dan pelabelan yang terpakai.',
          ],
        },
      ],
    },
    {
      id: 'disclosure',
      title: 'Maklumat wajib untuk perdagangan dalam talian',
      blocks: [
        { p: 'Penjual yang tertakluk kepada Peraturan-Peraturan Pelindungan Pengguna (Transaksi Perdagangan Elektronik) 2024 mesti mendedahkan maklumat yang dikehendaki, termasuk dalam bahasa kebangsaan. Ia merangkumi:' },
        {
          ul: [
            'nama pembekal atau syarikat, alamat laman web, alamat e-mel dan nombor telefon;',
            'alamat tempat perdagangan atau pengiklanan dijalankan;',
            'ciri utama barang atau perkhidmatan;',
            'harga penuh, termasuk penghantaran, cukai dan kos lain;',
            'kaedah bayaran, terma jualan dan anggaran masa penghantaran; dan',
            'sebarang perakuan kesihatan atau keselamatan yang berkenaan.',
          ],
        },
      ],
    },
    {
      id: 'operator',
      title: 'Apa yang dilakukan INOK',
      blocks: [
        {
          ul: [
            'Menyemak penyenaraian, produk dan rekod pembekal sebelum diterbitkan.',
            'Menyediakan cara untuk melaporkan kandungan dan membuat aduan.',
            'Menyederhanakan laporan dan ulasan, dan boleh menyembunyikan atau membuang kandungan atau mengehadkan akaun.',
            'Menyimpan rekod pasaran sebagaimana dikehendaki undang-undang.',
            'Merekodkan perjanjian dan memaparkan isu dilaporkan kepada pihak terlibat dan kakitangan yang diberi kuasa.',
          ],
        },
        { p: 'INOK tidak boleh memaksa Penjual atau Pembekal membuat bayaran balik, menghantar atau melaksanakan, dan tidak memutuskan pertikaian antara pengguna.' },
      ],
    },
    {
      id: 'enforcement',
      title: 'Penguatkuasaan',
      blocks: [
        { p: 'Pelanggaran boleh membawa kepada amaran, permintaan pembetulan, pembuangan kandungan, penarikan balik pengesahan, penggantungan atau penutupan akaun, atau laporan kepada pihak berkuasa. Penipuan, barang tiruan atau haram dan identiti palsu boleh membawa kepada penggantungan serta-merta. Pertanyaan boleh dihantar kepada {contact}.' },
      ],
    },
  ],
};
