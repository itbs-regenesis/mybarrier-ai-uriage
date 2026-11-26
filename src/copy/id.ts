/**
 * ALL customer-facing and DA-facing Indonesian text, and the consent text. Single source of truth.
 * Register: formal Indonesian ("Anda"), skincare terms kept in English where natural.
 * Pending CMP, Brand, Regulatory, and Legal review (docs/OPEN_ITEMS.md O04, O06, O07, O08, O10).
 * Placeholders in braces, for example {months}, are filled by `fill()`.
 */
import type { Concern, Profile } from '@/domain/questionnaire';
import type { ObservationType, RegionKey, Angle } from '@/domain/observation';
import type { ProductKey, RecommendationVariant } from '@/domain/recommendation';
import type { StepType } from '@/domain/routine';
import type { QualityIssueKey } from '@/domain/quality';
import type { PhotoFinding } from '@/domain/photoSignal';

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));
}

export const app = {
  name: 'Skin Barrier Check',
  brand: 'URIAGE Eau Thermale',
  topMeta: 'Guardian · Skin Barrier Check',
  footer: 'URIAGE Eau Thermale · Skin Barrier Check · Konsultasi edukatif di Guardian',
  draftBanner:
    'DRAFT, belum disetujui Legal. Teks persetujuan masih menunggu persetujuan Legal; pilot belum boleh dimulai.',
  skipToContent: 'Lewati ke konten utama',
  loading: 'Memuat…',
  offline:
    'Anda sedang offline. Konsultasi tanpa foto tetap dapat dilakukan; data akan dikirim saat koneksi kembali.',
  backOnline: 'Koneksi kembali. Data yang tertunda sedang dikirim.',
  pendingSync: '{count} data menunggu dikirim',
};

export const auth = {
  title: 'Masuk Dermo Advisor',
  subtitle: 'Masuk sekali untuk perangkat ini, lalu pilih toko.',
  username: 'Nama pengguna',
  password: 'Kata sandi',
  submit: 'Masuk',
  logout: 'Keluar',
  invalid: 'Nama pengguna atau kata sandi salah.',
  locked: 'Terlalu banyak percobaan. Silakan coba lagi dalam beberapa menit.',
  storeTitle: 'Pilih toko',
  storeSubtitle: 'Toko yang dipilih akan diingat di perangkat ini.',
  storeConfirm: 'Gunakan toko ini',
  noStores: 'Akun Anda belum ditautkan ke toko mana pun. Hubungi admin.',
  startConsultation: 'Mulai Konsultasi',
  changeStore: 'Ganti toko',
  adminArea: 'Halaman Admin',
  signedInAs: 'Masuk sebagai {name}',
  storeLabel: 'Toko: {store}',
};

export const welcome = {
  eyebrow: 'URIAGE · Guardian In-Store Experience',
  title: 'Skin Barrier Check',
  lead: 'Kenali kondisi kenyamanan skin barrier Anda hari ini dan dapatkan rekomendasi routine URIAGE yang sederhana.',
  duration: 'Sekitar 3 sampai 5 menit · Foto bersifat opsional',
  start: 'Mulai',
  note: 'Konsultasi skincare edukatif. Alat ini tidak mendiagnosis kondisi medis.',
};

/**
 * DRAFT consent text v0.1 for Legal review (prompt 10.1). The full text, joined, is stored in
 * `consent_versions` with its SHA-256. Changing any word here requires a new version.
 */
export const consent = {
  version: '0.1-draft',
  title: 'Persetujuan Anda',
  intro:
    'Sebelum memulai, mohon baca ringkasan berikut. Anda dapat menyetujui konsultasi tanpa foto saja, atau sekaligus menyetujui analisis foto.',
  purposeTitle: 'Tujuan',
  purpose:
    'Memberikan penilaian visual dan edukatif tentang kenyamanan skin barrier serta rekomendasi routine URIAGE, dan menyusun analisis layanan secara agregat (tanpa identitas).',
  notCollectedTitle: 'Yang tidak kami kumpulkan',
  notCollected: 'Kami tidak meminta nama, nomor telepon, email, alamat, atau identitas lain Anda.',
  controllerTitle: 'Pengendali data',
  controller: 'PT Regenesis Indonesia, bekerja sama dengan URIAGE. Kontak: {contact}.',
  retentionTitle: 'Lama penyimpanan',
  retention:
    'Jawaban, profil kulit, dan hasil analisis terstruktur disimpan paling lama {months} bulan, kemudian dihapus. Foto wajah tidak pernah disimpan.',
  rightsTitle: 'Hak Anda',
  rights:
    'Anda dapat menarik persetujuan dan meminta penghapusan data kapan saja melalui Dermo Advisor atau kontak di atas, menggunakan kode penghapusan yang tertera pada hasil.',
  aLabel: 'Persetujuan A (wajib untuk melanjutkan)',
  aText:
    'Saya menyetujui pemrosesan jawaban kuesioner dan profil kulit yang dihasilkan untuk konsultasi ini, serta untuk analisis layanan secara agregat oleh PT Regenesis Indonesia dan URIAGE.',
  bLabel: 'Persetujuan B (hanya untuk analisis foto, dapat diberikan nanti)',
  bText:
    'Saya menyetujui pengambilan foto wajah saya dan pengiriman foto tersebut ke layanan AI cloud pihak ketiga (Google) untuk dianalisis, yang mungkin diproses di luar Indonesia. Foto tidak disimpan oleh kami; hanya hasil analisis terstruktur yang disimpan. Foto wajah termasuk data biometrik.',
  privacyLink: 'Baca pemberitahuan privasi lengkap',
  agree: 'Saya Setuju dan Lanjutkan',
  agreeWithoutPhoto: 'Lanjut Tanpa Foto',
  decline: 'Tidak Setuju',
  needA: 'Centang Persetujuan A untuk melanjutkan.',
  declinedTitle: 'Terima kasih',
  declinedBody:
    'Tidak ada data yang disimpan. Dermo Advisor tetap dapat membantu Anda memilih produk secara langsung tanpa menggunakan alat ini.',
  backToStart: 'Kembali ke awal',
};

export function consentFullText(): string {
  const c = consent;
  return [
    `${c.title} (versi ${c.version})`,
    c.intro,
    `${c.purposeTitle}: ${c.purpose}`,
    `${c.notCollectedTitle}: ${c.notCollected}`,
    `${c.controllerTitle}: ${c.controller}`,
    `${c.retentionTitle}: ${c.retention}`,
    `${c.rightsTitle}: ${c.rights}`,
    `${c.aLabel}: ${c.aText}`,
    `${c.bLabel}: ${c.bText}`,
  ].join('\n\n');
}

export const age = {
  title: 'Berapa rentang usia Anda?',
  subtitle: 'Kami hanya mencatat rentang usia, bukan tanggal lahir.',
  under18: 'Di bawah 18 tahun',
  ranges: {
    '18-24': '18 sampai 24 tahun',
    '25-34': '25 sampai 34 tahun',
    '35-44': '35 sampai 44 tahun',
    '45-54': '45 sampai 54 tahun',
    '55+': '55 tahun ke atas',
  },
  minorTitle: 'Terima kasih atas minat Anda',
  minorBody:
    'Skin Barrier Check ditujukan untuk pelanggan berusia 18 tahun ke atas. Tidak ada foto yang diambil dan tidak ada data yang disimpan. Untuk pertanyaan seputar kulit, silakan berkonsultasi dengan dokter atau bertanya bersama orang tua atau wali Anda.',
};

export type QuestionCopy = {
  text: string;
  options: [string, string, string, string];
  illustration: string;
  alt: string;
};

/** Formal Indonesian translation of the six prototype questions; option order and meaning unchanged. */
export const questions: QuestionCopy[] = [
  {
    text: 'Setelah mencuci muka, seberapa sering kulit Anda terasa tertarik (tight) atau tidak nyaman?',
    options: ['Tidak pernah atau jarang', 'Kadang-kadang', 'Sering', 'Hampir setiap kali'],
    illustration: 'q1-tight',
    alt: 'Ilustrasi wajah dengan garis ketegangan di pipi, menggambarkan kulit terasa tertarik setelah mencuci muka',
  },
  {
    text: 'Seberapa mudah kulit Anda menjadi kemerahan (redness), terasa panas, gatal, atau iritasi?',
    options: ['Jarang', 'Sesekali', 'Sering', 'Sangat mudah'],
    illustration: 'q2-redness',
    alt: 'Ilustrasi wajah dengan pipi berwarna kemerahan dan tanda rasa panas',
  },
  {
    text: 'Apakah produk skincare pernah terasa perih (stinging) atau tidak nyaman saat dioleskan?',
    options: ['Tidak', 'Kadang-kadang', 'Sering', 'Sangat sering'],
    illustration: 'q3-sting',
    alt: 'Ilustrasi tetesan produk skincare di pipi dengan tanda rasa perih',
  },
  {
    text: 'Seberapa sering Anda melihat area kulit yang kering, kasar, atau mengelupas (flaking)?',
    options: ['Jarang', 'Kadang-kadang', 'Sering', 'Sangat sering'],
    illustration: 'q4-flaking',
    alt: 'Ilustrasi wajah dengan serpihan kecil kulit kering di pipi dan dagu',
  },
  {
    text: 'Apakah belakangan ini kulit Anda mengalami stres karena cuaca, AC, prosedur perawatan, atau mencoba skincare baru?',
    options: ['Tidak juga', 'Sedikit', 'Ya', 'Sangat'],
    illustration: 'q5-stress',
    alt: 'Ilustrasi wajah dikelilingi matahari, hembusan AC, dan botol skincare baru',
  },
  {
    text: 'Apa keluhan utama kulit Anda hari ini?',
    options: [
      'Skin barrier atau kulit sensitif',
      'Blemish atau kulit rentan berjerawat',
      'Dark spot atau warna kulit tidak merata',
      'Kulit kering atau sangat kering',
    ],
    illustration: 'q6-concern',
    alt: 'Ilustrasi empat ikon keluhan kulit: perisai, titik blemish, noda gelap, dan tetes air',
  },
];

export const safety = {
  text: 'Apakah saat ini Anda mengalami nyeri, perdarahan, bengkak, atau ruam yang menyebar dengan cepat pada kulit wajah?',
  yes: 'Ya',
  no: 'Tidak',
  notice:
    'Karena Anda menyebutkan keluhan seperti nyeri, perdarahan, bengkak, atau ruam yang menyebar, kami menyarankan Anda berkonsultasi dengan dokter.',
};

export const quiz = {
  counter: 'Pertanyaan {n} dari {total}',
  previous: 'Sebelumnya',
  progressLabel: 'Kemajuan kuesioner',
};

export const photo = {
  choiceTitle: 'Tambahkan analisis foto?',
  choiceBody:
    'Tiga foto (depan, kiri, kanan) dapat membantu memperjelas hasil. Foto bersifat opsional; hasil tetap tersedia dari jawaban Anda.',
  addPhoto: 'Tambahkan analisis foto',
  skipPhoto: 'Lanjut tanpa foto',
  consentBTitle: 'Persetujuan analisis foto',
  consentBConfirm: 'Saya Setuju, Ambil Foto',
  unavailableOffline: 'Analisis foto memerlukan koneksi internet. Silakan lanjut tanpa foto.',
  unavailableAi: 'Analisis foto sementara tidak tersedia. Silakan lanjut tanpa foto.',
  angles: { front: 'Depan', left: 'Sisi kiri', right: 'Sisi kanan' } satisfies Record<Angle, string>,
  angleInstruction: {
    front: 'Hadapkan wajah lurus ke kamera.',
    left: 'Putar kepala perlahan ke kanan Anda sehingga pipi kiri terlihat.',
    right: 'Putar kepala perlahan ke kiri Anda sehingga pipi kanan terlihat.',
  } satisfies Record<Angle, string>,
  tips: 'Gunakan cahaya merata, lepaskan kacamata, singkirkan rambut dari wajah, dan hindari filter.',
  capture: 'Ambil foto',
  retake: 'Ulangi',
  useThis: 'Gunakan foto ini',
  next: 'Lanjut',
  finish: 'Selesai, analisis foto',
  skipAngle: 'Lewati sudut ini',
  holdStill: 'Tahan posisi',
  ready: 'Posisi sudah baik',
  starting: 'Menyiapkan kamera…',
  loadingModel: 'Menyiapkan pendeteksi wajah…',
  cameraDenied: 'Kamera tidak dapat diakses. Anda dapat mengunggah foto atau lanjut tanpa foto.',
  upload: 'Unggah foto',
  uploadHint: 'JPEG, PNG, atau WebP, maksimal 10 MB.',
  uploadRejected: 'Foto belum memenuhi syarat: {reason}',
  hints: {
    no_face: 'Wajah belum terdeteksi',
    multiple_faces: 'Pastikan hanya satu wajah di kamera',
    too_far: 'Dekatkan wajah ke kamera',
    too_close: 'Jauhkan sedikit wajah dari kamera',
    off_center: 'Wajah lebih ke tengah',
    too_dark: 'Cari tempat lebih terang',
    too_bright: 'Cahaya terlalu terang, hindari sinar langsung',
    blurry: 'Tahan posisi, gambar masih buram',
    turn_more: 'Putar kepala sedikit lagi',
    turn_less: 'Putar kepala sedikit kembali',
    look_straight: 'Hadapkan wajah lurus ke kamera',
    tilted: 'Luruskan posisi kepala',
    color_cast: 'Warna cahaya kurang netral, cari cahaya putih',
    heavy_filter: 'Matikan filter atau mode kecantikan kamera',
  } satisfies Record<QualityIssueKey, string>,
  glasses: 'Lepaskan kacamata',
};

export const analyzing = {
  title: 'Menganalisis foto…',
  body: 'Mohon tunggu sebentar. Kami hanya mengamati tampilan kulit secara visual.',
  fallback: 'Analisis foto belum berhasil. Hasil disusun berdasarkan jawaban kuesioner Anda.',
  partial:
    'Sebagian foto tidak dapat dianalisis. Hasil menggunakan foto yang memenuhi syarat dan jawaban Anda.',
};

export const profiles: Record<Profile, { badge: string; headline: string; explanation: string }> = {
  stable: {
    badge: 'A. Stable',
    headline: 'Kulit terasa nyaman',
    explanation:
      'Jawaban Anda menunjukkan kulit Anda secara umum terasa nyaman hari ini. Fokuskan perawatan pada menjaga hidrasi dan dukungan skin barrier setiap hari.',
  },
  stressed: {
    badge: 'B. Stressed',
    headline: 'Sesekali terasa tidak nyaman',
    explanation:
      'Jawaban Anda menunjukkan beberapa indikasi skin barrier yang sedang mengalami stres sementara. Pertahankan routine yang sederhana, menenangkan, dan konsisten.',
  },
  fragile: {
    badge: 'C. Fragile',
    headline: 'Sering terasa tidak nyaman',
    explanation:
      'Jawaban Anda menunjukkan indikasi rasa tidak nyaman atau sensitif yang sering muncul. Utamakan perawatan yang lembut dan pertimbangkan saran tenaga kesehatan bila iritasi menetap.',
  },
};

export const regions: Record<RegionKey, string> = {
  forehead: 'Dahi',
  left_cheek: 'Pipi kiri',
  right_cheek: 'Pipi kanan',
  nose: 'Hidung',
  chin: 'Dagu',
  perioral: 'Sekitar mulut',
  under_eye_left: 'Bawah mata kiri',
  under_eye_right: 'Bawah mata kanan',
};

export const observationTypes: Record<ObservationType, string> = {
  redness: 'Kemerahan (redness)',
  flaking: 'Mengelupas (flaking)',
  dryness_texture: 'Tekstur kering',
  shine_oiliness: 'Kilap atau berminyak',
  blemish: 'Blemish',
  dark_spot: 'Dark spot',
  dullness: 'Tampak kusam',
  none: 'Tidak tampak tanda khusus',
  unclear: 'Tidak jelas',
};

export const levels = {
  0: 'Tidak tampak',
  1: 'Ringan',
  2: 'Sedang',
  3: 'Tinggi',
  unclear: 'Tidak jelas',
} as const;

/** Prototype single-finding labels, rewritten in the formal register. */
export const findings: Record<PhotoFinding, string> = {
  flakes: 'Area bersisik tampak pada foto.',
  redness: 'Ada area yang tampak kemerahan.',
  none: 'Tidak ada tanda visual yang cukup jelas.',
  unclear: 'Foto kurang jelas untuk dinilai.',
};

/** Prototype updateSummary() explanations (formal register). */
export const findingExplanations = {
  rednessAgrees: 'Pengamatan ini sejalan dengan keluhan kulit yang mudah terasa tidak nyaman.',
  rednessDiffers:
    'Anda jarang atau hanya sesekali merasakan iritasi. Pencahayaan dapat memengaruhi warna pada foto.',
  flakesAgrees: 'Anda juga sering merasakan area kulit yang kering atau kasar.',
  flakesDiffers:
    'Anda jarang atau hanya sesekali merasakan kulit kering. Utamakan kenyamanan yang Anda rasakan.',
};

export const concerns: Record<Concern, string> = {
  barrier: 'Skin barrier atau kulit sensitif',
  blemish: 'Blemish atau kulit rentan berjerawat',
  darkspot: 'Dark spot atau warna kulit tidak merata',
  dry: 'Kulit kering atau sangat kering',
};

export const recommendations: Record<RecommendationVariant, { sub: string; tip: string }> = {
  blemish: {
    sub: 'Perawatan untuk kulit rentan blemish dengan dukungan skin barrier.',
    tip: 'Tips DA: peragakan routine cleanser dan treatment, lalu tambahkan dukungan skin barrier bila pelanggan merasa kulitnya sensitif.',
  },
  darkspot: {
    sub: 'Perawatan yang berfokus pada warna kulit, dengan dukungan kenyamanan.',
    tip: 'Tips DA: jaga routine tetap sederhana dan jelaskan pentingnya pemakaian yang konsisten. Jangan menyampaikan pemeriksaan edukatif ini sebagai diagnosis.',
  },
  dry: {
    sub: 'Kenyamanan, hidrasi, dan dukungan skin barrier.',
    tip: 'Tips DA: biarkan pelanggan merasakan teksturnya di punggung tangan dan tanyakan hasil akhir yang disukai.',
  },
  barrier_stable: {
    sub: 'Menjaga kenyamanan harian dan dukungan skin barrier.',
    tip: 'Tips DA: posisikan routine ini sebagai perawatan harian yang mudah, bukan sebagai "pengobatan".',
  },
  barrier_stressed: {
    sub: 'Menenangkan, mendukung, dan menghidrasi.',
    tip: 'Tips DA: gunakan demo di tangan, Eau Thermale terlebih dahulu, lalu Cica Daily Serum atau Gel-Cream.',
  },
  barrier_fragile: {
    sub: 'Perawatan lembut untuk indikasi rasa tidak nyaman yang sering muncul.',
    tip: 'Tips DA: bila pelanggan mengalami kemerahan yang menetap, nyeri, ruam, atau memiliki penyakit kulit yang diketahui, sarankan untuk berkonsultasi dengan tenaga kesehatan.',
  },
  photo_override: {
    sub: 'Prioritas awal: {product}.',
    tip: 'Pertimbangkan teksturnya bersama Dermo Advisor. Pilihan ini menggabungkan tampilan foto dengan tujuan dan kenyamanan yang Anda sampaikan.',
  },
};

/**
 * Indonesian product descriptions: neutral translations of the prototype's role lines, no new claims.
 * CMP-approved copy replaces these (docs/OPEN_ITEMS.md O07). Admin can edit them in the database.
 */
export const products: Record<ProductKey, { name: string; category: string; description: string }> = {
  thermal: { name: 'Eau Thermale', category: 'Mist', description: 'Menenangkan dan menyegarkan' },
  serum: { name: 'Cica Daily Serum', category: 'Serum', description: 'Routine pendukung skin barrier' },
  gel: {
    name: 'Cica Daily Gel-Cream',
    category: 'Moisturizer',
    description: 'Hidrasi dan kenyamanan harian',
  },
  bariederm: {
    name: 'Bariéderm Cica-Cream',
    category: 'Repair cream',
    description: 'Perawatan intensif untuk perbaikan',
  },
  hyseacClean: {
    name: 'Hyséac Cleansing Gel',
    category: 'Cleanser',
    description: 'Pembersih untuk kulit rentan blemish',
  },
  hyseac3: {
    name: 'Hyséac 3-Regul+',
    category: 'Treatment',
    description: 'Treatment untuk perawatan blemish',
  },
  depiderm: { name: 'Dépiderm Booster Serum', category: 'Serum', description: 'Routine untuk dark spot' },
  xemose: { name: 'Xémose C8+ Balm', category: 'Balm', description: 'Kenyamanan untuk kulit kering' },
};

export const steps: Record<StepType, string> = {
  cleanse: 'Cleanser',
  mist: 'Mist penenang',
  treat: 'Serum atau treatment',
  moisturize: 'Moisturizer',
  repair: 'Perawatan intensif',
};

export const result = {
  title: 'Skin Barrier Check',
  dateStore: '{date} · {store}',
  visualOnly: 'Penilaian visual dan edukatif, bukan diagnosis medis',
  profileTitle: 'Profil skin barrier Anda',
  questionnaireOnly: 'Hasil ini disusun hanya dari jawaban kuesioner (tanpa foto).',
  photoNotUsed:
    'Foto tidak digunakan karena kualitas atau tingkat keyakinan analisis belum cukup. Hasil disusun dari jawaban kuesioner.',
  raisedByPhoto:
    'Observasi visual pada foto menunjukkan indikasi tambahan, sehingga profil dinaikkan satu tingkat dari hasil kuesioner.',
  photoAgrees:
    'Observasi visual pada foto digunakan sebagai pelengkap dan tidak mengubah profil dari kuesioner.',
  photosTitle: 'Foto beranotasi',
  overlayToggle: 'Tampilkan anotasi',
  overlayHint:
    'Anotasi digambar di atas foto asli tanpa mengubah foto. Area dan nomor adalah indikasi visual, bukan pengukuran.',
  keyFindingsTitle: 'Temuan Utama',
  noFindings: 'Tidak ada indikasi visual yang menonjol pada foto.',
  areaTitle: 'Analisis per Area',
  areaCols: { region: 'Area', observation: 'Observasi', level: 'Tingkat', basis: 'Dasar' },
  basisQuestionnaire: 'Kuesioner',
  basisPhoto: 'Foto',
  comparisonTitle: 'Perbandingan',
  comparisonCols: {
    aspect: 'Aspek',
    questionnaire: 'Kuesioner',
    photo: 'Observasi foto',
    final: 'Hasil akhir',
  },
  comparisonRows: { profile: 'Profil', score: 'Skor', concern: 'Keluhan utama', basis: 'Dasar penilaian' },
  scoreValue: '{score} dari 15',
  notAvailable: 'Tidak tersedia',
  basisLabels: { questionnaire: 'Kuesioner', questionnaire_and_photo: 'Kuesioner dan foto' },
  impressionTitle: 'Kesan Keseluruhan',
  routineTitle: 'Rekomendasi Produk URIAGE',
  morning: 'Routine pagi',
  evening: 'Routine malam',
  genericCleanser: 'Bersihkan wajah dengan cleanser yang lembut',
  keepShort: 'Untuk profil ini, jaga routine tetap singkat dan lembut.',
  daTipTitle: 'Catatan untuk Dermo Advisor',
  nextStepsTitle: 'Langkah Selanjutnya',
  nextSteps: [
    'Mulai routine secara konsisten, pagi dan malam.',
    'Coba tekstur produk di punggung tangan bersama Dermo Advisor.',
    'Lakukan pemeriksaan ulang dalam {from} sampai {to} minggu.',
    'Temui dokter bila iritasi menetap, perih, bengkak, atau memburuk.',
  ],
  doctorNotice: 'Kami menyarankan Anda berkonsultasi dengan dokter untuk keluhan kulit yang Anda alami.',
  timelineTitle: 'Linimasa',
  timeline: ['Hari ini', 'Minggu 1', 'Minggu {from} sampai {to}', 'Pemeriksaan ulang'],
  disclaimer:
    'Hasil ini merupakan penilaian visual dan edukatif, bukan diagnosis medis. Untuk keluhan kulit yang menetap, perih, bengkak, atau memburuk, silakan berkonsultasi dengan dokter.',
  deletionCode: 'Kode penghapusan data: {code}',
  deletionHint: 'Simpan kode ini bila Anda ingin meminta penghapusan data konsultasi ini.',
  download: 'Unduh PNG',
  print: 'Cetak',
  recordOutcome: 'Catat Hasil Konsultasi',
  newConsultation: 'Konsultasi Baru',
  pendingOffline: 'Hasil ini disimpan di perangkat dan akan dikirim saat koneksi kembali.',
  downloadFailed: 'Gambar belum berhasil dibuat. Silakan gunakan tombol Cetak.',
  fromPhoto: 'dari foto',
};

export const outcome = {
  title: 'Catat Hasil Konsultasi',
  store: 'Toko Guardian',
  da: 'Dermo Advisor',
  purchase: 'Pembelian',
  yes: 'Ya',
  no: 'Tidak',
  skuCount: 'Jumlah SKU URIAGE',
  basket: 'Nilai keranjang (Rp)',
  reward: 'Sample atau hadiah yang diberikan',
  rewards: { NONE: 'Tidak ada', SAMPLE: 'Sample', GWP: 'GWP', PWP: 'PWP' } as Record<string, string>,
  notes: 'Catatan (opsional)',
  notesPlaceholder: 'Masukan atau keberatan pelanggan, tanpa data pribadi',
  save: 'Simpan',
  saving: 'Menyimpan…',
  saved: 'Hasil konsultasi tersimpan.',
  queued: 'Tersimpan di perangkat. Akan dikirim otomatis saat koneksi kembali.',
  back: 'Kembali ke hasil',
  done: 'Selesai, konsultasi baru',
  noPurchaseRule: 'Tanpa pembelian, jumlah SKU dan nilai keranjang otomatis 0.',
};

export const inactivity = {
  warning: 'Layar akan kembali ke awal dalam {seconds} detik untuk menjaga privasi.',
  stay: 'Tetap di sini',
};

export const errors: Record<string, string> = {
  UNAUTHENTICATED: 'Sesi Anda berakhir. Silakan masuk kembali.',
  FORBIDDEN: 'Anda tidak memiliki akses untuk tindakan ini.',
  CSRF: 'Permintaan ditolak demi keamanan. Muat ulang halaman.',
  VALIDATION: 'Data yang dikirim tidak valid.',
  NOT_FOUND: 'Data tidak ditemukan.',
  CONFLICT: 'Data sudah tercatat sebelumnya.',
  RATE_LIMITED: 'Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.',
  CONSENT_REQUIRED: 'Persetujuan diperlukan sebelum melanjutkan.',
  PHOTO_CONSENT_REQUIRED: 'Persetujuan analisis foto diperlukan.',
  AI_UNAVAILABLE: 'Analisis foto sementara tidak tersedia.',
  AI_FAILED: 'Analisis foto belum berhasil.',
  PHOTO_LIMIT: 'Batas pengambilan foto untuk konsultasi ini sudah tercapai.',
  PAYLOAD_TOO_LARGE: 'Ukuran foto terlalu besar.',
  UNSUPPORTED_MEDIA: 'Format foto tidak didukung.',
  STORE_REQUIRED: 'Pilih toko terlebih dahulu.',
  NETWORK: 'Koneksi bermasalah. Silakan coba lagi.',
  INTERNAL: 'Terjadi kesalahan. Silakan coba lagi.',
};

export const admin = {
  title: 'Admin',
  nav: {
    dashboard: 'Ringkasan',
    users: 'Pengguna',
    stores: 'Toko',
    products: 'Produk',
    ai: 'Penggunaan AI',
    settings: 'Pengaturan',
    deletion: 'Penghapusan Data',
    audit: 'Audit Log',
    back: 'Kembali ke konsultasi',
  },
  filters: {
    from: 'Dari tanggal',
    to: 'Sampai tanggal',
    store: 'Toko',
    da: 'Dermo Advisor',
    profile: 'Profil',
    all: 'Semua',
    apply: 'Terapkan',
  },
  summary: {
    consultations: 'Konsultasi',
    withOutcome: 'Dengan hasil tercatat',
    conversion: 'Tingkat pembelian',
    avgBasket: 'Rata-rata keranjang',
    avgSku: 'Rata-rata SKU',
    perProfile: 'Per profil',
    perStore: 'Per toko',
    perDa: 'Per Dermo Advisor',
    photoShare: 'Dengan foto',
  },
  exportCsv: 'Unduh CSV',
  table: {
    time: 'Waktu',
    store: 'Toko',
    da: 'DA',
    age: 'Usia',
    profile: 'Profil',
    basis: 'Dasar',
    score: 'Skor',
    concern: 'Keluhan',
    purchase: 'Beli',
    sku: 'SKU',
    basket: 'Keranjang',
    reward: 'Reward',
    notes: 'Catatan',
  },
  empty: 'Belum ada data.',
  prev: 'Sebelumnya',
  next: 'Berikutnya',
  page: 'Halaman {page} dari {pages}',
  save: 'Simpan',
  saved: 'Tersimpan.',
  create: 'Tambah',
  active: 'Aktif',
  inactive: 'Nonaktif',
  aiEnabled: 'Analisis foto AI aktif (kill switch)',
  deleteByCode: 'Kode penghapusan atau ID konsultasi',
  deleteFind: 'Cari',
  deleteConfirm: 'Hapus data konsultasi ini',
  deleted: 'Data konsultasi telah dihapus dan persetujuan ditandai ditarik.',
};

/** Full privacy notice at /privasi. DRAFT for Legal review (docs/PRIVACY.md); placeholders {contact} and {months}. */
export const privacyNotice = {
  title: 'Pemberitahuan Privasi Skin Barrier Check',
  status: 'Versi draft untuk ditinjau Legal. Belum berlaku sampai disetujui.',
  sections: [
    {
      h: 'Siapa kami',
      p: 'Skin Barrier Check dioperasikan oleh PT Regenesis Indonesia sebagai pengendali data, bekerja sama dengan URIAGE, untuk konsultasi skincare edukatif di toko Guardian. Kontak: {contact}.',
    },
    {
      h: 'Data yang kami proses',
      p: 'Rentang usia, jawaban kuesioner, skor dan profil kulit, rekomendasi produk, hasil analisis foto dalam bentuk terstruktur (bila Anda menyetujui analisis foto), hasil konsultasi yang dicatat Dermo Advisor (pembelian, jumlah SKU, nilai keranjang, sample), serta data teknis (waktu, toko, Dermo Advisor, hash perangkat). Kami tidak meminta nama, nomor telepon, email, atau alamat.',
    },
    {
      h: 'Foto wajah',
      p: 'Foto wajah adalah data biometrik. Foto hanya diambil bila Anda memberikan Persetujuan B. Foto diperkecil di perangkat, metadata (termasuk lokasi) dihapus, lalu dikirim ke layanan AI cloud pihak ketiga (Google Gemini, layanan berbayar) untuk dianalisis dan mungkin diproses di luar Indonesia. Foto tidak disimpan oleh kami: foto hanya berada di memori selama analisis lalu dibuang. Penyedia layanan dapat menyimpan data sementara untuk mendeteksi penyalahgunaan sesuai ketentuannya. Yang kami simpan hanya hasil analisis terstruktur (misalnya area dan tingkat kemerahan).',
    },
    {
      h: 'Tujuan dan dasar pemrosesan',
      p: 'Memberikan penilaian visual dan edukatif serta rekomendasi routine, dan menyusun analisis layanan secara agregat. Dasar pemrosesan adalah persetujuan eksplisit Anda (Persetujuan A, dan Persetujuan B untuk foto) sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.',
    },
    {
      h: 'Bukan diagnosis',
      p: 'Hasil merupakan penilaian visual dan edukatif, bukan diagnosis medis. Untuk keluhan kulit yang menetap, perih, bengkak, atau memburuk, silakan berkonsultasi dengan dokter.',
    },
    {
      h: 'Lama penyimpanan',
      p: 'Data konsultasi disimpan paling lama {months} bulan lalu dihapus otomatis. Bukti persetujuan disimpan dalam bentuk minimal untuk akuntabilitas hukum.',
    },
    {
      h: 'Hak Anda',
      p: 'Anda berhak mendapatkan informasi, menarik persetujuan, dan meminta penghapusan data. Tunjukkan kode penghapusan yang tertera pada hasil kepada Dermo Advisor atau hubungi kontak di atas. Setelah dihapus, jawaban, hasil, dan catatan konsultasi dihapus, dan persetujuan ditandai sebagai ditarik.',
    },
    {
      h: 'Keamanan',
      p: 'Akses hanya untuk Dermo Advisor dan admin yang berwenang, dengan kata sandi terenkripsi, koneksi HTTPS, dan pencatatan audit. Data disimpan di server PT Regenesis Indonesia.',
    },
    {
      h: 'Usia',
      p: 'Layanan ini hanya untuk pelanggan berusia 18 tahun ke atas. Tidak ada data yang disimpan untuk pelanggan di bawah 18 tahun.',
    },
  ],
};
