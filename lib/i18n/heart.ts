/**
 * Profile-heart copy in the five Temple languages.
 *
 * The profile URL stays `/you/[username]`; language is a presentation choice
 * (`?lang=xx` or `Accept-Language`) and never creates a parallel route. The
 * English copy is the fallback so an unknown locale can never blank the page.
 */

export const HEART_LANGUAGES = ['en', 'ru', 'de', 'fr', 'es'] as const;

export type HeartLanguage = (typeof HEART_LANGUAGES)[number];

export type HeartProfileCopy = {
  eyebrow: string;
  publicProfile: string;
  ownerProfile: string;
  visitorView: string;
  ownerView: string;
  role: string;
  sections: string;
  heart: string;
  fragments: (fragments: number, total: number) => string;
  empty: string;
  partial: string;
  complete: string;
  unavailable: string;
  latestFragment: string;
  collected: string;
  doors: string;
  vigilDoor: string;
  vigilDoorNote: string;
  castDoor: string;
  castDoorNote: string;
  castLocked: (days: number) => string;
  castLockedAt: (date: string) => string;
  dailyRemaining: (remaining: number, max: number) => string;
  chronicle: string;
  chronicleEmpty: string;
  flow: string;
  flowEmpty: string;
  temple: string;
  templeNote: string;
  ownerControls: string;
  editProfile: string;
  readOnly: string;
  language: string;
  heartAria: (fragments: number, total: number) => string;
  sectionLabels: {
    heart: string;
    doors: string;
    flow: string;
    temple: string;
    chronicle: string;
  };
};

const EN: HeartProfileCopy = {
  eyebrow: 'Night Nave',
  publicProfile: 'Public profile',
  ownerProfile: 'Owner profile',
  visitorView: 'Read-only visitor view',
  ownerView: 'Owner controls',
  role: 'Role',
  sections: 'Sections',
  heart: 'Heart',
  fragments: (fragments, total) => `${fragments} of ${total} fragments`,
  empty: 'Empty',
  partial: 'Gathering',
  complete: 'Complete',
  unavailable: 'Heart progress is temporarily unavailable.',
  latestFragment: 'Latest fragment',
  collected: 'Collected',
  doors: 'Doors',
  vigilDoor: 'Enter Vigil',
  vigilDoorNote: 'Send one spark to the shared Temple flame.',
  castDoor: 'Enter Cast',
  castDoorNote: 'Two fragments for a completed reading.',
  castLocked: (days) => `Cast opens in ${days} ${days === 1 ? 'day' : 'days'}`,
  castLockedAt: (date) => `Next Cast after ${date}`,
  dailyRemaining: (remaining, max) => `${remaining} of ${max} fragments left today`,
  chronicle: 'Chronicle',
  chronicleEmpty: 'The chronicle is still quiet.',
  flow: 'Flow',
  flowEmpty: 'No public Flow entries yet.',
  temple: 'Temple',
  templeNote: 'Step through the shared Vigil heart.',
  ownerControls: 'Owner controls',
  editProfile: 'Edit profile',
  readOnly: 'Read-only',
  language: 'Language',
  heartAria: (fragments, total) => `Heart: ${fragments} of ${total} fragments`,
  sectionLabels: {
    heart: 'Heart',
    doors: 'Doors',
    flow: 'Flow',
    temple: 'Temple',
    chronicle: 'Chronicle',
  },
};

const RU: HeartProfileCopy = {
  ...EN,
  eyebrow: 'Ночная неф',
  publicProfile: 'Публичный профиль',
  ownerProfile: 'Профиль владельца',
  visitorView: 'Режим просмотра',
  ownerView: 'Управление владельца',
  role: 'Роль',
  sections: 'Разделы',
  heart: 'Сердце',
  fragments: (fragments, total) => `${fragments} из ${total} фрагментов`,
  empty: 'Пустое',
  partial: 'Собирается',
  complete: 'Собрано',
  unavailable: 'Прогресс сердца временно недоступен.',
  latestFragment: 'Последний фрагмент',
  collected: 'Собрано',
  doors: 'Двери',
  vigilDoor: 'Войти в Vigil',
  vigilDoorNote: 'Один spark общему пламени Храма.',
  castDoor: 'Войти в Cast',
  castDoorNote: 'Два фрагмента за завершённое чтение.',
  castLocked: (days) => `Cast откроется через ${days} дн.`,
  castLockedAt: (date) => `Следующий Cast после ${date}`,
  dailyRemaining: (remaining, max) => `Осталось ${remaining} из ${max} фрагментов сегодня`,
  chronicle: 'Хроника',
  chronicleEmpty: 'Хроника пока тиха.',
  flow: 'Flow',
  flowEmpty: 'Публичных записей Flow пока нет.',
  temple: 'Храм',
  templeNote: 'Войдите через общее сердце Vigil.',
  ownerControls: 'Управление',
  editProfile: 'Редактировать профиль',
  readOnly: 'Только чтение',
  language: 'Язык',
  heartAria: (fragments, total) => `Сердце: ${fragments} из ${total} фрагментов`,
  sectionLabels: {
    heart: 'Сердце',
    doors: 'Двери',
    flow: 'Flow',
    temple: 'Храм',
    chronicle: 'Хроника',
  },
};

const DE: HeartProfileCopy = {
  ...EN,
  eyebrow: 'Nacht-Schiff',
  publicProfile: 'Öffentliches Profil',
  ownerProfile: 'Besitzerprofil',
  visitorView: 'Schreibgeschützte Ansicht',
  ownerView: 'Besitzersteuerung',
  role: 'Rolle',
  sections: 'Bereiche',
  heart: 'Herz',
  fragments: (fragments, total) => `${fragments} von ${total} Fragmenten`,
  empty: 'Leer',
  partial: 'Sammelt sich',
  complete: 'Vollständig',
  unavailable: 'Der Herzfortschritt ist vorübergehend nicht verfügbar.',
  latestFragment: 'Letztes Fragment',
  collected: 'Gesammelt',
  doors: 'Türen',
  vigilDoor: 'Vigil betreten',
  vigilDoorNote: 'Ein Funke für die gemeinsame Tempelflamme.',
  castDoor: 'Cast betreten',
  castDoorNote: 'Zwei Fragmente für eine abgeschlossene Lesung.',
  castLocked: (days) => `Cast öffnet in ${days} ${days === 1 ? 'Tag' : 'Tagen'}`,
  castLockedAt: (date) => `Nächster Cast nach ${date}`,
  dailyRemaining: (remaining, max) => `${remaining} von ${max} Fragmenten heute übrig`,
  chronicle: 'Chronik',
  chronicleEmpty: 'Die Chronik ist noch still.',
  flow: 'Flow',
  flowEmpty: 'Noch keine öffentlichen Flow-Einträge.',
  temple: 'Tempel',
  templeNote: 'Tritt durch das gemeinsame Vigil-Herz.',
  ownerControls: 'Besitzersteuerung',
  editProfile: 'Profil bearbeiten',
  readOnly: 'Schreibgeschützt',
  language: 'Sprache',
  heartAria: (fragments, total) => `Herz: ${fragments} von ${total} Fragmenten`,
  sectionLabels: {
    heart: 'Herz',
    doors: 'Türen',
    flow: 'Flow',
    temple: 'Tempel',
    chronicle: 'Chronik',
  },
};

const FR: HeartProfileCopy = {
  ...EN,
  eyebrow: 'Nef de nuit',
  publicProfile: 'Profil public',
  ownerProfile: 'Profil du propriétaire',
  visitorView: 'Vue en lecture seule',
  ownerView: 'Contrôles du propriétaire',
  role: 'Rôle',
  sections: 'Sections',
  heart: 'Cœur',
  fragments: (fragments, total) => `${fragments} sur ${total} fragments`,
  empty: 'Vide',
  partial: 'En cours',
  complete: 'Complet',
  unavailable: 'La progression du cœur est temporairement indisponible.',
  latestFragment: 'Dernier fragment',
  collected: 'Collectionné',
  doors: 'Portes',
  vigilDoor: 'Entrer dans Vigil',
  vigilDoorNote: 'Une étincelle pour la flamme partagée du Temple.',
  castDoor: 'Entrer dans Cast',
  castDoorNote: 'Deux fragments pour une lecture terminée.',
  castLocked: (days) => `Cast ouvre dans ${days} ${days === 1 ? 'jour' : 'jours'}`,
  castLockedAt: (date) => `Prochain Cast après ${date}`,
  dailyRemaining: (remaining, max) => `${remaining} sur ${max} fragments restants aujourd’hui`,
  chronicle: 'Chronique',
  chronicleEmpty: 'La chronique est encore silencieuse.',
  flow: 'Flow',
  flowEmpty: 'Aucune entrée Flow publique pour l’instant.',
  temple: 'Temple',
  templeNote: 'Passez par le cœur Vigil partagé.',
  ownerControls: 'Contrôles du propriétaire',
  editProfile: 'Modifier le profil',
  readOnly: 'Lecture seule',
  language: 'Langue',
  heartAria: (fragments, total) => `Cœur : ${fragments} sur ${total} fragments`,
  sectionLabels: {
    heart: 'Cœur',
    doors: 'Portes',
    flow: 'Flow',
    temple: 'Temple',
    chronicle: 'Chronique',
  },
};

const ES: HeartProfileCopy = {
  ...EN,
  eyebrow: 'Nave nocturna',
  publicProfile: 'Perfil público',
  ownerProfile: 'Perfil del propietario',
  visitorView: 'Vista de solo lectura',
  ownerView: 'Controles del propietario',
  role: 'Rol',
  sections: 'Secciones',
  heart: 'Corazón',
  fragments: (fragments, total) => `${fragments} de ${total} fragmentos`,
  empty: 'Vacío',
  partial: 'Reuniéndose',
  complete: 'Completo',
  unavailable: 'El progreso del corazón no está disponible temporalmente.',
  latestFragment: 'Último fragmento',
  collected: 'Reunido',
  doors: 'Puertas',
  vigilDoor: 'Entrar en Vigil',
  vigilDoorNote: 'Una chispa para la llama compartida del Templo.',
  castDoor: 'Entrar en Cast',
  castDoorNote: 'Dos fragmentos por una lectura completada.',
  castLocked: (days) => `Cast abre en ${days} ${days === 1 ? 'día' : 'días'}`,
  castLockedAt: (date) => `Próximo Cast después de ${date}`,
  dailyRemaining: (remaining, max) => `${remaining} de ${max} fragmentos restantes hoy`,
  chronicle: 'Crónica',
  chronicleEmpty: 'La crónica aún está en silencio.',
  flow: 'Flow',
  flowEmpty: 'Aún no hay entradas públicas de Flow.',
  temple: 'Templo',
  templeNote: 'Entra por el corazón Vigil compartido.',
  ownerControls: 'Controles del propietario',
  editProfile: 'Editar perfil',
  readOnly: 'Solo lectura',
  language: 'Idioma',
  heartAria: (fragments, total) => `Corazón: ${fragments} de ${total} fragmentos`,
  sectionLabels: {
    heart: 'Corazón',
    doors: 'Puertas',
    flow: 'Flow',
    temple: 'Templo',
    chronicle: 'Crónica',
  },
};

export const HEART_COPY: Record<HeartLanguage, HeartProfileCopy> = {
  en: EN,
  ru: RU,
  de: DE,
  fr: FR,
  es: ES,
};

export function isHeartLanguage(value: unknown): value is HeartLanguage {
  return (
    typeof value === 'string' &&
    (HEART_LANGUAGES as readonly string[]).includes(value.toLowerCase())
  );
}

/** `?lang=de` wins; otherwise the first supported Accept-Language tag. */
export function resolveHeartLanguage(
  requested: string | null | undefined,
  acceptLanguage?: string | null
): HeartLanguage {
  if (isHeartLanguage(requested)) return requested.toLowerCase() as HeartLanguage;

  if (acceptLanguage) {
    for (const part of acceptLanguage.split(',')) {
      const tag = part.trim().split(';')[0]?.trim().toLowerCase();
      const base = tag?.split('-')[0];

      if (isHeartLanguage(base)) return base;
    }
  }

  return 'en';
}

export function heartCopy(language: HeartLanguage): HeartProfileCopy {
  return HEART_COPY[language] ?? EN;
}
