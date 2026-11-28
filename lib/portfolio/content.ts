/**
 * Single editorial source for /portfolio.
 *
 * The web page and the separate A4 PDF edition read the same records. Captions
 * and structured records only contain facts visible in the image, already
 * published on a first-party route, or explicitly marked as a proposal. Dates,
 * dimensions and locations are omitted when they are not documented; they are
 * never estimated.
 */

const STORAGE = 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public';

export type WorkKind = 'original' | 'edition' | 'intervention' | 'digital' | 'documentation';

export type WorkRecord = {
  /** What the image shows, and how it relates to the practice. */
  kind: WorkKind;
  /** An honest descriptive title, not an invented catalogue title. */
  title: string;
  /** Only a documented year or range. Omitted when unknown. */
  date?: string;
  /** Observable or documented medium/material. Omitted when unknown. */
  medium?: string;
  /** Only a documented measurement. Omitted when unknown. */
  dimensions?: string;
  /** Project or series the image belongs to, when documented. */
  series?: string;
  /** Site or presentation context. Omitted when unknown. */
  context?: string;
  /** Image source. */
  credit: string;
};

export type PortfolioImage = {
  src: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
  record: WorkRecord;
};

const gallery = (name: string) => `${STORAGE}/heartandangel/Gallery/${name}`;
const temple = (name: string) => `${STORAGE}/heartandangel/Temple/${name}`;

const ARTIST_ARCHIVE = "Artist's archive";

export const WORK_KIND_LABELS: Record<WorkKind, string> = {
  original: 'Original artwork',
  edition: 'Edition / object',
  intervention: 'Public intervention — documentation',
  digital: 'Digital work',
  documentation: 'Documentary photograph',
};

export const WORK_KINDS = [
  {
    id: 'original',
    label: 'Original artwork',
    description: 'A unique painting or drawing. The image is the artwork itself.',
  },
  {
    id: 'edition',
    label: 'Edition / object',
    description: 'A produced multiple, printed object or wearable edition.',
  },
  {
    id: 'intervention',
    label: 'Public intervention — documentation',
    description:
      'A photograph of a work placed in public space. The photograph is the record, not the artwork.',
  },
  {
    id: 'digital',
    label: 'Digital work',
    description: 'A screen-based, interactive or digital artwork.',
  },
  {
    id: 'documentation',
    label: 'Documentary photograph',
    description:
      'A photograph of an artwork, process or condition, rather than the artwork itself.',
  },
] as const;

export const PORTFOLIO_IMAGES = {
  heroPainting: {
    src: gallery('IMG_1511.JPG'),
    alt: 'Heart & Angel painting: the Angel beside a red heart-shaped balloon, a tree and a small house under a blue sky.',
    caption: 'Angel with heart-shaped balloon — painting.',
    width: 960,
    height: 1280,
    record: {
      kind: 'original',
      title: 'Angel with heart-shaped balloon',
      medium: 'Painting',
      context: 'Original artwork',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  framedDrawing: {
    src: gallery('IMG_1510.JPG'),
    alt: 'A framed Heart & Angel drawing of the Angel releasing a heart-shaped balloon beside a tree and a small house.',
    caption: 'Framed drawing with Angel and heart-shaped balloon.',
    width: 960,
    height: 1280,
    record: {
      kind: 'original',
      title: 'Framed drawing with Angel and heart-shaped balloon',
      medium: 'Drawing on paper, framed',
      context: 'Original artwork',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  studioDrawing: {
    src: gallery('IMG_1508.JPG'),
    alt: 'A Heart & Angel drawing on textured paper, held above a table in the open air.',
    caption: 'Drawing on paper, photographed in daylight.',
    width: 960,
    height: 1280,
    record: {
      kind: 'documentation',
      title: 'Heart & Angel drawing on paper',
      medium: 'Documentation photograph',
      context: 'Drawing photographed in daylight',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  tshirts: {
    src: gallery('IMG_1522.JPG'),
    alt: 'White Heart & Angel t-shirts with small Angel, Devil and heart prints.',
    caption: 'Printed t-shirts with Angel, Devil and heart motifs.',
    width: 1280,
    height: 960,
    record: {
      kind: 'edition',
      title: 'Printed t-shirts with Angel, Devil and heart motifs',
      medium: 'Printed textiles',
      context: 'Produced and distributed as part of Heart & Angel',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  mug: {
    src: gallery('IMG_1521.JPG'),
    alt: 'A white mug with a blue handle and a printed Heart & Angel figure holding a small cup.',
    caption: 'Printed mug.',
    width: 960,
    height: 1280,
    record: {
      kind: 'edition',
      title: 'Printed mug with Heart & Angel figure',
      medium: 'Ceramic, print',
      context: 'Produced and distributed as part of Heart & Angel',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  postcards: {
    src: gallery('IMG_1516.JPG'),
    alt: 'A hand holding a stack of Heart & Angel postcards with the Angel, Devil, hearts, tree and house.',
    caption: 'Heart & Angel postcards.',
    width: 960,
    height: 1280,
    record: {
      kind: 'edition',
      title: 'Heart & Angel postcards',
      medium: 'Printed postcards',
      context: 'Produced and distributed as part of Heart & Angel',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  graffiti: {
    src: gallery('IMG_1513.JPG'),
    alt: 'A large Heart & Angel street intervention on a stone wall: a white Angel holding a red heart beside public steps.',
    caption:
      'Angel with heart on a stone wall beside public steps. Public-space intervention, documentation.',
    width: 1280,
    height: 960,
    record: {
      kind: 'intervention',
      title: 'Angel with heart on a stone wall beside public steps',
      medium: 'Painted intervention, documentation photograph',
      context: 'Public space; location not documented',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  streetSticker: {
    src: gallery('IMG_1517.JPG'),
    alt: 'A Heart & Angel sticker placed on a grey column beside a city street.',
    caption: 'Heart & Angel sticker on a street column. Public-space intervention, documentation.',
    width: 960,
    height: 1280,
    record: {
      kind: 'intervention',
      title: 'Heart & Angel sticker on a street column',
      medium: 'Sticker, documentation photograph',
      context: 'Public space; location not documented',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  world: {
    src: `${STORAGE}/heartandangel/World.png`,
    alt: 'The Heart & Angel World: the Angel, a heart-shaped balloon, a tree and a small house in an open landscape.',
    caption: 'Heart & Angel — the World. Digital artwork.',
    width: 2136,
    height: 1383,
    record: {
      kind: 'digital',
      title: 'Heart & Angel — the World',
      medium: 'Digital artwork / interactive landscape',
      context: 'Heart & Angel digital environment',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  stickerSheet: {
    src: gallery('IMG_1524.JPG'),
    alt: 'A sheet of Heart & Angel sticker designs showing the Angel, Devil, hearts, house, sun and small everyday scenes.',
    caption: 'Heart & Angel sticker sheet. Digital graphics.',
    width: 1006,
    height: 1018,
    record: {
      kind: 'digital',
      title: 'Heart & Angel sticker sheet',
      medium: 'Digital graphics / printed sticker sheet',
      context: 'Heart & Angel visual vocabulary',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  candle: {
    src: gallery('IMG_1525.JPG'),
    alt: 'A Heart & Angel digital artwork of the Angel holding a lit candle in a dark blue field.',
    caption: 'Angel holding a candle. Digital artwork.',
    width: 960,
    height: 1280,
    record: {
      kind: 'digital',
      title: 'Angel holding a candle',
      medium: 'Digital artwork',
      context: 'Heart & Angel digital works',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  templeHeart: {
    src: temple('IMG_1775.png'),
    alt: 'Temple artwork: a heart set in a circular window.',
    caption: 'The Temple — central heart. Digital artwork.',
    width: 672,
    height: 672,
    record: {
      kind: 'digital',
      title: 'The Temple — central heart',
      medium: 'Digital artwork',
      context: 'The Temple, central interface',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  templeLeft: {
    src: temple('IMG_1776.jpeg'),
    alt: 'Temple artwork: the Angel beneath a sun, beside a tree and a small house.',
    caption: 'The Temple — Angel panel. Digital artwork.',
    width: 896,
    height: 1200,
    record: {
      kind: 'digital',
      title: 'The Temple — Angel panel',
      medium: 'Digital artwork',
      context: 'The Temple, stained-glass panel',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
  templeRight: {
    src: temple('IMG_1777.jpeg'),
    alt: 'Temple artwork: the Devil beneath a sun, beside a tree and a small house.',
    caption: 'The Temple — Devil panel. Digital artwork.',
    width: 896,
    height: 1200,
    record: {
      kind: 'digital',
      title: 'The Temple — Devil panel',
      medium: 'Digital artwork',
      context: 'The Temple, stained-glass panel',
      series: 'Heart & Angel',
      credit: ARTIST_ARCHIVE,
    },
  },
} as const satisfies Record<string, PortfolioImage>;

/** The 2021 digital restitution work documented in the Heritage Archive. */
export const AFTER_MONUMENT_IMAGE = {
  src: `${STORAGE}/media/1759415449881-IMG_0545.webp`,
  alt: "A 3D-printed replica of Lenin's death mask resting in a palm.",
  caption:
    'Documentation: 3D-printed Lenin death mask, 2021. Heritage Archive digital restitution project.',
  width: 910,
  height: 1149,
  record: {
    kind: 'documentation',
    title: '3D-printed Lenin death mask',
    date: '2021',
    medium: '3D print, documentation photograph',
    series: 'Heritage Archive',
    context: 'Digital restitution project',
    credit: 'Heritage Archive',
  },
} as const satisfies PortfolioImage;

export function describeWorkRecord(record: WorkRecord): string {
  return [record.series, record.date, record.medium, record.dimensions, record.context]
    .filter(Boolean)
    .join(' · ');
}

export const MEDIUM_SEQUENCE = [
  'IMAGE',
  'OBJECT',
  'PUBLIC SPACE',
  'DIGITAL ENVIRONMENT',
  'SACRED SPACE',
  'SHARED WORLD',
] as const;

export const STATEMENT = {
  lead: 'One artistic system, appearing in different forms.',
  question: 'How does a private image become a shared place?',
  paragraphs: [
    'Anton Merkurov works with a small set of images until they become a world. A heart, an angel, a devil, a tree, a house: repeated, redrawn, materialised and set in motion. The work is not a survey of media. It is one visual language testing how far a symbol can travel — from a sheet of paper to a wall, from a wall to a screen, from a screen to a place another person can enter.',
    'Heart & Angel is the centre of that practice. Begun in 2015 with simple drawn hearts, it has grown into an authored universe of characters, symbols and spaces. Painting and drawing remain the source. Objects, street interventions, digital works and the Temple are not separate projects; they are the same idea under different conditions of encounter.',
    'The work moves between private imagery and shared experience. A drawing made alone becomes a sticker on a column, a printed shirt, a landscape on a screen, a votive heart in the Temple. Each move changes what the image can do and who can hold it. The research question is not separate from the work: it is the test the work keeps setting for itself.',
  ],
};

export const HEART_AND_ANGEL = {
  title: 'Heart & Angel',
  subtitle: 'An evolving artistic universe',
  year: 'From 2015',
  motto: 'Love is necessary. Love is never enough.',
  lead: 'A personal mythology of the Angel, the Devil and the Heart — three figures inside the same inner landscape.',
  documentationNote:
    'The images below are records of different kinds of work: originals, produced objects, documentation of public interventions and digital works. Dates and dimensions are shown only where they are documented; absent information is left blank rather than estimated.',
  paragraphs: [
    'The Angel and the Devil are not moral opposites. They share the same qualities, the same abilities and the same right to exist. One may carry wings; the other may carry a tail. Neither is wholly good or wholly bad. At the centre is the heart: sometimes a balloon, sometimes a simple shape, always a relationship rather than a trophy.',
    'What began as a naive line has become a continuous visual language. The same figures appear in paintings and drawings, on shirts and domestic objects, on walls and columns, in digital landscapes, in small interactive rituals and in the Temple. The medium changes; the emotional grammar does not.',
    'The chapters that follow are not a chronology of styles. They are the conditions under which the same images have been asked to survive: the sheet, the object, the street, the screen and the sacred room.',
  ],
};

export const MOVEMENTS = [
  {
    id: 'image',
    index: 'I',
    medium: 'IMAGE',
    chapter: 'The source',
    title: 'Painting & Drawing',
    body: [
      'Painting and drawing are the source of the universe. The Angel and the Devil are drawn with the same line; the heart is the only object that changes scale, material and meaning. Works on paper and canvas keep the hand visible — the wobble of the contour, the fill that does not quite meet the edge, the mark that stays.',
      'The simplicity is deliberate. A symbol has to survive being repeated: on a page, a wall, a screen, a sticker, a shirt. The drawings test that survival before anything else does.',
    ],
    images: ['framedDrawing', 'studioDrawing'] as const,
    layout: 'image',
  },
  {
    id: 'object',
    index: 'II',
    medium: 'OBJECT',
    chapter: 'Objects and editions',
    title: 'Physical Objects',
    body: [
      'Physical objects are not merchandise appended to the work. They are another way for the images to exist in a room. Wearable pieces, mugs, postcards and stickers were produced and distributed as part of the project, carrying the same figures into daily life.',
      'The object is not a reproduction of the painting. It is a different scale of the same idea: something held, worn, sent or kept.',
    ],
    images: ['tshirts', 'mug', 'postcards'] as const,
    layout: 'objects',
  },
  {
    id: 'public-space',
    index: 'III',
    medium: 'PUBLIC SPACE',
    chapter: 'The street',
    title: 'Street Interventions',
    body: [
      'In public space the figures meet people who did not come to a gallery. A wall, a column, a pedestrian route: the work is placed into an existing composition and left to be encountered. Only documented interventions are shown here; the photograph is the record, not a substitute for the work.',
      'The street does not decorate the project. It tests whether the images can hold their meaning without a frame, a caption or a white wall. Locations are omitted where they are not documented.',
    ],
    images: ['graffiti', 'streetSticker'] as const,
    layout: 'public',
  },
  {
    id: 'digital-environment',
    index: 'IV',
    medium: 'DIGITAL ENVIRONMENT',
    chapter: 'The screen',
    title: 'Digital Artifacts',
    body: [
      'Digital works extend the same vocabulary into motion, weather and interaction. The World is a living landscape; Calm and Let It Go are small interactive rituals. Digital graphics and sticker designs let the figures circulate as everyday signals rather than fixed artworks.',
      'The screen is treated as a place with its own light, tempo and weather — not as a container for documentation.',
    ],
    images: ['world', 'stickerSheet', 'candle'] as const,
    layout: 'digital',
  },
] as const;

export const TEMPLE = {
  title: 'The Temple',
  subtitle: 'A Sacred Digital Space',
  relation:
    'The Temple began inside the Heart & Angel world and now stands as its own digital artwork: the contemplative room of the same universe, with its own address, rituals and public record.',
  paragraphs: [
    'The Temple is not a website about a sacred place. It is the place itself: a quiet digital sanctuary built around presence, attention, repetition and collective memory. At its centre is a shared heart. Visitors can light the Vigil, leave a whisper or another trace, move through small rituals and read the Chronicles — a public record of what others have kept.',
    'The project asks whether a digital place can hold meaning through use rather than spectacle: light that changes with participation, a daily return, a trace that remains. Its scale is deliberately human. It does not claim an audience; it makes room for one.',
  ],
  liveNote:
    'The features listed below are implemented on /temple. A Shared World, described in the next section, is a separate work in development and is not presented as a live Temple feature.',
  elements: [
    {
      title: 'The central heart',
      body: 'A shared votive heart at the centre of the Temple. It can be lit by a visitor and responds to the state of the Vigil.',
    },
    {
      title: 'The Vigil',
      body: 'A daily act of lighting and returning; one flame shared across visitors, with a server-side cooldown.',
    },
    {
      title: 'Light',
      body: 'The heart responds to the life of the Vigil — glow, colour and intensity.',
    },
    {
      title: 'Whisper and traces',
      body: 'Visitors can leave a whisper or another allowlisted ritual trace in the public record.',
    },
    {
      title: 'Chronicles',
      body: 'A rolling public record of recent traces, kept in UTC.',
    },
    {
      title: 'Chambers',
      body: 'A small library of ritual rooms and related destinations inside the Temple.',
    },
  ],
  rituals: [
    { title: 'Calm', href: '/heartandangel/calm' },
    { title: 'Let It Go', href: '/heartandangel/letitgo' },
    { title: 'Absolution', href: '/absolution' },
    { title: 'Cast', href: '/cast' },
  ],
  images: ['templeLeft', 'templeHeart', 'templeRight'] as const,
};

export const SHARED_WORLD = {
  title: 'A Shared World',
  status: 'In development',
  paragraphs: [
    'The next chapter is a shared multiplayer world: a place where more than one presence can inhabit the landscape at the same time. It is in development and is not presented here as a finished product.',
    'The intention is continuous with the Temple — not a game to win, but a world to keep company in. One landscape, many presences, and the same question: what does it mean to be somewhere together?',
  ],
  words: ['ONE LANDSCAPE', 'MANY PRESENCES', 'A WORLD STILL BEING BUILT'],
};

export const AFTER_THE_MONUMENT = {
  title: 'After the Monument',
  status: 'Research direction',
  subtitle: 'Monumental sculpture, cultural memory and digital restitution',
  lede: 'A research direction developed from the Heritage Archive. It is not a completed project and it is not an exhibition history.',
  paragraphs: [
    'The starting point is the archive of sculptor Sergey Dmitrievich Merkurov (1881–1952), whose public monuments and death masks moved between state ceremony, civic memory and private collection. The archive contains documented cases: the removal and later conservation of the Dynamo Stadium reliefs (2012–2023), the toppling of the Kyiv Lenin monument in 2013, and the 2021 3D digitisation of Lenin’s death mask, which produced a printed object and a digital animation.',
    'The direction asks how monumental form is re-authored when it is scanned, printed, animated or exhibited as a fragment. It is separate from Heart & Angel, although both practices share an interest in how an image survives a change of condition.',
  ],
  question:
    'What survives a monument after the political order that commissioned it has gone — and how can its fragments, scans and documents be read as contemporary images rather than neutral records?',
  methods: [
    'Archival research across family papers, press records, museum and restoration documents.',
    'Case studies of documented monument removals, conservation and reinstatement.',
    '3D scanning, printing and moving-image tests using archive material, with clear provenance.',
    'Writing and publication that separates evidence from speculation.',
  ],
  outcomes: [
    'A research essay or small publication.',
    'A moving-image or 3D-printed work with a documented source object.',
    'A compact exhibition or screening with archival annotation.',
  ],
  sources: [
    { label: 'Heritage Archive', href: '/heritage' },
    { label: 'Dynamo reliefs, 2012–2023', href: '/heritage#dynamo' },
    { label: 'Death masks and 2021 digital restitution', href: '/heritage#digital' },
    { label: 'Kyiv monument, 2013', href: '/heritage#masks' },
  ],
  image: AFTER_MONUMENT_IMAGE,
};

export const OTHER_PROJECTS = [
  {
    title: 'UNFRAMED',
    href: '/unframed',
    kind: 'Memoir and editorial project',
    body: 'An ongoing artistic and editorial project about memory, images, archives and digital transformation. It moves between memoir, essay, image and research, asking how a life is edited when everything can be copied.',
  },
  {
    title: 'Heritage Archive',
    href: '/heritage',
    kind: 'Archive and public-history work',
    body: 'Work with cultural memory and historical materials: the archive of sculptor Sergey Dmitrievich Merkurov, museum and restoration records, family papers, public-monument advocacy and digital restitution.',
  },
  {
    title: 'Media Archive',
    href: '/media',
    kind: 'Professional media record',
    body: 'A long-term archive of publications, mentions and media work, with source links and a chronological record. It documents professional activity; it is not presented as an artwork.',
  },
] as const;

export const BIOGRAPHY = {
  short:
    'Anton Merkurov is an artist and writer. His practice centres on Heart & Angel, a visual language begun in 2015 that moves from drawing and painting into objects, public space, digital environments and the Temple. He is the great-grandson of sculptor Sergey Dmitrievich Merkurov (1881–1952) and works with the family archive.',
  extended: [
    'Born in Moscow, Merkurov initially chose a path in technology and new media. Over more than two decades he worked across media, communications, photography and digital strategy, as an adviser, analyst and writer. That professional background is secondary to the artistic practice; it informs the way the work is produced, published and distributed rather than standing in for it.',
    'Heart & Angel began in 2015 with simple hearts drawn in a naive hand. It has since become a sustained artistic system: paintings and drawings, wearable and domestic objects, street interventions, digital artifacts, interactive rituals and the Temple. The work is independent, cumulative and deliberately unfixed in medium. Its centre is not a style but a set of relationships — between love and attention, image and object, private feeling and shared space.',
  ],
  facts: [
    {
      label: 'Practice',
      value:
        'Drawing, painting, objects and editions, public-space interventions, digital environments and participatory ritual.',
    },
    {
      label: 'Central work',
      value: 'Heart & Angel, begun in 2015; the Temple is its sacred digital chamber.',
    },
    {
      label: 'Family context',
      value:
        'Great-grandson of sculptor Sergey Dmitrievich Merkurov (1881–1952); works with the family archive and the Sergey Merkurov Museum in Gyumri.',
    },
    {
      label: 'Selected roles',
      value:
        'Artist and writer; earlier professional work in media, photography, communications and digital strategy.',
    },
    {
      label: 'Archive work',
      value:
        'Heritage Archive: family papers, museum records, public-monument advocacy and digital restitution.',
    },
  ],
};

export const PRACTICE_CHRONOLOGY = {
  note: 'A selected record of documented projects and practice. It is not a conventional exhibition history, and no conventional solo or group exhibition record is asserted here. Dates follow the first-party archive; where a date is not documented, the entry is marked ongoing or in development.',
  entries: [
    {
      year: '2012',
      title: 'Dynamo Stadium reliefs — public advocacy begins',
      body: 'Six monumental reliefs by Sergey Merkurov are removed during the redevelopment of Moscow’s Dynamo Stadium. Anton Merkurov becomes an independent voice for their preservation and public access.',
      kind: 'Public work',
      source: '/heritage#dynamo',
    },
    {
      year: '2013',
      title: 'Kyiv Lenin monument — public commentary',
      body: 'After the toppling of the monument in Kyiv, Moskovsky Komsomolets publishes an interview with Anton Merkurov on public monuments and historical memory.',
      kind: 'Public commentary',
      source: '/heritage#masks',
    },
    {
      year: '2014',
      title: 'Sergey Merkurov Archive — Muzeon Park of Arts, Moscow',
      body: 'An archive exhibition of monumental portraits, lesser-known sculpture and death masks, presented in the park’s outdoor photographic stands.',
      kind: 'Archive exhibition',
      source: '/heritage',
    },
    {
      year: '2015',
      title: 'Heart & Angel begins',
      body: 'The practice starts with simple hearts drawn in a naive hand and becomes a sustained visual language across drawing, objects, public space and digital environments.',
      kind: 'Artistic practice',
      source: '/portfolio#heart-and-angel',
    },
    {
      year: '2016–2023',
      title: 'Dynamo reliefs — conservation and reinstatement',
      body: 'The original reliefs are conserved by the Nasledie workshop and permanently installed in the renewed Dynamo complex (Arena Plaza).',
      kind: 'Public work',
      source: '/heritage#dynamo',
    },
    {
      year: '2021',
      title: 'Lenin death mask — 3D digitisation and digital edition',
      body: 'The death mask is laser-scanned, produced as a 3D-printed object and released as a digital animation on Rarible.',
      kind: 'Digital restitution',
      source: '/heritage#digital',
    },
    {
      year: 'Ongoing',
      title: 'Sergey Merkurov Museum, Gyumri',
      body: 'Development of the house-museum, family papers and archival publishing.',
      kind: 'Archive work',
      source: '/heritage',
    },
    {
      year: 'Ongoing',
      title: 'Heart & Angel — digital works',
      body: 'World, Keep Calm, Let It Go, the Temple, Vigil, Whisper, Traces and Chronicles.',
      kind: 'Artistic practice',
      source: '/heartandangel',
    },
    {
      year: 'In development',
      title: 'A Shared World — multiplayer extension',
      body: 'A multiplayer extension of the Heart & Angel landscape, not presented as a completed work.',
      kind: 'Work in development',
      source: '/portfolio#shared-world',
    },
  ],
} as const;

export const RESIDENCY_PROPOSITIONS = {
  intro:
    'Three proposals for a residency or institutional context. They are proposals, not past achievements, and can be adapted to a studio, a public site, an archive or an online programme.',
  items: [
    {
      number: '01',
      title: 'After the Monument — archive and restitution',
      status: 'Proposal',
      question:
        'What survives a monument after the political order that commissioned it has gone, and how can its fragments and scans become contemporary images?',
      method:
        'Work with the Heritage Archive’s documented monument cases and 2021 digital restitution: archival research, provenance checks, 3D scanning or printing tests, and a moving-image study.',
      outcome:
        'A research essay, a small publication, a moving-image or 3D-printed work, and an annotated screening or compact exhibition.',
    },
    {
      number: '02',
      title: 'The Temple as a shared room',
      status: 'Proposal',
      question:
        'How can a digital sanctuary hold collective presence without turning attention into a metric?',
      method:
        'Convene small groups for drawing, writing and ritual workshops; design one new Temple chamber or ritual with participants; document use through the existing trace and Chronicle system without collecting audience statistics.',
      outcome:
        'A new participatory ritual or chamber, a public record of traces, and a reading or installation that explains how the room works.',
    },
    {
      number: '03',
      title: 'A travelling visual language',
      status: 'Proposal',
      question: 'How does a private drawing become public signage without losing its intimacy?',
      method:
        'Drawing workshops, print and poster tests, and site-specific placement of the Angel, Devil and Heart at wall, page and screen scale; compare what each condition does to the image.',
      outcome:
        'A new body of drawings, a temporary public intervention and a small printed edition that records the tests.',
    },
  ],
} as const;

export const CONTACT = {
  email: 'merkurov@gmail.com',
  emailHref: 'mailto:merkurov@gmail.com?subject=Portfolio%20enquiry',
  links: [
    { label: 'Private office', href: '/lobby' },
    { label: 'Heart & Angel', href: '/heartandangel' },
    { label: 'The Temple', href: '/temple' },
    { label: 'UNFRAMED', href: '/unframed' },
    { label: 'Heritage Archive', href: '/heritage' },
    { label: 'Media Archive', href: '/media' },
    { label: 'Instagram', href: 'https://www.instagram.com/heart_and_angel', external: true },
    { label: 'Telegram', href: 'https://t.me/heartandangel', external: true },
  ],
} as const;
