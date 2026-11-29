import type { TempleLanguage } from './config';

export type CastLanguage = TempleLanguage;

export type CastCopy = {
  pageTitle: string;
  sanctuaryLabel: string;
  pageLede: string;
  languageTitle: string;
  languageGroup: string;
  continueIn: (label: string) => string;
  disclosureTitle: string;
  disclosure: string;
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
  localLabel: string;
  interpretation: string;
  archiveTitle: string;
  archiveBody: string;
  saved: string;
  secure: string;
  returning: string;
  returnToTemple: string;
  genericError: string;
  emailError: string;
  labels: {
    archetype: string;
    agency: string;
    scores: string;
    summary: string;
    weaknesses: string;
    assets: string;
    directive: string;
  };
};

export const CAST_QUESTIONS: Record<CastLanguage, readonly string[]> = {
  en: [
    'Which object in your home do you keep because it reminds you of **failed ambition** or a **bad compromise**?',
    'At what age, or after what event, did you first realize the **person closest to you** could not protect you?',
    'Which of your public virtues — competence, calmness — is really your **strongest defense**?',
    'If your digital presence disappeared right now, what percentage of your personality would remain?',
    'Open your last 5 photos. Do they show a life you enjoy or a life you perform?',
    'What is the **most shameful** digital behavior you continue to engage in (scrolling, voyeurism, seeking validation)?',
    'What is the **largest material asset** you acquired purely for **status**, not happiness?',
    'In complete silence, do you try to **structure** what comes next or **take apart** what went wrong?',
    "Finish the sentence: 'I am a person who...'",
    'Are you ready to see your archetype?',
  ],
  ru: [
    'Какой предмет в вашем доме вы храните, потому что он напоминает о **несбывшихся амбициях** или **плохом компромиссе**?',
    'В каком возрасте или после какого события вы впервые поняли, что **самый близкий вам человек** не может вас защитить?',
    'Какая ваша публичная добродетель — компетентность, спокойствие — на самом деле ваш **главный защитный механизм**?',
    'Если все ваши соцсети исчезнут прямо сейчас, какой процент личности останется?',
    'Ваши последние 5 фото в телефоне: это жизнь, которой вы наслаждаетесь, или спектакль для других?',
    'Какое ваше **самое постыдное** цифровое поведение вы продолжаете (скроллинг, подглядывание, поиск одобрения)?',
    'Какой **самый крупный материальный актив** вы приобрели исключительно для **статуса**, а не для счастья?',
    'В полной тишине вы стараетесь **выстроить** следующие шаги или **разобрать** прошлые ошибки?',
    'Закончите фразу: «Я человек, который...»',
    'Вы готовы увидеть свой архетип?',
  ],
  de: [
    'Welchen Gegenstand in Ihrem Zuhause bewahren Sie, weil er Sie an **gescheiterten Ehrgeiz** oder einen **schlechten Kompromiss** erinnert?',
    'In welchem Alter oder nach welchem Ereignis erkannten Sie zuerst, dass **die Ihnen nächste Person** Sie nicht schützen konnte?',
    'Welche Ihrer öffentlichen Tugenden — Kompetenz, Gelassenheit — ist in Wahrheit Ihre **stärkste Verteidigung**?',
    'Wenn Ihre digitale Präsenz jetzt verschwände: Wie viel Prozent Ihrer Persönlichkeit bliebe?',
    'Öffnen Sie Ihre letzten fünf Fotos. Zeigen sie ein Leben, das Sie genießen, oder ein Leben, das Sie aufführen?',
    'Welches **beschämendste** digitale Verhalten praktizieren Sie weiterhin (Scrollen, Beobachten, Suche nach Bestätigung)?',
    'Welchen **größten materiellen Besitz** erwarben Sie allein für **Status**, nicht für Glück?',
    'Versuchen Sie in völliger Stille, das Kommende zu **ordnen**, oder das Vergangene zu **zerlegen**?',
    'Vollenden Sie den Satz: „Ich bin ein Mensch, der …“',
    'Sind Sie bereit, Ihren Archetyp zu sehen?',
  ],
  fr: [
    'Quel objet gardez-vous chez vous parce qu’il vous rappelle une **ambition manquée** ou un **mauvais compromis**\u00A0?',
    'À quel âge, ou après quel événement, avez-vous compris pour la première fois que **la personne la plus proche de vous** ne pouvait pas vous protéger\u00A0?',
    'Laquelle de vos vertus publiques — compétence, calme — est en réalité votre **défense la plus solide**\u00A0?',
    'Si votre présence numérique disparaissait maintenant, quel pourcentage de votre personnalité resterait\u00A0?',
    'Ouvrez vos cinq dernières photos. Montrent-elles une vie que vous aimez ou une vie que vous jouez\u00A0?',
    'Quel comportement numérique **vous fait le plus honte** et que vous continuez pourtant (défilement, voyeurisme, recherche d’approbation)\u00A0?',
    'Quel est le **plus grand bien matériel** que vous avez acquis uniquement pour le **statut**, et non pour le bonheur\u00A0?',
    'Dans le silence complet, cherchez-vous à **organiser** la suite ou à **démonter** ce qui n’a pas marché\u00A0?',
    'Terminez la phrase\u00A0: «\u00A0Je suis une personne qui...\u00A0»',
    'Êtes-vous prêt à voir votre archétype\u00A0?',
  ],
  es: [
    '¿Qué objeto de tu casa conservas porque te recuerda una **ambición fracasada** o un **mal compromiso**?',
    '¿A qué edad, o después de qué suceso, comprendiste por primera vez que **la persona más cercana a ti** no podía protegerte?',
    '¿Cuál de tus virtudes públicas —competencia, calma— es en realidad tu **defensa más fuerte**?',
    'Si tu presencia digital desapareciera ahora mismo, ¿qué porcentaje de tu personalidad quedaría?',
    'Abre tus últimas cinco fotos. ¿Muestran una vida que disfrutas o una vida que interpretas?',
    '¿Cuál es el comportamiento digital **más vergonzoso** que sigues teniendo (desplazamiento sin fin, observar a otras personas, buscar aprobación)?',
    '¿Cuál es el **mayor bien material** que adquiriste solo por **estatus**, no por felicidad?',
    'En silencio absoluto, ¿intentas **ordenar** lo que viene o **desmontar** lo que salió mal?',
    'Termina la frase: «Soy una persona que...»',
    '¿Estás listo para ver tu arquetipo?',
  ],
};

export const CAST_COPY: Record<CastLanguage, CastCopy> = {
  en: {
    pageTitle: 'The Cast — A Reading of the Self',
    sanctuaryLabel: 'The Sanctuary',
    pageLede: 'A reading of the self',
    languageTitle: 'Choose your language',
    languageGroup: 'Reading language',
    continueIn: (label) => `Continue in ${label}`,
    disclosureTitle: 'Before you begin',
    disclosure:
      'Your answers are sent to an external AI model (DeepSeek) to generate this reflection. The result is stored privately in the Cast archive. For signed-in visitors, the answers stay in your account; anonymous readings do not retain raw answers. Adding an email links the result to you. Only the archetype and a display name may appear in the public Temple trace — never your answers. This is an interpretive ritual, not a clinical diagnosis.',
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
    localLabel: 'LOCAL',
    interpretation: 'Archetype interpretation · not a clinical diagnosis',
    archiveTitle: 'Keep this reading',
    archiveBody: 'Enter an email to keep this reading and receive a copy.',
    saved: '✓ Reading saved to your email',
    secure: 'Save',
    returning: 'Return to the Temple',
    returnToTemple: 'Return to the Temple',
    genericError: 'The reading could not be completed. Please try again.',
    emailError: 'This reading could not be linked to that email.',
    labels: {
      archetype: 'ARCHETYPE',
      agency: 'AGENCY INDEX',
      scores: 'ARCHETYPE SCORES',
      summary: 'SUMMARY',
      weaknesses: 'WHERE YOU HESITATE',
      assets: 'WHAT SUPPORTS YOU',
      directive: 'WHAT TO DO NEXT',
    },
  },
  ru: {
    pageTitle: 'Каст — прочтение себя',
    sanctuaryLabel: 'Святилище',
    pageLede: 'Прочтение себя',
    languageTitle: 'Выберите язык',
    languageGroup: 'Язык прочтения',
    continueIn: (label) => `Продолжить на ${label}`,
    disclosureTitle: 'Прежде чем начать',
    disclosure:
      'Ответы передаются внешней ИИ-модели DeepSeek, чтобы создать это отражение. Результат хранится приватно в архиве Каста. У авторизованных посетителей ответы остаются в аккаунте; анонимные прочтения не сохраняют сырые ответы. Если добавить email, результат привяжется к вам. В публичной хронике могут появиться только архетип и отображаемое имя — никогда ваши ответы. Это интерпретирующий ритуал, а не клинический диагноз.',
    questionCounter: (step) => `Вопрос ${String(step).padStart(2, '0')} / 10`,
    stageLabel: 'Каст',
    shortDisclosure:
      'Ответы передаются ИИ DeepSeek и хранятся приватно. Публично может появиться только архетип. Это не диагноз.',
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
    localLabel: 'ЛОКАЛЬНО',
    interpretation: 'Интерпретация архетипа · не клинический диагноз',
    archiveTitle: 'Сохранить прочтение',
    archiveBody: 'Введите email, чтобы сохранить прочтение и получить копию.',
    saved: '✓ Прочтение сохранено и привязано к email',
    secure: 'Сохранить',
    returning: 'Вернуться в Храм',
    returnToTemple: 'Вернуться в Храм',
    genericError: 'Прочтение не завершилось. Попробуйте ещё раз.',
    emailError: 'Не удалось привязать прочтение к этому email.',
    labels: {
      archetype: 'АРХЕТИП',
      agency: 'ИНДЕКС СУБЪЕКТНОСТИ',
      scores: 'БАЛЛЫ АРХЕТИПОВ',
      summary: 'КОРОТКО',
      weaknesses: 'ГДЕ ВЫ ОСТАНАВЛИВАЕТЕСЬ',
      assets: 'ЧТО ВАС ПОДДЕРЖИВАЕТ',
      directive: 'ЧТО ДЕЛАТЬ ДАЛЬШЕ',
    },
  },
  de: {
    pageTitle: 'Der Wurf — Eine Lesung des Selbst',
    sanctuaryLabel: 'Das Heiligtum',
    pageLede: 'Eine Lesung des Selbst',
    languageTitle: 'Sprache wählen',
    languageGroup: 'Lesesprache',
    continueIn: (label) => `Weiter auf ${label}`,
    disclosureTitle: 'Bevor Sie beginnen',
    disclosure:
      'Ihre Antworten werden an ein externes KI-Modell (DeepSeek) gesendet, um diese Spiegelung zu erzeugen. Das Ergebnis wird privat im Wurf-Archiv gespeichert. Bei angemeldeten Besuchern bleiben die Antworten in Ihrem Konto; anonyme Lesungen speichern keine Rohantworten. Eine E-Mail verknüpft das Ergebnis mit Ihnen. In der öffentlichen Tempelspur erscheinen nur der Archetyp und ein Anzeigename — niemals Ihre Antworten. Dies ist ein deutendes Ritual, keine klinische Diagnose.',
    questionCounter: (step) => `Frage ${String(step).padStart(2, '0')} / 10`,
    stageLabel: 'Der Wurf',
    shortDisclosure:
      'Antworten werden an DeepSeek AI gesendet und privat gespeichert. Öffentlich erscheint höchstens der Archetyp. Dies ist keine Diagnose.',
    placeholder: 'Antworten Sie ehrlich …',
    enterHint: '[ ENTER ZUM SENDEN ]',
    next: 'WEITER',
    analyze: 'ANALYSIEREN',
    processing: [
      'Der Tempel hört zu …',
      'Wir lesen, was ungesagt blieb …',
      'Wir wägen Ihre Antworten …',
      'Ihr Archetyp nimmt Gestalt an …',
    ],
    initiating: 'Die Lesung beginnt …',
    errorTitle: 'Die Lesung wurde unterbrochen',
    retry: 'Lesung erneut versuchen',
    subject: 'Pilger',
    readingNumber: 'Lesung Nr.',
    localLabel: 'LOKAL',
    interpretation: 'Archetyp-Deutung · keine klinische Diagnose',
    archiveTitle: 'Diese Lesung bewahren',
    archiveBody: 'Geben Sie eine E-Mail ein, um diese Lesung zu bewahren und eine Kopie zu erhalten.',
    saved: '✓ Lesung an Ihre E-Mail gesendet',
    secure: 'Speichern',
    returning: 'Zum Tempel zurückkehren',
    returnToTemple: 'Zum Tempel zurückkehren',
    genericError: 'Die Lesung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut.',
    emailError: 'Diese Lesung konnte nicht mit dieser E-Mail verknüpft werden.',
    labels: {
      archetype: 'ARCHETYP',
      agency: 'AGENCY-INDEX',
      scores: 'ARCHETYP-WERTE',
      summary: 'ZUSAMMENFASSUNG',
      weaknesses: 'WO SIE ZÖGERN',
      assets: 'WAS SIE TRÄGT',
      directive: 'WAS ALS NÄCHSTES ZU TUN IST',
    },
  },
  fr: {
    pageTitle: 'Le Tirage — Une lecture de soi',
    sanctuaryLabel: 'Le Sanctuaire',
    pageLede: 'Une lecture de soi',
    languageTitle: 'Choisissez votre langue',
    languageGroup: 'Langue de la lecture',
    continueIn: (label) => `Continuer en ${label}`,
    disclosureTitle: 'Avant de commencer',
    disclosure:
      'Vos réponses sont envoyées à un modèle d’IA externe (DeepSeek) pour produire cette réflexion. Le résultat est conservé de façon privée dans les archives du Tirage. Pour les visiteurs connectés, les réponses restent dans votre compte\u00A0; les lectures anonymes ne conservent pas les réponses brutes. Ajouter une adresse e-mail relie le résultat à vous. Seuls l’archétype et un nom d’affichage peuvent apparaître dans la trace publique du Temple — jamais vos réponses. Il s’agit d’un rituel d’interprétation, non d’un diagnostic clinique.',
    questionCounter: (step) => `Question ${String(step).padStart(2, '0')} / 10`,
    stageLabel: 'Le Tirage',
    shortDisclosure:
      'Les réponses sont envoyées à DeepSeek AI et conservées de façon privée. Seul l’archétype peut apparaître publiquement. Ce n’est pas un diagnostic.',
    placeholder: 'Répondez honnêtement...',
    enterHint: '[ APPUYEZ SUR ENTRÉE POUR ENVOYER ]',
    next: 'SUIVANT',
    analyze: 'ANALYSER',
    processing: [
      'Le Temple écoute…',
      'Lecture de ce que vous avez tu…',
      'Pesée de vos réponses…',
      'Votre archétype prend forme…',
    ],
    initiating: 'La lecture commence…',
    errorTitle: 'La lecture a été interrompue',
    retry: 'Relancer la lecture',
    subject: 'Pèlerin',
    readingNumber: 'Lecture n°',
    localLabel: 'LOCAL',
    interpretation: 'Interprétation de l’archétype · pas un diagnostic clinique',
    archiveTitle: 'Conserver cette lecture',
    archiveBody: 'Indiquez un e-mail pour conserver cette lecture et en recevoir une copie.',
    saved: '✓ Lecture enregistrée sur votre e-mail',
    secure: 'Enregistrer',
    returning: 'Retourner au Temple',
    returnToTemple: 'Retourner au Temple',
    genericError: 'La lecture n’a pas pu aboutir. Réessayez.',
    emailError: 'Cette lecture n’a pas pu être liée à cet e-mail.',
    labels: {
      archetype: 'ARCHÉTYPE',
      agency: 'INDICE D’AGENTIVITÉ',
      scores: 'SCORES D’ARCHÉTYPE',
      summary: 'RÉSUMÉ',
      weaknesses: 'LÀ OÙ VOUS HÉSITEZ',
      assets: 'CE QUI VOUS PORTE',
      directive: 'CE QU’IL FAUT FAIRE ENSUITE',
    },
  },
  es: {
    pageTitle: 'La Tirada — Una lectura de ti',
    sanctuaryLabel: 'El Santuario',
    pageLede: 'Una lectura de ti',
    languageTitle: 'Elige tu idioma',
    languageGroup: 'Idioma de la lectura',
    continueIn: (label) => `Continuar en ${label}`,
    disclosureTitle: 'Antes de empezar',
    disclosure:
      'Tus respuestas se envían a un modelo externo de IA (DeepSeek) para generar esta reflexión. El resultado se guarda de forma privada en el archivo de La Tirada. Si has iniciado sesión, las respuestas quedan en tu cuenta; las lecturas anónimas no conservan las respuestas originales. Añadir un correo vincula el resultado a ti. En la huella pública del Templo solo pueden aparecer el arquetipo y un nombre visible, nunca tus respuestas. Este es un ritual interpretativo, no un diagnóstico clínico.',
    questionCounter: (step) => `Pregunta ${String(step).padStart(2, '0')} / 10`,
    stageLabel: 'La Tirada',
    shortDisclosure:
      'Las respuestas se envían a DeepSeek AI y se guardan de forma privada. En público solo puede aparecer el arquetipo. No es un diagnóstico.',
    placeholder: 'Responde con sinceridad...',
    enterHint: '[ PULSA INTRO PARA ENVIAR ]',
    next: 'SIGUIENTE',
    analyze: 'ANALIZAR',
    processing: [
      'El Templo escucha…',
      'Leyendo lo que dejaste sin decir…',
      'Sopesando tus respuestas…',
      'Tu arquetipo está tomando forma…',
    ],
    initiating: 'La lectura comienza…',
    errorTitle: 'La lectura se interrumpió',
    retry: 'Intentar la lectura de nuevo',
    subject: 'Peregrino',
    readingNumber: 'Lectura n.º',
    localLabel: 'LOCAL',
    interpretation: 'Interpretación del arquetipo · no es un diagnóstico clínico',
    archiveTitle: 'Guardar esta lectura',
    archiveBody: 'Introduce un correo para guardar esta lectura y recibir una copia.',
    saved: '✓ Lectura guardada en tu correo',
    secure: 'Guardar',
    returning: 'Volver al Templo',
    returnToTemple: 'Volver al Templo',
    genericError: 'No se pudo completar la lectura. Vuelve a intentarlo.',
    emailError: 'No se pudo vincular esta lectura a ese correo.',
    labels: {
      archetype: 'ARQUETIPO',
      agency: 'ÍNDICE DE AGENTIVIDAD',
      scores: 'PUNTUACIONES DE ARQUETIPO',
      summary: 'RESUMEN',
      weaknesses: 'DONDE DUDAS',
      assets: 'LO QUE TE SOSTIENE',
      directive: 'QUÉ HACER AHORA',
    },
  },
};

export function castCopy(language: CastLanguage): CastCopy {
  return CAST_COPY[language];
}
