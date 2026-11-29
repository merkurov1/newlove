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
  disclosureRu: string;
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
    disclosureRu:
      'Ответы передаются внешней ИИ-модели DeepSeek. Результат хранится приватно; у авторизованных посетителей ответы остаются в аккаунте, а анонимные прочтения не сохраняют сырые ответы. В публичной хронике появляются только архетип и отображаемое имя, но не ответы. Это не клинический диагноз.',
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
    disclosureRu:
      'Ответы передаются внешней ИИ-модели DeepSeek. Результат хранится приватно; у авторизованных посетителей ответы остаются в аккаунте, а анонимные прочтения не сохраняют сырые ответы. В публичной хронике появляются только архетип и отображаемое имя, но не ответы. Это не клинический диагноз.',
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
    disclosureRu:
      'Ответы передаются внешней ИИ-модели DeepSeek. Результат хранится приватно; у авторизованных посетителей ответы остаются в аккаунте, а анонимные прочтения не сохраняют сырые ответы. В публичной хронике появляются только архетип и отображаемое имя, но не ответы. Это не клинический диагноз.',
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
};

export function castCopy(language: CastLanguage): CastCopy {
  return CAST_COPY[language];
}
