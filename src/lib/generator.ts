export type GeneratorMode = 'password' | 'pin' | 'passphrase';

export interface PasswordOptions {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

export interface PassphraseOptions {
  words: number;
  separator: '-' | '.' | '_' | ' ';
  capitalize: boolean;
  includeDigit: boolean;
}

export interface EntropyReport {
  bits: number;
  rating: 'lemah' | 'cukup' | 'kuat' | 'sangat_kuat';
  label: string;
  crackEstimate: string;
}

const UPPER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijklmnopqrstuvwxyz';
const DIGIT_CHARS = '0123456789';
const SYMBOL_CHARS = '!@#$%^&*()-_=+[]{}|;:,.?/';
const AMBIGUOUS_PATTERN = /[Il1O0]/g;

// 256-word curated offline wordlist (concrete Indonesian + neutral technical nouns/verbs)
const WORDLIST: readonly string[] = [
  'abu', 'akar', 'aksara', 'alam', 'aliran', 'alur', 'ampas', 'angin',
  'angka', 'anjung', 'antara', 'apung', 'arang', 'arus', 'asap', 'atap',
  'awan', 'awas', 'ayun', 'baca', 'badai', 'bagan', 'bahan', 'baja',
  'bakar', 'bakti', 'balok', 'bambu', 'bandul', 'bangku', 'banjar', 'bantal',
  'baris', 'basah', 'batas', 'batu', 'bawah', 'bayam', 'bayang', 'bebas',
  'becak', 'bedak', 'bekal', 'bekas', 'belah', 'belok', 'benang', 'benih',
  'bentuk', 'berkas', 'besi', 'beton', 'bibir', 'bidang', 'bijak', 'bilah',
  'bilik', 'bintang', 'biru', 'bisik', 'blok', 'bobot', 'bolak', 'bongkar',
  'botol', 'buana', 'bubuk', 'budak', 'buih', 'bukan', 'bukit', 'buku',
  'bulat', 'bumbu', 'bunga', 'bunyi', 'buram', 'burung', 'busur', 'butir',
  'cadas', 'cahaya', 'cakap', 'cakra', 'camar', 'candu', 'cangkir', 'capai',
  'catat', 'cawan', 'cegah', 'cekat', 'celah', 'cemas', 'cermat', 'cermin',
  'cetak', 'cicil', 'cinta', 'cipta', 'corak', 'cuaca', 'cukup', 'curam',
  'dada', 'daerah', 'daftar', 'dagang', 'dahan', 'dahulu', 'daki', 'dalam',
  'damai', 'dampak', 'danau', 'dapur', 'darah', 'darat', 'dasar', 'datang',
  'datar', 'daun', 'dawai', 'dayung', 'debu', 'dekat', 'delima', 'demam',
  'denda', 'dengar', 'denyut', 'depan', 'deras', 'deret', 'derita', 'dermaga',
  'desa', 'desak', 'desir', 'detak', 'detik', 'dewan', 'diam', 'didik',
  'dinding', 'dingin', 'diri', 'doa', 'dokar', 'domba', 'dompet', 'dorong',
  'dosa', 'duduk', 'duga', 'duka', 'dunia', 'dupa', 'duri', 'dusta',
  'edar', 'eja', 'ekor', 'elak', 'elang', 'elok', 'emas', 'embun',
  'empat', 'empuk', 'enak', 'encok', 'endap', 'enam', 'enggan', 'engsel',
  'entah', 'erat', 'esok', 'fajar', 'fakir', 'fakta', 'fana', 'fase',
  'fatwa', 'fikir', 'filsafat', 'firasat', 'fitrah', 'fokus', 'folio', 'format',
  'forum', 'fosil', 'foto', 'frasa', 'fungsi', 'gabah', 'gabus', 'gading',
  'gadis', 'gaduh', 'gagah', 'gagal', 'gagang', 'gajah', 'gaji', 'galak',
  'galang', 'galeri', 'gali', 'galur', 'gambar', 'gambut', 'gamelan', 'gampang',
  'ganas', 'ganda', 'gandum', 'gang', 'ganjil', 'ganti', 'gantung', 'garam',
  'garap', 'garda', 'garis', 'garpu', 'garuk', 'gasak', 'gasing', 'gatal',
  'gaung', 'gawai', 'gayung', 'gedung', 'gegap', 'gelap', 'gelar', 'gelas',
  'gelembung', 'geliat', 'gelombang', 'gema', 'gemar', 'gembok', 'gempa', 'gemuk',
];

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - (maxUint32 % maxExclusive);
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    const val = buf[0] ?? 0;
    if (val < limit) {
      return val % maxExclusive;
    }
  }
}

function secureShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function filterAmbiguous(chars: string, exclude: boolean): string {
  return exclude ? chars.replace(AMBIGUOUS_PATTERN, '') : chars;
}

export function generatePassword(options: PasswordOptions): string {
  const length = Math.max(8, Math.min(64, Math.floor(options.length)));
  const pools: string[] = [];

  if (options.upper) pools.push(filterAmbiguous(UPPER_CHARS, options.excludeAmbiguous));
  if (options.lower) pools.push(filterAmbiguous(LOWER_CHARS, options.excludeAmbiguous));
  if (options.digits) pools.push(filterAmbiguous(DIGIT_CHARS, options.excludeAmbiguous));
  if (options.symbols) pools.push(SYMBOL_CHARS);

  if (pools.length === 0) {
    pools.push(filterAmbiguous(LOWER_CHARS, options.excludeAmbiguous));
  }

  const combinedPool = pools.join('');
  const chars: string[] = [];

  for (const pool of pools) {
    if (chars.length < length && pool.length > 0) {
      chars.push(pool[randomInt(pool.length)]!);
    }
  }

  while (chars.length < length) {
    chars.push(combinedPool[randomInt(combinedPool.length)]!);
  }

  return secureShuffle(chars).join('');
}

export function generatePin(length: 4 | 6 | 8): string {
  const digits: string[] = [];
  for (let i = 0; i < length; i += 1) {
    digits.push(DIGIT_CHARS[randomInt(DIGIT_CHARS.length)]!);
  }
  return digits.join('');
}

export function generatePassphrase(options: PassphraseOptions): string {
  const wordCount = Math.max(3, Math.min(10, Math.floor(options.words)));
  const chosen: string[] = [];

  for (let i = 0; i < wordCount; i += 1) {
    let word = WORDLIST[randomInt(WORDLIST.length)]!;
    if (options.capitalize) {
      word = word.charAt(0).toUpperCase() + word.slice(1);
    }
    chosen.push(word);
  }

  if (options.includeDigit) {
    const idx = randomInt(chosen.length);
    chosen[idx] = `${chosen[idx]!}${randomInt(10)}`;
  }

  return chosen.join(options.separator);
}

function formatCrackEstimate(bits: number): string {
  if (bits < 28) return 'Hitungan detik (rawan brute-force)';
  if (bits < 45) return 'Menit – jam (khusus PIN / sementara)';
  if (bits < 64) return 'Minggu – tahun (cukup untuk login harian)';
  if (bits < 85) return 'Abad – ribuan tahun';
  return 'Melampaui usia tata surya';
}

function classifyEntropy(bits: number): Omit<EntropyReport, 'bits' | 'crackEstimate'> {
  if (bits < 40) return { rating: 'lemah', label: 'Lemah' };
  if (bits < 64) return { rating: 'cukup', label: 'Cukup' };
  if (bits < 85) return { rating: 'kuat', label: 'Kuat' };
  return { rating: 'sangat_kuat', label: 'Sangat Kuat' };
}

export function calculateEntropy(
  mode: GeneratorMode,
  opts:
    | { mode: 'password'; options: PasswordOptions }
    | { mode: 'pin'; length: 4 | 6 | 8 }
    | { mode: 'passphrase'; options: PassphraseOptions }
): EntropyReport {
  let bits = 0;

  if (mode === 'password' && opts.mode === 'password') {
    const o = opts.options;
    let poolSize = 0;
    if (o.upper) poolSize += filterAmbiguous(UPPER_CHARS, o.excludeAmbiguous).length;
    if (o.lower) poolSize += filterAmbiguous(LOWER_CHARS, o.excludeAmbiguous).length;
    if (o.digits) poolSize += filterAmbiguous(DIGIT_CHARS, o.excludeAmbiguous).length;
    if (o.symbols) poolSize += SYMBOL_CHARS.length;
    if (poolSize === 0) poolSize = 26;
    const len = Math.max(8, Math.min(64, Math.floor(o.length)));
    bits = Math.round(len * Math.log2(poolSize));
  } else if (mode === 'pin' && opts.mode === 'pin') {
    bits = Math.round(opts.length * Math.log2(10));
  } else if (mode === 'passphrase' && opts.mode === 'passphrase') {
    const words = Math.max(3, Math.min(10, Math.floor(opts.options.words)));
    bits = Math.round(words * Math.log2(WORDLIST.length) + (opts.options.includeDigit ? Math.log2(10) : 0));
  }

  const cls = classifyEntropy(bits);
  return {
    bits,
    ...cls,
    crackEstimate: formatCrackEstimate(bits),
  };
}
