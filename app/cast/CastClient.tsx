'use client';

import {
  useEffect,
  useMemo,
  useState,
} from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

import { useAuth } from '@/components/AuthContext';
import TempleTopBar from '@/components/TempleTopBar';
import useTempleIdentity from '@/hooks/useTempleIdentity';
import { createClient } from '@/lib/supabase/client';
import {
  readRitualDraft,
  writeRitualDraft,
} from '@/lib/temple/ritualDraft';
import { readPublicIdentityPreference } from '@/lib/temple/publicIdentity';
import SectionLanguageSwitcher from '@/components/i18n/SectionLanguageSwitcher';
import HtmlLanguage from '@/components/i18n/HtmlLanguage';
import { localizedTemplePath } from '@/lib/i18n/config';
import { TEMPLE_COPY, type TempleLanguage } from '@/lib/i18n/temple';

import styles from './cast.module.css';

const CAST_DRAFT_KEY = 'cast:draft:v1';

export type CastVariant = 'page' | 'modal';

/*
 * There is no Cast palette. `cast.module.css` composes the shared Sanctuary
 * tokens (`tokens` for the standalone daylight page, `tokensDark` for the
 * ritual-modal lamplight surface) from app/temple/temple.module.css, so the
 * homepage, the Cast and the chronicles dialog all read from one place.
 */

const ARCHETYPES = [
  'VOID',
  'NOISE',
  'STONE',
  'UNFRAMED',
] as const;

type Archetype = (typeof ARCHETYPES)[number];

type CastLanguage = TempleLanguage;

/**
 * One locale policy for the Cast. All reading copy lives in the shared Temple
 * dictionary so the route, the selector and the result can never drift apart.
 * The choice is stored in the draft and applied to every stage of the ritual
 * (questions, progress, result labels, errors and controls).
 */
const castCopy = (language: CastLanguage | null) =>
  TEMPLE_COPY[language ?? 'en'].cast;

const CAST_TECHNICAL_ERROR =
  /core|protocol|database|supabase|payload|http\s*\d|network|invalid response|incomplete|internal|api|claim|unavailable/i;

function castErrorMessage(
  message: unknown,
  language: CastLanguage | null
): string {
  const copy = castCopy(language);

  if (typeof message !== 'string' || !message.trim()) {
    return copy.genericError;
  }

  if (
    CAST_TECHNICAL_ERROR.test(message) ||
    (language === 'ru' && !/[А-Яа-яЁё]/.test(message)) ||
    (language === 'de' && !/[A-Za-zÄÖÜäöüß]/.test(message))
  ) {
    return copy.genericError;
  }

  return message;
}


interface AnalysisData {
  archetype: Archetype;
  agency_index: number;
  scores: Record<Archetype, number>;
  executive_summary: string;
  structural_weaknesses: string;
  core_assets: string;
  strategic_directive: string;
}

interface CastResponse {
  analysis?: AnalysisData;
  archetype?: string;
  agencyIndex?: number;
  recordId?: string;
  captureToken?: string;
  error?: string;
}

type CastDraft = {
  language: CastLanguage | null;
  currentStep: number;
  answers: string[];
  currentAnswer: string;
  analysisData: AnalysisData | null;
  archetype: Archetype | '';
  recordId: string | null;
  captureToken: string | null;
  emailSent: boolean;
};

function isValidArchetype(
  value: unknown
): value is Archetype {
  return (
    typeof value === 'string' &&
    ARCHETYPES.includes(
      value.toUpperCase() as Archetype
    )
  );
}

function renderQuestionText(text: string) {
  const parts = text.split(/(\*\*.*?\*\*)/g);

  return parts.map((part, index) => {
    if (
      part.startsWith('**') &&
      part.endsWith('**')
    ) {
      return (
        <strong
          key={index}
          className="font-semibold"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }

    return (
      <span key={index}>
        {part}
      </span>
    );
  });
}

function Stamp({
  type,
  variant,
}: {
  type: string;
  variant: CastVariant;
}) {
  const colors: Record<string, string> = {
    VOID: styles.stampVoid,
    NOISE: styles.stampNoise,
    STONE: styles.stampStone,
    UNFRAMED: styles.stampUnframed,
  };

  const style = colors[type] || colors.VOID;

  return (
    <div className="cast-stamp pointer-events-none absolute right-5 top-5 z-20 md:right-8 md:top-8">
      <div
        data-cast-stamp={variant}
        className={`border-2 ${style} ${styles.stampSurface} px-2 py-1.5 font-mono text-lg font-bold uppercase tracking-[0.16em] backdrop-blur-sm sm:px-3 sm:py-2 sm:text-xl md:px-4 md:text-2xl`}
      >
        [{type}]
      </div>
    </div>
  );
}

function useProcessing(
  isLoading: boolean,
  language: CastLanguage | null
) {
  const [text, setText] = useState('');

  const messages = useMemo(
    () => castCopy(language).processing,
    [language]
  );

  useEffect(() => {
    if (!isLoading) {
      setText('');
      return;
    }

    let currentStep = 0;

    setText(messages[0]);

    const interval = window.setInterval(() => {
      currentStep += 1;

      if (currentStep < messages.length) {
        setText(messages[currentStep]);
      }
    }, 1200);

    return () =>
      window.clearInterval(interval);
  }, [isLoading, messages]);

  return {
    processingText: text,
  };
}

export default function CastClient({
  variant = 'page',
  lang = 'en',
}: {
  variant?: CastVariant;
  lang?: TempleLanguage;
}) {
  const { user } = useAuth();
  const identity = useTempleIdentity();
  const isModal = variant === 'modal';
  const subjectName =
    identity.displayName || user?.email || castCopy(lang).anonymity;

  // A localized route is an explicit language choice: /ru/cast opens the
  // reading in Russian and continues at question one instead of asking again.
  const [language, setLanguage] =
    useState<CastLanguage | null>(lang);

  const [currentStep, setCurrentStep] =
    useState(lang === 'en' ? 0 : 1);

  const [answers, setAnswers] =
    useState<string[]>([]);

  const [currentAnswer, setCurrentAnswer] =
    useState('');

  const [analysisData, setAnalysisData] =
    useState<AnalysisData | null>(null);

  const [displayedText, setDisplayedText] =
    useState('');

  const [archetype, setArchetype] =
    useState<Archetype | ''>('');

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState('');

  const [showStamp, setShowStamp] =
    useState(false);

  const [email, setEmail] =
    useState('');

  const [recordId, setRecordId] =
    useState<string | null>(null);

  const [captureToken, setCaptureToken] =
    useState<string | null>(null);

  const [emailSent, setEmailSent] =
    useState(false);

  const [emailLoading, setEmailLoading] =
    useState(false);

  const [emailError, setEmailError] =
    useState('');

  const { processingText } =
    useProcessing(loading, language);

  const copy = castCopy(language);

  const supabase = useMemo(
    () => createClient(),
    []
  );

  const [draftReady, setDraftReady] =
    useState(false);

  // Restore once, then keep the draft in sync. Modal switching must not erase
  // answers or a finished analysis.
  useEffect(() => {
    const draft = readRitualDraft<CastDraft>(
      CAST_DRAFT_KEY
    );

    if (draft) {
      if (
        draft.language === 'en' ||
        draft.language === 'ru' ||
        draft.language === 'de'
      ) {
        setLanguage(draft.language);
      }
      if (
        Number.isInteger(draft.currentStep) &&
        draft.currentStep >= 0 &&
        draft.currentStep <= 11
      ) {
        setCurrentStep(draft.currentStep);
      }
      if (Array.isArray(draft.answers)) {
        setAnswers(
          draft.answers.filter(
            (answer): answer is string =>
              typeof answer === 'string'
          )
        );
      }
      if (typeof draft.currentAnswer === 'string') {
        setCurrentAnswer(draft.currentAnswer);
      }
      if (draft.analysisData) {
        setAnalysisData(draft.analysisData);
      }
      if (isValidArchetype(draft.archetype)) {
        setArchetype(draft.archetype);
      }
      if (typeof draft.recordId === 'string') {
        setRecordId(draft.recordId);
      }
      if (typeof draft.captureToken === 'string') {
        setCaptureToken(draft.captureToken);
      }
      setEmailSent(Boolean(draft.emailSent));
    }

    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady) return;

    writeRitualDraft<CastDraft>(CAST_DRAFT_KEY, {
      language,
      currentStep,
      answers,
      currentAnswer,
      analysisData,
      archetype,
      recordId,
      captureToken,
      emailSent,
    });
  }, [
    analysisData,
    answers,
    archetype,
    captureToken,
    currentAnswer,
    currentStep,
    draftReady,
    emailSent,
    language,
    recordId,
  ]);

  const questions = language ? castCopy(language).questions : [];

  const currentQuestion =
    currentStep >= 1 &&
    currentStep <= 10
      ? questions[currentStep - 1]
      : '';

  const isAnswerValid =
    currentAnswer.trim().length > 2;

  useEffect(() => {
    if (
      currentStep !== 11 ||
      !analysisData
    ) {
      return;
    }

    const formatted =
      formatAnalysisText(
        analysisData,
        language
      );

    let index = 0;
    let timeoutId: number | null = null;

    setDisplayedText('');
    setShowStamp(false);

    const interval = window.setInterval(() => {
      const nextChunk = formatted.slice(
        index,
        index + 3
      );

      index += nextChunk.length;

      setDisplayedText(
        formatted.slice(0, index)
      );

      if (index >= formatted.length) {
        window.clearInterval(interval);

        timeoutId = window.setTimeout(
          () => setShowStamp(true),
          400
        );
      }
    }, 18);

    return () => {
      window.clearInterval(interval);

      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [
    currentStep,
    analysisData,
    language,
  ]);

  function handleLanguageSelect(
    lang: CastLanguage
  ) {
    setLanguage(lang);
    setCurrentStep(1);
    setAnswers([]);
    setCurrentAnswer('');
    setError('');
    setAnalysisData(null);
    setDisplayedText('');
    setArchetype('');
    setRecordId(null);
    setCaptureToken(null);
    setShowStamp(false);
    setEmail('');
    setEmailSent(false);
    setEmailError('');
  }

  function formatAnalysisText(
    parsed: AnalysisData,
    resultArchetype: CastLanguage | null
  ) {
    const resultCopy = castCopy(resultArchetype);
    const labels = resultCopy.labels;

    return [
      `[ ${resultCopy.archetypeLabel} ]`,
      parsed.archetype,
      '',
      `[ ${labels.agency} ]`,
      `${parsed.agency_index}/100`,
      '',
      `[ ${labels.scores} ]`,
      `VOID: ${parsed.scores.VOID} / STONE: ${parsed.scores.STONE} / NOISE: ${parsed.scores.NOISE} / UNFRAMED: ${parsed.scores.UNFRAMED}`,
      '',
      `[ ${labels.summary} ]`,
      parsed.executive_summary,
      '',
      `[ ${labels.weaknesses} ]`,
      parsed.structural_weaknesses,
      '',
      `[ ${labels.assets} ]`,
      parsed.core_assets,
      '',
      `[ ${labels.directive} ]`,
      parsed.strategic_directive,
    ].join('\n');
  }

  async function runAnalysis(
    finalAnswers: string[]
  ) {
    setLoading(true);
    setError('');
    setDisplayedText('');
    setAnalysisData(null);
    setArchetype('');
    setRecordId(null);
    setCaptureToken(null);
    setShowStamp(false);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const token =
        session?.access_token || '';

      const res = await fetch(
        '/api/cast',
        {
          method: 'POST',
          headers: {
            'Content-Type':
              'application/json',
            ...(token
              ? {
                  Authorization:
                    `Bearer ${token}`,
                }
              : {}),
          },
          body: JSON.stringify({
            answers: finalAnswers,
            language,
            show_identity: readPublicIdentityPreference(),
          }),
        }
      );

      let data: CastResponse;

      try {
        data = await res.json();
      } catch {
        throw new Error(
          'The reading could not be completed.'
        );
      }

      if (!res.ok) {
        throw new Error(
          data.error ||
            'The reading could not be completed.'
        );
      }

      if (
        !data.analysis ||
        !data.archetype ||
        !data.recordId ||
        !data.captureToken
      ) {
        throw new Error(
          'The reading came back incomplete.'
        );
      }

      const normalizedArchetype =
        data.archetype.toUpperCase();

      if (
        !isValidArchetype(
          normalizedArchetype
        )
      ) {
        throw new Error(
          'The reading returned an unknown archetype.'
        );
      }

      if (
        data.analysis.agency_index < 0 ||
        data.analysis.agency_index > 100
      ) {
        throw new Error(
          'The reading returned an invalid score.'
        );
      }

      setAnalysisData(data.analysis);
      setArchetype(
        normalizedArchetype
      );
      setRecordId(data.recordId);
      setCaptureToken(
        data.captureToken
      );
    } catch (err) {
      console.error(
        '[Cast] Analysis failed:',
        err
      );

      setError(
        castErrorMessage(
          err instanceof Error ? err.message : null,
          language
        )
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleNext() {
    if (
      !isAnswerValid ||
      loading ||
      currentStep > 10
    ) {
      return;
    }

    const newAnswers = [
      ...answers,
      currentAnswer.trim(),
    ];

    setAnswers(newAnswers);
    setCurrentAnswer('');

    if (currentStep < 10) {
      setCurrentStep(
        currentStep + 1
      );
      return;
    }

    setCurrentStep(11);

    await runAnalysis(newAnswers);
  }

  async function handleRetry() {
    if (
      answers.length !== 10 ||
      !language ||
      loading
    ) {
      return;
    }

    await runAnalysis(answers);
  }

  function handleKeyDown(
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      isAnswerValid &&
      !loading
    ) {
      e.preventDefault();
      void handleNext();
    }
  }

  async function handleEmailSubmit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (
      !email.trim() ||
      !recordId ||
      !captureToken ||
      emailLoading
    ) {
      return;
    }

    setEmailLoading(true);
    setEmailError('');

    try {
      const res = await fetch(
        '/api/cast/capture',
        {
          method: 'POST',
          headers: {
            'Content-Type':
              'application/json',
          },
          body: JSON.stringify({
            recordId,
            captureToken,
            email: email.trim(),
          }),
        }
      );

      const data = await res
        .json()
        .catch(() => null);

      if (!res.ok) {
        throw new Error(
          data?.error ||
            'This reading could not be linked to that email.'
        );
      }

      setEmailSent(true);
      setCaptureToken(null);
    } catch (err) {
      console.error(
        '[Cast] Email capture failed:',
        err
      );

      setEmailError(
        castErrorMessage(
          err instanceof Error ? err.message : null,
          language
        )
      );
    } finally {
      setEmailLoading(false);
    }
  }

  return (
    <div
      className={`cast-page ${
        isModal ? 'cast-page--modal min-h-full' : 'min-h-[100dvh]'
      } antialiased ${
        isModal ? styles.pageModal : styles.page
      }`}
      data-cast-variant={variant}
      data-cast-surface={isModal ? 'lamplight' : 'daylight'}
      data-temple-theme={isModal ? undefined : 'light'}
      lang={language ?? lang}
      dir="ltr"
    >
      <HtmlLanguage lang={language ?? lang} />
      {!isModal && <TempleTopBar backTo="temple" tone="sanctuary" lang={lang} />}

      {!isModal && (
        <header className={styles.masthead}>
          <p className={styles.eyebrow}>{copy.sanctuaryLabel}</p>

          <h1 className={styles.pageTitle}>{copy.stageLabel}</h1>

          <p className={styles.displayLede}>{copy.pageLede}</p>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <SectionLanguageSwitcher
              section="temple"
              currentLang={lang}
              hint={copy.continueIn}
              paths={{
                en: localizedTemplePath('cast', 'en'),
                ru: localizedTemplePath('cast', 'ru'),
                de: localizedTemplePath('cast', 'de'),
              }}
            />
          </div>
        </header>
      )}

      {/* LANGUAGE SELECT — one minimal selector, no card pair */}
      {currentStep === 0 && (
        <div className={`cast-stage ${styles.stageBody}`}>
          <section
            className={`cast-intro ${styles.panel}`}
            aria-labelledby="cast-language-title"
            data-testid="cast-language-select"
          >
            <h2
              id="cast-language-title"
              className={styles.heading}
            >
              {copy.languageTitle}
            </h2>

            <div
              aria-hidden="true"
              className={styles.rule}
            />

            {/*
             * Consent must precede participation. This disclosure is visible on
             * the first screen, before a language is chosen or any question is
             * answered, and names the AI processor, private storage and the
             * public boundary in plain language.
             */}
            <section
              data-testid="cast-disclosure"
              aria-labelledby="cast-disclosure-title"
              className={styles.disclosure}
            >
              <h3
                id="cast-disclosure-title"
                className={styles.disclosureTitle}
              >
                {copy.disclosureTitle}
              </h3>

              <p className={styles.disclosureBody}>
                {copy.disclosure}
              </p>

              <p
                lang={language ?? 'ru'}
                className={styles.disclosureBodyMuted}
              >
                {castCopy(language ?? 'ru').disclosureSecondary}
              </p>
            </section>

            <div
              role="group"
              aria-label={copy.languageGroup}
              className="mt-6 grid gap-2.5 sm:grid-cols-2"
            >
              {(
                [
                  {
                    lang: 'en' as const,
                    label: 'English',
                    meta: 'EN',
                  },
                  {
                    lang: 'ru' as const,
                    label: 'Русский',
                    meta: 'RU',
                  },
                  {
                    lang: 'de' as const,
                    label: 'Deutsch',
                    meta: 'DE',
                  },
                ] as const
              ).map(item => (
                <button
                  key={item.lang}
                  type="button"
                  lang={item.lang}
                  aria-label={copy.continueIn(item.label)}
                  onClick={() =>
                    handleLanguageSelect(
                      item.lang
                    )
                  }
                  className={`group/button ${styles.choice}`}
                >
                  <span className="font-serif text-sm tracking-[0.08em]">
                    {item.label}
                  </span>

                  <span className="flex items-center gap-3">
                    <span className={styles.choiceMeta}>
                      {item.meta}
                    </span>

                    <ArrowRight
                      size={15}
                      aria-hidden="true"
                      className="transition-transform group-hover/button:translate-x-1"
                    />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* QUESTIONS */}
      {currentStep > 0 &&
        currentStep <= 10 &&
        language && (
          <div className={`cast-stage ${styles.stageBody} ${styles.stageBodyTop}`}>
            <div className="w-full">
              <div
                className={`mb-4 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.22em] ${styles.muted}`}
              >
                <span className="flex items-center gap-2">
                  <Sparkles
                    size={11}
                    aria-hidden="true"
                    className={styles.accent}
                  />

                  {copy.questionCounter(currentStep)}
                </span>

                <span>
                  {copy.stageLabel}
                </span>
              </div>

              <p
                data-testid="cast-question-disclosure"
                className={`mb-4 text-[10px] uppercase leading-relaxed tracking-[0.12em] ${styles.faint}`}
              >
                {copy.shortDisclosure}
              </p>

              <div className={styles.questionPanel}>
                {renderQuestionText(
                  currentQuestion
                )}
              </div>

              <textarea
                autoFocus
                value={currentAnswer}
                onChange={e =>
                  setCurrentAnswer(
                    e.target.value
                  )
                }
                onKeyDown={handleKeyDown}
                disabled={loading}
                maxLength={4000}
                className={`mb-4 mt-4 min-h-[96px] w-full resize-none text-sm sm:mb-5 sm:min-h-[150px] ${styles.input}`}
                placeholder={copy.placeholder}
              />

              <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                <span
                  className={`order-2 hidden font-mono text-[9px] uppercase tracking-[0.18em] sm:order-1 sm:inline ${styles.faint}`}
                >
                  {copy.enterHint}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    void handleNext()
                  }
                  disabled={
                    !isAnswerValid ||
                    loading
                  }
                  className={`order-1 w-full sm:order-2 sm:w-auto ${styles.primary}`}
                >
                  {currentStep === 10
                    ? copy.analyze
                    : copy.next}
                </button>
              </div>
            </div>
          </div>
        )}

      {/* RESULT */}
      {currentStep === 11 && (
        <div className={`cast-stage ${styles.stageBody} ${styles.stageBodyTop} ${styles.resultStage}`}>
          {loading ? (
            <div className="flex min-h-[50vh] flex-col items-center justify-center">
              <div
                className={`flex items-center gap-2 text-center font-mono text-xs tracking-[0.28em] md:text-sm ${styles.accent}`}
                role="status"
                aria-live="polite"
              >
                <RefreshCw
                  className="animate-spin"
                  size={15}
                  aria-hidden="true"
                />

                {processingText ||
                  copy.initiating}
              </div>

              <div
                className={`mt-8 h-px w-64 overflow-hidden ${styles.progressTrack}`}
              >
                <div className={`h-full w-1/3 animate-progress-indeterminate ${styles.progressBar}`} />
              </div>
            </div>
          ) : error ? (
            <div className="flex min-h-[50vh] items-center justify-center text-center">
              <div
                className={`w-full max-w-lg ${styles.panel} ${styles.errorPanel}`}
                role="alert"
              >
                <AlertTriangle
                  size={24}
                  aria-hidden="true"
                  className={`mx-auto mb-5 ${styles.accent}`}
                />

                <div
                  className={`mb-4 font-mono text-[10px] uppercase tracking-[0.25em] ${styles.accent}`}
                >
                  {copy.errorTitle}
                </div>

                <p
                  className={`mb-7 text-sm leading-relaxed ${styles.muted}`}
                >
                  {error}
                </p>

                <button
                  type="button"
                  onClick={() =>
                    void handleRetry()
                  }
                  disabled={
                    answers.length !==
                      10 || loading
                  }
                  className={`inline-flex items-center gap-2 ${styles.secondary}`}
                >
                  <RefreshCw
                    size={14}
                    aria-hidden="true"
                  />

                  {copy.retry}
                </button>
              </div>
            </div>
          ) : analysisData ? (
            <>
              <div
                className={`relative mb-6 ${styles.panel} ${styles.resultPanel}`}
              >
                {showStamp &&
                  archetype && (
                    <Stamp
                      type={archetype}
                      variant={variant}
                    />
                  )}

                <div
                  className={`mb-6 flex flex-col justify-between gap-2 border-b pb-4 pr-24 font-mono text-[9px] uppercase tracking-[0.2em] sm:flex-row sm:pr-40 ${styles.divider} ${styles.muted}`}
                >
                  <span>{copy.subject}: {subjectName}</span>

                  <span>
                    {copy.readingNumber}{' '}
                    {recordId
                      ? recordId.slice(
                          0,
                          8
                        )
                      : 'LOCAL'}
                  </span>
                </div>

                <p
                  className={`mb-4 text-[10px] uppercase leading-relaxed tracking-[0.12em] ${styles.muted}`}
                >
                  {copy.interpretation}
                </p>

                <pre
                  className={`whitespace-pre-wrap font-mono text-xs font-light leading-loose md:text-sm ${styles.analysis}`}
                >
                  {displayedText}

                  {displayedText.length <
                    formatAnalysisText(
                      analysisData,
                      language
                    ).length && (
                    <span
                      className={`ml-1 inline-block w-2 animate-pulse px-1 ${styles.cursor}`}
                    >
                      {' '}
                    </span>
                  )}
                </pre>
              </div>

              {!user &&
                recordId &&
                (captureToken || emailSent) && (
                  <div
                    className={`mb-6 ${styles.panelSoft}`}
                  >
                    <h3
                      className={`mb-2 font-serif text-base tracking-[0.02em] ${styles.heading}`}
                    >
                      {copy.archiveTitle}
                    </h3>

                    <p
                      className={`mb-5 text-xs leading-relaxed ${styles.muted}`}
                    >
                      {copy.archiveBody}
                    </p>

                    {emailSent ? (
                      <div
                        className={`py-3 font-mono text-[10px] uppercase tracking-[0.18em] ${styles.accent}`}
                        role="status"
                      >
                        {copy.saved}
                      </div>
                    ) : (
                      <>
                        <form
                          onSubmit={
                            handleEmailSubmit
                          }
                          className="flex flex-col gap-3 sm:flex-row"
                        >
                          <input
                            type="email"
                            required
                            maxLength={254}
                            placeholder="name@domain.com"
                            value={email}
                            onChange={e =>
                              setEmail(
                                e.target.value
                              )
                            }
                            disabled={
                              emailLoading
                            }
                            className={`flex-1 text-sm ${styles.input}`}
                          />

                          <button
                            type="submit"
                            disabled={
                              emailLoading
                            }
                            className={styles.secondary}
                          >
                            {emailLoading
                              ? '...'
                              : copy.secure}
                          </button>
                        </form>

                        {emailError && (
                          <p
                            className={`mt-3 text-xs ${styles.error}`}
                            role="alert"
                          >
                            {emailError}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}

              <div className="mt-6 text-center">
                <Link
                  href={localizedTemplePath('sanctuary', lang)}
                  className={`inline-flex items-center ${styles.secondary}`}
                >
                  {copy.returnToTemple}
                </Link>
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}