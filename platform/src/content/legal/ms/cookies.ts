import type { LegalDocument } from '@/lib/legal';

export const cookies: LegalDocument = {
  title: 'Dasar Kuki',
  intro:
    'Dasar ini menerangkan kuki dan storan pelayar yang digunakan di laman web INOK (inok.my) dan aplikasi (app.inok.my). Kami menggunakannya untuk log masuk anda dan mengingati pilihan anda. Kami tidak menggunakan kuki pengiklanan atau analitik.',
  sections: [
    {
      id: 'cookies',
      title: 'Kuki yang kami gunakan',
      blocks: [
        { p: 'Kuki ialah fail kecil yang disimpan oleh laman web dalam pelayar anda. Laman awam inok.my tidak menetapkan kuki. Aplikasi menetapkan kuki berikut.' },
        {
          table: {
            head: ['Nama', 'Tujuan', 'Kategori', 'Tempoh', 'Penyedia'],
            rows: [
              ['sb-…-auth-token (mungkin dipecahkan kepada bahagian bernombor)', 'Mengekalkan anda dalam keadaan log masuk', 'Perlu', 'Sehingga 400 hari, atau sehingga anda log keluar', 'INOK, menggunakan pengesahan Supabase'],
              ['sb-…-auth-token-code-verifier', 'Melindungi pengesahan e-mel dan pemulihan kata laluan', 'Perlu', 'Sehingga langkah itu selesai', 'INOK, menggunakan pengesahan Supabase'],
              ['NEXT_LOCALE', 'Mengingati bahasa anda', 'Fungsian', 'Sehingga pelayar ditutup', 'INOK'],
              ['inok_org', 'Mengingati organisasi yang terakhir anda buka', 'Fungsian', '90 hari', 'INOK'],
              ['inok_sb', 'Mengingati sama ada menu sisi dilipat', 'Fungsian', 'Satu tahun', 'INOK'],
            ],
          },
        },
      ],
    },
    {
      id: 'storage',
      title: 'Storan pelayar',
      blocks: [
        { p: 'Sebahagian pilihan paparan disimpan dalam storan pelayar anda. Ia kekal pada peranti anda.' },
        {
          table: {
            head: ['Nama', 'Tujuan', 'Kategori', 'Tempoh', 'Penyedia'],
            rows: [
              ['inok.board.view', 'Mengingati cara anda melihat prospek', 'Fungsian', 'Sehingga anda memadamnya', 'INOK'],
              ['inok.deals.details', 'Mengingati sama ada panel butiran dibuka', 'Fungsian', 'Sehingga anda memadamnya', 'INOK'],
              ['inok-checklist-…', 'Mengingati item yang anda tandakan dalam senarai semak artikel', 'Fungsian', 'Sehingga anda memadamnya', 'INOK'],
              ['mitra.catalogue.compare.v1', 'Menyimpan produk yang sedang anda bandingkan', 'Fungsian', 'Sehingga tab ditutup', 'INOK'],
            ],
          },
        },
      ],
    },
    {
      id: 'third-parties',
      title: 'Pihak ketiga',
      blocks: [
        { p: 'Tiada rangkaian pengiklanan, piksel pemasaran atau skrip analitik pihak ketiga di INOK. Cloudflare menyampaikan halaman kami dan memproses maklumat teknikal permintaan untuk tujuan itu.' },
        { p: 'Video dalam berita perniagaan dimuatkan daripada perkhidmatan privasi dipertingkat YouTube hanya apabila anda memilih untuk memainkannya. YouTube kemudiannya mungkin menyimpan maklumat dalam pelayar anda di bawah dasarnya sendiri. Butang kongsi ialah pautan biasa dan tidak menghantar apa-apa sehingga anda memilihnya.' },
      ],
    },
    {
      id: 'choices',
      title: 'Pilihan anda',
      blocks: [
        { p: 'Anda boleh memadam atau menyekat kuki dan storan dalam tetapan pelayar. Jika anda menyekat kuki yang perlu, anda tidak dapat kekal log masuk. Oleh sebab kami tidak menggunakan teknologi pengiklanan atau penjejakan pilihan, kami tidak memaparkan sepanduk persetujuan. Jika keadaan berubah, kami akan mengemas kini dasar ini dan meminta pilihan anda jika diperlukan.' },
      ],
    },
    {
      id: 'contact',
      title: 'Pertanyaan',
      blocks: [{ p: 'Pertanyaan mengenai dasar ini boleh dihantar kepada {contact}.' }],
    },
  ],
};
