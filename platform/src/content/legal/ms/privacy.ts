import type { LegalDocument } from '@/lib/legal';

export const privacy: LegalDocument = {
  title: 'Notis Privasi',
  intro:
    'INOK menghormati privasi anda dan komited melindungi maklumat peribadi anda. Notis Privasi ini menerangkan cara kami mengumpul, menggunakan, menyimpan dan mendedahkan maklumat peribadi apabila anda menggunakan platform dan perkhidmatan kami, serta hak anda di bawah Akta Perlindungan Data Peribadi 2010 Malaysia.',
  sections: [
    {
      id: 'scope',
      title: 'Siapa yang diliputi',
      blocks: [
        { p: 'INOK mengendalikan laman web dan aplikasi INOK serta menentukan cara maklumat peribadi yang dikumpul melaluinya digunakan. Notis ini meliputi pelawat, pembeli, pemilik perniagaan dan kakitangan mereka, wakil perniagaan, orang hubungan pembekal dan rakan kongsi, serta pentadbir kami. Soalan privasi boleh dihantar kepada {contact}.' },
      ],
    },
    {
      id: 'collected',
      title: 'Maklumat yang kami kumpul',
      blocks: [
        {
          table: {
            head: ['Kategori', 'Kandungan', 'Bila dikumpul'],
            rows: [
              ['Akaun', 'Nama, alamat e-mel, kata laluan (disimpan hanya dalam bentuk cincang yang dilindungi), bahasa pilihan, serta rekod terma dan persetujuan yang anda terima', 'Semasa mendaftar atau mengemas kini akaun'],
              ['Organisasi', 'Keahlian, peranan, jemputan dan permohonan menyertai', 'Semasa mewujudkan atau menyertai organisasi'],
              ['Pendaftaran perniagaan', 'Nama, jenis dan kategori perniagaan, butiran pendaftaran, alamat, telefon dan e-mel perniagaan, serta nama dan butiran hubungan wakil yang diberi kuasa', 'Apabila perniagaan disenaraikan atau disahkan'],
              ['Kandungan diterbitkan', 'Penyenaraian, produk, perkhidmatan, harga, imej, portfolio dan ulasan', 'Apabila anda menerbitkannya'],
              ['Dokumen dimuat naik', 'Dokumen sokongan pengesahan perniagaan atau pembekal, dan lampiran permintaan perolehan', 'Apabila anda memuat naiknya'],
              ['Komunikasi dan perdagangan', 'Pertanyaan, mesej, permintaan pembeli, sebut harga, perjanjian, kemajuan pesanan, isu dilaporkan dan rekod perolehan', 'Apabila anda menggunakan ciri ini'],
              ['Bantuan kerajaan', 'Keperluan perniagaan dan jawapan kelayakan, program disimpan, nota, penjejakan permohonan dan pilihan peringatan', 'Apabila anda memilih menggunakan alat ini'],
              ['Keutamaan', 'Keutamaan pemberitahuan dan berita, item disimpan dan pilihan pemasaran', 'Apabila anda menetapkannya'],
              ['Pernyataan minat', 'Nama, alamat e-mel, nombor telefon dan nama perniagaan (pilihan), perkara yang anda minati, mesej anda dan persetujuan anda', 'Apabila anda menghantar borang Nyatakan minat, dengan atau tanpa akaun'],
              ['Keselamatan dan teknikal', 'Rekod log masuk dan pentadbiran, had untuk mencegah penyalahgunaan, serta maklumat permintaan, termasuk alamat IP, yang diproses oleh penyedia pengehosan kami', 'Secara automatik'],
            ],
          },
        },
        { p: 'Kami tidak meminta imej kad pengenalan, nombor kad bank atau maklumat biometrik. Jangan sertakannya dalam mesej, nota atau muat naik.' },
        { p: 'Kebanyakan maklumat datang daripada anda. Sebahagian datang daripada rakan sekerja dalam organisasi anda, pengguna lain yang berurusan dengan anda, dan rekod yang terhasil semasa anda menggunakan Platform.' },
      ],
    },
    {
      id: 'uses',
      title: 'Cara kami menggunakan maklumat',
      blocks: [
        { p: 'Kami menggunakan maklumat peribadi untuk:' },
        {
          ul: [
            'mewujudkan, melindungi dan menyokong akaun anda;',
            'menerbitkan maklumat perniagaan yang anda pilih untuk diumumkan dan membantu orang lain menemuinya;',
            'menyampaikan pertanyaan, mesej, sebut harga, perjanjian dan permintaan perolehan;',
            'mengesahkan perniagaan dan menyederhanakan kandungan;',
            'memperibadikan cadangan dan padanan bantuan kerajaan berdasarkan profil perniagaan dan jawapan anda;',
            'menghantar notis akaun, keselamatan dan transaksi;',
            'mencegah penipuan dan penyalahgunaan, mengendalikan aduan dan memenuhi kewajipan undang-undang;',
            'menjawab dan membuat susulan atas pernyataan minat yang anda hantar;',
            'menambah baik Platform menggunakan maklumat agregat atau tanpa pengenalan diri.',
          ],
        },
        { p: 'Kami tidak menjual maklumat peribadi, tidak menggunakan penjejakan berasaskan iklan dan tidak mengeksploitasi maklumat anda bagi tujuan komersial yang tidak berkaitan.' },
        { p: 'Maklumat akaun perlu diberikan untuk memiliki akaun. Medan pilihan, alat bantuan kerajaan dan pemasaran adalah pilihan anda. Jika anda tidak memberikan maklumat yang diperlukan oleh sesuatu ciri, ciri itu mungkin tidak tersedia.' },
      ],
    },
    {
      id: 'recommendations',
      title: 'Cadangan dan padanan bantuan',
      blocks: [
        { p: 'Cadangan dan padanan program dijana daripada profil perniagaan anda dan jawapan yang anda berikan, berdasarkan kriteria program yang diterbitkan. Ia hanyalah panduan dan tidak menentukan kelayakan atau kelulusan. Jawapan anda tidak dipaparkan dalam direktori awam dan tidak dihantar oleh INOK kepada penyedia program.' },
      ],
    },
    {
      id: 'visibility',
      title: 'Maklumat awam, dikongsi dan persendirian',
      blocks: [
        {
          table: {
            head: ['Keterlihatan', 'Maklumat'],
            rows: [
              ['Awam', 'Penyenaraian perniagaan, produk dan perkhidmatan yang diterbitkan, ulasan yang diluluskan, serta nombor telefon atau e-mel hanya jika perniagaan memilih memaparkannya'],
              ['Dikongsi dengan pihak satu lagi', 'Pertanyaan, mesej, permintaan, sebut harga, lampiran, perjanjian dan rekod pesanan, dapat dilihat oleh pihak terlibat'],
              ['Dikongsi dalam organisasi anda', 'Rekod yang boleh diakses oleh ahli mengikut peranan mereka'],
              ['Persendirian', 'E-mel log masuk, kata laluan, dokumen pengesahan, alamat dan butiran hubungan persendirian, jawapan bantuan dan nota'],
            ],
          },
        },
        { p: 'Kakitangan INOK yang diberi kuasa boleh mengakses maklumat apabila peranan mereka memerlukannya, contohnya untuk mengesahkan perniagaan, menyiasat laporan atau menjawab permintaan privasi. Akaun pentadbir memerlukan pengesahan tambahan dan tindakan pentadbiran direkodkan.' },
      ],
    },
    {
      id: 'sharing',
      title: 'Penyedia perkhidmatan dan pendedahan',
      blocks: [
        { p: 'Kami menggunakan penyedia perkhidmatan untuk mengendalikan Platform. Mereka memproses maklumat bagi pihak kami.' },
        {
          table: {
            head: ['Penyedia', 'Perkhidmatan'],
            rows: [
              ['Supabase', 'Pangkalan data, log masuk dan storan fail persendirian'],
              ['Cloudflare', 'Pengehosan, penyampaian dan perlindungan laman web serta aplikasi'],
              ['Resend', 'Penghantaran e-mel akaun, jemputan dan pemberitahuan'],
            ],
          },
        },
        { p: 'Kami juga mendedahkan maklumat jika undang-undang menghendakinya, jika pihak berkuasa memintanya secara sah, atau jika perlu untuk melindungi pengguna, menyiasat penipuan atau mempertahankan hak di sisi undang-undang. Selain itu, kami tidak mendedahkan komunikasi persendirian anda.' },
        { p: 'Jika anda memainkan video terbenam, penyedianya (YouTube) menerima maklumat teknikal daripada pelayar anda. Lihat Dasar Kuki.' },
      ],
    },
    {
      id: 'transfers',
      title: 'Pemindahan antarabangsa',
      blocks: [
        { p: 'Maklumat peribadi diproses di luar Malaysia supaya kami dapat menyediakan perkhidmatan yang anda minta. Pangkalan data, log masuk dan storan fail kami dihoskan di Jepun. Cloudflare memproses permintaan melalui rangkaian antarabangsanya, dan penyedia e-mel kami mungkin memproses mesej di negara lain.' },
        { p: 'Apabila anda menghantar permintaan perolehan kepada Pembekal di luar Malaysia, termasuk di India, Pembekal menerima maklumat dalam permintaan anda dan mengendalikannya di bawah undang-undang yang terpakai kepadanya. Kongsikan hanya apa yang diperlukan oleh Pembekal.' },
      ],
    },
    {
      id: 'retention',
      title: 'Penyimpanan dan pemadaman',
      blocks: [
        { p: 'Kami menyimpan maklumat peribadi hanya selagi diperlukan bagi tujuan ia dikumpul, termasuk untuk memenuhi kewajipan undang-undang, perakaunan dan penyimpanan rekod serta menyelesaikan pertikaian.' },
        {
          table: {
            head: ['Maklumat', 'Tempoh disimpan'],
            rows: [
              ['Akaun dan keutamaan', 'Selagi akaun anda dibuka. Selepas ditutup, ia dipadam atau dinyahkenal pasti melainkan sebab lain di bawah terpakai'],
              ['Penyenaraian dan produk awam', 'Selagi diterbitkan. Ia dikeluarkan daripada paparan awam apabila ditarik balik atau apabila perniagaan menutup akaunnya'],
              ['Rekod pembekal pasaran dan transaksi', 'Sekurang-kurangnya tiga tahun jika dikehendaki oleh Peraturan-Peraturan Pelindungan Pengguna (Transaksi Perdagangan Elektronik) 2024'],
              ['Perjanjian, mesej dan rekod perolehan', 'Selagi diperlukan sebagai rekod pihak-pihak dan bagi kemungkinan pertikaian'],
              ['Dokumen dan keputusan pengesahan', 'Selagi diperlukan untuk menyokong pengesahan dan menjawab soalan mengenainya'],
              ['Pernyataan minat', 'Selama yang diperlukan untuk menjawab dan membuat susulan atas minat anda, atau sehingga anda meminta kami memadamnya'],
              ['Rekod keselamatan dan audit', 'Selagi diperlukan untuk melindungi Platform dan menyiasat insiden'],
            ],
          },
        },
        { p: 'Penutupan akaun tidak membuang maklumat yang diperlukan pihak lain sebagai rekod urusan mereka dengan anda, atau yang dikehendaki undang-undang untuk disimpan. Kami akan memaklumkan apa yang boleh dan tidak boleh kami padamkan.' },
      ],
    },
    {
      id: 'rights',
      title: 'Hak anda dan penutupan akaun',
      blocks: [
        { p: 'Tertakluk kepada syarat dalam Akta, anda boleh:' },
        {
          ul: [
            'meminta akses kepada maklumat peribadi anda;',
            'meminta kami membetulkan maklumat yang tidak tepat, tidak lengkap atau lapuk;',
            'menarik balik persetujuan atau meminta kami mengehadkan pemprosesan, termasuk pemasaran langsung;',
            'meminta kami memindahkan maklumat anda kepada organisasi lain jika boleh dari segi teknikal;',
            'meminta kami menutup akaun anda dan memadam maklumat yang tidak lagi diperlukan.',
          ],
        },
        { p: 'Pengguna yang log masuk boleh menghantar permintaan di bawah "Permintaan data anda" dalam Akaun saya. Jika tidak, e-mel {contact}. Kami akan mengesahkan identiti anda dan menjawab permintaan akses dan pembetulan dalam tempoh yang dikehendaki Akta, lazimnya 21 hari. Jika kami tidak dapat memenuhi permintaan, kami akan menerangkan sebabnya.' },
        { p: 'Pemasaran adalah pilihan, tidak pernah ditanda terlebih dahulu dan boleh ditarik balik pada bila-bila masa dalam Akaun saya. Mesej penting mengenai akaun dan keselamatan masih dihantar selagi akaun anda dibuka.' },
      ],
    },
    {
      id: 'security',
      title: 'Keselamatan',
      blocks: [
        { p: 'Langkah kami termasuk sambungan disulitkan, syarat kata laluan, had percubaan log masuk berulang, pengesahan tambahan bagi pentadbir, akses berasaskan peranan yang mengasingkan rekod setiap organisasi, storan persendirian bagi dokumen pengesahan dan rekod audit.' },
        { p: 'Tiada sistem yang selamat sepenuhnya. Jika berlaku pelanggaran data peribadi, kami akan memaklumkan Pesuruhjaya Perlindungan Data Peribadi dan individu terjejas sebagaimana dikehendaki undang-undang.' },
      ],
    },
    {
      id: 'children',
      title: 'Kanak-kanak',
      blocks: [
        { p: 'INOK ialah platform perniagaan untuk orang berumur 18 tahun ke atas. Jika anda percaya seorang kanak-kanak telah memberikan maklumat peribadi kepada kami, hubungi {contact} dan kami akan mengambil langkah sewajarnya untuk membuangnya.' },
      ],
    },
    {
      id: 'complaints',
      title: 'Aduan dan perubahan notis',
      blocks: [
        { p: 'Hantar aduan privasi kepada {contact} atau gunakan "Permintaan data anda" dalam Akaun saya. Jika anda tidak berpuas hati dengan jawapan kami, anda boleh mengadu kepada Pesuruhjaya Perlindungan Data Peribadi Malaysia.' },
        { p: 'Kami boleh mengemas kini notis ini. Kami akan menerbitkan versi yang disemak dengan tarikh semakannya, memaklumkan pemegang akaun tentang perubahan penting dan meminta persetujuan jika diperlukan.' },
      ],
    },
  ],
};
