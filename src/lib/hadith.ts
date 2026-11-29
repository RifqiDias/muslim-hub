import { getHadithBooks, getHadithByRange } from './api';
import {
  HadithBook,
  HadithBookPage,
  HadithGrade,
  HadithItem,
  UnifiedHadithBook,
} from './types';

const FAWAZ_BASE = 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions';

const FAWAZ_BOOKS: UnifiedHadithBook[] = [
  { id: 'bukhari', source: 'fawaz', name: 'Shahih Bukhari', available: 7589, graded: false },
  { id: 'muslim', source: 'fawaz', name: 'Shahih Muslim', available: 7563, graded: false },
  { id: 'abudawud', source: 'fawaz', name: 'Sunan Abu Dawud', available: 5274, graded: true },
  { id: 'tirmidhi', source: 'fawaz', name: 'Sunan At-Tirmidzi', available: 3998, graded: true },
  { id: 'nasai', source: 'fawaz', name: 'Sunan An-Nasai', available: 5765, graded: true },
  { id: 'ibnmajah', source: 'fawaz', name: 'Sunan Ibnu Majah', available: 4343, graded: true },
  { id: 'malik', source: 'fawaz', name: 'Muwatta Malik', available: 1858, graded: true },
];

const BOOK_KEY_ALIASES: Record<string, string> = {
  tirmidzi: 'tirmidhi',
  ibumajah: 'ibnmajah',
};

export function canonicalBookKey(id: string): string {
  const normalized = id.toLowerCase().replace(/[^a-z]/g, '');
  return BOOK_KEY_ALIASES[normalized] ?? normalized;
}

export function fawazBookKey(kitab: string): string | null {
  const canonical = canonicalBookKey(kitab);
  return FAWAZ_BOOKS.some((book) => book.id === canonical) ? canonical : null;
}

export async function getHadithCatalog(): Promise<UnifiedHadithBook[]> {
  let qalbunBooks: HadithBook[] = [];
  try {
    qalbunBooks = await getHadithBooks();
  } catch {
    qalbunBooks = [];
  }
  const covered = new Set(FAWAZ_BOOKS.map((book) => book.id));
  const extras = qalbunBooks
    .filter((book) => !covered.has(canonicalBookKey(book.id)))
    .map<UnifiedHadithBook>((book) => ({
      id: book.id,
      source: 'qalbun',
      name: book.name,
      available: book.available,
      graded: false,
    }));
  return [...FAWAZ_BOOKS, ...extras];
}

interface FawazEditionHadith {
  hadithnumber: number;
  arabicnumber: number;
  text: string;
  grades?: HadithGrade[];
}

interface FawazEditionJson {
  metadata: { name: string };
  hadiths: FawazEditionHadith[];
}

async function fetchFawazEdition(path: string): Promise<FawazEditionJson> {
  const res = await fetch(`${FAWAZ_BASE}/${path}`);
  if (!res.ok) {
    throw new Error(`Gagal memuat edisi hadits (${res.status}).`);
  }
  return (await res.json()) as FawazEditionJson;
}

export async function fetchFawazBook(key: string): Promise<HadithBookPage> {
  const indResult = await fetchFawazEdition(`ind-${key}.min.json`);
  let araHadiths: FawazEditionHadith[] = [];
  try {
    const ara = await fetchFawazEdition(`ara-${key}.min.json`);
    araHadiths = ara.hadiths;
  } catch {
    araHadiths = [];
  }
  const hadiths = indResult.hadiths.map<HadithItem>((item, index) => ({
    number: item.hadithnumber,
    arab: araHadiths[index]?.text ?? '',
    id: item.text,
    grades: araHadiths[index]?.grades ?? [],
  }));
  return { name: indResult.metadata.name, available: hadiths.length, hadiths };
}

function toHadithItem(content: { number: number; arab: string; id: string }): HadithItem {
  return { number: Number(content.number), arab: content.arab, id: content.id, grades: [] };
}

export async function fetchHadithPage(
  kitab: string,
  range: string,
  preferFawaz: boolean,
): Promise<HadithBookPage> {
  const key = fawazBookKey(kitab);
  if (preferFawaz && key) {
    const book = await fetchFawazBook(key).catch(() => null);
    if (book) {
      const [start, end] = range.split('-').map((n) => Number.parseInt(n, 10));
      const slice = Number.isFinite(start)
        ? book.hadiths.slice(start - 1, Number.isFinite(end) ? end : start)
        : book.hadiths;
      return { name: book.name, available: book.available, hadiths: slice };
    }
  }
  const data = await getHadithByRange(kitab, range);
  return {
    name: data.name,
    available: data.available,
    hadiths: data.hadiths.map(toHadithItem),
  };
}
