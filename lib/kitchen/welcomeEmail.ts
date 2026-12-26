import { Resend } from 'resend';

import { kitchenPath, type KitchenLanguage } from './content';

export type KitchenWelcomeResult =
  | { status: 'sent'; providerId: string | null }
  | { status: 'skipped'; reason: 'missing_api_key' }
  | { status: 'error'; reason: 'provider_error' | 'exception' };

type WelcomeCopy = {
  subject: string;
  heading: string;
  body: string;
  button: string;
  signoff: string;
};

/**
 * Short welcome in the form's language, in the project's voice: Anton cooks,
 * Piero argues, subscribers hear about the launch (and prices) first. No
 * promise beyond what the landing itself makes.
 */
const WELCOME_COPY: Record<KitchenLanguage, WelcomeCopy> = {
  en: {
    subject: "You're in — Merkurov's Kitchen",
    heading: "You're on the list.",
    body: "I cook with my hands; Piero counts, advises and argues. When the Kitchen opens, you'll hear it first — episodes, recipe cards, the book, and the prices before anyone else.",
    button: 'Back to the Kitchen',
    signoff: 'Anton and Piero',
  },
  ru: {
    subject: 'Вы в списке — Кухня Меркурова',
    heading: 'Вы в списке.',
    body: 'Я готовлю руками, а Пьеро считает, подсказывает и спорит. Когда Кухня откроется, вы узнаете первыми — серии, карточки рецептов, книга и цены раньше всех.',
    button: 'Вернуться на Кухню',
    signoff: 'Антон и Пьеро',
  },
  fr: {
    subject: "C'est noté — La Cuisine de Merkurov",
    heading: "Vous êtes sur la liste.",
    body: "Je cuisine de mes mains ; Piero compte, conseille et contredit. À l'ouverture de la Cuisine, vous serez prévenu en premier — épisodes, fiches recettes, le livre et les prix avant tout le monde.",
    button: 'Retour à la Cuisine',
    signoff: 'Anton et Piero',
  },
  de: {
    subject: 'Sie sind dabei — Merkurovs Küche',
    heading: 'Sie stehen auf der Liste.',
    body: 'Ich koche mit den Händen; Piero rechnet, berät und widerspricht. Wenn die Küche öffnet, erfahren Sie es zuerst — Folgen, Rezeptkarten, das Buch und die Preise vor allen anderen.',
    button: 'Zurück zur Küche',
    signoff: 'Anton und Piero',
  },
  it: {
    subject: "Ci sei — La Cucina di Merkurov",
    heading: 'Sei in lista.',
    body: 'Io cucino con le mani; Piero calcola, consiglia e ribatte. Quando la Cucina aprirà, lo saprai per primo — episodi, schede ricetta, il libro e i prezzi prima di tutti.',
    button: 'Torna alla Cucina',
    signoff: 'Anton e Piero',
  },
  ar: {
    subject: 'تم التسجيل — مطبخ ميركوروف',
    heading: 'أنت على القائمة.',
    body: 'أطبخ أنا بيدي، أما بييرو فيحسب وينصح ويعترض. عند افتتاح المطبخ ستعلم أولاً — الحلقات وبطاقات الوصفات والكتاب والأسعار قبل الجميع.',
    button: 'العودة إلى المطبخ',
    signoff: 'أنطون وبييرو',
  },
  tr: {
    subject: 'Listedesiniz — Merkurov’un Mutfağı',
    heading: 'Listedesiniz.',
    body: 'Ben elimle pişiriyorum; Piero hesaplıyor, öneriyor ve itiraz ediyor. Mutfak açıldığında ilk siz duyacaksınız — bölümler, tarif kartları, kitap ve fiyatlar herkesten önce.',
    button: 'Mutfağa dön',
    signoff: 'Anton ve Piero',
  },
};

export function kitchenWelcomeCopy(language: KitchenLanguage): WelcomeCopy {
  return WELCOME_COPY[language] ?? WELCOME_COPY.en;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Welcome letter for a new Kitchen lead, through the same Resend mechanism
 * and sender identity as the Journal / Flow confirmation. Best effort: the
 * caller must not fail a saved subscription because mail did not go out.
 */
export async function sendKitchenWelcome({
  email,
  language,
  baseUrl,
  resendApiKey,
}: {
  email: string;
  language: KitchenLanguage;
  baseUrl?: string;
  resendApiKey?: string;
}): Promise<KitchenWelcomeResult> {
  const apiKey = resendApiKey || process.env.RESEND_API_KEY;
  if (!apiKey) return { status: 'skipped', reason: 'missing_api_key' };

  const copy = kitchenWelcomeCopy(language);
  const origin = (
    baseUrl ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'https://merkurov.love'
  ).replace(/\/+$/, '');
  const kitchenUrl =
    `${origin}${kitchenPath(language)}` +
    '?utm_source=kitchen_welcome&utm_medium=email&utm_campaign=welcome';
  const dir = language === 'ar' ? ' dir="rtl"' : '';

  const html = `<!doctype html>
<html lang="${language}"${dir}>
  <body style="margin:0;background:#faf8f5;color:#141210;font-family:Georgia,serif;">
    <div style="max-width:560px;margin:0 auto;padding:40px 24px;">
      <p style="font:11px/1.5 Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#8a8176;margin:0 0 18px;">Merkurov’s Kitchen</p>
      <h1 style="font-size:28px;font-weight:400;margin:0 0 16px;">${escapeHtml(copy.heading)}</h1>
      <p style="font:16px/1.7 Georgia,serif;color:#5b544c;margin:0 0 24px;">${escapeHtml(copy.body)}</p>
      <p style="margin:0 0 24px;">
        <a href="${escapeHtml(kitchenUrl)}" style="display:inline-block;background:#141210;color:#faf8f5;text-decoration:none;padding:14px 22px;font:12px/1 Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;">${escapeHtml(copy.button)}</a>
      </p>
      <p style="font:14px/1.6 Georgia,serif;color:#8a8176;margin:0;">${escapeHtml(copy.signoff)}</p>
    </div>
  </body>
</html>`;

  const text = `${copy.heading}\n\n${copy.body}\n\n${copy.button}: ${kitchenUrl}\n\n${copy.signoff}`;

  try {
    const resend = new Resend(apiKey);
    const response = await resend.emails.send({
      from: `${process.env.NOREPLY_DISPLAY || 'Anton Merkurov'} <${
        process.env.NEWSLETTER_FROM_EMAIL || 'anton@merkurov.love'
      }>`,
      to: email,
      subject: copy.subject,
      html,
      text,
    });

    const result = response as {
      id?: string;
      data?: { id?: string };
      error?: { message?: string };
    };

    if (result.error) return { status: 'error', reason: 'provider_error' };

    return { status: 'sent', providerId: result.id || result.data?.id || null };
  } catch {
    return { status: 'error', reason: 'exception' };
  }
}
