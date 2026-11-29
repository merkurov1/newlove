import type { TempleLanguage, TempleRouteKey } from './config';

export type TempleMeta = {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
};

export type TempleCopy = {
  meta: Record<TempleRouteKey, TempleMeta>;
  nav: {
    world: string;
    temple: string;
    backToWorld: string;
    backToTemple: string;
    soundOn: string;
    soundOff: string;
    playAudio: string;
    pauseAudio: string;
    language: string;
    switchLanguage: string;
    fullPage: string;
    close: string;
    closeAbsolution: string;
    switchRitual: string;
    ritualSuffix: string;
  };
  sanctuary: {
    angel: string;
    demon: string;
    heartAlt: string;
    livingHeart: string;
    heartCaption: string;
    sanctuaryEyebrow: string;
    title: string;
    lede: string;
    ritualsTitle: string;
    ritualsNote: string;
    ritualNames: Record<'calm' | 'letitgo' | 'absolution' | 'cast', string>;
    ritualDescriptors: Record<'calm' | 'letitgo' | 'absolution' | 'cast', string>;
    vigils: {
      waking: string;
      resting: string;
      extinguished: string;
      supporters: (count: number) => string;
      supportersLabel: string;
      catchingUp: string;
      sparkReturns: (label: string) => string;
      tapToSend: string;
      tapHeart: string;
      sendSpark: string;
      heartAria: (state: {
        lifetime: string;
        supporters: string;
        vigil: string;
        instruction: string;
      }) => string;
      holding: string;
      sending: string;
      sent: string;
      cooldown: (label: string) => string;
      notReady: string;
      didNotReach: string;
      couldNotSend: string;
      lifetimeOffered: (count: number) => string;
      duration: (remainingMs: number) => string;
      lifetimeSuffix?: never;
    };
    tributeTitle: string;
    tributeNote: string;
    tributeCopy: string;
    supportTemple: string;
    supportAmountGroup: string;
    supportAmount: (amount: number) => string;
    supportAmountTitle: (amount: number) => string;
    opening: string;
    openingCheckout: string;
    checkoutNote: string;
    eachAmount: string;
    leftWithoutTrace: string;
    tracesTitle: string;
    tracesNote: (limit: number) => string;
    refresh: string;
    refreshAria: string;
    chronicles: string;
    chroniclesAria: string;
    tracesStale: string;
    tracesCatchUp: string;
    tracesOpening: string;
    tracesResting: string;
    tracesEmpty: string;
    latestTraces: string;
    chambersTitle: string;
    chambersNote: string;
    chambers: Record<
      | 'heritage'
      | 'media'
      | 'unframed'
      | 'flow'
      | 'flowIssues'
      | 'selection'
      | 'journal',
      string
    >;
    footerMark: string;
    /** Opens the existing Pierrot conversation from the Sanctuary altar. */
    pierrotCta: string;
    enterVigil: string;
    addToHome: {
      title: string;
      body: string;
      add: string;
      later: string;
    };
    eventLabels: Record<string, string>;
    traceActions: Record<string, string>;
    traceDefault: string;
    absolutionTrace: string;
  };
  ritualModal: {
    fullPage: string;
    backToTemple: string;
    close: string;
  };
  chronicles: {
    title: string;
    subtitle: string;
    close: string;
    memoryAria: string;
    ritualsKept: string;
    ritualsKeptNote: string;
    vigilSparks: string;
    vigilSparksNote: string;
    namedPilgrims: string;
    namedPilgrimsNote: string;
    live: string;
    refreshing: string;
    showName: string;
    stale: string;
    error: string;
    loading: string;
    empty: string;
    readOlder: string;
    readingOlder: string;
    newestOnWay: string;
    days: { today: string; yesterday: string };
  };
  support: {
    metaTitle: string;
    metaDescription: string;
    backToTemple: string;
    eyebrow: string;
    heading: string;
    lead: string;
    chooseAmount: string;
    customAria: string;
    customPlaceholder: string;
    continue: string;
    opening: string;
    status: string;
    invalidAmount: (min: string, max: string) => string;
    stripe: string;
    thanks: string;
    supportAmount: (amount: number) => string;
    supportAmountTitle: (amount: number) => string;
    checkoutError: string;
  };
  absolution: {
    metaTitle: string;
    metaDescription: string;
    title: string;
    subtitle: string;
    eyebrow: string;
    burdenLabel: string;
    burdenOptions: Record<
      'doomscroll' | 'envy' | 'crypto' | 'ai' | 'vanity' | 'wrath' | 'lust',
      string
    >;
    nameLabel: string;
    placeholder: string;
    privacy: string;
    button: string;
    processing: string;
    receiptHeader: string;
    receiptFooter: string;
    signature: string;
    save: string;
    saving: string;
    newConfession: string;
    certificateLabel: string;
    pilgrim: string;
    releasedBurden: string;
    balance: string;
    clear: string;
    absolved: string;
    idLabel: string;
    savedChronicle: string;
    keptWithYou: string;
    complete: string;
    saveErrorTitle: string;
    saveErrorMessage: string;
    heartAlt: string;
    ritualOfRelease: string;
    digitalTempleCertificate: string;
    issueDate: string;
    issueId: string;
  };
  vigil: {
    metaTitle: string;
    metaDescription: string;
    backToTemple: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    altarAria: string;
    angelAlt: string;
    sendSpark: string;
    sending: string;
    connectingTelegram: string;
    openingSignIn: string;
    reopenMiniApp: string;
    signInAgain: string;
    sparkReturns: (label: string) => string;
    lit: string;
    waiting: string;
    readingFlame: string;
    flameLit: string;
    flameWaiting: string;
    keepers: (count: number) => string;
    sparksAllTime: string;
    sharedFlame: string;
    candleKept: string;
    litBy: string;
    lastSpark: string;
    catchingUp: string;
    success: string;
    sent: string;
    didNotReach: string;
    nextSpark: (label: string) => string;
    sessionNeedsRefresh: string;
    sessionExpired: string;
    retry: string;
    signInToSpark: string;
    signInAgainShort: string;
    keepWatch: string;
    waitingTelegram: string;
    preparingIdentity: string;
    telegramError: string;
    telegramConfirmError: string;
    telegramSignInError: string;
    sessionExpiredSpark: string;
    tooManySparks: string;
    sparkTimeout: string;
    identityAria: string;
    footnote: string;
    share: {
      button: string;
      copied: string;
      failed: string;
      shared: string;
      title: string;
      excerpt: string;
    };
  };
  tribute: {
    metaTitle: string;
    metaDescription: string;
    backToTemple: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    amountTitle: string;
    customAmount: string;
    customPlaceholder: string;
    offer: string;
    opening: string;
    total: string;
    lastDonor: string;
    anonymous: string;
    return: {
      successTitle: string;
      cancelTitle: string;
      cancelBody: string;
      failedTitle: string;
      failedBody: string;
      verifyingTitle: string;
      verifyingBody: string;
      processingTitle: string;
      processingBody: string;
      delayedTitle: string;
      delayedBody: string;
      confirmedTitle: string;
      confirmedBody: string;
      missingRefTitle: string;
      missingRefBody: string;
    };
    errors: {
      checkout: string;
      amount: string;
      generic: string;
    };
    secureNote: string;
    publicIdentity: string;
    tributes24h: (total: string) => string;
    checkStatus: string;
    offerAgain: string;
    offeredTribute: (name: string) => string;
    customAria: string;
    enterAmount: string;
    verifying: string;
    openingCheckout: string;
    offerCta: (amount: string) => string;
    keepsOpen: string;
    thankLight: string;
    telegramFallback: string;
    openInBrowser: string;
    heartAria: string;
  };
  calm: {
    metaTitle: string;
    metaDescription: string;
    title: string;
    intro: string;
    aria: string;
    complete: string;
    stayWithHeart: (seconds: number) => string;
    enableMotion: string;
    motionUnavailable: string;
    waitForAngel: string;
    releaseHint: string;
    heartAlt: string;
    daemonAlt: string;
  };
  letitgo: {
    metaTitle: string;
    metaDescription: string;
    title: string;
    intro: string;
    released: (count: number) => string;
    releasedOne: string;
    heartsReleased: (count: number) => string;
    tapToRelease: string;
    releasing: string;
    tapHint: string;
    waitForAngel: string;
    releaseHint: string;
    angelAlt: string;
  };
};

/**
 * Shared hour/minute wording for the Vigil flame and the personal cooldown.
 * A zero or invalid duration is intentionally empty; each surface already has
 * its own "extinguished" / "not ready" copy for that state.
 */
function formatTempleDuration(
  remainingMs: number,
  language: TempleLanguage
): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return '';

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) {
    if (language === 'ru') {
      return minutes > 0 ? `${hours} ч ${minutes} мин` : `${hours} ч`;
    }
    if (language === 'de') {
      return minutes > 0
        ? `${hours} Std. ${minutes} Min.`
        : `${hours} Std.`;
    }
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  const safeMinutes = Math.max(1, minutes);

  if (language === 'ru') return `${safeMinutes} мин`;
  if (language === 'de') return `${safeMinutes} Min.`;
  return `${safeMinutes}m`;
}

export const TEMPLE_COPY = {
  en: {
    meta: {
      sanctuary: {
        title: 'The Sanctuary — Digital Temple | Merkurov Love',
        description:
          'A quiet digital temple of presence, ritual, and traces. Enter the Sanctuary and leave a trace.',
        ogTitle: 'The Sanctuary — Digital Temple',
        ogDescription: 'A quiet digital temple of presence, ritual, and traces.',
      },
      calm: {
        title: 'Keep Calm — Digital Temple | Merkurov Love',
        description:
          'Keep Calm is an interactive ritual for slowing down, breathing, and steadying a fragile heart inside the Heart & Angel world.',
        ogTitle: 'Keep Calm — Digital Temple',
        ogDescription: 'Slow down, breathe, and steady the heart.',
      },
      letitgo: {
        title: 'Let It Go — Digital Temple | Merkurov Love',
        description:
          'Let It Go is an interactive ritual for releasing a burden into the sky within the Heart & Angel world by Anton Merkurov.',
        ogTitle: 'Let It Go — Digital Temple',
        ogDescription: 'Release a burden into the sky.',
      },
      absolution: {
        title: 'Absolution — Digital Temple | Merkurov Love',
        description:
          'Release a digital burden and receive absolution in the Digital Temple: a ritual of letting go, lightness and freedom in the Heart & Angel world.',
        ogTitle: 'Absolution — Digital Temple',
        ogDescription: 'Release a digital burden and receive absolution.',
      },
      cast: {
        title: 'The Cast — A Reading of the Self | Merkurov Love',
        description:
          'The Cast is an interpretive ritual of self-reading inside the Digital Temple: ten questions, one archetype, and a private reading.',
        ogTitle: 'The Cast — A Reading of the Self',
        ogDescription: 'Ten questions. One archetype. A reading of the self.',
      },
      vigil: {
        title: 'Vigil — Digital Temple | Merkurov Love',
        description:
          'An angel keeps watch over a candle and lights the shared heart. Vigil is a digital ritual of presence, light, and guardianship inside the Heart & Angel Temple.',
        ogTitle: 'Vigil — Digital Temple',
        ogDescription: 'An angel keeps watch over a candle and lights the shared heart.',
      },
      tribute: {
        title: 'Tribute — Digital Temple | Merkurov Love',
        description:
          'Support the Digital Temple with a tribute. Choose an amount and continue to secure checkout, handled by Stripe.',
        ogTitle: 'Tribute — Digital Temple',
        ogDescription: 'Support the Digital Temple. Secure checkout, handled by Stripe.',
      },
      support: {
        title: 'Support the Temple — The Sanctuary | Merkurov Love',
        description: 'Choose an amount and continue to secure checkout. Payment is handled by Stripe.',
        ogTitle: 'Support the Temple — The Sanctuary',
        ogDescription: 'Choose an amount and continue to secure checkout.',
      },
    },
    nav: {
      world: 'World',
      temple: 'Temple',
      backToWorld: 'Back to World',
      backToTemple: 'Back to Temple',
      soundOn: 'Sound On',
      soundOff: 'Sound Off',
      playAudio: 'Play ambient audio',
      pauseAudio: 'Pause ambient audio',
      language: 'Language selection',
      switchLanguage: 'Choose the Temple language',
      fullPage: 'Full page ↗',
      close: 'Close',
      closeAbsolution: 'Close Absolution',
      switchRitual: 'Switch ritual',
      ritualSuffix: 'ritual',
    },
    sanctuary: {
      angel: 'Stained-glass Angel',
      demon: 'Stained-glass Demon',
      heartAlt: 'Shared Temple heart',
      livingHeart: 'The living heart',
      heartCaption: 'Vigil · Tap the heart to keep watch',
      sanctuaryEyebrow: 'THE SANCTUARY',
      title: 'Digital Temple',
      lede: 'A place to be present, to do something small, and to leave a mark.',
      ritualsTitle: 'Rituals',
      ritualsNote: 'Four gestures for what words cannot hold',
      ritualNames: {
        calm: 'Calm',
        letitgo: 'Let It Go',
        absolution: 'Absolution',
        cast: 'Cast',
      },
      ritualDescriptors: {
        calm: 'Stillness · Breathe',
        letitgo: 'Release · Ash',
        absolution: 'Confession · Lightness',
        cast: 'A question · Fate',
      },
      vigils: {
        waking: 'The Vigil is waking…',
        resting: 'The Vigil is resting',
        extinguished: 'Flame extinguished',
        supporters: (count) => `${count} ${count === 1 ? 'supporter' : 'supporters'}`,
        supportersLabel: 'Vigil supporters',
        catchingUp: 'The count is catching up',
        sparkReturns: (label) => `Spark returns in ${label}`,
        tapToSend: 'Tap to send a spark',
        tapHeart: 'Tap the heart to enter the Vigil',
        sendSpark: 'Send a spark to the Vigil heart.',
        heartAria: ({ lifetime, supporters, vigil, instruction }) =>
          `${lifetime ? `${lifetime}. ` : ''}${supporters} in the last 24 hours. ${vigil}. ${instruction}.`,
        holding: 'Keep holding to send your spark…',
        sending: 'Sending your spark…',
        sent: 'Spark received · added to the shared heart',
        cooldown: (label) => `Your next spark returns in ${label}.`,
        notReady: 'Your next spark is not ready yet.',
        didNotReach: 'The spark did not reach the heart. Please try again.',
        couldNotSend: 'The spark could not be sent. Please try again.',
        lifetimeOffered: (count) =>
          `${count} ${count === 1 ? 'spark' : 'sparks'} offered`,
        duration: (remainingMs) => formatTempleDuration(remainingMs, 'en'),
      },
      tributeTitle: 'Tribute',
      tributeNote: 'Direct support · secure checkout',
      tributeCopy: 'The Vigil keeps the flame. Tribute keeps the Temple open.',
      supportTemple: 'Support the Temple',
      supportAmountGroup: 'Support the Temple with a specific amount',
      supportAmount: (amount) => `Support the Temple with $${amount}`,
      supportAmountTitle: (amount) => `Continue to secure checkout for $${amount}`,
      opening: 'Opening…',
      openingCheckout: 'Opening secure checkout…',
      checkoutNote: 'Each amount opens secure checkout. You confirm the payment there.',
      eachAmount: 'Each amount opens secure checkout.',
      leftWithoutTrace: 'This visit stays between you and the Temple.',
      tracesTitle: 'Traces',
      tracesNote: (limit) => `The last ${limit} traces · newest first`,
      refresh: 'Refresh',
      refreshAria: 'Refresh the latest Temple traces',
      chronicles: 'Chronicles',
      chroniclesAria: 'Open full Chronicles',
      tracesStale: 'Showing the traces already received. ',
      tracesCatchUp: 'The chronicle will catch up shortly.',
      tracesOpening: 'The chronicle is opening…',
      tracesResting: 'The chronicle is resting for a moment.',
      tracesEmpty: 'No traces yet. The first ritual will leave a mark.',
      latestTraces: 'Latest ritual traces',
      chambersTitle: 'Chambers',
      chambersNote: 'A few rooms to wander through',
      chambers: {
        heritage: 'Heritage',
        media: 'Media Archive',
        unframed: 'Unframed',
        flow: 'Flow',
        flowIssues: 'Flow Issues',
        selection: 'Selection',
        journal: 'Journal',
      },
      footerMark: 'The Sanctuary · Digital Temple',
      pierrotCta: 'Speak with Pierrot',
      enterVigil: 'ENTER THE VIGIL',
      addToHome: {
        title: 'Add to Home',
        body: 'Keep the Temple one tap away.',
        add: 'Add',
        later: 'Not now',
      },
      eventLabels: {
        VIGIL: 'Vigil',
        VIGIL_SPARK: 'Vigil',
        ASH: 'Let It Go',
        CAST: 'Cast',
        ABSOLUTION: 'Absolution',
        TRIBUTE: 'Tribute',
        HEARTANDANGEL: 'Calm',
        MEDITATION: 'Calm',
        SILENCE: 'Calm',
        WHISPER: 'Whisper',
      },
      traceActions: {
        VIGIL: 'Kept watch at the Vigil',
        VIGIL_SPARK: 'Sent a Vigil spark',
        ASH: 'Released a burden',
        CAST: 'Cast an archetype',
        ABSOLUTION: 'Kept the Absolution ritual',
        TRIBUTE: 'Offered a tribute',
        MEDITATION: 'Found calm',
        SILENCE: 'Kept silence',
        HEARTANDANGEL: 'Held the heart',
        WHISPER: 'Left a whisper',
      },
      traceDefault: 'Kept a ritual',
      absolutionTrace: 'Completed the Absolution ritual.',
    },
    ritualModal: {
      fullPage: 'Full page ↗',
      backToTemple: '← Temple',
      close: 'Close',
    },
    chronicles: {
      title: 'Chronicles',
      subtitle: 'A living memory of public rituals',
      close: 'Close Chronicles',
      memoryAria: 'Temple memory in the last 30 days',
      ritualsKept: 'Rituals kept',
      ritualsKeptNote: 'In the last 30 days',
      vigilSparks: 'Vigil sparks',
      vigilSparksNote: 'Sent to the shared heart',
      namedPilgrims: 'Named pilgrims',
      namedPilgrimsNote: 'Only visitors who chose to be named',
      live: 'The chronicle is live.',
      refreshing: 'The chronicle refreshes as the Temple changes.',
      showName: 'Show my name next to future rituals. Off by default.',
      stale:
        'Showing the entries already received. The chronicle will catch up shortly.',
      error: 'The chronicle is resting for a moment. Please try again shortly.',
      loading: 'Opening the chronicle…',
      empty: 'The chronicle is still empty. The first ritual will open it.',
      readOlder: 'Read older entries',
      readingOlder: 'Reading older entries…',
      newestOnWay:
        'The newest entries are still on their way. The older ones remain here.',
      days: { today: 'Today', yesterday: 'Yesterday' },
    },
    support: {
      metaTitle: 'Support the Temple — The Sanctuary | Merkurov Love',
      metaDescription:
        'Choose an amount and continue to secure checkout. Payment is handled by Stripe.',
      backToTemple: 'Temple',
      eyebrow: 'THE SANCTUARY',
      heading: 'Support the Temple',
      lead: 'Choose an amount. Secure checkout opens right away; nothing is charged until you confirm it there.',
      chooseAmount: 'Choose an amount',
      customAria: 'Custom tribute amount in US dollars',
      customPlaceholder: 'Custom amount',
      continue: 'Continue',
      opening: 'Opening secure checkout…',
      status: 'Preset amounts open secure checkout right away.',
      invalidAmount: (min, max) => `Enter an amount between $${min} and $${max}.`,
      stripe:
        'Payment is handled securely by Stripe. Nothing is charged until you confirm it there.',
      thanks: 'Your tribute helps keep the Temple open. Thank you.',
      supportAmount: (amount) => `Support the Temple with $${amount}`,
      supportAmountTitle: (amount) => `Continue to secure checkout for $${amount}`,
      checkoutError: 'The secure checkout could not be opened. Please try again.',
    },
    absolution: {
      metaTitle: 'Absolution — Digital Temple | Merkurov Love',
      metaDescription:
        'Release a digital burden and receive absolution in the Digital Temple.',
      title: 'ABSOLUTION',
      subtitle: 'Set down what you carry. Leave lighter.',
      eyebrow: 'Ritual of release',
      burdenLabel: 'Your burden to release',
      burdenOptions: {
        doomscroll: 'Doomscrolling past 3 a.m.',
        envy: "Envy: following others' success too closely",
        crypto: 'Greed: checking the portfolio a hundred times a day',
        ai: 'Sloth: using AI to write love letters',
        vanity: 'Vanity: searching my own name',
        wrath: 'Wrath: arguing with strangers online',
        lust: 'Lust: watching strangers online',
      },
      nameLabel: 'Name on the certificate',
      placeholder: 'Your name',
      privacy:
        'Private by design: your name and burden stay on this certificate. Only the ceremony itself joins the public chronicle.',
      button: 'RECEIVE ABSOLUTION',
      processing: 'Setting the burden down…',
      receiptHeader: 'SANCTUARY OF LIGHT',
      receiptFooter: 'What you carried is set down.',
      signature: 'Pierrot, AI Chaplain',
      save: 'Save certificate',
      saving: 'Saving…',
      newConfession: 'Start a new absolution',
      certificateLabel: 'Digital Temple · Certificate',
      pilgrim: 'Pilgrim',
      releasedBurden: 'Released burden',
      balance: 'Balance',
      clear: 'Clear',
      absolved: 'Absolved',
      idLabel: 'ID',
      savedChronicle: 'Ceremony complete · kept in the chronicle',
      keptWithYou: 'Ceremony complete · this moment stays with you',
      complete: 'Ceremony complete',
      saveErrorTitle: 'Unable to save',
      saveErrorMessage: 'The certificate could not be saved. Please try again.',
      heartAlt: 'Temple heart',
      ritualOfRelease: 'Ritual of release',
      digitalTempleCertificate: 'Digital Temple · Certificate',
      issueDate: 'Date',
      issueId: 'ID',
    },
    vigil: {
      metaTitle: 'Vigil — Digital Temple | Merkurov Love',
      metaDescription:
        'An angel keeps watch over a candle and lights the shared heart. A digital ritual of presence and light.',
      backToTemple: 'Back to Temple',
      eyebrow: 'Heart & Angel · Digital Temple',
      title: 'Vigil',
      subtitle: 'An angel keeps watch over a candle. Your spark becomes its light.',
      altarAria: 'The angel, the candle, and the shared heart',
      angelAlt: 'Guardian angel keeping the candle',
      sendSpark: 'Send Spark',
      sending: 'Sending your spark…',
      connectingTelegram: 'Connecting Telegram…',
      openingSignIn: 'Opening sign in…',
      reopenMiniApp: 'Reopen the Mini App to send a spark',
      signInAgain: 'Sign in again to send a spark',
      sparkReturns: (label) => `Spark returns in ${label}`,
      lit: 'LIT',
      waiting: 'WAITING',
      readingFlame: 'Reading the flame…',
      flameLit: 'The heart is lit',
      flameWaiting: 'The heart is waiting',
      keepers: (count) => `${count} ${count === 1 ? 'keeper' : 'keepers'} · 24h`,
      sparksAllTime: 'sparks · all time',
      sharedFlame: 'Shared flame',
      candleKept: 'Candle kept',
      litBy: 'Heart lit by',
      lastSpark: 'Last spark from',
      catchingUp: 'The shared flame is catching up',
      success: 'Spark received · added to the shared heart',
      sent: 'Spark received · added to the shared heart',
      didNotReach: 'The spark did not reach the heart. Please try again.',
      nextSpark: (label) => `Your next spark returns in ${label}.`,
      sessionNeedsRefresh: 'Your Telegram session needs a refresh.',
      sessionExpired: 'Your session expired.',
      retry: 'Retry',
      signInToSpark: 'Sign in again to send a spark.',
      signInAgainShort: 'Sign in again',
      keepWatch: 'Keeping watch as',
      waitingTelegram: 'Waiting for Telegram to confirm your name…',
      preparingIdentity: 'Preparing your identity…',
      telegramError: 'We could not confirm your Telegram name. You can still keep watch.',
      telegramConfirmError: 'Telegram could not confirm your identity. Reopen this page from the Telegram bot, then tap Send Spark again.',
      telegramSignInError: 'Telegram sign-in could not be completed. Please try again.',
      sessionExpiredSpark: 'Your session expired. Sign in again to send a spark.',
      tooManySparks: 'Too many sparks right now. Please try again in a moment.',
      sparkTimeout: 'The spark took too long to reach the heart. Please try again.',
      identityAria: 'Vigil status',
      footnote: 'One candle. One heart. Keep the light alive another day.',
      share: {
        button: 'Share the Vigil',
        copied: 'Link copied',
        failed: 'Share unavailable',
        shared: 'Shared',
        title: 'A spark was sent in the Temple.',
        excerpt: 'Keep the Vigil with me.',
      },
    },
    tribute: {
      metaTitle: 'Tribute — Digital Temple | Merkurov Love',
      metaDescription:
        'Support the Digital Temple with a tribute. Secure checkout, handled by Stripe.',
      backToTemple: 'Back to Temple',
      eyebrow: 'Heart & Angel · Digital Temple',
      title: 'Tribute',
      subtitle: 'Support the Digital Temple. Choose an amount and continue to secure checkout.',
      amountTitle: 'Choose an amount',
      customAmount: 'Custom amount',
      customPlaceholder: 'Custom amount',
      offer: 'Offer',
      opening: 'Opening…',
      total: 'Total tributes',
      lastDonor: 'Last tribute',
      anonymous: 'Anonymous',
      return: {
        successTitle: 'Confirming your tribute',
        cancelTitle: 'Checkout closed',
        cancelBody: 'Nothing was charged. You can offer again whenever you wish.',
        failedTitle: 'Payment not confirmed',
        failedBody: 'We could not confirm this payment. Nothing was recorded as a tribute.',
        verifyingTitle: 'Confirming your tribute',
        verifyingBody:
          'Checking the payment directly with Stripe. Returning to this page alone does not confirm it.',
        processingTitle: 'Awaiting confirmation',
        processingBody:
          'No payment has been confirmed yet. If you completed it, confirmation may take a moment. If you cancelled, nothing was charged.',
        delayedTitle: 'Confirmation delayed',
        delayedBody:
          'We could not reach the Temple to confirm the payment. You can check again without paying twice.',
        confirmedTitle: 'Tribute received',
        confirmedBody: 'Thank you. The light stays on.',
        missingRefTitle: 'Payment not confirmed',
        missingRefBody:
          'The return link did not include a checkout reference. No tribute was recorded.',
      },
      errors: {
        checkout: 'The secure checkout could not be opened. Please try again.',
        amount: 'Choose a valid amount.',
        generic: 'Something went wrong. Please try again.',
      },
      secureNote:
        'Payment is handled securely by Stripe. Nothing is charged until you confirm it there.',
      publicIdentity: 'Show my name next to this tribute.',
      tributes24h: (total) => `Tributes in the last 24 hours: $${total}`,
      checkStatus: 'Check payment status',
      offerAgain: 'Offer again',
      offeredTribute: (name) => `${name} offered a tribute`,
      customAria: 'Custom tribute amount',
      enterAmount: 'ENTER AMOUNT',
      verifying: 'Verifying…',
      openingCheckout: 'Opening checkout…',
      offerCta: (amount) => `Offer $${amount} for the Temple`,
      keepsOpen: 'Your tribute keeps the Temple open.',
      thankLight: 'Thank you for tending the light.',
      telegramFallback:
        'Card and wallet payments do not work inside Telegram’s browser. Your checkout is saved.',
      openInBrowser: 'Open checkout in browser',
      heartAria: 'The shared heart',
    },
    calm: {
      metaTitle: 'Keep Calm — Digital Temple | Merkurov Love',
      metaDescription:
        'Keep Calm is an interactive ritual for slowing down, breathing, and steadying a fragile heart inside the Heart & Angel world.',
      title: 'Keep Calm',
      intro: 'Hold the heart gently, breathe, and find a moment of calm inside the Heart & Angel world.',
      aria: 'Keep Calm scene. Nudge the floating heart with Enter or Space.',
      complete: 'Calm complete · the ritual is kept',
      stayWithHeart: (seconds) =>
        `Stay with the heart for ${seconds} seconds to complete the ritual`,
      enableMotion: 'Enable motion',
      motionUnavailable: 'Motion control is unavailable. Touch the heart instead.',
      waitForAngel: 'Wait for the angel…',
      releaseHint: 'Tap to let go',
      heartAlt: 'Keep Calm — Heart & Angel',
      daemonAlt: 'Keep Calm — Daemon',
    },
    letitgo: {
      metaTitle: 'Let It Go — Digital Temple | Merkurov Love',
      metaDescription:
        'Let It Go is an interactive ritual for releasing a burden into the sky within the Heart & Angel world.',
      title: 'Let It Go — Heart & Angel ritual',
      intro: 'Release a burden into the sky and make room for lightness.',
      released: (count) => `Released ${count} ${count === 1 ? 'burden' : 'burdens'} into the sky.`,
      releasedOne: '1 heart released',
      heartsReleased: (count) =>
        `${count} ${count === 1 ? 'heart' : 'hearts'} released`,
      tapToRelease: 'Tap the angel to release a burden',
      waitForAngel: 'Wait for the angel…',
      releaseHint: 'Tap to let go',
      releasing: 'Angel is releasing the heart. Please wait.',
      tapHint: 'Release a burden with the angel',
      angelAlt: 'Let It Go Angel',
    },
  },
  ru: {
    meta: {
      sanctuary: {
        title: 'Святилище — Цифровой храм | Merkurov Love',
        description:
          'Тихий цифровой храм присутствия, ритуала и следов. Войдите в Святилище и оставьте след.',
        ogTitle: 'Святилище — Цифровой храм',
        ogDescription: 'Тихий цифровой храм присутствия, ритуала и следов.',
      },
      calm: {
        title: 'Обрести покой — Цифровой храм | Merkurov Love',
        description:
          '«Обрести покой» — интерактивный ритуал, чтобы замедлиться, дышать и успокоить хрупкое сердце в мире Heart & Angel.',
        ogTitle: 'Обрести покой — Цифровой храм',
        ogDescription: 'Замедлитесь, дышите и успокойте сердце.',
      },
      letitgo: {
        title: 'Отпустить — Цифровой храм | Merkurov Love',
        description:
          '«Отпустить» — интерактивный ритуал, чтобы отпустить груз в небо в мире Heart & Angel Антона Меркурова.',
        ogTitle: 'Отпустить — Цифровой храм',
        ogDescription: 'Отпустите груз в небо.',
      },
      absolution: {
        title: 'Отпущение — Цифровой храм | Merkurov Love',
        description:
          'Отпустите цифровое бремя и получите отпущение в Цифровом храме: ритуал освобождения, легкости и свободы в мире Heart & Angel.',
        ogTitle: 'Отпущение — Цифровой храм',
        ogDescription: 'Отпустите цифровое бремя и получите отпущение.',
      },
      cast: {
        title: 'Каст — прочтение себя | Merkurov Love',
        description:
          'Каст — интерпретирующий ритуал самопознания в Цифровом храме: десять вопросов, один архетип и приватное прочтение.',
        ogTitle: 'Каст — прочтение себя',
        ogDescription: 'Десять вопросов. Один архетип. Прочтение себя.',
      },
      vigil: {
        title: 'Бдение — Цифровой храм | Merkurov Love',
        description:
          'Ангел хранит свечу и зажигает общее сердце. Бдение — цифровой ритуал присутствия, света и заботы в храме Heart & Angel.',
        ogTitle: 'Бдение — Цифровой храм',
        ogDescription: 'Ангел хранит свечу и зажигает общее сердце.',
      },
      tribute: {
        title: 'Дар — Цифровой храм | Merkurov Love',
        description:
          'Поддержите Цифровой храм даром. Выберите сумму и перейдите к безопасной оплате через Stripe.',
        ogTitle: 'Дар — Цифровой храм',
        ogDescription: 'Поддержите Цифровой храм. Безопасная оплата через Stripe.',
      },
      support: {
        title: 'Поддержать храм — Святилище | Merkurov Love',
        description:
          'Выберите сумму и перейдите к безопасной оплате. Платеж обрабатывается Stripe.',
        ogTitle: 'Поддержать храм — Святилище',
        ogDescription: 'Выберите сумму и перейдите к безопасной оплате.',
      },
    },
    nav: {
      world: 'Мир',
      temple: 'Храм',
      backToWorld: 'Назад в Мир',
      backToTemple: 'Назад в Храм',
      soundOn: 'Звук включен',
      soundOff: 'Звук выключен',
      playAudio: 'Включить фоновый звук',
      pauseAudio: 'Приостановить фоновый звук',
      language: 'Выбор языка',
      switchLanguage: 'Выберите язык храма',
      fullPage: 'На всю страницу ↗',
      close: 'Закрыть',
      closeAbsolution: 'Закрыть отпущение',
      switchRitual: 'Выбрать ритуал',
      ritualSuffix: 'ритуал',
    },
    sanctuary: {
      angel: 'Витражный ангел',
      demon: 'Витражный демон',
      heartAlt: 'Общее сердце храма',
      livingHeart: 'Живое сердце',
      heartCaption: 'Бдение · Коснитесь сердца, чтобы хранить огонь',
      sanctuaryEyebrow: 'СВЯТИЛИЩЕ',
      title: 'Цифровой храм',
      lede: 'Место, где можно быть здесь, сделать что-то небольшое и оставить след.',
      ritualsTitle: 'Ритуалы',
      ritualsNote: 'Четыре жеста для того, что не выразить словами',
      ritualNames: {
        calm: 'Покой',
        letitgo: 'Отпустить',
        absolution: 'Отпущение',
        cast: 'Каст',
      },
      ritualDescriptors: {
        calm: 'Тишина · Дыхание',
        letitgo: 'Освобождение · Пепел',
        absolution: 'Исповедь · Легкость',
        cast: 'Вопрос · Судьба',
      },
      vigils: {
        waking: 'Бдение пробуждается…',
        resting: 'Бдение отдыхает',
        extinguished: 'Огонь погас',
        supporters: (count) => {
          const mod10 = count % 10;
          const mod100 = count % 100;
          const word =
            mod10 === 1 && mod100 !== 11
              ? 'хранитель'
              : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
                ? 'хранителя'
                : 'хранителей';
          return `${count} ${word}`;
        },
        supportersLabel: 'Хранители бдения',
        catchingUp: 'Счет догоняет',
        sparkReturns: (label) => `Искра вернется через ${label}`,
        tapToSend: 'Коснитесь, чтобы послать искру',
        tapHeart: 'Коснитесь сердца, чтобы войти в Бдение',
        sendSpark: 'Пошлите искру сердцу Бдения.',
        heartAria: ({ lifetime, supporters, vigil, instruction }) =>
          `${lifetime ? `${lifetime}. ` : ''}${supporters} за последние 24 часа. ${vigil}. ${instruction}.`,
        holding: 'Удерживайте, чтобы послать искру…',
        sending: 'Посылаем вашу искру…',
        sent: 'Искра получена · добавлена к общему сердцу',
        cooldown: (label) => `Следующая искра вернется через ${label}.`,
        notReady: 'Следующая искра еще не готова.',
        didNotReach: 'Искра не достигла сердца. Попробуйте еще раз.',
        couldNotSend: 'Не удалось послать искру. Попробуйте еще раз.',
        lifetimeOffered: (count) => `Предложено искр: ${count}`,
        duration: (remainingMs) => formatTempleDuration(remainingMs, 'ru'),
      },
      tributeTitle: 'Дар',
      tributeNote: 'Прямая поддержка · безопасная оплата',
      tributeCopy: 'Бдение хранит огонь. Дар хранит двери Храма открытыми.',
      supportTemple: 'Поддержать храм',
      supportAmountGroup: 'Поддержать храм конкретной суммой',
      supportAmount: (amount) => `Поддержать храм на $${amount}`,
      supportAmountTitle: (amount) => `Перейти к безопасной оплате на $${amount}`,
      opening: 'Открываем…',
      openingCheckout: 'Открываем безопасную оплату…',
      checkoutNote: 'Каждая сумма открывает безопасную оплату. Платеж вы подтверждаете там.',
      eachAmount: 'Каждая сумма открывает безопасную оплату.',
      leftWithoutTrace: 'Это посещение останется между вами и Храмом.',
      tracesTitle: 'Следы',
      tracesNote: (limit) => `Последние ${limit} следов · сначала новые`,
      refresh: 'Обновить',
      refreshAria: 'Обновить последние следы храма',
      chronicles: 'Хроники',
      chroniclesAria: 'Открыть полные Хроники',
      tracesStale: 'Показаны уже полученные следы. ',
      tracesCatchUp: 'Хроника скоро догонит.',
      tracesOpening: 'Хроника открывается…',
      tracesResting: 'Хроника отдыхает.',
      tracesEmpty: 'Следов пока нет. Первый ритуал оставит отметку.',
      latestTraces: 'Последние следы ритуалов',
      chambersTitle: 'Залы',
      chambersNote: 'Несколько комнат, по которым можно пройти',
      chambers: {
        heritage: 'Наследие',
        media: 'Медиаархив',
        unframed: 'Unframed',
        flow: 'Flow',
        flowIssues: 'Проблемы Flow',
        selection: 'Избранное',
        journal: 'Журнал',
      },
      footerMark: 'Святилище · Цифровой храм',
      pierrotCta: 'Поговорить с Пьеро',
      enterVigil: 'ВОЙТИ В БДЕНИЕ',
      addToHome: {
        title: 'Добавить на экран',
        body: 'Храм всегда в одном касании.',
        add: 'Добавить',
        later: 'Не сейчас',
      },
      eventLabels: {
        VIGIL: 'Бдение',
        VIGIL_SPARK: 'Бдение',
        ASH: 'Отпустить',
        CAST: 'Каст',
        ABSOLUTION: 'Отпущение',
        TRIBUTE: 'Дар',
        HEARTANDANGEL: 'Покой',
        MEDITATION: 'Покой',
        SILENCE: 'Покой',
        WHISPER: 'Шепот',
      },
      traceActions: {
        VIGIL: 'Хранил огонь в Бдении',
        VIGIL_SPARK: 'Послал искру Бдения',
        ASH: 'Отпустил бремя',
        CAST: 'Бросил архетип',
        ABSOLUTION: 'Прошел ритуал Отпущения',
        TRIBUTE: 'Принес дар',
        MEDITATION: 'Обрел покой',
        SILENCE: 'Хранил тишину',
        HEARTANDANGEL: 'Держал сердце',
        WHISPER: 'Оставил шепот',
      },
      traceDefault: 'Совершил ритуал',
      absolutionTrace: 'Завершил ритуал Отпущения.',
    },
    ritualModal: {
      fullPage: 'На всю страницу ↗',
      backToTemple: '← Храм',
      close: 'Закрыть',
    },
    chronicles: {
      title: 'Хроники',
      subtitle: 'Живая память публичных ритуалов',
      close: 'Закрыть Хроники',
      memoryAria: 'Память храма за последние 30 дней',
      ritualsKept: 'Совершено ритуалов',
      ritualsKeptNote: 'За последние 30 дней',
      vigilSparks: 'Искры Бдения',
      vigilSparksNote: 'Посланы общему сердцу',
      namedPilgrims: 'Именованные путники',
      namedPilgrimsNote: 'Только те, кто выбрал быть названным',
      live: 'Хроника живет.',
      refreshing: 'Хроника обновляется вместе с Храмом.',
      showName: 'Показывать мое имя рядом с будущими ритуалами. По умолчанию выключено.',
      stale: 'Показаны уже полученные записи. Хроника скоро догонит.',
      error: 'Хроника отдыхает. Попробуйте чуть позже.',
      loading: 'Хроника открывается…',
      empty: 'Хроника пока пуста. Ее откроет первый ритуал.',
      readOlder: 'Читать более ранние записи',
      readingOlder: 'Читаем более ранние записи…',
      newestOnWay: 'Новые записи еще в пути. Более ранние остаются здесь.',
      days: { today: 'Сегодня', yesterday: 'Вчера' },
    },
    support: {
      metaTitle: 'Поддержать храм — Святилище | Merkurov Love',
      metaDescription:
        'Выберите сумму и перейдите к безопасной оплате. Платеж обрабатывается Stripe.',
      backToTemple: 'Храм',
      eyebrow: 'СВЯТИЛИЩЕ',
      heading: 'Поддержать храм',
      lead: 'Выберите сумму. Безопасная оплата откроется сразу; списание произойдет только после вашего подтверждения.',
      chooseAmount: 'Выберите сумму',
      customAria: 'Своя сумма дара в долларах США',
      customPlaceholder: 'Своя сумма',
      continue: 'Продолжить',
      opening: 'Открываем безопасную оплату…',
      status: 'Готовые суммы сразу открывают безопасную оплату.',
      invalidAmount: (min, max) => `Введите сумму от $${min} до $${max}.`,
      stripe:
        'Платеж безопасно обрабатывается Stripe. Списание произойдет только после вашего подтверждения.',
      thanks: 'Ваш дар помогает храму оставаться открытым. Спасибо.',
      supportAmount: (amount) => `Поддержать храм на $${amount}`,
      supportAmountTitle: (amount) => `Перейти к безопасной оплате на $${amount}`,
      checkoutError: 'Не удалось открыть безопасную оплату. Попробуйте еще раз.',
    },
    absolution: {
      metaTitle: 'Отпущение — Цифровой храм | Merkurov Love',
      metaDescription:
        'Отпустите цифровое бремя и получите отпущение в Цифровом храме.',
      title: 'ОТПУЩЕНИЕ',
      subtitle: 'Оставьте то, что несете. Уходите легче.',
      eyebrow: 'Ритуал освобождения',
      burdenLabel: 'Ваше бремя для освобождения',
      burdenOptions: {
        doomscroll: 'Думскроллинг после трех ночи',
        envy: 'Зависть: слишком пристально следить за чужим успехом',
        crypto: 'Жадность: проверять портфель сто раз в день',
        ai: 'Лень: писать любовные письма с помощью ИИ',
        vanity: 'Тщеславие: искать собственное имя',
        wrath: 'Гнев: спорить с незнакомцами в сети',
        lust: 'Похоть: подглядывать за незнакомцами в сети',
      },
      nameLabel: 'Имя на сертификате',
      placeholder: 'Ваше имя',
      privacy:
        'Приватность по замыслу: ваше имя и бремя остаются на этом сертификате. В публичную хронику попадает только сам обряд.',
      button: 'ПОЛУЧИТЬ ОТПУЩЕНИЕ',
      processing: 'Оставляем бремя…',
      receiptHeader: 'СВЯТИЛИЩЕ СВЕТА',
      receiptFooter: 'То, что вы несли, оставлено.',
      signature: 'Пьеро, ИИ-капеллан',
      save: 'Сохранить сертификат',
      saving: 'Сохраняем…',
      newConfession: 'Начать новое отпущение',
      certificateLabel: 'Цифровой храм · Сертификат',
      pilgrim: 'Путник',
      releasedBurden: 'Отпущенное бремя',
      balance: 'Баланс',
      clear: 'Чисто',
      absolved: 'Отпущено',
      idLabel: 'ID',
      savedChronicle: 'Обряд завершен · сохранен в хронике',
      keptWithYou: 'Обряд завершен · этот миг останется с вами',
      complete: 'Обряд завершен',
      saveErrorTitle: 'Не удалось сохранить',
      saveErrorMessage: 'Сертификат не удалось сохранить. Попробуйте еще раз.',
      heartAlt: 'Сердце храма',
      ritualOfRelease: 'Ритуал освобождения',
      digitalTempleCertificate: 'Цифровой храм · Сертификат',
      issueDate: 'Дата',
      issueId: 'ID',
    },
    vigil: {
      metaTitle: 'Бдение — Цифровой храм | Merkurov Love',
      metaDescription:
        'Ангел хранит свечу и зажигает общее сердце. Цифровой ритуал присутствия и света.',
      backToTemple: 'Назад в Храм',
      eyebrow: 'Heart & Angel · Цифровой храм',
      title: 'Бдение',
      subtitle: 'Ангел хранит свечу. Ваша искра становится ее светом.',
      altarAria: 'Ангел, свеча и общее сердце',
      angelAlt: 'Ангел-хранитель у свечи',
      sendSpark: 'Послать искру',
      sending: 'Посылаем искру…',
      connectingTelegram: 'Подключаем Telegram…',
      openingSignIn: 'Открываем вход…',
      reopenMiniApp: 'Откройте Mini App заново, чтобы послать искру',
      signInAgain: 'Войдите снова, чтобы послать искру',
      sparkReturns: (label) => `Искра вернется через ${label}`,
      lit: 'ГОРИТ',
      waiting: 'ЖДЕТ',
      readingFlame: 'Читаем пламя…',
      flameLit: 'Сердце горит',
      flameWaiting: 'Сердце ждет',
      keepers: (count) => {
        const mod10 = count % 10;
        const mod100 = count % 100;
        const word =
          mod10 === 1 && mod100 !== 11
            ? 'хранитель'
            : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
              ? 'хранителя'
              : 'хранителей';
        return `${count} ${word} · 24 ч`;
      },
      sparksAllTime: 'искр · за все время',
      sharedFlame: 'Общее пламя',
      candleKept: 'Свеча хранима',
      litBy: 'Сердце зажег',
      lastSpark: 'Последняя искра от',
      catchingUp: 'Общее пламя догоняет',
      success: 'Искра получена · добавлена к общему сердцу',
      sent: 'Искра получена · добавлена к общему сердцу',
      didNotReach: 'Искра не достигла сердца. Попробуйте еще раз.',
      nextSpark: (label) => `Следующая искра вернется через ${label}.`,
      sessionNeedsRefresh: 'Сессия Telegram требует обновления.',
      sessionExpired: 'Ваша сессия истекла.',
      retry: 'Повторить',
      signInToSpark: 'Войдите снова, чтобы послать искру.',
      signInAgainShort: 'Войти снова',
      keepWatch: 'Хранит огонь как',
      waitingTelegram: 'Ждем, пока Telegram подтвердит ваше имя…',
      preparingIdentity: 'Готовим вашу личность…',
      telegramError: 'Не удалось подтвердить ваше имя в Telegram. Вы все равно можете хранить огонь.',
      telegramConfirmError: 'Telegram не смог подтвердить вашу личность. Откройте страницу заново из бота Telegram и снова нажмите «Послать искру».',
      telegramSignInError: 'Не удалось завершить вход через Telegram. Попробуйте еще раз.',
      sessionExpiredSpark: 'Сессия истекла. Войдите снова, чтобы послать искру.',
      tooManySparks: 'Слишком много искр подряд. Попробуйте через минуту.',
      sparkTimeout: 'Искра слишком долго шла к сердцу. Попробуйте еще раз.',
      identityAria: 'Состояние Бдения',
      footnote: 'Одна свеча. Одно сердце. Сохраните свет еще на один день.',
      share: {
        button: 'Поделиться Бдением',
        copied: 'Ссылка скопирована',
        failed: 'Поделиться не удалось',
        shared: 'Отправлено',
        title: 'В Храме зажглась искра.',
        excerpt: 'Храните Бдение со мной.',
      },
    },
    tribute: {
      metaTitle: 'Дар — Цифровой храм | Merkurov Love',
      metaDescription:
        'Поддержите Цифровой храм даром. Безопасная оплата через Stripe.',
      backToTemple: 'Назад в Храм',
      eyebrow: 'Heart & Angel · Цифровой храм',
      title: 'Дар',
      subtitle: 'Поддержите Цифровой храм. Выберите сумму и перейдите к безопасной оплате.',
      amountTitle: 'Выберите сумму',
      customAmount: 'Своя сумма',
      customPlaceholder: 'Своя сумма',
      offer: 'Принести дар',
      opening: 'Открываем…',
      total: 'Всего даров',
      lastDonor: 'Последний дар',
      anonymous: 'Аноним',
      return: {
        successTitle: 'Подтверждаем ваш дар',
        cancelTitle: 'Оплата закрыта',
        cancelBody: 'Списание не произведено. Вы можете принести дар снова, когда захотите.',
        failedTitle: 'Платеж не подтвержден',
        failedBody: 'Не удалось подтвердить платеж. Дар не был записан.',
        verifyingTitle: 'Подтверждаем ваш дар',
        verifyingBody:
          'Проверяем платеж напрямую в Stripe. Возврат на эту страницу сам по себе не подтверждает оплату.',
        processingTitle: 'Ждем подтверждения',
        processingBody:
          'Платеж пока не подтвержден. Если вы его завершили, подтверждение может занять немного времени. Если вы отменили оплату, списания не было.',
        delayedTitle: 'Подтверждение задерживается',
        delayedBody:
          'Не удалось связаться с Храмом, чтобы подтвердить платеж. Вы можете проверить снова, не оплачивая дважды.',
        confirmedTitle: 'Дар получен',
        confirmedBody: 'Спасибо. Свет остается.',
        missingRefTitle: 'Платеж не подтвержден',
        missingRefBody:
          'В ссылке возврата не было идентификатора платежа. Дар не был записан.',
      },
      errors: {
        checkout: 'Не удалось открыть безопасную оплату. Попробуйте еще раз.',
        amount: 'Выберите корректную сумму.',
        generic: 'Что-то пошло не так. Попробуйте еще раз.',
      },
      secureNote:
        'Платеж безопасно обрабатывается Stripe. Списание произойдет только после вашего подтверждения.',
      publicIdentity: 'Показать мое имя рядом с этим даром.',
      tributes24h: (total) => `Дары за последние 24 часа: $${total}`,
      checkStatus: 'Проверить статус платежа',
      offerAgain: 'Принести дар снова',
      offeredTribute: (name) => `${name} принес дар`,
      customAria: 'Своя сумма дара',
      enterAmount: 'ВВЕДИТЕ СУММУ',
      verifying: 'Проверяем…',
      openingCheckout: 'Открываем оплату…',
      offerCta: (amount) => `Принести $${amount} храму`,
      keepsOpen: 'Ваш дар помогает храму оставаться открытым.',
      thankLight: 'Спасибо, что храните свет.',
      telegramFallback:
        'Оплата картой и кошельком не работает внутри браузера Telegram. Ваш платеж сохранен.',
      openInBrowser: 'Открыть оплату в браузере',
      heartAria: 'Общее сердце',
    },
    calm: {
      metaTitle: 'Обрести покой — Цифровой храм | Merkurov Love',
      metaDescription:
        '«Обрести покой» — интерактивный ритуал, чтобы замедлиться, дышать и успокоить хрупкое сердце.',
      title: 'Обрести покой',
      intro: 'Держите сердце бережно, дышите и найдите минуту покоя в мире Heart & Angel.',
      aria: 'Сцена «Обрести покой». Сдвиньте парящее сердце клавишами Enter или пробел.',
      complete: 'Покой обретен · ритуал сохранен',
      stayWithHeart: (seconds) =>
        `Побудьте с сердцем ${seconds} секунд, чтобы завершить ритуал`,
      enableMotion: 'Включить движение',
      motionUnavailable: 'Управление движением недоступно. Коснитесь сердца.',
      waitForAngel: 'Подождите ангела…',
      releaseHint: 'Коснитесь, чтобы отпустить',
      heartAlt: 'Обрести покой — Heart & Angel',
      daemonAlt: 'Обрести покой — Демон',
    },
    letitgo: {
      metaTitle: 'Отпустить — Цифровой храм | Merkurov Love',
      metaDescription:
        '«Отпустить» — интерактивный ритуал, чтобы отпустить груз в небо в мире Heart & Angel.',
      title: 'Отпустить — ритуал Heart & Angel',
      intro: 'Отпустите груз в небо и освободите место для легкости.',
      released: (count) => `Отпущено в небо: ${count}.`,
      releasedOne: '1 сердце отпущено',
      heartsReleased: (count) =>
        `${count} ${count === 1 ? 'сердце отпущено' : 'сердец отпущено'}`,
      tapToRelease: 'Коснитесь ангела, чтобы отпустить груз',
      waitForAngel: 'Подождите ангела…',
      releaseHint: 'Коснитесь, чтобы отпустить',
      releasing: 'Ангел отпускает сердце. Подождите.',
      tapHint: 'Отпустите груз вместе с ангелом',
      angelAlt: 'Ангел «Отпустить»',
    },
  },
  de: {
    meta: {
      sanctuary: {
        title: 'Das Heiligtum — Digitaler Tempel | Merkurov Love',
        description:
          'Ein stiller digitaler Tempel der Gegenwart, des Rituals und der Spuren. Betreten Sie das Heiligtum und hinterlassen Sie eine Spur.',
        ogTitle: 'Das Heiligtum — Digitaler Tempel',
        ogDescription: 'Ein stiller digitaler Tempel der Gegenwart, des Rituals und der Spuren.',
      },
      calm: {
        title: 'Ruhe finden — Digitaler Tempel | Merkurov Love',
        description:
          'Ruhe finden ist ein interaktives Ritual zum Innehalten, Atmen und Beruhigen eines zerbrechlichen Herzens in der Welt von Heart & Angel.',
        ogTitle: 'Ruhe finden — Digitaler Tempel',
        ogDescription: 'Innehalten, atmen und das Herz beruhigen.',
      },
      letitgo: {
        title: 'Loslassen — Digitaler Tempel | Merkurov Love',
        description:
          'Loslassen ist ein interaktives Ritual, um eine Last in den Himmel freizugeben, in der Welt von Heart & Angel von Anton Merkurov.',
        ogTitle: 'Loslassen — Digitaler Tempel',
        ogDescription: 'Eine Last in den Himmel freigeben.',
      },
      absolution: {
        title: 'Absolution — Digitaler Tempel | Merkurov Love',
        description:
          'Legen Sie eine digitale Last ab und empfangen Sie Absolution im Digitalen Tempel: ein Ritual des Loslassens, der Leichtigkeit und Freiheit.',
        ogTitle: 'Absolution — Digitaler Tempel',
        ogDescription: 'Eine digitale Last ablegen und Absolution empfangen.',
      },
      cast: {
        title: 'Der Wurf — Eine Lesung des Selbst | Merkurov Love',
        description:
          'Der Wurf ist ein deutendes Ritual der Selbsterkenntnis im Digitalen Tempel: zehn Fragen, ein Archetyp und eine private Lesung.',
        ogTitle: 'Der Wurf — Eine Lesung des Selbst',
        ogDescription: 'Zehn Fragen. Ein Archetyp. Eine Lesung des Selbst.',
      },
      vigil: {
        title: 'Vigil — Digitaler Tempel | Merkurov Love',
        description:
          'Ein Engel wacht über einer Kerze und entzündet das gemeinsame Herz. Vigil ist ein digitales Ritual der Gegenwart, des Lichts und der Obhut.',
        ogTitle: 'Vigil — Digitaler Tempel',
        ogDescription: 'Ein Engel wacht über einer Kerze und entzündet das gemeinsame Herz.',
      },
      tribute: {
        title: 'Tribut — Digitaler Tempel | Merkurov Love',
        description:
          'Unterstützen Sie den Digitalen Tempel mit einem Tribut. Wählen Sie einen Betrag und fahren Sie mit der sicheren Zahlung über Stripe fort.',
        ogTitle: 'Tribut — Digitaler Tempel',
        ogDescription: 'Unterstützen Sie den Digitalen Tempel. Sichere Zahlung über Stripe.',
      },
      support: {
        title: 'Den Tempel unterstützen — Das Heiligtum | Merkurov Love',
        description:
          'Wählen Sie einen Betrag und fahren Sie mit der sicheren Zahlung fort. Die Zahlung wird von Stripe abgewickelt.',
        ogTitle: 'Den Tempel unterstützen — Das Heiligtum',
        ogDescription: 'Wählen Sie einen Betrag und fahren Sie mit der sicheren Zahlung fort.',
      },
    },
    nav: {
      world: 'Welt',
      temple: 'Tempel',
      backToWorld: 'Zurück zur Welt',
      backToTemple: 'Zurück zum Tempel',
      soundOn: 'Ton an',
      soundOff: 'Ton aus',
      playAudio: 'Hintergrundton einschalten',
      pauseAudio: 'Hintergrundton pausieren',
      language: 'Sprachauswahl',
      switchLanguage: 'Sprache des Tempels wählen',
      fullPage: 'Ganze Seite ↗',
      close: 'Schließen',
      closeAbsolution: 'Absolution schließen',
      switchRitual: 'Ritual wechseln',
      ritualSuffix: 'Ritual',
    },
    sanctuary: {
      angel: 'Glasengel',
      demon: 'Glasdämon',
      heartAlt: 'Gemeinsames Herz des Tempels',
      livingHeart: 'Das lebendige Herz',
      heartCaption: 'Vigil · Berühren Sie das Herz, um zu wachen',
      sanctuaryEyebrow: 'DAS HEILIGTUM',
      title: 'Digitaler Tempel',
      lede: 'Ein Ort, um gegenwärtig zu sein, etwas Kleines zu tun und eine Spur zu hinterlassen.',
      ritualsTitle: 'Rituale',
      ritualsNote: 'Vier Gesten für das, was Worte nicht halten',
      ritualNames: {
        calm: 'Ruhe',
        letitgo: 'Loslassen',
        absolution: 'Absolution',
        cast: 'Der Wurf',
      },
      ritualDescriptors: {
        calm: 'Stille · Atem',
        letitgo: 'Befreiung · Asche',
        absolution: 'Beichte · Leichtigkeit',
        cast: 'Eine Frage · Schicksal',
      },
      vigils: {
        waking: 'Die Vigil erwacht…',
        resting: 'Die Vigil ruht',
        extinguished: 'Flamme erloschen',
        supporters: (count) => `${count} ${count === 1 ? 'Hüter' : 'Hüter'}`,
        supportersLabel: 'Hüter der Vigil',
        catchingUp: 'Die Zählung holt auf',
        sparkReturns: (label) => `Der Funke kehrt in ${label} zurück`,
        tapToSend: 'Berühren, um einen Funken zu senden',
        tapHeart: 'Berühren Sie das Herz, um die Vigil zu betreten',
        sendSpark: 'Senden Sie einen Funken an das Herz der Vigil.',
        heartAria: ({ lifetime, supporters, vigil, instruction }) =>
          `${lifetime ? `${lifetime}. ` : ''}${supporters} in den letzten 24 Stunden. ${vigil}. ${instruction}.`,
        holding: 'Halten Sie gedrückt, um Ihren Funken zu senden…',
        sending: 'Ihr Funke wird gesendet…',
        sent: 'Funke empfangen · dem gemeinsamen Herzen hinzugefügt',
        cooldown: (label) => `Ihr nächster Funke kehrt in ${label} zurück.`,
        notReady: 'Ihr nächster Funke ist noch nicht bereit.',
        didNotReach: 'Der Funke hat das Herz nicht erreicht. Bitte versuchen Sie es erneut.',
        couldNotSend: 'Der Funke konnte nicht gesendet werden. Bitte versuchen Sie es erneut.',
        lifetimeOffered: (count) =>
          `${count} ${count === 1 ? 'Funke' : 'Funken'} angeboten`,
        duration: (remainingMs) => formatTempleDuration(remainingMs, 'de'),
      },
      tributeTitle: 'Tribut',
      tributeNote: 'Direkte Unterstützung · sichere Zahlung',
      tributeCopy: 'Die Vigil hält die Flamme. Der Tribut hält den Tempel offen.',
      supportTemple: 'Den Tempel unterstützen',
      supportAmountGroup: 'Den Tempel mit einem bestimmten Betrag unterstützen',
      supportAmount: (amount) => `Den Tempel mit $${amount} unterstützen`,
      supportAmountTitle: (amount) => `Weiter zur sicheren Zahlung über $${amount}`,
      opening: 'Wird geöffnet…',
      openingCheckout: 'Sichere Zahlung wird geöffnet…',
      checkoutNote: 'Jeder Betrag öffnet die sichere Zahlung. Dort bestätigen Sie die Zahlung.',
      eachAmount: 'Jeder Betrag öffnet die sichere Zahlung.',
      leftWithoutTrace: 'Dieser Besuch bleibt zwischen Ihnen und dem Tempel.',
      tracesTitle: 'Spuren',
      tracesNote: (limit) => `Die letzten ${limit} Spuren · neueste zuerst`,
      refresh: 'Aktualisieren',
      refreshAria: 'Die neuesten Spuren des Tempels aktualisieren',
      chronicles: 'Chroniken',
      chroniclesAria: 'Vollständige Chroniken öffnen',
      tracesStale: 'Bereits empfangene Spuren werden angezeigt. ',
      tracesCatchUp: 'Die Chronik holt gleich auf.',
      tracesOpening: 'Die Chronik öffnet sich…',
      tracesResting: 'Die Chronik ruht einen Augenblick.',
      tracesEmpty: 'Noch keine Spuren. Das erste Ritual hinterlässt ein Zeichen.',
      latestTraces: 'Neueste Ritualspuren',
      chambersTitle: 'Kammern',
      chambersNote: 'Einige Räume zum Umherwandern',
      chambers: {
        heritage: 'Heritage',
        media: 'Medienarchiv',
        unframed: 'Unframed',
        flow: 'Flow',
        flowIssues: 'Flow-Themen',
        selection: 'Auswahl',
        journal: 'Journal',
      },
      footerMark: 'Das Heiligtum · Digitaler Tempel',
      pierrotCta: 'Mit Pierrot sprechen',
      enterVigil: 'VIGIL BETRETEN',
      addToHome: {
        title: 'Zum Startbildschirm',
        body: 'Den Tempel immer nur einen Fingertipp entfernt.',
        add: 'Hinzufügen',
        later: 'Nicht jetzt',
      },
      eventLabels: {
        VIGIL: 'Vigil',
        VIGIL_SPARK: 'Vigil',
        ASH: 'Loslassen',
        CAST: 'Der Wurf',
        ABSOLUTION: 'Absolution',
        TRIBUTE: 'Tribut',
        HEARTANDANGEL: 'Ruhe',
        MEDITATION: 'Ruhe',
        SILENCE: 'Ruhe',
        WHISPER: 'Flüstern',
      },
      traceActions: {
        VIGIL: 'Wachte bei der Vigil',
        VIGIL_SPARK: 'Sandte einen Funken der Vigil',
        ASH: 'Ließ eine Last los',
        CAST: 'Warf einen Archetypen',
        ABSOLUTION: 'Hielt das Absolutionsritual',
        TRIBUTE: 'Bot einen Tribut dar',
        MEDITATION: 'Fand Ruhe',
        SILENCE: 'Hielt Stille',
        HEARTANDANGEL: 'Hielt das Herz',
        WHISPER: 'Hinterließ ein Flüstern',
      },
      traceDefault: 'Hielt ein Ritual',
      absolutionTrace: 'Vollendete das Absolutionsritual.',
    },
    ritualModal: {
      fullPage: 'Ganze Seite ↗',
      backToTemple: '← Tempel',
      close: 'Schließen',
    },
    chronicles: {
      title: 'Chroniken',
      subtitle: 'Ein lebendiges Gedächtnis öffentlicher Rituale',
      close: 'Chroniken schließen',
      memoryAria: 'Gedächtnis des Tempels der letzten 30 Tage',
      ritualsKept: 'Gehaltene Rituale',
      ritualsKeptNote: 'In den letzten 30 Tagen',
      vigilSparks: 'Vigil-Funken',
      vigilSparksNote: 'An das gemeinsame Herz gesendet',
      namedPilgrims: 'Benannte Pilger',
      namedPilgrimsNote: 'Nur Besucher, die benannt werden wollten',
      live: 'Die Chronik lebt.',
      refreshing: 'Die Chronik aktualisiert sich mit dem Tempel.',
      showName: 'Meinen Namen bei künftigen Ritualen zeigen. Standardmäßig aus.',
      stale: 'Bereits empfangene Einträge werden angezeigt. Die Chronik holt gleich auf.',
      error: 'Die Chronik ruht einen Augenblick. Bitte versuchen Sie es gleich erneut.',
      loading: 'Die Chronik öffnet sich…',
      empty: 'Die Chronik ist noch leer. Das erste Ritual wird sie öffnen.',
      readOlder: 'Ältere Einträge lesen',
      readingOlder: 'Ältere Einträge werden gelesen…',
      newestOnWay: 'Die neuesten Einträge sind noch unterwegs. Die älteren bleiben hier.',
      days: { today: 'Heute', yesterday: 'Gestern' },
    },
    support: {
      metaTitle: 'Den Tempel unterstützen — Das Heiligtum | Merkurov Love',
      metaDescription:
        'Wählen Sie einen Betrag und fahren Sie mit der sicheren Zahlung fort. Die Zahlung wird von Stripe abgewickelt.',
      backToTemple: 'Tempel',
      eyebrow: 'DAS HEILIGTUM',
      heading: 'Den Tempel unterstützen',
      lead: 'Wählen Sie einen Betrag. Die sichere Zahlung öffnet sich sofort; nichts wird berechnet, bevor Sie dort bestätigen.',
      chooseAmount: 'Betrag wählen',
      customAria: 'Eigener Tributbetrag in US-Dollar',
      customPlaceholder: 'Eigener Betrag',
      continue: 'Weiter',
      opening: 'Sichere Zahlung wird geöffnet…',
      status: 'Voreingestellte Beträge öffnen die sichere Zahlung sofort.',
      invalidAmount: (min, max) => `Geben Sie einen Betrag zwischen $${min} und $${max} ein.`,
      stripe:
        'Die Zahlung wird sicher von Stripe abgewickelt. Nichts wird berechnet, bevor Sie dort bestätigen.',
      thanks: 'Ihr Tribut hilft, den Tempel offen zu halten. Danke.',
      supportAmount: (amount) => `Den Tempel mit $${amount} unterstützen`,
      supportAmountTitle: (amount) => `Weiter zur sicheren Zahlung über $${amount}`,
      checkoutError: 'Die sichere Zahlung konnte nicht geöffnet werden. Bitte versuchen Sie es erneut.',
    },
    absolution: {
      metaTitle: 'Absolution — Digitaler Tempel | Merkurov Love',
      metaDescription:
        'Legen Sie eine digitale Last ab und empfangen Sie Absolution im Digitalen Tempel.',
      title: 'ABSOLUTION',
      subtitle: 'Legen Sie ab, was Sie tragen. Gehen Sie leichter.',
      eyebrow: 'Ritual des Loslassens',
      burdenLabel: 'Ihre Last zum Loslassen',
      burdenOptions: {
        doomscroll: 'Doomscrolling nach drei Uhr nachts',
        envy: 'Neid: dem Erfolg anderer zu genau folgen',
        crypto: 'Gier: das Portemonnaie hundertmal am Tag prüfen',
        ai: 'Trägheit: Liebesbriefe von einer KI schreiben lassen',
        vanity: 'Eitelkeit: den eigenen Namen suchen',
        wrath: 'Zorn: online mit Fremden streiten',
        lust: 'Begierde: Fremden online zusehen',
      },
      nameLabel: 'Name auf dem Zertifikat',
      placeholder: 'Ihr Name',
      privacy:
        'Privat durch Gestaltung: Ihr Name und Ihre Last bleiben auf diesem Zertifikat. Nur die Zeremonie selbst geht in die öffentliche Chronik ein.',
      button: 'ABSOLUTION EMPFANGEN',
      processing: 'Die Last wird abgelegt…',
      receiptHeader: 'HEILIGTUM DES LICHTS',
      receiptFooter: 'Was Sie trugen, ist abgelegt.',
      signature: 'Pierrot, KI-Kaplan',
      save: 'Zertifikat speichern',
      saving: 'Wird gespeichert…',
      newConfession: 'Neue Absolution beginnen',
      certificateLabel: 'Digitaler Tempel · Zertifikat',
      pilgrim: 'Pilger',
      releasedBurden: 'Abgelegte Last',
      balance: 'Bilanz',
      clear: 'Rein',
      absolved: 'Absolviert',
      idLabel: 'ID',
      savedChronicle: 'Zeremonie vollendet · in der Chronik bewahrt',
      keptWithYou: 'Zeremonie vollendet · dieser Augenblick bleibt bei Ihnen',
      complete: 'Zeremonie vollendet',
      saveErrorTitle: 'Speichern nicht möglich',
      saveErrorMessage: 'Das Zertifikat konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.',
      heartAlt: 'Herz des Tempels',
      ritualOfRelease: 'Ritual des Loslassens',
      digitalTempleCertificate: 'Digitaler Tempel · Zertifikat',
      issueDate: 'Datum',
      issueId: 'ID',
    },
    vigil: {
      metaTitle: 'Vigil — Digitaler Tempel | Merkurov Love',
      metaDescription:
        'Ein Engel wacht über einer Kerze und entzündet das gemeinsame Herz. Ein digitales Ritual der Gegenwart und des Lichts.',
      backToTemple: 'Zurück zum Tempel',
      eyebrow: 'Heart & Angel · Digitaler Tempel',
      title: 'Vigil',
      subtitle: 'Ein Engel wacht über einer Kerze. Ihr Funke wird zu ihrem Licht.',
      altarAria: 'Der Engel, die Kerze und das gemeinsame Herz',
      angelAlt: 'Schutzengel bei der Kerze',
      sendSpark: 'Funke senden',
      sending: 'Ihr Funke wird gesendet…',
      connectingTelegram: 'Telegram wird verbunden…',
      openingSignIn: 'Anmeldung wird geöffnet…',
      reopenMiniApp: 'Öffnen Sie die Mini App erneut, um einen Funken zu senden',
      signInAgain: 'Melden Sie sich erneut an, um einen Funken zu senden',
      sparkReturns: (label) => `Der Funke kehrt in ${label} zurück`,
      lit: 'ENTZÜNDET',
      waiting: 'WARTET',
      readingFlame: 'Die Flamme wird gelesen…',
      flameLit: 'Das Herz leuchtet',
      flameWaiting: 'Das Herz wartet',
      keepers: (count) => `${count} ${count === 1 ? 'Hüter' : 'Hüter'} · 24 Std.`,
      sparksAllTime: 'Funken · insgesamt',
      sharedFlame: 'Gemeinsame Flamme',
      candleKept: 'Kerze behütet',
      litBy: 'Herz entzündet von',
      lastSpark: 'Letzter Funke von',
      catchingUp: 'Die gemeinsame Flamme holt auf',
      success: 'Funke empfangen · dem gemeinsamen Herzen hinzugefügt',
      sent: 'Funke empfangen · dem gemeinsamen Herzen hinzugefügt',
      didNotReach: 'Der Funke hat das Herz nicht erreicht. Bitte versuchen Sie es erneut.',
      nextSpark: (label) => `Ihr nächster Funke kehrt in ${label} zurück.`,
      sessionNeedsRefresh: 'Ihre Telegram-Sitzung muss erneuert werden.',
      sessionExpired: 'Ihre Sitzung ist abgelaufen.',
      retry: 'Erneut versuchen',
      signInToSpark: 'Melden Sie sich erneut an, um einen Funken zu senden.',
      signInAgainShort: 'Erneut anmelden',
      keepWatch: 'Wacht als',
      waitingTelegram: 'Warten auf die Bestätigung Ihres Namens durch Telegram…',
      preparingIdentity: 'Ihre Identität wird vorbereitet…',
      telegramError: 'Ihr Telegram-Name konnte nicht bestätigt werden. Sie können dennoch wachen.',
      telegramConfirmError: 'Telegram konnte Ihre Identität nicht bestätigen. Öffnen Sie diese Seite erneut über den Telegram-Bot und tippen Sie erneut auf „Funke senden“.',
      telegramSignInError: 'Die Telegram-Anmeldung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.',
      sessionExpiredSpark: 'Ihre Sitzung ist abgelaufen. Melden Sie sich erneut an, um einen Funken zu senden.',
      tooManySparks: 'Zu viele Funken in kurzer Zeit. Bitte versuchen Sie es gleich erneut.',
      sparkTimeout: 'Der Funke brauchte zu lange zum Herzen. Bitte versuchen Sie es erneut.',
      identityAria: 'Status der Vigil',
      footnote: 'Eine Kerze. Ein Herz. Halten Sie das Licht einen weiteren Tag am Leben.',
      share: {
        button: 'Die Vigil teilen',
        copied: 'Link kopiert',
        failed: 'Teilen nicht verfügbar',
        shared: 'Geteilt',
        title: 'Ein Funke wurde im Tempel gesendet.',
        excerpt: 'Halten Sie die Vigil mit mir.',
      },
    },
    tribute: {
      metaTitle: 'Tribut — Digitaler Tempel | Merkurov Love',
      metaDescription:
        'Unterstützen Sie den Digitalen Tempel mit einem Tribut. Sichere Zahlung über Stripe.',
      backToTemple: 'Zurück zum Tempel',
      eyebrow: 'Heart & Angel · Digitaler Tempel',
      title: 'Tribut',
      subtitle: 'Unterstützen Sie den Digitalen Tempel. Wählen Sie einen Betrag und fahren Sie mit der sicheren Zahlung fort.',
      amountTitle: 'Betrag wählen',
      customAmount: 'Eigener Betrag',
      customPlaceholder: 'Eigener Betrag',
      offer: 'Tribut darbringen',
      opening: 'Wird geöffnet…',
      total: 'Tributen insgesamt',
      lastDonor: 'Letzter Tribut',
      anonymous: 'Anonym',
      return: {
        successTitle: 'Ihr Tribut wird bestätigt',
        cancelTitle: 'Zahlung geschlossen',
        cancelBody: 'Es wurde nichts berechnet. Sie können jederzeit erneut einen Tribut darbringen.',
        failedTitle: 'Zahlung nicht bestätigt',
        failedBody: 'Wir konnten diese Zahlung nicht bestätigen. Es wurde kein Tribut verzeichnet.',
        verifyingTitle: 'Ihr Tribut wird bestätigt',
        verifyingBody:
          'Die Zahlung wird direkt bei Stripe geprüft. Die bloße Rückkehr auf diese Seite bestätigt sie nicht.',
        processingTitle: 'Warten auf Bestätigung',
        processingBody:
          'Noch wurde keine Zahlung bestätigt. Wenn Sie sie abgeschlossen haben, kann die Bestätigung einen Moment dauern. Wenn Sie abgebrochen haben, wurde nichts berechnet.',
        delayedTitle: 'Bestätigung verzögert',
        delayedBody:
          'Wir konnten den Tempel nicht erreichen, um die Zahlung zu bestätigen. Sie können erneut prüfen, ohne doppelt zu zahlen.',
        confirmedTitle: 'Tribut empfangen',
        confirmedBody: 'Danke. Das Licht bleibt an.',
        missingRefTitle: 'Zahlung nicht bestätigt',
        missingRefBody:
          'Der Rückkehrlink enthielt keine Zahlungsreferenz. Es wurde kein Tribut verzeichnet.',
      },
      errors: {
        checkout: 'Die sichere Zahlung konnte nicht geöffnet werden. Bitte versuchen Sie es erneut.',
        amount: 'Wählen Sie einen gültigen Betrag.',
        generic: 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.',
      },
      secureNote:
        'Die Zahlung wird sicher von Stripe abgewickelt. Nichts wird berechnet, bevor Sie dort bestätigen.',
      publicIdentity: 'Meinen Namen neben diesem Tribut zeigen.',
      tributes24h: (total) => `Tribute der letzten 24 Stunden: $${total}`,
      checkStatus: 'Zahlungsstatus prüfen',
      offerAgain: 'Erneut darbringen',
      offeredTribute: (name) => `${name} brachte einen Tribut dar`,
      customAria: 'Eigener Tributbetrag',
      enterAmount: 'BETRAG EINGEBEN',
      verifying: 'Wird geprüft…',
      openingCheckout: 'Zahlung wird geöffnet…',
      offerCta: (amount) => `$${amount} für den Tempel darbringen`,
      keepsOpen: 'Ihr Tribut hält den Tempel offen.',
      thankLight: 'Danke, dass Sie das Licht hüten.',
      telegramFallback:
        'Karten- und Wallet-Zahlungen funktionieren im Telegram-Browser nicht. Ihre Zahlung ist gespeichert.',
      openInBrowser: 'Zahlung im Browser öffnen',
      heartAria: 'Das gemeinsame Herz',
    },
    calm: {
      metaTitle: 'Ruhe finden — Digitaler Tempel | Merkurov Love',
      metaDescription:
        'Ruhe finden ist ein interaktives Ritual zum Innehalten, Atmen und Beruhigen eines zerbrechlichen Herzens.',
      title: 'Ruhe finden',
      intro: 'Halten Sie das Herz sanft, atmen Sie und finden Sie einen Augenblick der Ruhe in der Welt von Heart & Angel.',
      aria: 'Szene „Ruhe finden“. Bewegen Sie das schwebende Herz mit Enter oder Leertaste.',
      complete: 'Ruhe gefunden · das Ritual ist bewahrt',
      stayWithHeart: (seconds) =>
        `Bleiben Sie ${seconds} Sekunden beim Herzen, um das Ritual zu vollenden`,
      enableMotion: 'Bewegung aktivieren',
      motionUnavailable: 'Bewegungssteuerung ist nicht verfügbar. Berühren Sie das Herz.',
      waitForAngel: 'Warten Sie auf den Engel…',
      releaseHint: 'Berühren, um loszulassen',
      heartAlt: 'Ruhe finden — Heart & Angel',
      daemonAlt: 'Ruhe finden — Dämon',
    },
    letitgo: {
      metaTitle: 'Loslassen — Digitaler Tempel | Merkurov Love',
      metaDescription:
        'Loslassen ist ein interaktives Ritual, um eine Last in den Himmel freizugeben, in der Welt von Heart & Angel.',
      title: 'Loslassen — Heart & Angel Ritual',
      intro: 'Lassen Sie eine Last in den Himmel frei und schaffen Sie Raum für Leichtigkeit.',
      released: (count) => `${count} ${count === 1 ? 'Last' : 'Lasten'} in den Himmel freigegeben.`,
      releasedOne: '1 Herz freigegeben',
      heartsReleased: (count) =>
        `${count} ${count === 1 ? 'Herz' : 'Herzen'} freigegeben`,
      tapToRelease: 'Berühren Sie den Engel, um eine Last loszulassen',
      waitForAngel: 'Warten Sie auf den Engel…',
      releaseHint: 'Berühren, um loszulassen',
      releasing: 'Der Engel lässt das Herz los. Bitte warten.',
      tapHint: 'Lassen Sie eine Last mit dem Engel los',
      angelAlt: 'Loslassen-Engel',
    },
  },
} satisfies Record<TempleLanguage, TempleCopy>;

export function templeCopy(language: TempleLanguage): TempleCopy {
  return TEMPLE_COPY[language];
}
