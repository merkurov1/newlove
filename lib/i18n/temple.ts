import type { Language, TempleRouteKey } from './config';

export type TempleLanguage = Extract<Language, 'en' | 'ru' | 'de'>;

type MetaCopy = {
  title: string;
  description: string;
  image: string;
  imageAlt: string;
};

type CastCopy = {
  pageTitle: string;
  sanctuaryLabel: string;
  pageLede: string;
  languageTitle: string;
  languageGroup: string;
  disclosureTitle: string;
  disclosure: string;
  disclosureSecondary: string;
  questionCounter: (step: number) => string;
  stageLabel: string;
  shortDisclosure: string;
  placeholder: string;
  enterHint: string;
  next: string;
  analyze: string;
  processing: string[];
  initiating: string;
  errorTitle: string;
  retry: string;
  subject: string;
  readingNumber: string;
  interpretation: string;
  archiveTitle: string;
  archiveBody: string;
  saved: string;
  secure: string;
  returnToTemple: string;
  genericError: string;
  emailError: string;
  continueIn: (label: string) => string;
  archetypeLabel: string;
  anonymity: string;
  labels: {
    agency: string;
    scores: string;
    summary: string;
    weaknesses: string;
    assets: string;
    directive: string;
  };
  questions: string[];
};

export type TempleCopy = {
  meta: Record<TempleRouteKey, MetaCopy>;
  common: {
    languageSelection: string;
    languageHint: (nativeName: string) => string;
    backToWorld: string;
    backToTemple: string;
    temple: string;
    world: string;
    heartAndAngel: string;
    fullPage: string;
    close: string;
    switchRitual: string;
    opening: string;
    refresh: string;
    retry: string;
    signIn: string;
    notNow: string;
  };
  topbar: {
    angelAlt: string;
    demonAlt: string;
    angelCaption: string;
    demonCaption: string;
  };
  telegramNav: {
    open: string;
    title: string;
    note: string;
    place: string;
    rituals: string;
    sanctuary: string;
    worldDescription: string;
    templeDescription: string;
  };
  rituals: Record<
    '/heartandangel/calm' | '/heartandangel/letitgo' | '/absolution' | '/cast',
    { label: string; descriptor: string; ritualTitle: string }
  >;
  traceActions: Record<string, string>;
  templeHome: {
    backToWorld: string;
    heartAria: (details: string) => string;
    heartAlt: string;
    livingHeart: string;
    vigilCaption: string;
    vigilResting: string;
    vigilWaking: string;
    flameExtinguished: string;
    supporterOne: string;
    supporterMany: (count: number) => string;
    lifetimeSparks: (count: number) => string;
    vigilSupporters: string;
    countCatchingUp: string;
    sparkReturnsIn: (label: string) => string;
    tapToSpark: string;
    tapOrHold: string;
    keepHolding: string;
    nextSparkReturns: (label: string) => string;
    nextSparkResting: string;
    sendingSpark: string;
    sparkReceived: string;
    sparkFailed: string;
    sparkTimeout: string;
    sanctuaryEyebrow: string;
    title: string;
    lede: string;
    ritualsTitle: string;
    ritualsNote: string;
    tributeTitle: string;
    tributeNote: string;
    tributeCopy: string;
    supportTemple: string;
    supportAmountLabel: string;
    supportAmountAria: (amount: number) => string;
    supportAmountTitle: (amount: number) => string;
    supportCheckoutOpening: string;
    supportCheckoutNote: string;
    checkoutError: string;
    visitStays: string;
    tracesTitle: string;
    tracesNote: (limit: number) => string;
    refreshTracesAria: string;
    openChronicles: string;
    chronicles: string;
    showingReceived: string;
    chronicleCatchUp: string;
    chronicleOpening: string;
    chronicleResting: string;
    chronicleEmpty: string;
    latestTracesAria: string;
    chambersTitle: string;
    chambersNote: string;
    chamberLinks: Record<string, string>;
    footer: string;
    chroniclesTitle: string;
    chroniclesSubtitle: string;
    closeChronicles: string;
    addToHomeTitle: string;
    addToHomeBody: string;
    addToHomeAdd: string;
    addToHomeDismiss: string;
  };
  vigil: {
    eyebrow: string;
    title: string;
    subtitle: string;
    altarAria: string;
    angelAlt: string;
    statusAria: string;
    candleKeeperOne: string;
    candleKeeperMany: string;
    keepersSuffix: string;
    readingFlame: string;
    flameReady: string;
    flameWaiting: string;
    lit: string;
    waiting: string;
    breathInhale: string;
    breathExhale: string;
    sparksAllTime: string;
    sharedFlame: string;
    candleKept: string;
    identityWaiting: string;
    identityPreparing: string;
    keepingWatchAs: string;
    telegramNameError: string;
    retry: string;
    signInOffer: string;
    litBy: string;
    lastSparkFrom: string;
    flameCatchingUp: string;
    cooldown: (label: string) => string;
    authTelegramExpired: string;
    authSessionExpired: string;
    signInAgain: string;
    authToSpark: string;
    footnote: string;
    actionSending: string;
    actionConnectingTelegram: string;
    actionOpeningSignIn: string;
    actionReopenTelegram: string;
    actionSignInAgain: string;
    actionCooldown: (label: string) => string;
    actionSend: string;
    nativeConnecting: string;
    nativeCooldown: (label: string) => string;
    nativeSend: string;
    errors: {
      telegramIdentity: string;
      telegramSignIn: string;
      sessionExpiredTelegram: string;
      sessionExpired: string;
      tooMany: string;
      sparkFailed: string;
      sparkTimeout: string;
      success: string;
    };
  };
  absolution: {
    meta: MetaCopy;
    title: string;
    subtitle: string;
    ritualEyebrow: string;
    burdenLabel: string;
    pilgrimLabel: string;
    placeholder: string;
    privacy: string;
    button: string;
    processing: string;
    completeSaved: string;
    completeHeld: string;
    complete: string;
    certificateLabel: string;
    receiptHeader: string;
    receiptFooter: string;
    signature: string;
    dateUnknown: string;
    idLabel: string;
    pilgrim: string;
    releasedBurden: string;
    karmaBalance: string;
    pure: string;
    absolved: string;
    save: string;
    saving: string;
    newAbsolution: string;
    saveErrorTitle: string;
    saveErrorBody: string;
    heartAlt: string;
    sins: Record<string, string>;
    modalEyebrow: string;
    modalFullPage: string;
    modalClose: string;
    modalTitle: string;
  };
  cast: CastCopy;
  tribute: {
    meta: MetaCopy;
    title: string;
    radiantEnergy: (amount: string) => string;
    verifyingTitle: string;
    verifyingDetail: string;
    confirmedTitle: string;
    confirmedDetail: (amount: string) => string;
    yourTribute: string;
    cancelledTitle: string;
    cancelledDetail: string;
    failedTitle: string;
    failedDetail: string;
    processingTitle: string;
    processingDetail: string;
    checkPaymentStatus: string;
    offerLight: string;
    radiantHeart: string;
    offeredLight: (name: string) => string;
    customAmountAria: string;
    customAmountTitle: string;
    enterAmount: string;
    errorRange: (min: number, max: string) => string;
    invalidServer: string;
    gatewayBusy: (status: number) => string;
    paymentLinkFailed: string;
    connectionFailed: string;
    telegramFallback: string;
    openInBrowser: string;
    verifyingButton: string;
    radiating: string;
    offerAmount: (amount: string) => string;
    footerLine1: string;
    footerLine2: string;
  };
  support: {
    meta: MetaCopy;
    back: string;
    eyebrow: string;
    heading: string;
    lead: string;
    amountTitle: string;
    opening: string;
    customAmount: string;
    customAria: string;
    continue: string;
    presetNote: string;
    checkoutError: string;
    secureNote: string;
    tributeNote: string;
  };
  chronicles: {
    memoryAria: string;
    ritualsKept: string;
    last30Days: string;
    vigilSparks: string;
    sharedHeart30: string;
    namedPilgrims: string;
    onlyNamed: string;
    live: string;
    refreshing: string;
    identityToggle: string;
    stale: string;
    resting: string;
    opening: string;
    empty: string;
    readingOlder: string;
    readOlder: string;
    newestOnWay: string;
    ritualLabels: Record<string, string>;
    dayNames: {
      header: string;
      empty: string;
    };
  };
};

const HEART =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

const TEMPLE_LABELS: Record<TempleLanguage, Record<string, string>> = {
  en: {
    '/heartandangel/calm': 'Calm',
    '/heartandangel/letitgo': 'Let It Go',
    '/absolution': 'Absolution',
    '/cast': 'Cast',
  },
  ru: {
    '/heartandangel/calm': 'Покой',
    '/heartandangel/letitgo': 'Отпустить',
    '/absolution': 'Отпущение',
    '/cast': 'Каст',
  },
  de: {
    '/heartandangel/calm': 'Ruhe',
    '/heartandangel/letitgo': 'Loslassen',
    '/absolution': 'Absolution',
    '/cast': 'Wurf',
  },
};

const DESCRIPTORS: Record<TempleLanguage, Record<string, string>> = {
  en: {
    '/heartandangel/calm': 'Stillness · Breathe',
    '/heartandangel/letitgo': 'Release · Ash',
    '/absolution': 'Confession · Mercy',
    '/cast': 'The question · Fate',
  },
  ru: {
    '/heartandangel/calm': 'Тишина · Дыхание',
    '/heartandangel/letitgo': 'Освобождение · Пепел',
    '/absolution': 'Исповедь · Милость',
    '/cast': 'Вопрос · Судьба',
  },
  de: {
    '/heartandangel/calm': 'Stille · Atem',
    '/heartandangel/letitgo': 'Loslassen · Asche',
    '/absolution': 'Beichte · Gnade',
    '/cast': 'Die Frage · Schicksal',
  },
};

const QUESTIONS: Record<TempleLanguage, string[]> = {
  en: [
    'Which object in your home do you keep because it reminds you of **failed ambition** or a **bad compromise**?',
    'At what age or event did you first realize the **person closest to you** could not protect you?',
    'Which public virtue of yours (competence, calmness) is actually your **biggest defensive mechanism**?',
    'If I deleted your digital presence right now, what % of your personality would remain?',
    'Open your last 5 photos. Do they show a life you enjoy or a life you perform?',
    'What is the **most shameful** digital behavior you continue to engage in (scrolling, voyeurism, seeking validation)?',
    'What is the **largest material asset** you acquired purely for **status confirmation**, not happiness?',
    'In complete silence: do you attempt to **structure** future steps or **deconstruct** past mistakes?',
    "Finish the sentence: 'I am a person who...'",
    'Are you ready to see your archetype?',
  ],
  ru: [
    'Какой один предмет в вашем доме вы храните, потому что он напоминает о **нереализованном потенциале** или **неудачном компромиссе**?',
    'В каком возрасте или событии вы впервые поняли, что **самый близкий вам человек** не может вас защитить?',
    'Какое ваше публичное достоинство (компетентность, спокойствие) на самом деле **ваш самый большой защитный механизм**?',
    'Если удалить все ваши соцсети прямо сейчас, какой процент личности останется?',
    'Ваши последние 5 фото в телефоне: это жизнь, которой вы наслаждаетесь, или спектакль для других?',
    'Что в вашем цифровом поведении — **самое стыдное**, но вы продолжаете это делать (скроллинг, подглядывание, поиск валидации)?',
    'Какой **самый крупный материальный актив** вы приобрели исключительно для **утверждения своего статуса**, а не для счастья?',
    'В полной тишине: вы пытаетесь **структурировать** будущие шаги или **деконструировать** прошлые ошибки?',
    'Закончите фразу: «Я человек, который...»',
    'Вы готовы увидеть свой архетип?',
  ],
  de: [
    'Welchen Gegenstand in deinem Zuhause bewahrst du auf, weil er dich an einen **gescheiterten Ehrgeiz** oder einen **faulen Kompromiss** erinnert?',
    'In welchem Alter oder bei welchem Ereignis hast du zuerst erkannt, dass **der Mensch, der dir am nächsten steht**, dich nicht schützen kann?',
    'Welche deiner öffentlichen Tugenden (Kompetenz, Ruhe) ist in Wahrheit **dein größter Schutzmechanismus**?',
    'Wenn ich deine digitale Präsenz jetzt löschen würde – wie viel Prozent deiner Persönlichkeit bliebe?',
    'Öffne deine letzten fünf Fotos. Zeigen sie ein Leben, das du genießt, oder ein Leben, das du aufführst?',
    'Welches **beschämendste** digitale Verhalten setzt du weiterhin fort (Scrollen, Voyeurismus, Suche nach Bestätigung)?',
    'Welchen **größten materiellen Wert** hast du allein zur **Statusbestätigung** erworben, nicht zum Glücklichsein?',
    'In völliger Stille: versuchst du, künftige Schritte zu **strukturieren**, oder vergangene Fehler zu **dekonstruieren**?',
    'Beende den Satz: „Ich bin ein Mensch, der …“',
    'Bist du bereit, deinen Archetyp zu sehen?',
  ],
};

export const TEMPLE_COPY: Record<TempleLanguage, TempleCopy> = {
  en: {
    meta: {
      sanctuary: {
        title: 'The Sanctuary — Digital Temple | Merkurov Love',
        description:
          'A living digital sanctuary of presence, ritual and traces. Enter the Digital Temple by Merkurov Love and leave a mark in the chronicle.',
        image: HEART,
        imageAlt: 'The shared heart medallion at the centre of the Digital Temple',
      },
      vigil: {
        title: 'Vigil — Digital Temple | Merkurov Love',
        description:
          'An angel keeps a candle. Offer a spark, light the shared heart and keep watch in the Digital Temple by Merkurov Love.',
        image: HEART,
        imageAlt: 'Vigil — the shared heart and the guardian angel',
      },
      absolution: {
        title: 'Absolution — Digital Temple | Merkurov Love',
        description:
          'Release a digital burden and receive absolution in the Digital Temple: a ritual of letting go, lightness and freedom in the Heart & Angel world.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png',
        imageAlt: 'Absolution — Digital Temple',
      },
      cast: {
        title: 'Cast — A Reading of the Self | Digital Temple',
        description:
          'A reading of the Digital Temple: ten questions, an Agency Index and a perceptual archetype, built to question how you make choices.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/heartandangel/Angel1.png',
        imageAlt: 'Cast — Digital Temple',
      },
      tribute: {
        title: 'Tribute — Support the Digital Temple | Merkurov Love',
        description:
          'Offer a tribute to the Digital Temple. Choose an amount, continue to secure checkout and help keep the Sanctuary alive.',
        image: HEART,
        imageAlt: 'Tribute — the radiant heart of the Digital Temple',
      },
      calm: {
        title: 'Keep Calm — Digital Temple | Merkurov Love',
        description:
          'Keep Calm is an interactive digital ritual for slowing down, finding balance and holding a fragile heart in motion inside the Heart & Angel world.',
        image: HEART,
        imageAlt: 'Keep Calm — Heart & Angel',
      },
      letitgo: {
        title: 'Let It Go — Digital Temple | Merkurov Love',
        description:
          'Let It Go is an interactive ritual for releasing digital burdens into the sky within the Heart & Angel digital world by Anton Merkurov.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0919.png',
        imageAlt: 'Let It Go Angel',
      },
    },
    common: {
      languageSelection: 'Language selection',
      languageHint: (nativeName) => `This page is also available in ${nativeName}.`,
      backToWorld: 'Back to World',
      backToTemple: 'Back to Temple',
      temple: 'Temple',
      world: 'World',
      heartAndAngel: 'Heart & Angel',
      fullPage: 'Full page ↗',
      close: 'Close',
      switchRitual: 'Switch ritual',
      opening: 'Opening…',
      refresh: 'Refresh',
      retry: 'Retry',
      signIn: 'Sign in',
      notNow: 'Not now',
    },
    topbar: {
      angelAlt: 'Stained-glass Angel',
      demonAlt: 'Stained-glass Demon',
      angelCaption: 'Angel',
      demonCaption: 'Demon',
    },
    telegramNav: {
      open: 'Open Temple navigation',
      title: 'Temple',
      note: 'The sanctuary, its rituals, and the World.',
      place: 'Place',
      rituals: 'Rituals',
      sanctuary: 'The sanctuary',
      worldDescription: 'The living landscape',
      templeDescription: 'The sanctuary',
    },
    rituals: {
      '/heartandangel/calm': {
        label: TEMPLE_LABELS.en['/heartandangel/calm'],
        descriptor: DESCRIPTORS.en['/heartandangel/calm'],
        ritualTitle: 'Keep Calm',
      },
      '/heartandangel/letitgo': {
        label: TEMPLE_LABELS.en['/heartandangel/letitgo'],
        descriptor: DESCRIPTORS.en['/heartandangel/letitgo'],
        ritualTitle: 'Let It Go',
      },
      '/absolution': {
        label: TEMPLE_LABELS.en['/absolution'],
        descriptor: DESCRIPTORS.en['/absolution'],
        ritualTitle: 'Absolution',
      },
      '/cast': {
        label: TEMPLE_LABELS.en['/cast'],
        descriptor: DESCRIPTORS.en['/cast'],
        ritualTitle: 'Cast',
      },
    },
    traceActions: {
      VIGIL: 'Lit the Vigil heart',
      VIGIL_SPARK: 'Sent a Vigil spark',
      ASH: 'Released a burden',
      CAST: 'Cast an archetype',
      ABSOLUTION: 'Completed the Absolution ritual.',
      TRIBUTE: 'Offered a Tribute',
      MEDITATION: 'Found calm',
      SILENCE: 'Kept silence',
      HEARTANDANGEL: 'Held the heart',
      WHISPER: 'Left a whisper',
      DEFAULT: 'Kept a ritual',
      VIGIL_LABEL: 'Vigil',
      ASH_LABEL: 'Let It Go',
      CAST_LABEL: 'Cast',
      ABSOLUTION_LABEL: 'Absolution',
      TRIBUTE_LABEL: 'Tribute',
      CALM_LABEL: 'Calm',
      WHISPER_LABEL: 'Whisper',
      LOG_LABEL: 'Log',
    },
    templeHome: {
      backToWorld: 'Back to World',
      heartAria: (details) => `Light the Vigil heart. ${details}`,
      heartAlt: 'Shared Temple heart',
      livingHeart: 'The living heart',
      vigilCaption: 'VIGIL · TAP THE HEART TO KEEP WATCH',
      vigilResting: 'The Vigil is resting',
      vigilWaking: 'The Vigil is waking…',
      flameExtinguished: 'Flame extinguished',
      supporterOne: '1 supporter',
      supporterMany: (count) => `${count} supporters`,
      lifetimeSparks: (count) =>
        `${count} ${count === 1 ? 'spark' : 'sparks'} offered`,
      vigilSupporters: 'Vigil supporters',
      countCatchingUp: 'The count is catching up',
      sparkReturnsIn: (label) => `Spark returns in ${label}`,
      tapToSpark: 'Tap to send a spark',
      tapOrHold: 'Tap or hold the heart · Enter the Vigil',
      keepHolding: 'Keep holding to send your spark…',
      nextSparkReturns: (label) => `Your next spark returns in ${label}.`,
      nextSparkResting: 'Your next spark is still resting.',
      sendingSpark: 'Sending your spark…',
      sparkReceived: 'Spark received · added to the shared heart',
      sparkFailed: 'The spark could not be sent. Please try again.',
      sparkTimeout: 'The spark took too long to reach the heart. Please try again.',
      sanctuaryEyebrow: 'THE SANCTUARY',
      title: 'Digital Temple',
      lede: 'A place to be present, to do something small, and to leave a mark.',
      ritualsTitle: 'Rituals',
      ritualsNote: 'Four gestures for what words cannot hold',
      tributeTitle: 'Tribute',
      tributeNote: 'Direct support · secure checkout',
      tributeCopy: 'Vigil contributes a spark. Tribute materially sustains the Temple.',
      supportTemple: 'Support the Temple →',
      supportAmountLabel: 'Support the Temple with a specific amount',
      supportAmountAria: (amount) => `Support the Temple with $${amount}`,
      supportAmountTitle: (amount) =>
        `Continue to secure checkout for $${amount}`,
      supportCheckoutOpening: 'Opening secure checkout…',
      supportCheckoutNote:
        'Amounts open secure checkout. You confirm the payment there.',
      checkoutError: 'The secure checkout could not be opened. Please try again.',
      visitStays: 'Your visit stays with the Temple',
      tracesTitle: 'Traces',
      tracesNote: (limit) => `The last ${limit} traces · newest first`,
      refreshTracesAria: 'Refresh the latest Temple traces',
      openChronicles: 'Open full Chronicles',
      chronicles: 'Chronicles',
      showingReceived: 'Showing the traces already received. ',
      chronicleCatchUp: 'The chronicle will catch up shortly.',
      chronicleOpening: 'The chronicle is opening…',
      chronicleResting: 'The chronicle is resting for a moment.',
      chronicleEmpty: 'No traces yet. The first ritual will leave a mark.',
      latestTracesAria: 'Latest ritual traces',
      chambersTitle: 'Chambers',
      chambersNote: 'A small library of rooms to wander',
      chamberLinks: {
        Heritage: 'Heritage',
        'Media Archive': 'Media Archive',
        Unframed: 'Unframed',
        Flow: 'Flow',
        'Flow Issues': 'Flow Issues',
        Selection: 'Selection',
        Journal: 'Journal',
      },
      footer: 'The Sanctuary · Digital Temple',
      chroniclesTitle: 'Chronicles',
      chroniclesSubtitle: 'A living memory of public rituals',
      closeChronicles: 'Close Chronicles',
      addToHomeTitle: 'Add to Home',
      addToHomeBody: 'Keep the Temple one tap away.',
      addToHomeAdd: 'Add',
      addToHomeDismiss: 'Not now',
    },
    vigil: {
      eyebrow: 'Heart & Angel · Digital Temple',
      title: 'Vigil',
      subtitle: 'An angel keeps a candle. Your spark becomes the light.',
      altarAria: 'The angel, the candle and the shared heart',
      angelAlt: 'Guardian angel keeping the candle',
      statusAria: 'Vigil status',
      candleKeeperOne: 'keeper',
      candleKeeperMany: 'keepers',
      keepersSuffix: ' · 24h',
      readingFlame: 'Reading the flame…',
      flameReady: 'Reading the shared flame',
      flameWaiting: 'The heart is waiting',
      lit: 'The heart is lit',
      waiting: 'WAITING',
      breathInhale: 'Inhale',
      breathExhale: 'Exhale',
      sparksAllTime: 'sparks · all time',
      sharedFlame: 'Shared flame',
      candleKept: 'Candle kept',
      identityWaiting: 'Waiting for Telegram to confirm your name…',
      identityPreparing: 'Preparing your identity…',
      keepingWatchAs: 'Keeping watch as',
      telegramNameError:
        'We could not confirm your Telegram name. You can still keep watch.',
      retry: 'Retry',
      signInOffer: 'to offer a spark of your own.',
      litBy: 'Heart lit by',
      lastSparkFrom: 'Last spark from',
      flameCatchingUp: 'The shared flame is catching up',
      cooldown: (label) => `Your next spark returns in ${label}.`,
      authTelegramExpired: 'Your Telegram session needs a refresh.',
      authSessionExpired: 'Your session expired.',
      signInAgain: 'Sign in again',
      authToSpark: 'to send a spark.',
      footnote: 'One candle. One heart. Keep the light alive for another day.',
      actionSending: 'Sending your spark…',
      actionConnectingTelegram: 'Connecting Telegram…',
      actionOpeningSignIn: 'Opening sign in…',
      actionReopenTelegram: 'Reopen the Mini App to send a spark',
      actionSignInAgain: 'Sign in again to send a spark',
      actionCooldown: (label) => `Spark returns in ${label}`,
      actionSend: 'Send Spark',
      nativeConnecting: 'CONNECTING TELEGRAM…',
      nativeCooldown: (label) => `SPARK RETURNS IN ${label}`,
      nativeSend: 'SEND SPARK',
      errors: {
        telegramIdentity:
          'Telegram could not confirm your identity. Reopen this page from the Telegram bot, then tap Send Spark again.',
        telegramSignIn: 'Telegram sign-in could not be completed. Please try again.',
        sessionExpiredTelegram:
          'Your Telegram session expired. Reopen the Mini App to send a spark.',
        sessionExpired: 'Your session expired. Sign in again to send a spark.',
        tooMany: 'Too many sparks right now. Please try again in a moment.',
        sparkFailed: 'The spark did not reach the heart. Please try again.',
        sparkTimeout:
          'The spark took too long to reach the heart. Please try again.',
        success: 'Spark received · added to the shared heart',
      },
    },
    absolution: {
      meta: {
        title: 'Absolution — Digital Temple | Merkurov Love',
        description:
          'Release a digital burden and receive absolution in the Digital Temple: a ritual of letting go, lightness and freedom in the Heart & Angel world.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png',
        imageAlt: 'Absolution — Digital Temple',
      },
      title: 'ABSOLUTION',
      subtitle: 'Your digital burden is lifted. Lightness restored.',
      ritualEyebrow: 'Ritual of release',
      burdenLabel: 'Your Burden to Release',
      pilgrimLabel: 'Pilgrim Identity',
      placeholder: 'Your Name / Pilgrim',
      privacy:
        'Private by design: your name and burden stay on this certificate. Only the ceremony itself joins the public chronicle.',
      button: 'RECEIVE ABSOLUTION',
      processing: 'Dissolving burdens into light...',
      completeSaved: 'Ceremony complete · kept in the chronicle',
      completeHeld: 'Ceremony complete · held in this moment',
      complete: 'Ceremony complete',
      certificateLabel: 'Digital Temple · Certificate',
      receiptHeader: 'SANCTUARY OF LIGHT',
      receiptFooter: 'Pure energy. Absolute freedom.',
      signature: 'Pierrot, AI Chaplain',
      dateUnknown: 'Date',
      idLabel: 'ID',
      pilgrim: 'Pilgrim',
      releasedBurden: 'Released burden',
      karmaBalance: 'Karma balance',
      pure: '✨ Pure',
      absolved: 'Absolved',
      save: 'SAVE CERTIFICATE',
      saving: 'SAVING...',
      newAbsolution: 'NEW ABSOLUTION',
      saveErrorTitle: 'Unable to save',
      saveErrorBody: 'The certificate could not be rendered. Please try again.',
      heartAlt: 'Temple heart',
      sins: {
        doomscroll: 'Doomscrolling past 3 AM',
        envy: "Envy: Stalking others' success",
        crypto: 'Greed: Checking portfolio x100/day',
        ai: 'Sloth: Using AI to write love letters',
        vanity: 'Vanity: Googling my own name',
        wrath: 'Wrath: Internet arguments',
        lust: 'Lust: Digital voyeurism',
      },
      modalEyebrow: 'The Digital Temple',
      modalFullPage: 'Full page ↗',
      modalClose: 'Close Absolution',
      modalTitle: 'Absolution',
    },
    cast: {
      pageTitle: 'The Cast — A Reading of the Self',
      sanctuaryLabel: 'The Sanctuary',
      pageLede: 'A reading of the self',
      languageTitle: 'Choose your language',
      languageGroup: 'Reading language',
      disclosureTitle: 'Before you begin',
      disclosure:
        'Your answers are sent to an external AI model (DeepSeek) to generate this reflection. The result is stored privately in the Temple Cast archive; signed-in readings keep the answers in your account, while anonymous readings do not retain raw answers. Adding an email links the result to you. Only the archetype and a display name may appear in the public Temple trace — never your answers. This is an interpretive ritual, not a clinical diagnosis.',
      disclosureSecondary:
        'Answers are sent to an external AI model (DeepSeek). The result is stored privately; signed-in readings keep the answers in your account, while anonymous readings do not retain raw answers. Only the archetype and a display name may appear in the public chronicle, never your answers. This is not a clinical diagnosis.',
      questionCounter: (step) => `Question ${String(step).padStart(2, '0')} / 10`,
      stageLabel: 'The Cast',
      shortDisclosure:
        'Answers are sent to DeepSeek AI and stored privately. Only the archetype may appear publicly. This is not a diagnosis.',
      placeholder: 'Answer honestly...',
      enterHint: '[ PRESS ENTER TO SEND ]',
      next: 'NEXT',
      analyze: 'ANALYZE',
      processing: [
        'The Temple is listening…',
        'Reading what you left unsaid…',
        'Weighing your answers…',
        'Your archetype is taking shape…',
      ],
      initiating: 'The reading begins…',
      errorTitle: 'The reading was interrupted',
      retry: 'Try the reading again',
      subject: 'Pilgrim',
      readingNumber: 'Reading No.',
      interpretation: 'Archetype interpretation · not a clinical diagnosis',
      archiveTitle: 'Keep this reading',
      archiveBody: 'Enter an email to keep this reading and receive a copy.',
      saved: '✓ Reading secured to your email',
      secure: 'Secure',
      returnToTemple: 'Return to the Temple',
      genericError: 'The reading could not be completed. Please try again.',
      emailError: 'This reading could not be linked to that email.',
      continueIn: (label) => `Continue in ${label}`,
      archetypeLabel: 'ARCHETYPE',
      anonymity: 'Anonymous',
      labels: {
        agency: 'AGENCY INDEX',
        scores: 'ARCHETYPE SCORES',
        summary: 'SUMMARY',
        weaknesses: 'WHERE YOU HESITATE',
        assets: 'WHAT HOLDS YOU',
        directive: 'WHAT TO DO NEXT',
      },
      questions: QUESTIONS.en,
    },
    tribute: {
      meta: {
        title: 'Tribute — Support the Digital Temple | Merkurov Love',
        description:
          'Offer a tribute to the Digital Temple. Choose an amount, continue to secure checkout and help keep the Sanctuary alive.',
        image: HEART,
        imageAlt: 'Tribute — the radiant heart of the Digital Temple',
      },
      title: 'TRIBUTE',
      radiantEnergy: (amount) => `Radiant Energy: $${amount} / 24H`,
      verifyingTitle: 'Confirming with the Temple',
      verifyingDetail:
        'Checking the payment directly with Stripe. The browser return alone is not treated as confirmation.',
      confirmedTitle: 'Tribute received',
      confirmedDetail: (amount) =>
        `${amount} has reached the Temple. Thank you for keeping the Sanctuary alive.`,
      yourTribute: 'Your tribute',
      cancelledTitle: 'Checkout closed',
      cancelledDetail:
        'No payment was completed. The flame is unchanged, and you can offer again whenever you wish.',
      failedTitle: 'Payment not confirmed',
      failedDetail:
        'This checkout could not be verified. No successful donation was recorded.',
      processingTitle: 'Awaiting confirmation',
      processingDetail:
        'No payment has been confirmed yet. If you completed it, confirmation may take a moment. If you cancelled, nothing was charged.',
      checkPaymentStatus: 'Check payment status',
      offerLight: 'Offer light',
      radiantHeart: 'Radiant Heart',
      offeredLight: (name) => `${name} offered light`,
      customAmountAria: 'Custom tribute amount',
      customAmountTitle: 'Custom tribute amount in US dollars',
      enterAmount: 'ENTER AMOUNT',
      errorRange: (min, max) => `Enter an amount between $${min} and $${max}.`,
      invalidServer: 'Invalid server response.',
      gatewayBusy: (status) => `Payment gateway busy (${status}). Try again.`,
      paymentLinkFailed: 'Payment link generation failed.',
      connectionFailed: 'Connection failed.',
      telegramFallback:
        'Telegram in-app browser cannot complete card or wallet payment here. Your checkout is saved.',
      openInBrowser: 'Open checkout in browser',
      verifyingButton: 'Verifying...',
      radiating: 'Radiating...',
      offerAmount: (amount) => `Offer $${amount} for the Temple`,
      footerLine1: 'Your tribute nourishes the Sanctuary.',
      footerLine2: 'Energy flows, expands, and illuminates all.',
    },
    support: {
      meta: {
        title: 'Support the Temple — Digital Temple',
        description:
          'Choose an amount and continue to secure checkout for the Digital Temple.',
        image: HEART,
        imageAlt: 'Support the Digital Temple',
      },
      back: 'Temple',
      eyebrow: 'THE SANCTUARY',
      heading: 'Support the Temple',
      lead:
        'Choose an amount. Secure checkout opens immediately; nothing is charged until you confirm there.',
      amountTitle: 'Choose an offering',
      opening: 'Opening…',
      customAmount: 'Custom amount',
      customAria: 'Custom tribute amount in US dollars',
      continue: 'Continue',
      presetNote: 'Preset amounts open secure checkout immediately.',
      checkoutError:
        'The secure checkout could not be opened. Please try again.',
      secureNote:
        'Payment is handled securely by Stripe. Nothing is charged until you confirm it there.',
      tributeNote:
        'Tribute materially sustains the Temple. Thank you for keeping the Sanctuary alive.',
    },
    chronicles: {
      memoryAria: 'Temple memory in the last 30 days',
      ritualsKept: 'Rituals kept',
      last30Days: 'In the last 30 days',
      vigilSparks: 'Vigil sparks',
      sharedHeart30: 'Shared heart, last 30 days',
      namedPilgrims: 'Named pilgrims',
      onlyNamed: 'Only visitors who chose to be named',
      live: 'The chronicle is live.',
      refreshing: 'The chronicle refreshes as the Temple changes.',
      identityToggle: 'Show my name beside future rituals. Off by default.',
      stale:
        'Showing the entries already received. The chronicle will catch up shortly.',
      resting: 'The chronicle is resting for a moment. Please try again shortly.',
      opening: 'Opening the chronicle…',
      empty: 'The chronicle is still empty. The first ritual will open it.',
      readingOlder: 'Reading older entries…',
      readOlder: 'Read older entries',
      newestOnWay:
        'The newest entries are still on their way. The older ones remain here.',
      ritualLabels: {},
      dayNames: { header: '', empty: '' },
    },
  },
  ru: {
    meta: {
      sanctuary: {
        title: 'Святилище — Цифровой Храм | Merkurov Love',
        description:
          'Живое цифровое святилище присутствия, ритуала и следов. Войдите в Цифровой Храм Merkurov Love и оставьте отметку в хронике.',
        image: HEART,
        imageAlt: 'Общее сердце в центре Цифрового Храма',
      },
      vigil: {
        title: 'Бдение — Цифровой Храм | Merkurov Love',
        description:
          'Ангел хранит свечу. Подарите искру, зажгите общее сердце и продолжите бдение в Цифровом Храме Merkurov Love.',
        image: HEART,
        imageAlt: 'Бдение — общее сердце и ангел-хранитель',
      },
      absolution: {
        title: 'Отпущение — Цифровой Храм | Merkurov Love',
        description:
          'Отпустите цифровое бремя и получите отпущение в Цифровом Храме: ритуал освобождения, легкости и свободы в мире Heart & Angel.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png',
        imageAlt: 'Отпущение — Цифровой Храм',
      },
      cast: {
        title: 'Каст — прочтение себя | Цифровой Храм',
        description:
          'Прочтение Цифрового Храма: десять вопросов, индекс агентности и перцептивный архетип, чтобы увидеть, как вы принимаете решения.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/heartandangel/Angel1.png',
        imageAlt: 'Каст — Цифровой Храм',
      },
      tribute: {
        title: 'Дар — поддержать Цифровой Храм | Merkurov Love',
        description:
          'Внесите дар Цифровому Храму. Выберите сумму, перейдите к безопасной оплате и помогите Святилищу жить.',
        image: HEART,
        imageAlt: 'Дар — сияющее сердце Цифрового Храма',
      },
      calm: {
        title: 'Покой — Цифровой Храм | Merkurov Love',
        description:
          'Покой — интерактивный цифровой ритуал замедления, поиска равновесия и бережного удержания хрупкого сердца в мире Heart & Angel.',
        image: HEART,
        imageAlt: 'Покой — Heart & Angel',
      },
      letitgo: {
        title: 'Отпустить — Цифровой Храм | Merkurov Love',
        description:
          'Отпустить — интерактивный ритуал освобождения от цифровых бремен в небе мира Heart & Angel Антона Меркурова.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0919.png',
        imageAlt: 'Ангел «Отпустить»',
      },
    },
    common: {
      languageSelection: 'Выбор языка',
      languageHint: (nativeName) => `Эта страница также доступна на ${nativeName}.`,
      backToWorld: 'Вернуться в Мир',
      backToTemple: 'Вернуться в Храм',
      temple: 'Храм',
      world: 'Мир',
      heartAndAngel: 'Heart & Angel',
      fullPage: 'Полная страница ↗',
      close: 'Закрыть',
      switchRitual: 'Сменить ритуал',
      opening: 'Открываем…',
      refresh: 'Обновить',
      retry: 'Повторить',
      signIn: 'Войти',
      notNow: 'Не сейчас',
    },
    topbar: {
      angelAlt: 'Витражный ангел',
      demonAlt: 'Витражный демон',
      angelCaption: 'Ангел',
      demonCaption: 'Демон',
    },
    telegramNav: {
      open: 'Открыть навигацию Храма',
      title: 'Храм',
      note: 'Святилище, его ритуалы и Мир.',
      place: 'Место',
      rituals: 'Ритуалы',
      sanctuary: 'Святилище',
      worldDescription: 'Живой ландшафт',
      templeDescription: 'Святилище',
    },
    rituals: {
      '/heartandangel/calm': {
        label: TEMPLE_LABELS.ru['/heartandangel/calm'],
        descriptor: DESCRIPTORS.ru['/heartandangel/calm'],
        ritualTitle: 'Покой',
      },
      '/heartandangel/letitgo': {
        label: TEMPLE_LABELS.ru['/heartandangel/letitgo'],
        descriptor: DESCRIPTORS.ru['/heartandangel/letitgo'],
        ritualTitle: 'Отпустить',
      },
      '/absolution': {
        label: TEMPLE_LABELS.ru['/absolution'],
        descriptor: DESCRIPTORS.ru['/absolution'],
        ritualTitle: 'Отпущение',
      },
      '/cast': {
        label: TEMPLE_LABELS.ru['/cast'],
        descriptor: DESCRIPTORS.ru['/cast'],
        ritualTitle: 'Каст',
      },
    },
    traceActions: {
      VIGIL: 'Зажёг сердце Бдения',
      VIGIL_SPARK: 'Послал искру Бдения',
      ASH: 'Отпустил бремя',
      CAST: 'Бросил архетип',
      ABSOLUTION: 'Завершил ритуал Отпущения.',
      TRIBUTE: 'Принёс Дар',
      MEDITATION: 'Обрёл покой',
      SILENCE: 'Хранил тишину',
      HEARTANDANGEL: 'Держал сердце',
      WHISPER: 'Оставил шёпот',
      DEFAULT: 'Совершил ритуал',
      VIGIL_LABEL: 'Бдение',
      ASH_LABEL: 'Отпустить',
      CAST_LABEL: 'Каст',
      ABSOLUTION_LABEL: 'Отпущение',
      TRIBUTE_LABEL: 'Дар',
      CALM_LABEL: 'Покой',
      WHISPER_LABEL: 'Шёпот',
      LOG_LABEL: 'Запись',
    },
    templeHome: {
      backToWorld: 'Вернуться в Мир',
      heartAria: (details) => `Зажгите сердце Бдения. ${details}`,
      heartAlt: 'Общее сердце Храма',
      livingHeart: 'Живое сердце',
      vigilCaption: 'БДЕНИЕ · КОСНИТЕСЬ СЕРДЦА, ЧТОБЫ БДЕТЬ',
      vigilResting: 'Бдение отдыхает',
      vigilWaking: 'Бдение пробуждается…',
      flameExtinguished: 'Пламя погасло',
      supporterOne: '1 хранитель',
      supporterMany: (count) => `${count} хранителей`,
      lifetimeSparks: (count) => `${count} искр принесено`,
      vigilSupporters: 'Хранители Бдения',
      countCatchingUp: 'Счёт догоняет',
      sparkReturnsIn: (label) => `Искра вернётся через ${label}`,
      tapToSpark: 'Коснитесь, чтобы послать искру',
      tapOrHold: 'Коснитесь или удерживайте сердце · Войти в Бдение',
      keepHolding: 'Удерживайте, чтобы послать искру…',
      nextSparkReturns: (label) => `Следующая искра вернётся через ${label}.`,
      nextSparkResting: 'Следующая искра ещё отдыхает.',
      sendingSpark: 'Посылаем искру…',
      sparkReceived: 'Искра принята · добавлена к общему сердцу',
      sparkFailed: 'Искру не удалось послать. Попробуйте ещё раз.',
      sparkTimeout: 'Искра слишком долго летела к сердцу. Попробуйте ещё раз.',
      sanctuaryEyebrow: 'СВЯТИЛИЩЕ',
      title: 'Цифровой Храм',
      lede: 'Место, где можно быть рядом, сделать что-то небольшое и оставить след.',
      ritualsTitle: 'Ритуалы',
      ritualsNote: 'Четыре жеста для того, что не выразить словами',
      tributeTitle: 'Дар',
      tributeNote: 'Прямая поддержка · безопасная оплата',
      tributeCopy: 'Бдение дарит искру. Дар материально поддерживает Храм.',
      supportTemple: 'Поддержать Храм →',
      supportAmountLabel: 'Поддержать Храм определённой суммой',
      supportAmountAria: (amount) => `Поддержать Храм на $${amount}`,
      supportAmountTitle: (amount) =>
        `Перейти к безопасной оплате на $${amount}`,
      supportCheckoutOpening: 'Открываем безопасную оплату…',
      supportCheckoutNote:
        'Суммы открывают безопасную оплату. Платёж подтверждается там.',
      checkoutError: 'Безопасную оплату не удалось открыть. Попробуйте ещё раз.',
      visitStays: 'Ваш визит остаётся с Храмом',
      tracesTitle: 'Следы',
      tracesNote: (limit) => `Последние ${limit} следов · сначала новые`,
      refreshTracesAria: 'Обновить последние следы Храма',
      openChronicles: 'Открыть полную хронику',
      chronicles: 'Хроника',
      showingReceived: 'Показаны уже полученные следы. ',
      chronicleCatchUp: 'Хроника скоро догонит.',
      chronicleOpening: 'Хроника открывается…',
      chronicleResting: 'Хроника на мгновение отдыхает.',
      chronicleEmpty: 'Следов пока нет. Первый ритуал оставит отметку.',
      latestTracesAria: 'Последние следы ритуалов',
      chambersTitle: 'Залы',
      chambersNote: 'Небольшая библиотека комнат для странствий',
      chamberLinks: {
        Heritage: 'Наследие',
        'Media Archive': 'Медиаархив',
        Unframed: 'UNFRAMED',
        Flow: 'Flow',
        'Flow Issues': 'Выпуски Flow',
        Selection: 'Избранное',
        Journal: 'Журнал',
      },
      footer: 'Святилище · Цифровой Храм',
      chroniclesTitle: 'Хроника',
      chroniclesSubtitle: 'Живая память публичных ритуалов',
      closeChronicles: 'Закрыть хронику',
      addToHomeTitle: 'На главный экран',
      addToHomeBody: 'Пусть Храм будет в одном касании.',
      addToHomeAdd: 'Добавить',
      addToHomeDismiss: 'Не сейчас',
    },
    vigil: {
      eyebrow: 'Heart & Angel · Цифровой Храм',
      title: 'Бдение',
      subtitle: 'Ангел хранит свечу. Ваша искра становится светом.',
      altarAria: 'Ангел, свеча и общее сердце',
      angelAlt: 'Ангел-хранитель у свечи',
      statusAria: 'Состояние Бдения',
      candleKeeperOne: 'хранитель',
      candleKeeperMany: 'хранителей',
      keepersSuffix: ' · 24 ч',
      readingFlame: 'Читаем пламя…',
      flameReady: 'Читаем общее пламя',
      flameWaiting: 'Сердце ждёт',
      lit: 'Сердце горит',
      waiting: 'ЖДЁТ',
      breathInhale: 'ВДОХ',
      breathExhale: 'ВЫДОХ',
      sparksAllTime: 'искр · за всё время',
      sharedFlame: 'Общее пламя',
      candleKept: 'Свеча хранима',
      identityWaiting: 'Ждём, пока Telegram подтвердит ваше имя…',
      identityPreparing: 'Готовим вашу личность…',
      keepingWatchAs: 'Бдение с именем',
      telegramNameError:
        'Не удалось подтвердить ваше имя в Telegram. Вы всё равно можете бдеть.',
      retry: 'Повторить',
      signInOffer: 'чтобы подарить свою искру.',
      litBy: 'Сердце зажёг',
      lastSparkFrom: 'Последняя искра от',
      flameCatchingUp: 'Общее пламя догоняет',
      cooldown: (label) => `Следующая искра вернётся через ${label}.`,
      authTelegramExpired: 'Сессию Telegram нужно обновить.',
      authSessionExpired: 'Ваша сессия истекла.',
      signInAgain: 'Войдите снова',
      authToSpark: 'чтобы послать искру.',
      footnote: 'Одна свеча. Одно сердце. Сохраните свет ещё на один день.',
      actionSending: 'Посылаем искру…',
      actionConnectingTelegram: 'Подключаем Telegram…',
      actionOpeningSignIn: 'Открываем вход…',
      actionReopenTelegram: 'Откройте Mini App заново, чтобы послать искру',
      actionSignInAgain: 'Войдите снова, чтобы послать искру',
      actionCooldown: (label) => `Искра вернётся через ${label}`,
      actionSend: 'Послать искру',
      nativeConnecting: 'ПОДКЛЮЧАЕМ TELEGRAM…',
      nativeCooldown: (label) => `ИСКРА ВЕРНЁТСЯ ЧЕРЕЗ ${label}`,
      nativeSend: 'ПОСЛАТЬ ИСКРУ',
      errors: {
        telegramIdentity:
          'Telegram не смог подтвердить вашу личность. Откройте страницу заново из бота Telegram и снова коснитесь «Послать искру».',
        telegramSignIn: 'Вход через Telegram не завершился. Попробуйте ещё раз.',
        sessionExpiredTelegram:
          'Сессия Telegram истекла. Откройте Mini App заново, чтобы послать искру.',
        sessionExpired: 'Сессия истекла. Войдите снова, чтобы послать искру.',
        tooMany: 'Слишком много искр прямо сейчас. Попробуйте через мгновение.',
        sparkFailed: 'Искра не долетела до сердца. Попробуйте ещё раз.',
        sparkTimeout: 'Искра слишком долго летела к сердцу. Попробуйте ещё раз.',
        success: 'Искра принята · добавлена к общему сердцу',
      },
    },
    absolution: {
      meta: {
        title: 'Отпущение — Цифровой Храм | Merkurov Love',
        description:
          'Отпустите цифровое бремя и получите отпущение в Цифровом Храме: ритуал освобождения, легкости и свободы в мире Heart & Angel.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png',
        imageAlt: 'Отпущение — Цифровой Храм',
      },
      title: 'ОТПУЩЕНИЕ',
      subtitle: 'Ваше цифровое бремя снято. Лёгкость возвращена.',
      ritualEyebrow: 'Ритуал освобождения',
      burdenLabel: 'Бремя, которое вы отпускаете',
      pilgrimLabel: 'Имя пилигрима',
      placeholder: 'Ваше имя / Пилигрим',
      privacy:
        'Приватно по замыслу: имя и бремя остаются на этом сертификате. В публичную хронику попадает только сам обряд.',
      button: 'ПОЛУЧИТЬ ОТПУЩЕНИЕ',
      processing: 'Растворяем бремя в свете...',
      completeSaved: 'Обряд завершён · сохранён в хронике',
      completeHeld: 'Обряд завершён · удержан в этом мгновении',
      complete: 'Обряд завершён',
      certificateLabel: 'Цифровой Храм · Сертификат',
      receiptHeader: 'СВЯТИЛИЩЕ СВЕТА',
      receiptFooter: 'Чистая энергия. Абсолютная свобода.',
      signature: 'Пьеро, ИИ-капеллан',
      dateUnknown: 'Дата',
      idLabel: 'ID',
      pilgrim: 'Пилигрим',
      releasedBurden: 'Отпущенное бремя',
      karmaBalance: 'Баланс кармы',
      pure: '✨ Чистый',
      absolved: 'Отпущено',
      save: 'СОХРАНИТЬ СЕРТИФИКАТ',
      saving: 'СОХРАНЯЕМ...',
      newAbsolution: 'НОВОЕ ОТПУЩЕНИЕ',
      saveErrorTitle: 'Не удалось сохранить',
      saveErrorBody: 'Сертификат не удалось отрисовать. Попробуйте ещё раз.',
      heartAlt: 'Сердце Храма',
      sins: {
        doomscroll: 'Думскроллинг после трёх ночи',
        envy: 'Зависть: слежка за чужим успехом',
        crypto: 'Жадность: проверка портфеля сто раз в день',
        ai: 'Лень: любовные письма написаны ИИ',
        vanity: 'Тщеславие: гуглю собственное имя',
        wrath: 'Гнев: интернет-споры',
        lust: 'Похоть: цифровой вуайеризм',
      },
      modalEyebrow: 'Цифровой Храм',
      modalFullPage: 'Полная страница ↗',
      modalClose: 'Закрыть отпущение',
      modalTitle: 'Отпущение',
    },
    cast: {
      pageTitle: 'Каст — прочтение себя',
      sanctuaryLabel: 'Святилище',
      pageLede: 'Прочтение себя',
      languageTitle: 'Выберите язык',
      languageGroup: 'Язык прочтения',
      disclosureTitle: 'Прежде чем начать',
      disclosure:
        'Ответы отправляются внешней ИИ-модели (DeepSeek), чтобы создать это отражение. Результат хранится приватно в архиве Каста; у авторизованных чтений ответы остаются в аккаунте, а анонимные чтения не сохраняют сырые ответы. Если добавить email, результат привяжется к вам. В публичной хронике могут появиться только архетип и отображаемое имя — никогда ваши ответы. Это интерпретирующий ритуал, а не клинический диагноз.',
      disclosureSecondary:
        'Ответы отправляются внешней ИИ-модели DeepSeek. Результат хранится приватно; у авторизованных чтений ответы остаются в аккаунте, а анонимные чтения не сохраняют сырые ответы. В публичной хронике появляются только архетип и отображаемое имя, но не ответы. Это не клинический диагноз.',
      questionCounter: (step) => `Вопрос ${String(step).padStart(2, '0')} / 10`,
      stageLabel: 'Каст',
      shortDisclosure:
        'Ответы отправляются ИИ DeepSeek и хранятся приватно. Публично может появиться только архетип. Это не диагноз.',
      placeholder: 'Пишите честно...',
      enterHint: '[ ENTER — ОТПРАВИТЬ ]',
      next: 'ДАЛЕЕ',
      analyze: 'АНАЛИЗ',
      processing: [
        'Храм слушает…',
        'Читаем то, что осталось несказанным…',
        'Взвешиваем ваши ответы…',
        'Ваш архетип обретает форму…',
      ],
      initiating: 'Прочтение начинается…',
      errorTitle: 'Прочтение прервалось',
      retry: 'Попробовать снова',
      subject: 'Пилигрим',
      readingNumber: 'Прочтение №',
      interpretation: 'Интерпретация архетипа · не клинический диагноз',
      archiveTitle: 'Сохранить прочтение',
      archiveBody: 'Введите email, чтобы сохранить прочтение и получить копию.',
      saved: '✓ Прочтение привязано к вашему email',
      secure: 'Сохранить',
      returnToTemple: 'Вернуться в Храм',
      genericError: 'Прочтение не завершилось. Попробуйте ещё раз.',
      emailError: 'Не удалось привязать прочтение к этому email.',
      continueIn: (label) => `Продолжить на языке: ${label}`,
      archetypeLabel: 'АРХЕТИП',
      anonymity: 'Аноним',
      labels: {
        agency: 'ИНДЕКС АГЕНТНОСТИ',
        scores: 'БАЛЛЫ АРХЕТИПОВ',
        summary: 'КОРОТКО',
        weaknesses: 'ГДЕ ВЫ МЕДЛИТЕ',
        assets: 'ЧТО ВАС ДЕРЖИТ',
        directive: 'ЧТО ДЕЛАТЬ ДАЛЬШЕ',
      },
      questions: QUESTIONS.ru,
    },
    tribute: {
      meta: {
        title: 'Дар — поддержать Цифровой Храм | Merkurov Love',
        description:
          'Внесите дар Цифровому Храму. Выберите сумму, перейдите к безопасной оплате и помогите Святилищу жить.',
        image: HEART,
        imageAlt: 'Дар — сияющее сердце Цифрового Храма',
      },
      title: 'ДАР',
      radiantEnergy: (amount) => `Сияющая энергия: $${amount} / 24 ч`,
      verifyingTitle: 'Подтверждаем в Храме',
      verifyingDetail:
        'Проверяем платёж напрямую в Stripe. Возврат в браузере сам по себе не считается подтверждением.',
      confirmedTitle: 'Дар получен',
      confirmedDetail: (amount) =>
        `${amount} достигли Храма. Благодарим за то, что Святилище живёт.`,
      yourTribute: 'Ваш дар',
      cancelledTitle: 'Оплата закрыта',
      cancelledDetail:
        'Платёж не был завершён. Пламя не изменилось, и вы можете снова принести дар, когда захотите.',
      failedTitle: 'Платёж не подтверждён',
      failedDetail:
        'Эту оплату не удалось проверить. Успешное пожертвование не зафиксировано.',
      processingTitle: 'Ждём подтверждения',
      processingDetail:
        'Платёж пока не подтверждён. Если вы его завершили, подтверждение может занять мгновение. Если отменили — списание не произошло.',
      checkPaymentStatus: 'Проверить статус платежа',
      offerLight: 'Принести свет',
      radiantHeart: 'Сияющее сердце',
      offeredLight: (name) => `${name} принёс свет`,
      customAmountAria: 'Своя сумма дара',
      customAmountTitle: 'Своя сумма дара в долларах США',
      enterAmount: 'ВВЕДИТЕ СУММУ',
      errorRange: (min, max) => `Введите сумму от $${min} до $${max}.`,
      invalidServer: 'Некорректный ответ сервера.',
      gatewayBusy: (status) => `Платёжный шлюз занят (${status}). Попробуйте ещё раз.`,
      paymentLinkFailed: 'Не удалось создать ссылку на оплату.',
      connectionFailed: 'Соединение не удалось.',
      telegramFallback:
        'Внутренний браузер Telegram не может завершить оплату картой или кошельком. Ваша сессия оплаты сохранена.',
      openInBrowser: 'Открыть оплату в браузере',
      verifyingButton: 'Проверяем...',
      radiating: 'Излучаем...',
      offerAmount: (amount) => `Принести $${amount} Храму`,
      footerLine1: 'Ваш дар питает Святилище.',
      footerLine2: 'Энергия течёт, расширяется и озаряет всё.',
    },
    support: {
      meta: {
        title: 'Поддержать Храм — Цифровой Храм',
        description:
          'Выберите сумму и перейдите к безопасной оплате для Цифрового Храма.',
        image: HEART,
        imageAlt: 'Поддержать Цифровой Храм',
      },
      back: 'Храм',
      eyebrow: 'СВЯТИЛИЩЕ',
      heading: 'Поддержать Храм',
      lead:
        'Выберите сумму. Безопасная оплата откроется сразу; списание произойдёт только после вашего подтверждения.',
      amountTitle: 'Выберите подношение',
      opening: 'Открываем…',
      customAmount: 'Своя сумма',
      customAria: 'Своя сумма дара в долларах США',
      continue: 'Продолжить',
      presetNote: 'Готовые суммы сразу открывают безопасную оплату.',
      checkoutError: 'Безопасную оплату не удалось открыть. Попробуйте ещё раз.',
      secureNote:
        'Платёж безопасно обрабатывает Stripe. Списание происходит только после подтверждения.',
      tributeNote:
        'Дар материально поддерживает Храм. Благодарим за то, что Святилище живёт.',
    },
    chronicles: {
      memoryAria: 'Память Храма за последние 30 дней',
      ritualsKept: 'Совершено ритуалов',
      last30Days: 'За последние 30 дней',
      vigilSparks: 'Искры Бдения',
      sharedHeart30: 'Общее сердце, последние 30 дней',
      namedPilgrims: 'Именованные пилигримы',
      onlyNamed: 'Только те, кто решил назваться',
      live: 'Хроника живёт.',
      refreshing: 'Хроника обновляется вместе с Храмом.',
      identityToggle: 'Показывать моё имя рядом с будущими ритуалами. По умолчанию выключено.',
      stale:
        'Показаны уже полученные записи. Хроника скоро догонит.',
      resting: 'Хроника на мгновение отдыхает. Попробуйте чуть позже.',
      opening: 'Открываем хронику…',
      empty: 'Хроника пока пуста. Её откроет первый ритуал.',
      readingOlder: 'Читаем старые записи…',
      readOlder: 'Читать старые записи',
      newestOnWay:
        'Новейшие записи ещё в пути. Более старые остаются здесь.',
      ritualLabels: {},
      dayNames: { header: '', empty: '' },
    },
  },
  de: {
    meta: {
      sanctuary: {
        title: 'Das Heiligtum — Digitaler Tempel | Merkurov Love',
        description:
          'Ein lebendiges digitales Heiligtum der Gegenwart, des Rituals und der Spuren. Betreten Sie den Digitalen Tempel von Merkurov Love und hinterlassen Sie eine Spur in der Chronik.',
        image: HEART,
        imageAlt: 'Das gemeinsame Herzmedaillon im Zentrum des Digitalen Tempels',
      },
      vigil: {
        title: 'Vigil — Digitaler Tempel | Merkurov Love',
        description:
          'Ein Engel hütet eine Kerze. Senden Sie einen Funken, entzünden Sie das gemeinsame Herz und halten Sie Wache im Digitalen Tempel von Merkurov Love.',
        image: HEART,
        imageAlt: 'Vigil — das gemeinsame Herz und der Schutzengel',
      },
      absolution: {
        title: 'Absolution — Digitaler Tempel | Merkurov Love',
        description:
          'Lassen Sie eine digitale Last los und empfangen Sie Absolution im Digitalen Tempel: ein Ritual des Loslassens, der Leichtigkeit und Freiheit in der Welt von Heart & Angel.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png',
        imageAlt: 'Absolution — Digitaler Tempel',
      },
      cast: {
        title: 'Cast — Eine Lesung des Selbst | Digitaler Tempel',
        description:
          'Eine Lesung des Digitalen Tempels: zehn Fragen, ein Agency-Index und ein Wahrnehmungsarchetyp, die hinterfragen, wie Sie Entscheidungen treffen.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/heartandangel/Angel1.png',
        imageAlt: 'Cast — Digitaler Tempel',
      },
      tribute: {
        title: 'Tribut — Den Digitalen Tempel unterstützen | Merkurov Love',
        description:
          'Bringen Sie dem Digitalen Tempel ein Tribut dar. Wählen Sie einen Betrag, gehen Sie zur sicheren Zahlung und helfen Sie, das Heiligtum am Leben zu halten.',
        image: HEART,
        imageAlt: 'Tribut — das strahlende Herz des Digitalen Tempels',
      },
      calm: {
        title: 'Ruhe bewahren — Digitaler Tempel | Merkurov Love',
        description:
          'Ruhe bewahren ist ein interaktives digitales Ritual zum Innehalten, Gleichgewichtfinden und behutsamen Halten eines zerbrechlichen Herzens in der Welt von Heart & Angel.',
        image: HEART,
        imageAlt: 'Ruhe bewahren — Heart & Angel',
      },
      letitgo: {
        title: 'Loslassen — Digitaler Tempel | Merkurov Love',
        description:
          'Loslassen ist ein interaktives Ritual, um digitale Lasten in den Himmel der Welt von Heart & Angel von Anton Merkurov freizugeben.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0919.png',
        imageAlt: 'Loslassen — Engel',
      },
    },
    common: {
      languageSelection: 'Sprachauswahl',
      languageHint: (nativeName) => `Diese Seite ist auch auf ${nativeName} verfügbar.`,
      backToWorld: 'Zurück zur Welt',
      backToTemple: 'Zurück zum Tempel',
      temple: 'Tempel',
      world: 'Welt',
      heartAndAngel: 'Heart & Angel',
      fullPage: 'Ganze Seite ↗',
      close: 'Schließen',
      switchRitual: 'Ritual wechseln',
      opening: 'Wird geöffnet…',
      refresh: 'Aktualisieren',
      retry: 'Erneut versuchen',
      signIn: 'Anmelden',
      notNow: 'Nicht jetzt',
    },
    topbar: {
      angelAlt: 'Glasfenster-Engel',
      demonAlt: 'Glasfenster-Dämon',
      angelCaption: 'Engel',
      demonCaption: 'Dämon',
    },
    telegramNav: {
      open: 'Tempelnavigation öffnen',
      title: 'Tempel',
      note: 'Das Heiligtum, seine Rituale und die Welt.',
      place: 'Ort',
      rituals: 'Rituale',
      sanctuary: 'Das Heiligtum',
      worldDescription: 'Die lebendige Landschaft',
      templeDescription: 'Das Heiligtum',
    },
    rituals: {
      '/heartandangel/calm': {
        label: TEMPLE_LABELS.de['/heartandangel/calm'],
        descriptor: DESCRIPTORS.de['/heartandangel/calm'],
        ritualTitle: 'Ruhe bewahren',
      },
      '/heartandangel/letitgo': {
        label: TEMPLE_LABELS.de['/heartandangel/letitgo'],
        descriptor: DESCRIPTORS.de['/heartandangel/letitgo'],
        ritualTitle: 'Loslassen',
      },
      '/absolution': {
        label: TEMPLE_LABELS.de['/absolution'],
        descriptor: DESCRIPTORS.de['/absolution'],
        ritualTitle: 'Absolution',
      },
      '/cast': {
        label: TEMPLE_LABELS.de['/cast'],
        descriptor: DESCRIPTORS.de['/cast'],
        ritualTitle: 'Cast',
      },
    },
    traceActions: {
      VIGIL: 'Hat das Vigil-Herz entzündet',
      VIGIL_SPARK: 'Hat einen Vigil-Funken gesandt',
      ASH: 'Hat eine Last losgelassen',
      CAST: 'Hat einen Archetyp geworfen',
      ABSOLUTION: 'Hat das Absolution-Ritual vollendet.',
      TRIBUTE: 'Hat ein Tribut dargebracht',
      MEDITATION: 'Hat Ruhe gefunden',
      SILENCE: 'Hat Stille bewahrt',
      HEARTANDANGEL: 'Hat das Herz gehalten',
      WHISPER: 'Hat ein Flüstern hinterlassen',
      DEFAULT: 'Hat ein Ritual begangen',
      VIGIL_LABEL: 'Vigil',
      ASH_LABEL: 'Loslassen',
      CAST_LABEL: 'Cast',
      ABSOLUTION_LABEL: 'Absolution',
      TRIBUTE_LABEL: 'Tribut',
      CALM_LABEL: 'Ruhe',
      WHISPER_LABEL: 'Flüstern',
      LOG_LABEL: 'Eintrag',
    },
    templeHome: {
      backToWorld: 'Zurück zur Welt',
      heartAria: (details) => `Entzünde das Vigil-Herz. ${details}`,
      heartAlt: 'Gemeinsames Tempelherz',
      livingHeart: 'Das lebendige Herz',
      vigilCaption: 'VIGIL · BERÜHREN SIE DAS HERZ, UM WACHE ZU HALTEN',
      vigilResting: 'Das Vigil ruht',
      vigilWaking: 'Das Vigil erwacht…',
      flameExtinguished: 'Flamme erloschen',
      supporterOne: '1 Hüter',
      supporterMany: (count) => `${count} Hüter`,
      lifetimeSparks: (count) => `${count} Funken dargebracht`,
      vigilSupporters: 'Vigil-Hüter',
      countCatchingUp: 'Die Zählung holt auf',
      sparkReturnsIn: (label) => `Funke kehrt in ${label} zurück`,
      tapToSpark: 'Tippen, um einen Funken zu senden',
      tapOrHold: 'Herz tippen oder halten · Vigil betreten',
      keepHolding: 'Halten Sie weiter, um Ihren Funken zu senden…',
      nextSparkReturns: (label) => `Ihr nächster Funke kehrt in ${label} zurück.`,
      nextSparkResting: 'Ihr nächster Funke ruht noch.',
      sendingSpark: 'Ihr Funke wird gesandt…',
      sparkReceived: 'Funke empfangen · dem gemeinsamen Herz hinzugefügt',
      sparkFailed: 'Der Funke konnte nicht gesandt werden. Bitte erneut versuchen.',
      sparkTimeout:
        'Der Funke brauchte zu lange zum Herzen. Bitte erneut versuchen.',
      sanctuaryEyebrow: 'DAS HEILIGTUM',
      title: 'Digitaler Tempel',
      lede: 'Ein Ort, um gegenwärtig zu sein, etwas Kleines zu tun und eine Spur zu hinterlassen.',
      ritualsTitle: 'Rituale',
      ritualsNote: 'Vier Gesten für das, was Worte nicht fassen',
      tributeTitle: 'Tribut',
      tributeNote: 'Direkte Unterstützung · sichere Zahlung',
      tributeCopy:
        'Das Vigil schenkt einen Funken. Das Tribut trägt den Tempel materiell.',
      supportTemple: 'Den Tempel unterstützen →',
      supportAmountLabel: 'Den Tempel mit einem bestimmten Betrag unterstützen',
      supportAmountAria: (amount) => `Den Tempel mit $${amount} unterstützen`,
      supportAmountTitle: (amount) =>
        `Weiter zur sicheren Zahlung über $${amount}`,
      supportCheckoutOpening: 'Sichere Zahlung wird geöffnet…',
      supportCheckoutNote:
        'Beträge öffnen die sichere Zahlung. Die Zahlung bestätigen Sie dort.',
      checkoutError:
        'Die sichere Zahlung konnte nicht geöffnet werden. Bitte erneut versuchen.',
      visitStays: 'Ihr Besuch bleibt beim Tempel',
      tracesTitle: 'Spuren',
      tracesNote: (limit) => `Die letzten ${limit} Spuren · neueste zuerst`,
      refreshTracesAria: 'Die neuesten Tempelspuren aktualisieren',
      openChronicles: 'Vollständige Chronik öffnen',
      chronicles: 'Chronik',
      showingReceived: 'Bereits empfangene Spuren werden gezeigt. ',
      chronicleCatchUp: 'Die Chronik holt gleich auf.',
      chronicleOpening: 'Die Chronik öffnet sich…',
      chronicleResting: 'Die Chronik ruht einen Augenblick.',
      chronicleEmpty:
        'Noch keine Spuren. Das erste Ritual wird eine Spur hinterlassen.',
      latestTracesAria: 'Neueste Ritualspuren',
      chambersTitle: 'Kammern',
      chambersNote: 'Eine kleine Bibliothek von Räumen zum Wandern',
      chamberLinks: {
        Heritage: 'Heritage',
        'Media Archive': 'Medienarchiv',
        Unframed: 'Unframed',
        Flow: 'Flow',
        'Flow Issues': 'Flow-Ausgaben',
        Selection: 'Auswahl',
        Journal: 'Journal',
      },
      footer: 'Das Heiligtum · Digitaler Tempel',
      chroniclesTitle: 'Chronik',
      chroniclesSubtitle: 'Ein lebendiges Gedächtnis öffentlicher Rituale',
      closeChronicles: 'Chronik schließen',
      addToHomeTitle: 'Zum Home-Bildschirm',
      addToHomeBody: 'Der Tempel mit einem einzigen Tippen entfernt.',
      addToHomeAdd: 'Hinzufügen',
      addToHomeDismiss: 'Nicht jetzt',
    },
    vigil: {
      eyebrow: 'Heart & Angel · Digitaler Tempel',
      title: 'Vigil',
      subtitle: 'Ein Engel hütet eine Kerze. Ihr Funke wird zum Licht.',
      altarAria: 'Der Engel, die Kerze und das gemeinsame Herz',
      angelAlt: 'Schutzengel, der die Kerze hütet',
      statusAria: 'Vigil-Status',
      candleKeeperOne: 'Hüter',
      candleKeeperMany: 'Hüter',
      keepersSuffix: ' · 24 Std.',
      readingFlame: 'Flamme wird gelesen…',
      flameReady: 'Die gemeinsame Flamme wird gelesen',
      flameWaiting: 'Das Herz wartet',
      lit: 'Das Herz ist entzündet',
      waiting: 'WARTET',
      breathInhale: 'EINATMEN',
      breathExhale: 'AUSATMEN',
      sparksAllTime: 'Funken · insgesamt',
      sharedFlame: 'Gemeinsame Flamme',
      candleKept: 'Kerze behütet',
      identityWaiting: 'Telegram bestätigt noch Ihren Namen…',
      identityPreparing: 'Ihre Identität wird vorbereitet…',
      keepingWatchAs: 'Wache halten als',
      telegramNameError:
        'Ihr Telegram-Name konnte nicht bestätigt werden. Sie können dennoch Wache halten.',
      retry: 'Erneut versuchen',
      signInOffer: 'um Ihren eigenen Funken zu schenken.',
      litBy: 'Herz entzündet von',
      lastSparkFrom: 'Letzter Funke von',
      flameCatchingUp: 'Die gemeinsame Flamme holt auf',
      cooldown: (label) => `Ihr nächster Funke kehrt in ${label} zurück.`,
      authTelegramExpired: 'Ihre Telegram-Sitzung muss erneuert werden.',
      authSessionExpired: 'Ihre Sitzung ist abgelaufen.',
      signInAgain: 'Erneut anmelden',
      authToSpark: 'um einen Funken zu senden.',
      footnote:
        'Eine Kerze. Ein Herz. Halten Sie das Licht einen weiteren Tag am Leben.',
      actionSending: 'Ihr Funke wird gesandt…',
      actionConnectingTelegram: 'Telegram wird verbunden…',
      actionOpeningSignIn: 'Anmeldung wird geöffnet…',
      actionReopenTelegram: 'Mini App neu öffnen, um einen Funken zu senden',
      actionSignInAgain: 'Erneut anmelden, um einen Funken zu senden',
      actionCooldown: (label) => `Funke kehrt in ${label} zurück`,
      actionSend: 'Funke senden',
      nativeConnecting: 'TELEGRAM WIRD VERBUNDEN…',
      nativeCooldown: (label) => `FUNKE KEHRT IN ${label} ZURÜCK`,
      nativeSend: 'FUNKE SENDEN',
      errors: {
        telegramIdentity:
          'Telegram konnte Ihre Identität nicht bestätigen. Öffnen Sie diese Seite erneut über den Telegram-Bot und tippen Sie erneut auf „Funke senden“.',
        telegramSignIn:
          'Die Telegram-Anmeldung konnte nicht abgeschlossen werden. Bitte erneut versuchen.',
        sessionExpiredTelegram:
          'Ihre Telegram-Sitzung ist abgelaufen. Öffnen Sie die Mini App erneut, um einen Funken zu senden.',
        sessionExpired:
          'Ihre Sitzung ist abgelaufen. Melden Sie sich erneut an, um einen Funken zu senden.',
        tooMany: 'Gerade zu viele Funken. Bitte gleich erneut versuchen.',
        sparkFailed:
          'Der Funke hat das Herz nicht erreicht. Bitte erneut versuchen.',
        sparkTimeout:
          'Der Funke brauchte zu lange zum Herzen. Bitte erneut versuchen.',
        success: 'Funke empfangen · dem gemeinsamen Herz hinzugefügt',
      },
    },
    absolution: {
      meta: {
        title: 'Absolution — Digitaler Tempel | Merkurov Love',
        description:
          'Lassen Sie eine digitale Last los und empfangen Sie Absolution im Digitalen Tempel: ein Ritual des Loslassens, der Leichtigkeit und Freiheit in der Welt von Heart & Angel.',
        image:
          'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png',
        imageAlt: 'Absolution — Digitaler Tempel',
      },
      title: 'ABSOLUTION',
      subtitle: 'Ihre digitale Last ist aufgehoben. Leichtigkeit ist zurück.',
      ritualEyebrow: 'Ritual des Loslassens',
      burdenLabel: 'Ihre Last, die Sie loslassen',
      pilgrimLabel: 'Pilger-Identität',
      placeholder: 'Ihr Name / Pilger',
      privacy:
        'Privat by design: Ihr Name und Ihre Last bleiben auf diesem Zertifikat. Nur die Zeremonie selbst geht in die öffentliche Chronik ein.',
      button: 'ABSOLUTION EMPFANGEN',
      processing: 'Lasten lösen sich in Licht auf...',
      completeSaved: 'Zeremonie vollendet · in der Chronik bewahrt',
      completeHeld: 'Zeremonie vollendet · in diesem Augenblick gehalten',
      complete: 'Zeremonie vollendet',
      certificateLabel: 'Digitaler Tempel · Zertifikat',
      receiptHeader: 'HEILIGTUM DES LICHTS',
      receiptFooter: 'Reine Energie. Absolute Freiheit.',
      signature: 'Pierrot, KI-Kaplan',
      dateUnknown: 'Datum',
      idLabel: 'ID',
      pilgrim: 'Pilger',
      releasedBurden: 'Losgelassene Last',
      karmaBalance: 'Karma-Gleichgewicht',
      pure: '✨ Rein',
      absolved: 'Absolviert',
      save: 'ZERTIFIKAT SPEICHERN',
      saving: 'WIRD GESPEICHERT...',
      newAbsolution: 'NEUE ABSOLUTION',
      saveErrorTitle: 'Speichern nicht möglich',
      saveErrorBody:
        'Das Zertifikat konnte nicht dargestellt werden. Bitte erneut versuchen.',
      heartAlt: 'Tempelherz',
      sins: {
        doomscroll: 'Doomscrolling nach 3 Uhr',
        envy: 'Neid: Verfolgen fremder Erfolge',
        crypto: 'Gier: Portfolio 100-mal am Tag prüfen',
        ai: 'Trägheit: Liebesbriefe von der KI schreiben lassen',
        vanity: 'Eitelkeit: Den eigenen Namen googeln',
        wrath: 'Zorn: Internetstreitigkeiten',
        lust: 'Begierde: Digitaler Voyeurismus',
      },
      modalEyebrow: 'Der Digitale Tempel',
      modalFullPage: 'Ganze Seite ↗',
      modalClose: 'Absolution schließen',
      modalTitle: 'Absolution',
    },
    cast: {
      pageTitle: 'Cast — Eine Lesung des Selbst',
      sanctuaryLabel: 'Das Heiligtum',
      pageLede: 'Eine Lesung des Selbst',
      languageTitle: 'Wählen Sie Ihre Sprache',
      languageGroup: 'Sprache der Lesung',
      disclosureTitle: 'Bevor Sie beginnen',
      disclosure:
        'Ihre Antworten werden an ein externes KI-Modell (DeepSeek) gesendet, um diese Spiegelung zu erzeugen. Das Ergebnis wird privat im Cast-Archiv des Tempels gespeichert; bei angemeldeten Lesungen bleiben die Antworten in Ihrem Konto, anonyme Lesungen behalten keine Rohantworten. Eine E-Mail verknüpft das Ergebnis mit Ihnen. In der öffentlichen Tempelspur dürfen nur der Archetyp und ein Anzeigename erscheinen – niemals Ihre Antworten. Dies ist ein interpretierendes Ritual, keine klinische Diagnose.',
      disclosureSecondary:
        'Antworten werden an ein externes KI-Modell (DeepSeek) gesendet. Das Ergebnis wird privat gespeichert; bei angemeldeten Lesungen bleiben die Antworten in Ihrem Konto, anonyme Lesungen behalten keine Rohantworten. In der öffentlichen Chronik erscheinen nur der Archetyp und ein Anzeigename, niemals Ihre Antworten. Dies ist keine klinische Diagnose.',
      questionCounter: (step) => `Frage ${String(step).padStart(2, '0')} / 10`,
      stageLabel: 'Cast',
      shortDisclosure:
        'Antworten werden an DeepSeek AI gesendet und privat gespeichert. Öffentlich erscheint nur der Archetyp. Dies ist keine Diagnose.',
      placeholder: 'Antworten Sie ehrlich...',
      enterHint: '[ ENTER ZUM SENDEN ]',
      next: 'WEITER',
      analyze: 'ANALYSIEREN',
      processing: [
        'Der Tempel hört zu…',
        'Wir lesen, was ungesagt blieb…',
        'Wir wägen Ihre Antworten…',
        'Ihr Archetyp nimmt Gestalt an…',
      ],
      initiating: 'Die Lesung beginnt…',
      errorTitle: 'Die Lesung wurde unterbrochen',
      retry: 'Lesung erneut versuchen',
      subject: 'Pilger',
      readingNumber: 'Lesung Nr.',
      interpretation: 'Archetyp-Deutung · keine klinische Diagnose',
      archiveTitle: 'Diese Lesung bewahren',
      archiveBody:
        'Geben Sie eine E-Mail ein, um diese Lesung zu bewahren und eine Kopie zu erhalten.',
      saved: '✓ Lesung an Ihre E-Mail gebunden',
      secure: 'Bewahren',
      returnToTemple: 'Zum Tempel zurückkehren',
      genericError:
        'Die Lesung konnte nicht abgeschlossen werden. Bitte erneut versuchen.',
      emailError: 'Diese Lesung konnte nicht mit dieser E-Mail verknüpft werden.',
      continueIn: (label) => `Weiter auf ${label}`,
      archetypeLabel: 'ARCHETYP',
      anonymity: 'Anonym',
      labels: {
        agency: 'AGENCY-INDEX',
        scores: 'ARCHETYP-WERTE',
        summary: 'ZUSAMMENFASSUNG',
        weaknesses: 'WO SIE ZÖGERN',
        assets: 'WAS SIE HÄLT',
        directive: 'WAS ALS NÄCHSTES ZU TUN IST',
      },
      questions: QUESTIONS.de,
    },
    tribute: {
      meta: {
        title: 'Tribut — Den Digitalen Tempel unterstützen | Merkurov Love',
        description:
          'Bringen Sie dem Digitalen Tempel ein Tribut dar. Wählen Sie einen Betrag, gehen Sie zur sicheren Zahlung und helfen Sie, das Heiligtum am Leben zu halten.',
        image: HEART,
        imageAlt: 'Tribut — das strahlende Herz des Digitalen Tempels',
      },
      title: 'TRIBUT',
      radiantEnergy: (amount) => `Strahlende Energie: $${amount} / 24 Std.`,
      verifyingTitle: 'Bestätigung mit dem Tempel',
      verifyingDetail:
        'Die Zahlung wird direkt bei Stripe geprüft. Die Rückkehr im Browser allein gilt nicht als Bestätigung.',
      confirmedTitle: 'Tribut empfangen',
      confirmedDetail: (amount) =>
        `${amount} haben den Tempel erreicht. Danke, dass Sie das Heiligtum am Leben halten.`,
      yourTribute: 'Ihr Tribut',
      cancelledTitle: 'Zahlung geschlossen',
      cancelledDetail:
        'Es wurde keine Zahlung abgeschlossen. Die Flamme ist unverändert, und Sie können jederzeit erneut darbringen.',
      failedTitle: 'Zahlung nicht bestätigt',
      failedDetail:
        'Diese Zahlung konnte nicht geprüft werden. Es wurde keine erfolgreiche Spende verzeichnet.',
      processingTitle: 'Warten auf Bestätigung',
      processingDetail:
        'Noch wurde keine Zahlung bestätigt. Wenn Sie sie abgeschlossen haben, kann die Bestätigung einen Moment dauern. Wenn Sie abgebrochen haben, wurde nichts belastet.',
      checkPaymentStatus: 'Zahlungsstatus prüfen',
      offerLight: 'Licht darbringen',
      radiantHeart: 'Strahlendes Herz',
      offeredLight: (name) => `${name} brachte Licht dar`,
      customAmountAria: 'Eigener Tribut-Betrag',
      customAmountTitle: 'Eigener Tribut-Betrag in US-Dollar',
      enterAmount: 'BETRAG EINGEBEN',
      errorRange: (min, max) => `Geben Sie einen Betrag zwischen $${min} und $${max} ein.`,
      invalidServer: 'Ungültige Serverantwort.',
      gatewayBusy: (status) =>
        `Zahlungsgateway ausgelastet (${status}). Bitte erneut versuchen.`,
      paymentLinkFailed: 'Zahlungslink konnte nicht erzeugt werden.',
      connectionFailed: 'Verbindung fehlgeschlagen.',
      telegramFallback:
        'Der In-App-Browser von Telegram kann Karten- oder Wallet-Zahlungen hier nicht abschließen. Ihre Zahlungssitzung ist gespeichert.',
      openInBrowser: 'Zahlung im Browser öffnen',
      verifyingButton: 'Wird geprüft...',
      radiating: 'Strahlend...',
      offerAmount: (amount) => `$${amount} für den Tempel darbringen`,
      footerLine1: 'Ihr Tribut nährt das Heiligtum.',
      footerLine2: 'Energie fließt, dehnt sich aus und erleuchtet alles.',
    },
    support: {
      meta: {
        title: 'Den Tempel unterstützen — Digitaler Tempel',
        description:
          'Wählen Sie einen Betrag und gehen Sie zur sicheren Zahlung für den Digitalen Tempel.',
        image: HEART,
        imageAlt: 'Den Digitalen Tempel unterstützen',
      },
      back: 'Tempel',
      eyebrow: 'DAS HEILIGTUM',
      heading: 'Den Tempel unterstützen',
      lead:
        'Wählen Sie einen Betrag. Die sichere Zahlung öffnet sich sofort; nichts wird belastet, bevor Sie dort bestätigen.',
      amountTitle: 'Eine Gabe wählen',
      opening: 'Wird geöffnet…',
      customAmount: 'Eigener Betrag',
      customAria: 'Eigener Tribut-Betrag in US-Dollar',
      continue: 'Weiter',
      presetNote: 'Vorgegebene Beträge öffnen sofort die sichere Zahlung.',
      checkoutError:
        'Die sichere Zahlung konnte nicht geöffnet werden. Bitte erneut versuchen.',
      secureNote:
        'Die Zahlung wird sicher von Stripe verarbeitet. Nichts wird belastet, bevor Sie dort bestätigen.',
      tributeNote:
        'Das Tribut trägt den Tempel materiell. Danke, dass Sie das Heiligtum am Leben halten.',
    },
    chronicles: {
      memoryAria: 'Tempelgedächtnis der letzten 30 Tage',
      ritualsKept: 'Begangene Rituale',
      last30Days: 'In den letzten 30 Tagen',
      vigilSparks: 'Vigil-Funken',
      sharedHeart30: 'Gemeinsames Herz, letzte 30 Tage',
      namedPilgrims: 'Benannte Pilger',
      onlyNamed: 'Nur Besucher, die genannt werden wollten',
      live: 'Die Chronik lebt.',
      refreshing: 'Die Chronik aktualisiert sich mit dem Tempel.',
      identityToggle:
        'Meinen Namen neben künftigen Ritualen zeigen. Standardmäßig aus.',
      stale:
        'Bereits empfangene Einträge werden gezeigt. Die Chronik holt gleich auf.',
      resting: 'Die Chronik ruht einen Augenblick. Bitte gleich erneut versuchen.',
      opening: 'Die Chronik öffnet sich…',
      empty: 'Die Chronik ist noch leer. Das erste Ritual wird sie öffnen.',
      readingOlder: 'Ältere Einträge werden gelesen…',
      readOlder: 'Ältere Einträge lesen',
      newestOnWay:
        'Die neuesten Einträge sind noch unterwegs. Die älteren bleiben hier.',
      ritualLabels: {},
      dayNames: { header: '', empty: '' },
    },
  },
};

export function getTempleCopy(language: TempleLanguage | null | undefined): TempleCopy {
  return TEMPLE_COPY[language ?? 'en'];
}

export function isTempleLanguage(value: unknown): value is TempleLanguage {
  return value === 'en' || value === 'ru' || value === 'de';
}

/**
 * Known public ritual labels. The dictionary already contains per-language
 * display copy; this table only translates labels that arrive from the server
 * as part of an existing public trace (never user text).
 */
export function templeRitualLabel(
  language: TempleLanguage,
  ritual: string
): string {
  const actions = TEMPLE_COPY[language].traceActions;
  const key = `${ritual.toUpperCase()}_LABEL`;
  return actions[key] ?? ritual;
}

/** Localized display text for an allowlisted system ritual event. */
export function templeRitualAction(
  language: TempleLanguage,
  ritual: string
): string {
  const actions = TEMPLE_COPY[language].traceActions;
  return actions[ritual.toUpperCase()] ?? actions.DEFAULT;
}
