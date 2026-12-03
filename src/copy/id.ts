/**
 * ALL customer-facing and DA-facing Indonesian text, and the consent text. Single source of truth.
 * Register (owner request 2026-11-26): warm and close ("kamu") in the experience; professional
 * ("Anda") in the consent and the privacy notice. Skincare terms stay in English where natural.
 * Pending CMP, Brand, Regulatory, and Legal review (docs/OPEN_ITEMS.md).
 * Placeholders in braces, for example {months}, are filled by `fill()`.
 */
import type { Concern, Profile } from '@/domain/questionnaire';
import type { ObservationDetail, ObservationType, RegionKey, Angle } from '@/domain/taxonomy';
import type { ProductKey, RecommendationVariant } from '@/domain/recommendation';
import type { StepType } from '@/domain/routine';
import type { QualityIssueKey } from '@/domain/quality';
import type { PhotoFinding } from '@/domain/photoSignal';

export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));
}

export const app = {
  name: 'AI-Based Skin Barrier Analysis',
  brand: 'URIAGE Eau Thermale',
  footer: 'URIAGE Eau Thermale · AI-Based Skin Barrier Analysis',
  skipToContent: 'Lewati ke konten utama',
  draftBanner:
    'DRAFT: teks persetujuan belum disetujui Legal. Pilot dengan pelanggan sungguhan belum boleh dimulai.',
  offline: 'Koneksi internet terputus. Analisis ini membutuhkan internet, periksa koneksi tablet.',
};

export const welcome = {
  eyebrow: 'URIAGE · AI Skin Analysis',
  titleTop: 'Skin Barrier',
  titleBottom: 'Analysis',
  lead: 'Jawab beberapa pertanyaan singkat dan ambil tiga foto wajah. AI kami akan membaca kondisi skin barrier kamu dan menyiapkan routine URIAGE yang paling pas untukmu.',
  start: 'Mulai Analisis',
  note: 'Analisis visual dan edukatif, bukan diagnosis medis.',
};

/**
 * DRAFT consent text v0.3 for Legal review (prompt 10.1; mandatory photo step, D067; optional contact
 * data at the end of the consultation, D116).
 * The full text, joined, is stored in `consent_versions` with its SHA-256. Changing any word here
 * requires a new version.
 */
export const consent = {
  version: '0.3-draft',
  eyebrow: 'Privasi dan Persetujuan',
  title: 'Persetujuan Pemrosesan Data Pribadi',
  intro:
    'Sebelum analisis dimulai, mohon tinjau ringkasan pemrosesan data berikut. Analisis hanya dapat dilanjutkan setelah kedua persetujuan diberikan.',
  items: [
    {
      key: 'purpose',
      title: 'Tujuan',
      text: 'Penilaian visual dan edukatif atas kondisi skin barrier, rekomendasi routine URIAGE, serta analisis layanan secara agregat dan anonim.',
    },
    {
      key: 'data',
      title: 'Data yang diproses',
      text: 'Rentang usia, jawaban kuesioner, tiga foto wajah, dan hasil analisis. Di akhir konsultasi Anda dapat memberikan nama, nomor telepon, dan alamat email; semuanya opsional.',
    },
    {
      key: 'photo',
      title: 'Foto wajah',
      text: 'Foto dianalisis oleh layanan AI pihak ketiga (Google Gemini) dan dapat diproses di luar Indonesia. Foto tidak disimpan oleh kami.',
    },
    {
      key: 'retention',
      title: 'Penyimpanan',
      text: 'Hasil analisis terstruktur, catatan konsultasi, dan data kontak (bila Anda memberikannya) disimpan paling lama {months} bulan, lalu dihapus.',
    },
    {
      key: 'controller',
      title: 'Pengendali data',
      text: 'PT Regenesis Indonesia, bekerja sama dengan URIAGE. Kontak: {contact}.',
    },
    {
      key: 'rights',
      title: 'Hak Anda',
      text: 'Anda dapat menarik persetujuan dan meminta penghapusan data kapan saja melalui kontak di atas.',
    },
  ],
  aLabel: 'Persetujuan pemrosesan data analisis',
  aText:
    'Saya menyetujui pemrosesan rentang usia, jawaban kuesioner, dan profil kulit yang dihasilkan untuk analisis ini, serta penggunaannya dalam analisis layanan secara agregat dan anonim.',
  bLabel: 'Persetujuan foto wajah dan analisis AI',
  bText:
    'Saya menyetujui pengambilan tiga foto wajah saya dan pengirimannya ke layanan AI pihak ketiga (Google Gemini) untuk dianalisis, yang dapat diproses di luar Indonesia. Saya memahami bahwa foto wajah termasuk data biometrik, foto tidak disimpan, dan dari foto hanya hasil analisis terstruktur yang disimpan.',
  /** Asked on the outcome page, only when the customer gives any contact data (D116). */
  contactLabel: 'Persetujuan data kontak (opsional)',
  contactText:
    'Saya setuju nama, nomor telepon, dan alamat email yang saya berikan disimpan oleh PT Regenesis Indonesia untuk tindak lanjut konsultasi ini, dan bila saya meminta, laporan hasil analisis (termasuk foto wajah) dikirim ke email tersebut melalui layanan email pihak ketiga.',
  marketingLabel: 'Persetujuan informasi produk dan promo (opsional)',
  marketingText: 'Saya bersedia dihubungi untuk informasi produk dan promo URIAGE. (Opsional)',
  privacyLink: 'Baca kebijakan privasi lengkap',
  agree: 'Setuju dan Lanjutkan',
  decline: 'Tidak Setuju',
  needBoth: 'Kedua persetujuan diperlukan untuk melanjutkan analisis.',
  declinedTitle: 'Terima kasih sudah mampir',
  declinedBody:
    'Tidak apa-apa, tidak ada data yang kami simpan. Dermo Advisor kami tetap siap membantu kamu memilih produk yang cocok secara langsung.',
  backToStart: 'Kembali ke awal',
};

export function consentFullText(): string {
  const c = consent;
  return [
    `${c.title} (versi ${c.version})`,
    c.intro,
    ...c.items.map((i) => `${i.title}: ${i.text}`),
    `${c.aLabel}: ${c.aText}`,
    `${c.bLabel}: ${c.bText}`,
    `${c.contactLabel}: ${c.contactText}`,
    `${c.marketingLabel}: ${c.marketingText}`,
  ].join('\n\n');
}

export const age = {
  eyebrow: 'Sebelum mulai',
  title: 'Berapa usiamu saat ini?',
  subtitle: 'Cukup pilih rentangnya saja, ya.',
  under18: 'Di bawah 18 tahun',
  ranges: {
    '18-24': '18 sampai 24 tahun',
    '25-34': '25 sampai 34 tahun',
    '35-44': '35 sampai 44 tahun',
    '45-54': '45 sampai 54 tahun',
    '55+': '55 tahun ke atas',
  },
  minorTitle: 'Terima kasih sudah tertarik!',
  minorBody:
    'Analisis ini khusus untuk usia 18 tahun ke atas, jadi kita berhenti di sini dulu ya. Tidak ada data yang disimpan. Kalau ada pertanyaan seputar kulit, ajak orang tua atau walimu untuk berkonsultasi dengan dokter.',
};

export type QuestionCopy = {
  text: string;
  options: [string, string, string, string];
  illustration: string;
  alt: string;
};

/** The six prototype questions in a warm register; option order and meaning unchanged. */
export const questions: QuestionCopy[] = [
  {
    text: 'Setelah cuci muka, seberapa sering kulitmu terasa tertarik (tight) atau kurang nyaman?',
    options: ['Hampir tidak pernah', 'Kadang-kadang', 'Cukup sering', 'Hampir setiap kali'],
    illustration: 'q1-tight',
    alt: 'Ilustrasi wajah dengan garis ketegangan di pipi, menggambarkan kulit terasa tertarik setelah cuci muka',
  },
  {
    text: 'Seberapa mudah kulitmu jadi kemerahan, terasa panas, gatal, atau iritasi?',
    options: ['Jarang sekali', 'Sesekali', 'Cukup sering', 'Sangat mudah'],
    illustration: 'q2-redness',
    alt: 'Ilustrasi wajah dengan pipi kemerahan dan gelombang panas',
  },
  {
    text: 'Pernahkah skincare terasa perih (stinging) atau kurang nyaman saat kamu pakai?',
    options: ['Tidak pernah', 'Kadang-kadang', 'Cukup sering', 'Sangat sering'],
    illustration: 'q3-sting',
    alt: 'Ilustrasi tetesan skincare di pipi dengan tanda rasa perih',
  },
  {
    text: 'Seberapa sering kamu menemukan area kulit yang kering, kasar, atau mengelupas (flaking)?',
    options: ['Jarang sekali', 'Kadang-kadang', 'Cukup sering', 'Sangat sering'],
    illustration: 'q4-flaking',
    alt: 'Ilustrasi wajah dengan serpihan kecil kulit kering di pipi dan dagu',
  },
  {
    text: 'Belakangan ini, apakah kulitmu sempat "stres" karena cuaca, AC, perawatan wajah, atau mencoba skincare baru?',
    options: ['Tidak juga', 'Sedikit', 'Ya', 'Sangat terasa'],
    illustration: 'q5-stress',
    alt: 'Ilustrasi wajah dikelilingi matahari, hembusan AC, dan botol skincare baru',
  },
  {
    text: 'Apa yang paling ingin kamu perbaiki dari kulitmu saat ini?',
    options: [
      'Skin barrier dan kulit sensitif',
      'Blemish dan kulit rentan berjerawat',
      'Dark spot dan warna kulit tidak merata',
      'Kulit kering atau sangat kering',
    ],
    illustration: 'q6-concern',
    alt: 'Ilustrasi empat ikon keluhan kulit: perisai, titik blemish, noda gelap, dan tetes air',
  },
];

export const safety = {
  text: 'Saat ini, apakah kulit wajahmu terasa nyeri, berdarah, bengkak, atau ada ruam yang menyebar dengan cepat?',
  yes: 'Ya',
  no: 'Tidak',
  notice:
    'Karena kamu menyebutkan keluhan seperti nyeri, perdarahan, bengkak, atau ruam yang menyebar, sebaiknya periksakan ke dokter, ya.',
};

export const quiz = {
  counter: 'Pertanyaan {n} dari {total}',
  previous: 'Sebelumnya',
  progressLabel: 'Kemajuan kuesioner',
};

export const photo = {
  stepLabel: 'Foto {n} dari 3',
  angles: { front: 'Wajah depan', left: 'Sisi kiri', right: 'Sisi kanan' } satisfies Record<Angle, string>,
  angleInstruction: {
    front: 'Tatap kamera dan posisikan wajahmu di dalam bingkai.',
    left: 'Putar kepala perlahan ke kanan sampai pipi kirimu terlihat jelas.',
    right: 'Putar kepala perlahan ke kiri sampai pipi kananmu terlihat jelas.',
  } satisfies Record<Angle, string>,
  tips: ['Cahaya merata', 'Tanpa kacamata', 'Rambut tidak menutupi wajah', 'Tanpa filter'],
  capture: 'Ambil Foto',
  retake: 'Ulangi',
  useNext: 'Gunakan Foto Ini & Lanjutkan',
  useFinish: 'Gunakan Foto Ini & Analisis',
  captured: 'Foto berhasil diambil. Cek dulu, sudah oke?',
  holdStill: 'Tahan sebentar...',
  ready: 'Pas! Tekan Ambil Foto',
  starting: 'Menyalakan kamera...',
  loadingModel: 'Menyiapkan pendeteksi wajah...',
  cameraDenied: 'Kami butuh akses kamera untuk mengambil foto. Izinkan kamera di browser, lalu coba lagi.',
  cameraUnavailable: 'Kamera tidak ditemukan di perangkat ini.',
  retryCamera: 'Coba Lagi',
  fallbackSkip: 'Lanjutkan tanpa foto',
  fallbackNote: 'Hasil akan disusun dari jawaban kuesionermu saja.',
  seeResult: 'Lihat Hasil',
  aiUnavailable: 'Analisis foto sedang tidak tersedia. Hasil akan disusun dari jawaban kuesionermu.',
  hints: {
    no_face: 'Wajah belum terlihat, yuk masuk ke bingkai',
    multiple_faces: 'Pastikan hanya satu wajah di kamera',
    too_far: 'Mendekat sedikit ke kamera',
    too_close: 'Mundur sedikit dari kamera',
    off_center: 'Geser wajah ke tengah bingkai',
    too_dark: 'Cari tempat yang sedikit lebih terang, ya',
    too_bright: 'Terlalu silau, hindari cahaya langsung',
    blurry: 'Tahan posisi, gambar masih buram',
    turn_more: 'Putar kepala sedikit lagi',
    turn_less: 'Kembalikan kepala sedikit',
    look_straight: 'Hadapkan wajah lurus ke kamera',
    tilted: 'Luruskan posisi kepala',
    color_cast: 'Warna cahaya kurang netral, cari cahaya putih',
    heavy_filter: 'Matikan filter atau mode kecantikan kamera',
  } satisfies Record<QualityIssueKey, string>,
};

export const analyzing = {
  title: 'AI sedang menganalisis kulitmu',
  messages: [
    'Memetakan area wajah...',
    'Membaca tekstur dan warna kulit...',
    'Mencocokkan dengan jawabanmu...',
    'Menyiapkan routine yang pas untukmu...',
  ],
  fallback: 'Analisis foto belum berhasil kali ini, jadi hasil disusun dari jawaban kuesionermu.',
  partial: 'Sebagian foto belum bisa dianalisis. Hasil memakai foto yang memenuhi syarat dan jawabanmu.',
};

export const profiles: Record<Profile, { badge: string; headline: string; explanation: string }> = {
  stable: {
    badge: 'A. Stable',
    headline: 'Skin barrier kamu terasa nyaman',
    explanation:
      'Kabar baik! Kulitmu secara umum terasa nyaman hari ini. Tugasmu sekarang adalah menjaganya: hidrasi yang cukup dan dukungan skin barrier setiap hari.',
  },
  stressed: {
    badge: 'B. Stressed',
    headline: 'Skin barrier kamu sedang sedikit stres',
    explanation:
      'Ada beberapa indikasi skin barrier kamu sedang kurang nyaman untuk sementara. Tenang, dengan routine yang sederhana, menenangkan, dan konsisten, kulitmu bisa kembali seimbang.',
  },
  fragile: {
    badge: 'C. Fragile',
    headline: 'Skin barrier kamu butuh perhatian ekstra',
    explanation:
      'Kulitmu cukup sering terasa tidak nyaman atau sensitif. Saatnya memberi perawatan yang lembut dan fokus memperbaiki skin barrier. Kalau iritasi tidak kunjung reda, jangan ragu berkonsultasi dengan tenaga kesehatan.',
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
  redness: 'Kemerahan',
  flaking: 'Mengelupas',
  dryness_texture: 'Tekstur kering',
  shine_oiliness: 'Kilap berlebih',
  blemish: 'Blemish',
  dark_spot: 'Dark spot',
  dullness: 'Tampak kusam',
  pores: 'Pori-pori besar',
  none: 'Tampak sehat',
  unclear: 'Kurang jelas',
};

/** Educational context per observation type (our own copy, never AI text; no diagnosis, no cause). */
export const typeInsights: Record<ObservationType, string> = {
  redness:
    'Kemerahan biasanya menandakan kulit sedang lebih reaktif. Pilih perawatan yang menenangkan dan hindari menggosok wajah terlalu keras.',
  flaking:
    'Serpihan halus menandakan lapisan terluar kulit sedang kekurangan kelembapan. Pelembap yang konsisten membantu kulit terasa lebih halus.',
  dryness_texture:
    'Tekstur yang tampak kering menandakan kulit butuh dukungan hidrasi dan pelembap yang menjaga skin barrier.',
  shine_oiliness:
    'Kilap berlebih wajar muncul, terutama di area T-zone. Tekstur ringan tetap membantu menjaga kelembapan tanpa terasa berat.',
  blemish:
    'Tampak beberapa titik di area ini. Bersihkan wajah dengan lembut dan hindari memencet agar kulit tetap tenang.',
  dark_spot:
    'Ada area dengan warna lebih gelap. Perawatan yang konsisten dan perlindungan dari sinar matahari membantu warna kulit tampak lebih merata.',
  dullness: 'Kulit tampak sedikit kusam. Hidrasi rutin membantu kulit terlihat lebih segar dan bercahaya.',
  pores:
    'Pori-pori terlihat lebih jelas di area ini. Pembersihan yang lembut dan teratur membantu kulit tampak lebih halus.',
  none: 'Area ini tampak tenang dan merata.',
  unclear: 'Area ini kurang jelas di foto, jadi tidak kami nilai.',
};

/**
 * What was seen inside a category (D118): fixed wording of ours, never AI text. Each is a visual
 * indication, not a diagnosis and not a statement of cause.
 */
export const observationDetails: Record<ObservationDetail, { name: string; text: string }> = {
  pimple: { name: 'Jerawat aktif', text: 'Bintil menonjol berwarna merah atau merah muda.' },
  whitehead: { name: 'Komedo putih', text: 'Bintil kecil berwarna putih atau sewarna kulit.' },
  blackhead: { name: 'Komedo hitam', text: 'Titik gelap di dalam pori.' },
  red_mark: { name: 'Bekas jerawat kemerahan', text: 'Noda datar merah muda atau merah, tanpa tonjolan.' },
  brown_mark: { name: 'Bekas jerawat kecokelatan', text: 'Noda datar berwarna cokelat, tanpa tonjolan.' },
  sun_spot: { name: 'Bintik atau flek cokelat', text: 'Bintik atau flek datar yang terpisah.' },
  uneven_tone: { name: 'Warna kulit belum merata', text: 'Area cokelat atau keabu-abuan yang lebih luas.' },
  under_eye_dark: { name: 'Bawah mata tampak gelap', text: 'Kulit di bawah mata terlihat lebih gelap.' },
  around_blemish: {
    name: 'Kemerahan di sekitar jerawat',
    text: 'Kulit di sekitar atau di antara bintik tampak merah.',
  },
  irritation_like: {
    name: 'Kemerahan seperti iritasi',
    text: 'Area merah yang menyebar tanpa bintik yang jelas.',
  },
  rough_texture: { name: 'Tekstur tampak kasar', text: 'Permukaan kulit terlihat tidak rata.' },
  fine_lines: { name: 'Garis halus kering', text: 'Garis-garis tipis pada kulit yang tampak kering.' },
};

export const levels = {
  0: 'Tidak tampak',
  1: 'Ringan',
  2: 'Sedang',
  3: 'Tinggi',
  unclear: 'Tidak jelas',
} as const;
export const questionnaireLevels = ['Jarang', 'Kadang', 'Sering', 'Sangat sering'] as const;

/** Prototype single-finding labels. */
export const findings: Record<PhotoFinding, string> = {
  flakes: 'Area mengelupas tampak pada foto.',
  redness: 'Ada area yang tampak kemerahan.',
  none: 'Tidak ada tanda visual yang menonjol.',
  unclear: 'Foto kurang jelas untuk dinilai.',
};

/** Prototype updateSummary() explanations, in the warm register. */
export const findingExplanations = {
  rednessAgrees: 'Temuan ini sejalan dengan jawabanmu bahwa kulit cukup mudah terasa tidak nyaman.',
  rednessDiffers:
    'Menariknya, kamu jarang merasakan iritasi. Pencahayaan memang bisa memengaruhi warna kulit di foto, jadi utamakan apa yang kamu rasakan.',
  flakesAgrees: 'Temuan ini sejalan dengan jawabanmu bahwa kulit cukup sering terasa kering atau kasar.',
  flakesDiffers:
    'Kamu jarang merasakan kulit kering, tetapi foto menunjukkan sedikit serpihan. Pelembap yang tepat bisa membantu.',
};

export const concerns: Record<Concern, string> = {
  barrier: 'skin barrier dan kulit sensitif',
  blemish: 'blemish dan kulit rentan berjerawat',
  darkspot: 'dark spot dan warna kulit tidak merata',
  dry: 'kulit kering',
};

/** Questionnaire signals, phrased for the summary ("Yang paling kamu rasakan: ..."). */
export const questionSignals = [
  'kulit terasa tertarik setelah cuci muka',
  'kulit mudah kemerahan atau iritasi',
  'skincare terasa perih saat dipakai',
  'area kulit kering atau mengelupas',
  'kulit sedang stres karena lingkungan atau produk baru',
] as const;

export const recommendations: Record<RecommendationVariant, { sub: string; focus: string }> = {
  blemish: {
    sub: 'Perawatan untuk kulit rentan blemish, tetap dengan dukungan skin barrier.',
    focus: 'membersihkan dengan lembut, merawat blemish, dan tetap menjaga skin barrier agar tidak kering',
  },
  darkspot: {
    sub: 'Perawatan untuk warna kulit yang lebih merata, dengan kenyamanan yang tetap terjaga.',
    focus: 'meratakan warna kulit secara bertahap sambil menjaga kulit tetap nyaman dan terhidrasi',
  },
  dry: {
    sub: 'Kenyamanan, hidrasi, dan dukungan skin barrier untuk kulit kering.',
    focus: 'mengembalikan kelembapan dan memperkuat skin barrier agar kulit tidak mudah kering',
  },
  barrier_stable: {
    sub: 'Menjaga kenyamanan dan dukungan skin barrier setiap hari.',
    focus: 'menjaga kondisi baik ini dengan hidrasi harian yang ringan dan konsisten',
  },
  barrier_stressed: {
    sub: 'Menenangkan, mendukung, dan menghidrasi.',
    focus: 'menenangkan kulit dan mengembalikan keseimbangan skin barrier dengan routine yang sederhana',
  },
  barrier_fragile: {
    sub: 'Perawatan lembut untuk kulit yang butuh perhatian ekstra.',
    focus: 'menenangkan dan memperbaiki skin barrier dengan routine yang singkat dan lembut',
  },
  photo_override: {
    sub: 'Prioritas pertama untukmu: {product}.',
    focus: 'menenangkan area yang terlihat pada foto sambil memberi kelembapan yang cukup',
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
  bariedermClean: {
    name: 'Bariéderm Cica Cleansing Gel',
    category: 'Cleanser',
    description: 'Gel pembersih lembut dari rangkaian Bariéderm',
  },
  depidermClean: {
    name: 'Dépiderm Cleansing Foam',
    category: 'Cleanser',
    description: 'Foam pembersih dari rangkaian Dépiderm',
  },
  xemoseClean: {
    name: 'Xémose C8+ Cleansing Oil',
    category: 'Cleanser',
    description: 'Cleansing oil untuk kulit kering',
  },
  hyseacSerum: {
    name: 'Hyséac Serum',
    category: 'Serum',
    description: 'Serum untuk kulit rentan blemish',
  },
  bariesunMat: {
    name: 'Bariésun SPF50+ Mat Fluid',
    category: 'Sunscreen',
    description: 'Perlindungan UV dengan hasil akhir matte',
  },
  bariesunAqua: {
    name: 'Bariésun SPF50+ Aqua Fluid',
    category: 'Sunscreen',
    description: 'Perlindungan UV harian yang ringan',
  },
};

export const steps: Record<StepType, string> = {
  cleanse: 'Cleanser',
  mist: 'Mist penenang',
  treat: 'Serum atau treatment',
  moisturize: 'Moisturizer',
  repair: 'Perawatan intensif',
  protect: 'Sunscreen',
};

export const result = {
  profileTitle: 'Profil Skin Barrier Kamu',
  scoreLabel: 'Skor kenyamanan kulit',
  scoreValue: '{score} dari 15',
  faceTitle: 'Analisis Wajah',
  faceIntro:
    'AI mengamati tiga foto wajahmu area demi area dan menandai lokasi setiap temuan. Setiap angka pada foto terhubung dengan catatan bernomor yang sama.',
  located: '{count} lokasi ditandai di foto',
  locatedNone: 'Lokasi tidak cukup jelas untuk ditandai',
  simulationTitle: 'Mode simulasi',
  simulationBody:
    'Analisis foto AI belum aktif, jadi temuan dan penandanya di bawah ini adalah contoh simulasi, bukan hasil pengamatan wajahmu.',
  overlayToggle: 'Tampilkan anotasi',
  noFindingsAngle: 'Tidak ada area yang menonjol dari sudut ini. Kulit tampak cukup tenang.',
  aiNoteLabel: 'Catatan AI',
  confidence: 'Keyakinan {pct}%',
  angleQualityLow: 'Foto dari sudut ini kurang jelas, jadi tidak dipakai dalam penilaian.',
  breakdownTitle: 'Rincian Temuan',
  breakdownIntro:
    'Setiap kategori dijabarkan: apa yang terlihat di dalamnya dan di area mana. Ini indikasi visual dari foto, bukan diagnosis.',
  breakdownAreas: 'Area: {areas}',
  detailsOf: 'Masuk kategori {type} karena terlihat: {details}.',
  areaTitle: 'Analisis Per Area',
  areaIntro: 'Ringkasan setiap area wajah dari foto, ditambah keluhan yang kamu rasakan dari kuesioner.',
  areaCols: {
    region: 'Area',
    observation: 'Observasi',
    level: 'Tingkat',
    confidence: 'Keyakinan',
    note: 'Catatan',
  },
  areaFromAnswers: 'Dari jawaban kuesioner',
  areaNotSeen: 'Tidak terlihat',
  summaryTitle: 'Ringkasan Analisis',
  nextStepsTitle: 'Langkah Selanjutnya',
  nextSteps: [
    'Mulai routine yang kami rekomendasikan secara konsisten, pagi dan malam.',
    'Coba tekstur produknya di punggung tangan bersama Dermo Advisor.',
    'Beri kulitmu waktu 2 sampai 4 minggu, lalu cek ulang kondisinya.',
    'Kalau kulit terasa perih, bengkak, atau makin tidak nyaman, segera konsultasikan ke dokter.',
  ],
  routineTitle: 'Rekomendasi Produk & Routine',
  morning: 'Routine pagi',
  evening: 'Routine malam',
  genericCleanser: 'Cleanser yang lembut',
  genericCleanserNote: 'Bersihkan wajah dengan lembut tanpa digosok',
  keepShort: 'Untuk profil ini, routine singkat dan lembut justru paling baik untuk kulitmu.',
  questionnaireOnly: 'Hasil ini disusun dari jawaban kuesionermu.',
  doctorNotice:
    'Dari hasil analisis, sebaiknya kamu juga berkonsultasi dengan dokter untuk keluhan kulitmu, ya.',
  disclaimer:
    'Hasil ini merupakan penilaian visual dan edukatif, bukan diagnosis medis. Untuk keluhan kulit yang menetap, perih, bengkak, atau memburuk, silakan berkonsultasi dengan dokter.',
  recordOutcome: 'Catat Hasil Konsultasi',
};

/** Summary sentence templates (src/domain/summary.ts). */
export const summary = {
  profile:
    'Dari jawabanmu, skor kenyamanan kulitmu {score} dari 15, sehingga skin barrier kamu masuk profil {badge}.',
  topSignals: 'Yang paling kamu rasakan: {signals}.',
  noSignals: 'Dari jawabanmu, tidak ada keluhan yang menonjol; kulitmu cenderung nyaman sehari-hari.',
  photoFindings:
    'Dari tiga foto, AI mengamati {count} area yang perlu diperhatikan. Yang paling menonjol adalah {top}.',
  photoClear: 'Secara visual, kulitmu tampak cukup merata dan tidak ada area yang menonjol di foto.',
  photoRaised:
    'Karena indikasi visual ini cukup jelas, profilmu kami sesuaikan satu tingkat dari hasil kuesioner menjadi {badge}.',
  photoNotUsed:
    'Foto belum bisa dinilai dengan cukup yakin (misalnya karena pencahayaan), jadi kesimpulan ini disusun dari jawaban kuesionermu.',
  focus:
    'Fokus perawatanmu sekarang: {focus}. Untuk keluhan utamamu, yaitu {concern}, routine di bawah sudah kami sesuaikan.',
  and: 'dan',
};

export const outcome = {
  eyebrow: 'Khusus Dermo Advisor',
  title: 'Catat Hasil Konsultasi',
  store: 'Toko Guardian',
  storePlaceholder: 'Pilih toko',
  da: 'Nama Dermo Advisor',
  daPlaceholder: 'Pilih nama',
  purchase: 'Pembelian',
  yes: 'Ya, membeli',
  no: 'Tidak membeli',
  skuCount: 'Jumlah SKU URIAGE',
  decrease: 'Kurangi jumlah SKU',
  increase: 'Tambah jumlah SKU',
  basket: 'Nilai keranjang (Rp)',
  reward: 'Sample atau hadiah',
  rewards: { NONE: 'Tidak ada', SAMPLE: 'Sample', GWP: 'GWP', PWP: 'PWP' } as Record<string, string>,
  notes: 'Catatan (opsional)',
  notesPlaceholder: 'Masukan atau keberatan pelanggan, tanpa data pribadi',
  save: 'Simpan Hasil',
  saving: 'Menyimpan...',
  saved: 'Hasil konsultasi tersimpan. Terima kasih!',
  back: 'Kembali ke hasil',
  newConsultation: 'Mulai Konsultasi Baru',
  noPurchaseRule: 'Tanpa pembelian, jumlah SKU dan nilai keranjang otomatis 0.',
  required: 'Pilih toko dan nama Dermo Advisor terlebih dahulu.',
};

/** Optional customer data and the email of the report, on the outcome page (D115). */
export const customer = {
  title: 'Data Customer',
  optional: 'Opsional',
  intro:
    'Boleh dikosongkan bila customer tidak berkenan. Isi alamat email bila customer ingin menerima laporan PDF hasil analisisnya.',
  name: 'Nama Customer',
  phone: 'No. Telepon Customer',
  phonePlaceholder: '08xx-xxxx-xxxx',
  phoneInvalid: 'Nomor telepon belum benar (8 sampai 15 angka).',
  email: 'Alamat Email Customer',
  emailPlaceholder: 'nama@email.com',
  send: 'Kirim Analisis ke Email',
  sendAgain: 'Kirim Ulang ke Email',
  preparing: 'Menyiapkan PDF...',
  sending: 'Mengirim...',
  sent: 'Terkirim ke {email}. Minta customer cek kotak masuk atau folder spam.',
  needEmail: 'Isi alamat email yang benar untuk mengaktifkan tombol kirim.',
  needConsent: 'Centang persetujuan data kontak untuk mengaktifkan tombol kirim.',
  consentRequired: 'Centang persetujuan data kontak, atau kosongkan data customer.',
  invalid: 'Periksa lagi nomor telepon dan alamat email customer.',
  failed: 'Email belum berhasil terkirim. Coba lagi sebentar lagi, ya.',
  limit: 'Batas pengiriman email untuk analisis ini sudah tercapai.',
  offline: 'Butuh koneksi internet untuk mengirim email.',
};

/** Email sent with the PDF (server side). */
export const emailMessage = {
  subject: 'URIAGE AI-Based Skin Barrier Analysis',
  brand: 'URIAGE AI-Based Skin Barrier Analysis',
  heading: 'Hasil analisis skin barrier kamu sudah siap',
  body: [
    'Hai, terima kasih sudah mencoba AI-Based Skin Barrier Analysis bersama URIAGE.',
    'Profil skin barrier kamu: {profile}.',
    'Hasil lengkap, termasuk analisis wajah dan rekomendasi routine, ada di file PDF terlampir.',
    'Simpan baik-baik ya, supaya kamu bisa membandingkannya saat cek ulang dalam 2 sampai 4 minggu.',
    'Salam hangat, Tim URIAGE',
  ],
  disclaimer:
    'Hasil ini merupakan penilaian visual dan edukatif, bukan diagnosis medis. Untuk keluhan kulit yang menetap, perih, bengkak, atau memburuk, silakan berkonsultasi dengan dokter.',
  filename: 'Hasil-Analisis-Skin-Barrier-URIAGE.pdf',
};

export const inactivity = {
  warning: 'Layar akan kembali ke awal dalam {seconds} detik untuk menjaga privasimu.',
  stay: 'Saya masih di sini',
};

/** Connection or server problems (online only, D081). Answers stay on screen for the retry. */
export const problem = {
  networkTitle: 'Koneksi internet terputus',
  networkBody:
    'Pastikan tablet terhubung ke internet, lalu ketuk Coba Lagi. Jawabanmu masih aman di layar ini.',
  serverTitle: 'Sebentar, ada kendala',
  serverBody: 'Server belum merespons. Tunggu sebentar, lalu ketuk Coba Lagi.',
  retry: 'Coba Lagi',
  restart: 'Mulai dari Awal',
};

export const errors: Record<string, string> = {
  UNAUTHENTICATED: 'Silakan masuk kembali.',
  FORBIDDEN: 'Akses ditolak.',
  CSRF: 'Permintaan ditolak demi keamanan. Muat ulang halaman.',
  VALIDATION: 'Data yang dikirim belum valid.',
  NOT_FOUND: 'Data tidak ditemukan.',
  CONFLICT: 'Data sudah tercatat sebelumnya.',
  RATE_LIMITED: 'Terlalu banyak permintaan. Coba lagi sebentar lagi, ya.',
  CONSENT_REQUIRED: 'Persetujuan diperlukan sebelum melanjutkan.',
  PHOTO_CONSENT_REQUIRED: 'Persetujuan foto diperlukan.',
  AI_UNAVAILABLE: 'Analisis foto sedang tidak tersedia.',
  AI_FAILED: 'Analisis foto belum berhasil.',
  PHOTO_LIMIT: 'Batas pengambilan foto untuk analisis ini sudah tercapai.',
  PAYLOAD_TOO_LARGE: 'Ukuran file terlalu besar.',
  UNSUPPORTED_MEDIA: 'Format file tidak didukung.',
  EMAIL_UNAVAILABLE: 'Pengiriman email sedang tidak tersedia.',
  EMAIL_FAILED: 'Email belum berhasil terkirim.',
  EMAIL_LIMIT: 'Batas pengiriman email sudah tercapai.',
  NETWORK: 'Koneksi bermasalah. Coba lagi, ya.',
  INTERNAL: 'Terjadi kesalahan. Coba lagi, ya.',
};

export const admin = {
  title: 'Admin',
  loginTitle: 'Masuk Admin',
  loginSubtitle: 'Halaman ini khusus pengelola: ringkasan data, ekspor CSV, dan pengaturan AI.',
  password: 'Password admin',
  login: 'Masuk',
  logout: 'Keluar',
  loginInvalid: 'Password salah.',
  disabled: 'Halaman admin belum diaktifkan. Isi ADMIN_PASSWORD di file .env server.',
  nav: {
    dashboard: 'Ringkasan',
    products: 'Produk',
    ai: 'Penggunaan AI',
    deletion: 'Penghapusan Data',
    audit: 'Audit Log',
    leads: 'Leads',
    back: 'Ke halaman analisis',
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
    consultations: 'Analisis',
    withOutcome: 'Hasil tercatat',
    conversion: 'Tingkat pembelian',
    avgBasket: 'Rata-rata keranjang',
    avgSku: 'Rata-rata SKU',
    perProfile: 'Per profil',
    perStore: 'Per toko',
    perDa: 'Per Dermo Advisor',
    photoShare: 'Dengan analisis foto',
  },
  exportCsv: 'Unduh CSV',
  leads: {
    title: 'Leads Customer',
    intro:
      'Customer yang memberikan data kontak, beserta transaksinya. Data pribadi: unduh hanya bila perlu, simpan berkasnya dengan aman, dan jangan dibagikan lewat grup chat.',
    total: '{total} lead',
    table: {
      time: 'Waktu',
      name: 'Nama',
      phone: 'Telepon',
      email: 'Email',
      marketing: 'Boleh promo',
      emailed: 'Laporan terkirim',
      store: 'Toko',
      da: 'DA',
      profile: 'Profil',
      products: 'Rekomendasi',
      purchase: 'Beli',
      sku: 'SKU',
      basket: 'Keranjang',
      reward: 'Reward',
      id: 'ID analisis',
    },
    yes: 'Ya',
    no: 'Tidak',
    notRecorded: 'Belum dicatat',
  },
  table: {
    id: 'ID',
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
  active: 'Aktif',
  inactive: 'Nonaktif',
  aiEnabled: 'Analisis foto AI aktif (kill switch)',
  aiReason: {
    disabled: 'dimatikan lewat kill switch',
    daily_cap: 'batas panggilan harian AI_DAILY_CALL_CAP tercapai, aktif lagi pukul 00.00 WIB',
    budget: 'anggaran bulanan AI_MONTHLY_BUDGET_USD tercapai, aktif lagi tanggal 1',
  } as Record<string, string>,
  deleteById: 'ID analisis lengkap (lihat halaman Leads atau berkas CSV)',
  deleteConfirm: 'Hapus data analisis ini',
  deleted: 'Data analisis telah dihapus dan persetujuan ditandai ditarik.',
};

/** Full privacy notice at /privasi. DRAFT for Legal review (docs/PRIVACY.md); placeholders {contact} and {months}. */
export const privacyNotice = {
  title: 'Kebijakan Privasi AI-Based Skin Barrier Analysis',
  status: 'Versi draft untuk ditinjau Legal. Belum berlaku sampai disetujui.',
  sections: [
    {
      h: 'Pengendali data',
      p: 'AI-Based Skin Barrier Analysis dioperasikan oleh PT Regenesis Indonesia sebagai pengendali data, bekerja sama dengan URIAGE, dalam kegiatan konsultasi skincare edukatif. Kontak: {contact}.',
    },
    {
      h: 'Data yang kami proses',
      p: 'Rentang usia, jawaban kuesioner, skor dan profil kulit, rekomendasi produk, hasil analisis foto dalam bentuk terstruktur, serta hasil konsultasi yang dicatat Dermo Advisor (toko, nama Dermo Advisor, pembelian, jumlah SKU, nilai keranjang, sample, catatan). Nama, nomor telepon, dan alamat email hanya disimpan bila Anda memberikannya. Kami tidak meminta alamat rumah dan tidak menyimpan alamat IP.',
    },
    {
      h: 'Foto wajah',
      p: 'Foto wajah termasuk data biometrik dan hanya diambil dengan persetujuan Anda. Foto diperkecil di perangkat, metadata (termasuk lokasi) dihapus, lalu dikirim ke layanan AI pihak ketiga (Google Gemini, layanan berbayar) untuk dianalisis dan dapat diproses di luar Indonesia. Kami tidak menyimpan foto: foto hanya berada di memori selama analisis lalu dibuang. Yang kami simpan hanya hasil analisis terstruktur, misalnya area dan tingkat kemerahan.',
    },
    {
      h: 'Data kontak (opsional)',
      p: 'Di akhir konsultasi Anda dapat memberikan nama, nomor telepon, dan alamat email. Semuanya opsional; analisis tetap lengkap tanpa data tersebut. Bila diberikan dan disetujui, data kontak disimpan bersama hasil analisis dan catatan konsultasi untuk tindak lanjut. Informasi produk dan promo hanya disampaikan bila Anda menyetujuinya secara terpisah.',
    },
    {
      h: 'Pengiriman hasil ke email',
      p: 'Bila Anda memilih menerima hasil melalui email, laporan PDF (termasuk foto wajah) dibuat di perangkat dan dikirim ke alamat yang Anda berikan melalui penyedia layanan email. Alamat email disimpan sebagai data kontak. Laporan PDF tidak kami simpan.',
    },
    {
      h: 'Tujuan dan dasar pemrosesan',
      p: 'Memberikan penilaian visual dan edukatif serta rekomendasi routine, dan menyusun analisis layanan secara agregat. Dasar pemrosesan adalah persetujuan eksplisit Anda sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi.',
    },
    {
      h: 'Bukan diagnosis',
      p: 'Hasil merupakan penilaian visual dan edukatif, bukan diagnosis medis. Untuk keluhan kulit yang menetap, perih, bengkak, atau memburuk, silakan berkonsultasi dengan dokter.',
    },
    {
      h: 'Lama penyimpanan',
      p: 'Data analisis, catatan konsultasi, dan data kontak disimpan paling lama {months} bulan, lalu dihapus. Bukti persetujuan disimpan dalam bentuk minimal untuk akuntabilitas hukum.',
    },
    {
      h: 'Hak Anda',
      p: 'Anda berhak memperoleh informasi, menarik persetujuan, dan meminta penghapusan data melalui kontak di atas.',
    },
    {
      h: 'Usia',
      p: 'Layanan ini hanya untuk pelanggan berusia 18 tahun ke atas. Tidak ada data yang disimpan untuk pelanggan di bawah 18 tahun.',
    },
  ],
};
