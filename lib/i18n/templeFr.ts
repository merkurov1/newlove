import type { TempleCopy } from './temple';

/**
 * French Temple dictionary.
 *
 * Editorial choices are documented in docs/temple-i18n-fr-es.md. `vous` is the
 * address form throughout; the register stays quiet and contemporary rather
 * than ecclesiastical.
 */
function formatFrDuration(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return '';

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  }

  return `${Math.max(1, minutes)} min`;
}

export const TEMPLE_COPY_FR = {
  meta: {
    sanctuary: {
      title: 'Le Sanctuaire — Temple numérique | Merkurov Love',
      description:
        'Un temple numérique paisible, fait de présence, de rituel et de traces. Entrez dans le Sanctuaire et laissez une trace.',
      ogTitle: 'Le Sanctuaire — Temple numérique',
      ogDescription: 'Un temple numérique paisible, fait de présence, de rituel et de traces.',
    },
    calm: {
      title: 'Le Calme — Temple numérique | Merkurov Love',
      description:
        'Le Calme est un rituel interactif pour ralentir, respirer et apaiser un cœur fragile dans l’univers Heart & Angel.',
      ogTitle: 'Le Calme — Temple numérique',
      ogDescription: 'Ralentir, respirer et apaiser le cœur.',
    },
    letitgo: {
      title: 'Lâcher prise — Temple numérique | Merkurov Love',
      description:
        'Lâcher prise est un rituel interactif pour confier un fardeau au ciel dans l’univers Heart & Angel d’Anton Merkurov.',
      ogTitle: 'Lâcher prise — Temple numérique',
      ogDescription: 'Confier un fardeau au ciel.',
    },
    absolution: {
      title: 'Absolution — Temple numérique | Merkurov Love',
      description:
        'Déposez un fardeau numérique et recevez l’absolution dans le Temple numérique\u00A0: un rituel pour alléger, respirer et retrouver de la liberté dans l’univers Heart & Angel.',
      ogTitle: 'Absolution — Temple numérique',
      ogDescription: 'Déposer un fardeau numérique et recevoir l’absolution.',
    },
    cast: {
      title: 'Le Tirage — une lecture de soi | Merkurov Love',
      description:
        'Le Tirage est un rituel d’interprétation de soi au sein du Temple numérique\u00A0: dix questions, un archétype et une lecture privée.',
      ogTitle: 'Le Tirage — une lecture de soi',
      ogDescription: 'Dix questions. Un archétype. Une lecture de soi.',
    },
    vigil: {
      title: 'Veille — Temple numérique | Merkurov Love',
      description:
        'Un ange veille sur une bougie et allume le cœur partagé. La Veille est un rituel numérique de présence, de lumière et de garde dans le Temple Heart & Angel.',
      ogTitle: 'Veille — Temple numérique',
      ogDescription: 'Un ange veille sur une bougie et allume le cœur partagé.',
    },
    tribute: {
      title: 'Offrande — Temple numérique | Merkurov Love',
      description:
        'Soutenez le Temple numérique par une offrande. Choisissez un montant et poursuivez vers le paiement sécurisé, assuré par Stripe.',
      ogTitle: 'Offrande — Temple numérique',
      ogDescription: 'Soutenir le Temple numérique. Paiement sécurisé assuré par Stripe.',
    },
  },
  nav: {
    world: 'Monde',
    temple: 'Temple',
    backToWorld: 'Retour au Monde',
    backToTemple: 'Retour au Temple',
    soundOn: 'Son activé',
    soundOff: 'Son coupé',
    playAudio: 'Écouter l’ambiance sonore',
    pauseAudio: 'Mettre l’ambiance sonore en pause',
    language: 'Choix de la langue',
    switchLanguage: 'Choisir la langue du Temple',
    fullPage: 'Page complète ↗',
    close: 'Fermer',
    closeAbsolution: 'Fermer l’absolution',
    switchRitual: 'Changer de rituel',
    ritualSuffix: 'rituel',
  },
  sanctuary: {
    angel: 'Ange de vitrail',
    demon: 'Démon de vitrail',
    heartAlt: 'Cœur partagé du Temple',
    livingHeart: 'Le cœur vivant',
    heartCaption: 'VEILLE · TOUCHEZ LE CŒUR POUR QUE LA FLAMME RESTE VIVANTE',
    sanctuaryEyebrow: 'LE SANCTUAIRE',
    title: 'Temple numérique',
    lede: 'Un espace de recueillement. Prenez un instant, faites un geste discret, laissez une trace.',
    ritualsTitle: 'Rituels',
    ritualsNote: 'Quatre gestes pour ce que les mots ne peuvent contenir',
    ritualNames: {
      calm: 'Calme',
      letitgo: 'Lâcher prise',
      absolution: 'Absolution',
      cast: 'Le Tirage',
    },
    ritualDescriptors: {
      calm: 'Immobilité · Respirer',
      letitgo: 'Lâcher · Cendre',
      absolution: 'Confession · Légèreté',
      cast: 'Une question · Destin',
    },
    vigils: {
      waking: 'La Veille s’éveille…',
      resting: 'La Veille se repose',
      extinguished: 'Flamme éteinte',
      supporters: (count) => `${count} ${count > 1 ? 'gardiens' : 'gardien'}`,
      supportersLabel: 'Gardiens de la Veille',
      catchingUp: 'Le décompte se met à jour',
      sparkReturns: (label) => `Prochaine étincelle dans ${label}`,
      tapToSend: 'Touchez pour envoyer une étincelle',
      tapHeart: 'Touchez le cœur pour entrer dans la Veille',
      sendSpark: 'Envoyez une étincelle au cœur de la Veille.',
      heartAria: ({ lifetime, supporters, vigil, instruction }) =>
        `${lifetime ? `${lifetime}. ` : ''}${supporters} au cours des dernières 24 heures. ${vigil}. ${instruction}.`,
      holding: 'Gardez le doigt appuyé pour envoyer votre étincelle…',
      sending: 'Envoi de votre étincelle…',
      sent: 'Étincelle reçue · ajoutée au cœur partagé',
      cooldown: (label) => `Votre prochaine étincelle revient dans ${label}.`,
      notReady: 'Votre prochaine étincelle n’est pas encore prête.',
      didNotReach: 'L’étincelle n’a pas atteint le cœur. Réessayez.',
      couldNotSend: 'L’étincelle n’a pas pu être envoyée. Réessayez.',
      lifetimeOffered: (count) =>
        `${count} ${count > 1 ? 'étincelles offertes' : 'étincelle offerte'}`,
      duration: (remainingMs) => formatFrDuration(remainingMs),
    },
    tributeTitle: 'Offrande',
    tributeNote: 'Soutien direct · paiement sécurisé',
    tributeCopy: 'La Veille garde la flamme. L’offrande garde le Temple ouvert.',
    supportTemple: 'Soutenir le Temple',
    supportAmountGroup: 'Soutenir le Temple par un montant précis',
    supportAmount: (amount) => `Soutenir le Temple avec ${amount}\u00A0$`,
    supportAmountTitle: (amount) => `Poursuivre vers le paiement sécurisé de ${amount}\u00A0$`,
    ritualSupportLine:
      'Si ce moment vous a aidé, une offrande garde le Temple ouvert.',
    opening: 'Ouverture…',
    openingCheckout: 'Ouverture du paiement sécurisé…',
    checkoutNote: 'Chaque montant ouvre le paiement sécurisé. Vous y confirmez le paiement.',
    eachAmount: 'Chaque montant ouvre le paiement sécurisé.',
    leftWithoutTrace: 'Cette visite reste entre vous et le Temple.',
    tracesTitle: 'Traces',
    tracesNote: (limit) => `Les ${limit} dernières traces · les plus récentes d’abord`,
    refresh: 'Actualiser',
    refreshAria: 'Actualiser les dernières traces du Temple',
    chronicles: 'Chroniques',
    chroniclesAria: 'Ouvrir toutes les Chroniques',
    tracesStale: 'Affichage des traces déjà reçues. ',
    tracesCatchUp: 'La chronique se mettra à jour dans un instant.',
    tracesOpening: 'La chronique s’ouvre…',
    tracesResting: 'La chronique se repose un instant.',
    tracesEmpty: 'Aucune trace pour l’instant. Le premier rituel laissera une marque.',
    latestTraces: 'Dernières traces des rituels',
    footerMark: 'Le Sanctuaire · Temple numérique',
    pierrotCta: 'Parler à Pierrot',
    enterVigil: 'ENTRER DANS LA VEILLE',
    addToHome: {
      title: 'Ajouter à l’écran d’accueil',
      body: 'Gardez le Temple à portée de main.',
      add: 'Ajouter',
      later: 'Pas maintenant',
    },
    eventLabels: {
      VIGIL: 'Veille',
      VIGIL_SPARK: 'Veille',
      ASH: 'Lâcher prise',
      CAST: 'Le Tirage',
      ABSOLUTION: 'Absolution',
      TRIBUTE: 'Offrande',
      HEARTANDANGEL: 'Calme',
      MEDITATION: 'Calme',
      SILENCE: 'Calme',
      WHISPER: 'Murmure',
    },
    traceActions: {
      VIGIL: 'A gardé la flamme de la Veille',
      VIGIL_SPARK: 'A envoyé une étincelle de la Veille',
      ASH: 'A déposé un fardeau',
      CAST: 'A tiré un archétype',
      ABSOLUTION: 'A accompli le rituel d’absolution',
      TRIBUTE: 'A fait une offrande',
      MEDITATION: 'A trouvé le calme',
      SILENCE: 'A gardé le silence',
      HEARTANDANGEL: 'A tenu le cœur',
      WHISPER: 'A laissé un murmure',
    },
    traceDefault: 'A accompli un rituel',
    absolutionTrace: 'A accompli le rituel d’absolution.',
  },
  ritualModal: {
    fullPage: 'Page complète ↗',
    backToTemple: '← Temple',
    close: 'Fermer',
  },
  chronicles: {
    title: 'Chroniques',
    subtitle: 'La mémoire vivante des rituels publics',
    close: 'Fermer les Chroniques',
    memoryAria: 'Mémoire du Temple sur les 30 derniers jours',
    ritualsKept: 'Rituels accomplis',
    ritualsKeptNote: 'Au cours des 30 derniers jours',
    vigilSparks: 'Étincelles de la Veille',
    vigilSparksNote: 'Envoyées au cœur partagé',
    namedPilgrims: 'Pèlerins nommés',
    namedPilgrimsNote: 'Uniquement les visiteurs qui ont choisi d’être nommés',
    live: 'La chronique est en direct.',
    refreshing: 'La chronique se met à jour avec le Temple.',
    showName: 'Afficher mon nom lors des prochains rituels. Désactivé par défaut.',
    stale:
      'Affichage des entrées déjà reçues. La chronique se mettra à jour dans un instant.',
    error: 'La chronique se repose un instant. Réessayez bientôt.',
    loading: 'Ouverture de la chronique…',
    empty: 'La chronique est encore vide. Le premier rituel l’ouvrira.',
    readOlder: 'Lire les entrées plus anciennes',
    readingOlder: 'Lecture des entrées plus anciennes…',
    newestOnWay:
      'Les entrées les plus récentes sont encore en chemin. Les plus anciennes restent ici.',
    days: { today: 'Aujourd’hui', yesterday: 'Hier' },
  },
  absolution: {
    metaTitle: 'Absolution — Temple numérique | Merkurov Love',
    metaDescription:
      'Déposez un fardeau numérique et recevez l’absolution dans le Temple numérique.',
    title: 'ABSOLUTION',
    subtitle: 'Déposez ce que vous portez. Repartez plus léger.',
    eyebrow: 'Rituel du lâcher-prise',
    burdenLabel: 'Votre fardeau à déposer',
    burdenOptions: {
      doomscroll: 'Le défilement compulsif après trois heures du matin',
      envy: 'L’envie\u00A0: suivre de trop près la réussite des autres',
      crypto: 'La cupidité\u00A0: vérifier son portefeuille cent fois par jour',
      ai: 'La paresse\u00A0: faire écrire ses lettres d’amour par une IA',
      vanity: 'La vanité\u00A0: chercher son propre nom',
      wrath: 'La colère\u00A0: se disputer avec des inconnus en ligne',
      lust: 'Le désir\u00A0: observer des inconnus en ligne',
    },
    nameLabel: 'Nom sur le certificat',
    placeholder: 'Votre nom',
    privacy:
      'Privé par conception\u00A0: votre nom et votre fardeau restent sur ce certificat. Seule la cérémonie elle-même rejoint la chronique publique.',
    button: 'RECEVOIR L’ABSOLUTION',
    processing: 'Dépôt du fardeau…',
    receiptHeader: 'SANCTUAIRE DE LUMIÈRE',
    receiptFooter: 'Ce que vous portiez est déposé.',
    signature: 'Pierrot, aumônier IA',
    save: 'Enregistrer le certificat',
    saving: 'Enregistrement…',
    newConfession: 'Commencer une nouvelle absolution',
    certificateLabel: 'Temple numérique · Certificat',
    charterPreamble: 'Qu’il soit inscrit dans la chapelle nocturne que',
    charterSealLegend: 'Sceau du cœur',
    pilgrim: 'Pèlerin',
    releasedBurden: 'Fardeau déposé',
    balance: 'Équilibre',
    clear: 'Léger',
    absolved: 'Absous',
    idLabel: 'ID',
    savedChronicle: 'Cérémonie accomplie · conservée dans la chronique',
    keptWithYou: 'Cérémonie accomplie · cet instant reste avec vous',
    complete: 'Cérémonie accomplie',
    saveErrorTitle: 'Enregistrement impossible',
    saveErrorMessage: 'Le certificat n’a pas pu être enregistré. Réessayez.',
    heartAlt: 'Cœur du Temple',
    ritualOfRelease: 'Rituel du lâcher-prise',
    digitalTempleCertificate: 'Temple numérique · Certificat',
    issueDate: 'Date',
    issueId: 'ID',
    privateSaving: 'Enregistrement dans votre historique privé…',
    privateSaved: 'Enregistré dans votre historique privé.',
    privateLocal:
      'Certificat local uniquement — non synchronisé avec un autre appareil ou une autre session.',
    privateError:
      'L’historique privé est injoignable pour l’instant. Le certificat reste à vous.',
    privateRetry: 'Réessayer l’enregistrement',
    privateRetrying: 'Nouvelle tentative…',
    historyTitle: 'Vos absolutions privées',
    historyNote: 'Visible uniquement par cette identité vérifiée.',
    historyError: 'L’historique privé est indisponible pour l’instant.',
    historyOpen: 'Ouvrir le certificat',
  },
  vigil: {
    metaTitle: 'Veille — Temple numérique | Merkurov Love',
    metaDescription:
      'Un ange veille sur une bougie et allume le cœur partagé. Un rituel numérique de présence et de lumière.',
    backToTemple: 'Retour au Temple',
    eyebrow: 'Heart & Angel · Temple numérique',
    title: 'Veille',
    subtitle: 'Un ange veille sur une bougie. Votre étincelle devient sa lumière.',
    altarAria: 'L’ange, la bougie et le cœur partagé',
    angelAlt: 'Ange gardien veillant sur la bougie',
    sendSpark: 'Envoyer une étincelle',
    sending: 'Envoi de votre étincelle…',
    connectingTelegram: 'Connexion à Telegram…',
    openingSignIn: 'Ouverture de la connexion…',
    reopenMiniApp: 'Rouvrez la Mini App pour envoyer une étincelle',
    signInAgain: 'Reconnectez-vous pour envoyer une étincelle',
    sparkReturns: (label) => `Prochaine étincelle dans ${label}`,
    lit: 'ALLUMÉ',
    waiting: 'EN ATTENTE',
    readingFlame: 'Lecture de la flamme…',
    flameLit: 'Le cœur est allumé',
    flameWaiting: 'Le cœur attend',
    keepers: (count) => `${count} ${count > 1 ? 'gardiens' : 'gardien'} · 24 h`,
    sparksAllTime: 'étincelles · depuis toujours',
    sharedFlame: 'Flamme partagée',
    candleKept: 'Bougie gardée',
    litBy: 'Cœur allumé par',
    lastSpark: 'Dernière étincelle de',
    catchingUp: 'La flamme partagée se met à jour',
    success: 'Étincelle reçue · ajoutée au cœur partagé',
    sent: 'Étincelle reçue · ajoutée au cœur partagé',
    didNotReach: 'L’étincelle n’a pas atteint le cœur. Réessayez.',
    nextSpark: (label) => `Votre prochaine étincelle revient dans ${label}.`,
    sessionNeedsRefresh: 'Votre session Telegram doit être actualisée.',
    sessionExpired: 'Votre session a expiré.',
    retry: 'Réessayer',
    signInToSpark: 'Reconnectez-vous pour envoyer une étincelle.',
    signInAgainShort: 'Se reconnecter',
    signInAction: 'Se connecter',
    signInOffer: 'pour offrir votre propre étincelle.',
    keepWatch: 'Veille en tant que',
    waitingTelegram: 'En attente de la confirmation de votre nom par Telegram…',
    preparingIdentity: 'Préparation de votre identité…',
    telegramError:
      'Nous n’avons pas pu confirmer votre nom Telegram. Vous pouvez tout de même veiller.',
    telegramConfirmError:
      'Telegram n’a pas pu confirmer votre identité. Rouvrez cette page depuis le bot Telegram, puis touchez à nouveau «\u00A0Envoyer une étincelle\u00A0».',
    telegramSignInError: 'La connexion Telegram n’a pas pu aboutir. Réessayez.',
    sessionExpiredSpark:
      'Votre session a expiré. Reconnectez-vous pour envoyer une étincelle.',
    tooManySparks: 'Trop d’étincelles en peu de temps. Réessayez dans un instant.',
    sparkTimeout:
      'L’étincelle a mis trop de temps à atteindre le cœur. Réessayez.',
    identityAria: 'État de la Veille',
    footnote: 'Une bougie. Un cœur. Gardez la lumière allumée un jour de plus.',
    share: {
      button: 'Partager la Veille',
      copied: 'Lien copié',
      failed: 'Partage indisponible',
      shared: 'Partagé',
      title: 'Une étincelle a été envoyée au Temple.',
      excerpt: 'Gardez la Veille avec moi.',
    },
  },
  tribute: {
    metaTitle: 'Offrande — Temple numérique | Merkurov Love',
    metaDescription:
      'Soutenez le Temple numérique par une offrande. Paiement sécurisé assuré par Stripe.',
    backToTemple: 'Retour au Temple',
    eyebrow: 'LE SANCTUAIRE',
    title: 'Offrande',
    subtitle:
      'Choisissez un montant. Le paiement sécurisé s’ouvre aussitôt\u00A0; rien n’est débité avant votre confirmation.',
    amountTitle: 'Choisir un montant',
    chooseAmount: 'Choisir un montant',
    customAmount: 'Montant libre',
    customPlaceholder: 'Montant libre',
    continue: 'Continuer',
    offer: 'Offrir',
    opening: 'Ouverture…',
    total: 'Total des offrandes',
    lastDonor: 'Dernière offrande',
    anonymous: 'Anonyme',
    status: 'Les montants proposés ouvrent aussitôt le paiement sécurisé.',
    invalidAmount: (min, max) =>
      `Saisissez un montant entre ${min}\u00A0$ et ${max}\u00A0$.`,
    return: {
      successTitle: 'Confirmation de votre offrande',
      cancelTitle: 'Paiement annulé',
      cancelBody:
        'Rien n’a été débité. Vous pouvez refaire une offrande quand vous le souhaitez.',
      failedTitle: 'Paiement non confirmé',
      failedBody:
        'Nous n’avons pas pu confirmer ce paiement. Aucune offrande n’a été enregistrée.',
      verifyingTitle: 'Confirmation de votre offrande',
      verifyingBody:
        'Vérification du paiement directement auprès de Stripe. Le simple retour sur cette page ne le confirme pas.',
      processingTitle: 'En attente de confirmation',
      processingBody:
        'Aucun paiement n’a encore été confirmé. Si vous l’avez terminé, la confirmation peut prendre un instant. Si vous avez annulé, rien n’a été débité.',
      delayedTitle: 'Confirmation retardée',
      delayedBody:
        'Nous n’avons pas pu joindre le Temple pour confirmer le paiement. Vous pouvez vérifier à nouveau sans payer deux fois.',
      confirmedTitle: 'Offrande reçue',
      confirmedBody: 'Merci. La lumière reste allumée.',
      missingRefTitle: 'Paiement non confirmé',
      missingRefBody:
        'Le lien de retour ne contenait pas de référence de paiement. Aucune offrande n’a été enregistrée.',
    },
    errors: {
      checkout: 'Le paiement sécurisé n’a pas pu être ouvert. Réessayez.',
      amount: 'Choisissez un montant valide.',
      generic: 'Un problème est survenu. Réessayez.',
    },
    secureNote:
      'Le paiement est traité en toute sécurité par Stripe. Rien n’est débité avant votre confirmation.',
    publicIdentity: 'Afficher mon nom à côté de cette offrande.',
    tributes24h: (total) =>
      `Offrandes des dernières 24 heures\u00A0: ${total}\u00A0$`,
    checkStatus: 'Vérifier le statut du paiement',
    offerAgain: 'Refaire une offrande',
    offeredTribute: (name) => `${name} a fait une offrande`,
    customAria: 'Montant libre de l’offrande',
    enterAmount: 'SAISIR UN MONTANT',
    verifying: 'Vérification…',
    openingCheckout: 'Ouverture du paiement…',
    offerCta: (amount) => `Offrir ${amount}\u00A0$ au Temple`,
    keepsOpen: 'Votre offrande aide à garder le Temple ouvert.',
    thankLight: 'Merci de veiller sur la lumière.',
    telegramFallback:
      'Les paiements par carte et par portefeuille ne fonctionnent pas dans le navigateur de Telegram. Votre paiement est conservé.',
    openInBrowser: 'Ouvrir le paiement dans le navigateur',
    heartAria: 'Le cœur partagé',
  },
  calm: {
    metaTitle: 'Le Calme — Temple numérique | Merkurov Love',
    metaDescription:
      'Le Calme est un rituel interactif pour ralentir, respirer et apaiser un cœur fragile.',
    title: 'Le Calme',
    intro:
      'Tenez le cœur avec douceur, respirez et trouvez un instant de calme dans l’univers Heart & Angel.',
    aria: 'Scène «\u00A0Le Calme\u00A0». Déplacez le cœur flottant avec Entrée ou la barre d’espace.',
    complete: 'Calme retrouvé · le rituel est accompli',
    stayWithHeart: (seconds) =>
      `Restez avec le cœur pendant ${seconds} secondes pour accomplir le rituel`,
    enableMotion: 'Activer le mouvement',
    motionUnavailable:
      'Le contrôle par le mouvement n’est pas disponible. Touchez le cœur.',
    waitForAngel: 'Attendez l’ange…',
    releaseHint: 'Touchez pour lâcher prise',
    heartAlt: 'Le Calme — Heart & Angel',
    daemonAlt: 'Le Calme — Démon',
  },
  letitgo: {
    metaTitle: 'Lâcher prise — Temple numérique | Merkurov Love',
    metaDescription:
      'Lâcher prise est un rituel interactif pour confier un fardeau au ciel dans l’univers Heart & Angel.',
    title: 'Lâcher prise — rituel Heart & Angel',
    intro: 'Confiez un fardeau au ciel et faites place à la légèreté.',
    released: (count) =>
      `${count} ${count > 1 ? 'fardeaux confiés' : 'fardeau confié'} au ciel.`,
    releasedOne: '1 cœur libéré',
    heartsReleased: (count) =>
      `${count} ${count > 1 ? 'cœurs libérés' : 'cœur libéré'}`,
    tapToRelease: 'Touchez l’ange pour déposer un fardeau',
    waitForAngel: 'Attendez l’ange…',
    releaseHint: 'Touchez pour lâcher prise',
    releasing: 'L’ange libère le cœur. Patientez.',
    tapHint: 'Déposez un fardeau avec l’ange',
    angelAlt: 'Ange du Lâcher prise',
  },
} satisfies TempleCopy;
