/**
 * The twelve rooms of the homepage, as approved in Anton's mockup
 * (homepage-rooms). Pure data + keyword routing so both the server-rendered
 * index and the client Pierrot panel share one source of truth.
 */

const SUPABASE_PUBLIC =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/';

export type RoomId =
  | 'ha'
  | 'temple'
  | 'bar'
  | 'fanny'
  | 'kitchen'
  | 'art'
  | 'selection'
  | 'heritage'
  | 'media'
  | 'unframed'
  | 'advising'
  | 'flow';

export type IntentId = 'work' | 'look' | 'read';

export interface Room {
  id: RoomId;
  name: string;
  description: string;
  /** Short line shown inside the large field tiles. */
  short?: string;
  /** Mono date/note label from the mockup. */
  note: string;
  live?: boolean;
  large?: boolean;
  href: string;
  external?: boolean;
  /** Real image URL only; null renders a typographic tile (Selection, Media). */
  image: string | null;
  imageAlt: string;
  intents: IntentId[];
  /** grid-area for the desktop field: row-start / col-start / row-end / col-end. */
  area: string;
}

export const ROOMS: Room[] = [
  {
    id: 'ha',
    name: 'Heart & Angel',
    description:
      'A series about love, told in hearts, angels and small devils. The Temple is where it lives.',
    short: 'Love, in hearts, angels and small devils',
    note: '23.12',
    live: true,
    large: true,
    href: '/heartandangel',
    image: `${SUPABASE_PUBLIC}heartandangel/World.png`,
    imageAlt: 'Heart & Angel — the world of the series',
    intents: ['look'],
    area: '1 / 1 / 4 / 6',
  },
  {
    id: 'temple',
    name: 'Digital Temple',
    description: 'The Sanctuary of Love. Love is the new ritual.',
    short: 'The Sanctuary of Love',
    note: '18.12',
    live: true,
    large: true,
    href: '/temple',
    image: `${SUPABASE_PUBLIC}media/home/digital-temple-v2.jpg`,
    imageAlt: 'Digital Temple — the Sanctuary of Love',
    intents: ['look'],
    area: '1 / 6 / 3 / 10',
  },
  {
    id: 'bar',
    name: 'Pierrot’s Bar',
    description: 'Fifteen seats. One host. Always night.',
    short: 'Fifteen seats. One host.',
    note: '18.12',
    live: true,
    large: true,
    href: '/talks',
    image: `${SUPABASE_PUBLIC}media/talks/poses/08-pouring.png`,
    imageAlt: 'Pierrot pouring a drink at the bar',
    intents: ['look'],
    area: '3 / 6 / 5 / 10',
  },
  {
    id: 'fanny',
    name: 'Fanny Hit the Mark',
    description:
      'What if Fanny Kaplan had reached her target in 1918? An impossible death mask: the face stays, the history changes.',
    short: '1918 / 1924. The face stays.',
    note: '1918 / 1924',
    large: true,
    href: 'https://fanny-hit-the-mark.vercel.app/fr',
    external: true,
    image: `${SUPABASE_PUBLIC}media/home/fanny-hit-the-mark.jpg`,
    imageAlt: 'Fanny Hit the Mark — the impossible death mask',
    intents: ['look'],
    area: '1 / 10 / 4 / 13',
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    description: 'Something human about food.',
    note: '19.12',
    live: true,
    href: '/kitchen',
    image: `${SUPABASE_PUBLIC}media/kitchen/piero.jpg`,
    imageAlt: 'Pierrot in the kitchen',
    intents: ['look'],
    area: '4 / 10 / 6 / 13',
  },
  {
    id: 'art',
    name: 'Art Engine',
    description:
      'An AI tool for art dealers: an auction lot in, one clean record out. Private for now.',
    note: 'private',
    href: '/art-engine',
    image: `${SUPABASE_PUBLIC}media/home/art-engine-pierrot.jpg`,
    imageAlt: 'Art Engine — Pierrot at work on an auction lot',
    intents: ['work'],
    area: '4 / 1 / 6 / 4',
  },
  {
    id: 'selection',
    name: 'Selection',
    description: 'A personal choice of art.',
    note: 'choice',
    href: '/selection',
    // No static image exists in the Selection section (its previews are
    // database-driven), so the tile carries the mockup's grid motif instead
    // of an unrelated photograph.
    image: null,
    imageAlt: '',
    intents: ['work'],
    area: '4 / 4 / 6 / 6',
  },
  {
    id: 'heritage',
    name: 'Heritage',
    description:
      'A sourced dossier on the sculptor Sergey Merkurov and the care of his legacy.',
    note: '1881–1952',
    href: '/heritage',
    image: `${SUPABASE_PUBLIC}artifacts/Heritage/TheThinker.jpg`,
    imageAlt: 'The Thinker by Sergey Merkurov',
    intents: ['read'],
    area: '6 / 1 / 7 / 4',
  },
  {
    id: 'media',
    name: 'Media Archive',
    description:
      'Twenty years of public appearances, interviews and columns, each with a link to its source.',
    note: '2006–2026',
    href: '/media',
    // Archival typography instead of a photograph, as in the mockup.
    image: null,
    imageAlt: '',
    intents: ['read'],
    area: '6 / 4 / 7 / 7',
  },
  {
    id: 'unframed',
    name: 'Unframed',
    description: 'The book and the English-language newsletter.',
    note: 'book',
    href: '/unframed',
    image: `${SUPABASE_PUBLIC}media/Prompt_a_translucent_202512051450.jpeg`,
    imageAlt: 'Unframed — cover artwork',
    intents: ['read'],
    area: '6 / 7 / 7 / 10',
  },
  {
    id: 'advising',
    name: 'Advising',
    description: 'For founders and collectors. By request.',
    note: 'by request',
    href: '/advising',
    image: `${SUPABASE_PUBLIC}media/Advising/IMG_1526.jpeg`,
    imageAlt: 'Anton Merkurov — advising',
    intents: ['work'],
    area: '5 / 6 / 6 / 10',
  },
  {
    id: 'flow',
    name: 'Flow',
    description: 'Notes, links and images as they come.',
    note: '25.12',
    live: true,
    href: '/flow',
    image: `${SUPABASE_PUBLIC}artifacts/IMG_1542.jpeg`,
    imageAlt: 'Flow — notes as they come',
    intents: ['read'],
    area: '6 / 10 / 7 / 13',
  },
];

export const ROOM_BY_ID: Record<RoomId, Room> = Object.fromEntries(
  ROOMS.map((room) => [room.id, room]),
) as Record<RoomId, Room>;

export interface Intent {
  id: IntentId | 'any';
  label: string;
  line?: string;
  route?: RoomId[];
}

export const INTENTS: Intent[] = [
  {
    id: 'work',
    label: 'WORK TOGETHER',
    line: 'Then start with Advising: it’s for founders and collectors. Art Engine shows how he thinks about the art market, and Selection is his personal choice of art.',
    route: ['advising', 'art', 'selection'],
  },
  {
    id: 'look',
    label: 'LOOK & FEEL',
    line: 'Five rooms for looking. Heart & Angel has fresh notes in Flow, so I’d begin there, then the Temple, then my bar.',
    route: ['ha', 'temple', 'bar'],
  },
  {
    id: 'read',
    label: 'READ & RESEARCH',
    line: 'Twenty years of sources, a book and a sculptor’s legacy. Start with Heritage, then the Media Archive, then Unframed.',
    route: ['heritage', 'media', 'unframed'],
  },
  { id: 'any', label: 'SURPRISE ME' },
];

export const PIERROT_GREETING =
  'Anton is away, so I’m minding the house. What brings you here?';

export const PIERROT_FALLBACK =
  'I’m not sure I got that. Try “advising”, “the temple”, “the book” or “food”.';

/** Keyword routing from the approved mockup, order matters. */
const KEYWORDS: Array<[RegExp, IntentId | RoomId]> = [
  [/advis|consult|hire|founder|collector|strateg|work/, 'work'],
  [/auction|dealer|engine/, 'art'],
  [/selection|choice/, 'selection'],
  [/temple|sanctuary|ritual|love/, 'temple'],
  [/\bbar\b|drink|night/, 'bar'],
  [/fanny|kaplan|lenin|mask/, 'fanny'],
  [/kitchen|food|recipe|cook|eat/, 'kitchen'],
  [/unframed|book|newsletter|substack/, 'unframed'],
  [/heritage|sculptor|legacy|sergey|grandfather/, 'heritage'],
  [/media|interview|press|archive|column/, 'media'],
  [/flow|note|latest|new/, 'flow'],
  [/heart|angel|devil/, 'ha'],
  [/read|research|learn/, 'read'],
  [/look|art|see|feel/, 'look'],
];

export type QuestionRoute =
  | { kind: 'intent'; intent: IntentId }
  | { kind: 'room'; room: RoomId }
  | { kind: 'unknown' };

export function routeQuestion(question: string): QuestionRoute {
  const value = question.toLowerCase().trim();
  if (!value) return { kind: 'unknown' };
  for (const [pattern, target] of KEYWORDS) {
    if (pattern.test(value)) {
      if (target === 'work' || target === 'look' || target === 'read') {
        return { kind: 'intent', intent: target };
      }
      return { kind: 'room', room: target };
    }
  }
  return { kind: 'unknown' };
}
