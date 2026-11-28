import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import SaveAsPdfButton from '@/components/portfolio/SaveAsPdfButton';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  AFTER_THE_MONUMENT,
  BIOGRAPHY,
  CONTACT,
  HEART_AND_ANGEL,
  MEDIUM_SEQUENCE,
  MOVEMENTS,
  OTHER_PROJECTS,
  PORTFOLIO_IMAGES,
  PRACTICE_CHRONOLOGY,
  RESIDENCY_PROPOSITIONS,
  SHARED_WORLD,
  STATEMENT,
  TEMPLE,
  WORK_KIND_LABELS,
  WORK_KINDS,
  describeWorkRecord,
  type PortfolioImage,
} from '@/lib/portfolio/content';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { breadcrumbJsonLd, collectionPageJsonLd, creativeWorkJsonLd } from '@/lib/structuredData';
import styles from './portfolio.module.css';

const copy = ROUTE_COPY['/portfolio'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/portfolio',
  type: 'website',
  imageWidth: 2136,
  imageHeight: 1383,
  languages: {
    'x-default': '/portfolio',
    en: '/portfolio',
  },
  keywords: [
    'Anton Merkurov',
    'artist portfolio',
    'Heart & Angel',
    'contemporary painting',
    'drawing',
    'public art',
    'digital art',
    'Digital Temple',
    'artist residency',
    'open call',
    'gallery',
  ],
});

type FigureProps = {
  image: PortfolioImage;
  className?: string;
  sizes: string;
  preload?: boolean;
};

function Figure({ image, className = '', sizes, preload = false }: FigureProps) {
  const meta = describeWorkRecord(image.record);

  return (
    <figure className={`${styles.figure} ${className}`.trim()}>
      <div className={styles.imageFrame}>
        <Image
          src={image.src}
          alt={image.alt}
          width={image.width}
          height={image.height}
          sizes={sizes}
          quality={84}
          preload={preload}
          loading={preload ? undefined : 'eager'}
        />
      </div>
      <figcaption className={styles.caption}>
        <span className={styles.captionKind}>{WORK_KIND_LABELS[image.record.kind]}</span>
        <span className={styles.captionTitle}>{image.record.title}</span>
        {meta ? <span className={styles.captionMeta}>{meta}</span> : null}
      </figcaption>
    </figure>
  );
}

function SectionLabel({ index, children }: { index: string; children: React.ReactNode }) {
  return (
    <div className={styles.sectionLabel}>
      <span>{children}</span>
      <span aria-hidden="true">{index}</span>
    </div>
  );
}

function WorkRecordList({ image }: { image: PortfolioImage }) {
  const { record } = image;

  return (
    <div className={styles.recordBody}>
      <p className={styles.recordKind}>{WORK_KIND_LABELS[record.kind]}</p>
      <h3 className={styles.recordTitle}>{record.title}</h3>
      <dl className={styles.recordFields}>
        {record.date ? (
          <div>
            <dt>Date</dt>
            <dd>{record.date}</dd>
          </div>
        ) : null}
        {record.series ? (
          <div>
            <dt>Series</dt>
            <dd>{record.series}</dd>
          </div>
        ) : null}
        {record.medium ? (
          <div>
            <dt>Medium</dt>
            <dd>{record.medium}</dd>
          </div>
        ) : null}
        {record.dimensions ? (
          <div>
            <dt>Dimensions</dt>
            <dd>{record.dimensions}</dd>
          </div>
        ) : null}
        {record.context ? (
          <div>
            <dt>Context</dt>
            <dd>{record.context}</dd>
          </div>
        ) : null}
        <div>
          <dt>Image credit</dt>
          <dd>{record.credit}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function PortfolioPage() {
  const register = Object.entries(PORTFOLIO_IMAGES);

  return (
    <div className={styles.page} data-portfolio-page>
      <SaveAsPdfButton />

      <JsonLd
        data={collectionPageJsonLd({
          path: '/portfolio',
          name: 'Anton Merkurov — Selected Works',
          description: copy.description,
          items: [
            { name: 'Heart & Angel', url: '/heartandangel' },
            { name: 'The Temple', url: '/temple' },
            { name: 'After the Monument', url: '/portfolio#after-the-monument' },
            { name: 'UNFRAMED', url: '/unframed' },
            { name: 'Heritage Archive', url: '/heritage' },
            { name: 'Media Archive', url: '/media' },
          ],
        })}
      />
      <JsonLd
        data={creativeWorkJsonLd({
          path: '/portfolio#heart-and-angel',
          name: 'Heart & Angel',
          description:
            'An evolving artistic universe by Anton Merkurov, begun in 2015: painting, drawing, physical objects, public space, digital environments and the Temple.',
          datePublished: '2015',
          image: PORTFOLIO_IMAGES.world.src,
          genre: 'Contemporary art',
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Portfolio', path: '/portfolio' },
        ])}
      />

      <article>
        <header className={styles.cover} id="top">
          <div className={styles.coverText}>
            <p className={styles.eyebrow}>Portfolio · Artist dossier</p>
            <h1 className={styles.name}>
              <span>Anton</span> <span>Merkurov</span>
            </h1>
            <p className={styles.coverTitle}>Selected Works</p>
            <p className={styles.coverLede}>
              Anton Merkurov is an artist and writer. Since 2015 his practice has developed{' '}
              <em>Heart &amp; Angel</em>, a single visual language moving from drawing and painting
              into objects, public space, digital environments and the Temple.
            </p>
            <p className={styles.formula}>
              Drawing is the source. Every other form changes the conditions of encounter.
            </p>
            <nav className={styles.coverNav} aria-label="Portfolio sections">
              <Link href="/">Home</Link>
              <a href="#statement">Statement</a>
              <a href="#heart-and-angel">Heart &amp; Angel</a>
              <a href="#temple">The Temple</a>
              <a href="#after-the-monument">After the Monument</a>
              <a href="#biography">Chronology</a>
              <a href="#residencies">Residencies</a>
              <a href="#contact">Contact</a>
            </nav>
            <p className={styles.coverMeta}>
              Painting · Drawing · Objects · Public space · Digital · Ritual
            </p>
          </div>

          <Figure
            image={PORTFOLIO_IMAGES.heroPainting}
            className={styles.coverFigure}
            sizes="(max-width: 900px) 100vw, 52vw"
            preload
          />
        </header>

        <section className={styles.statement} id="statement" aria-labelledby="statement-title">
          <SectionLabel index="01">Artist statement</SectionLabel>
          <div className={styles.statementGrid}>
            <h2 className={styles.statementLead} id="statement-title">
              {STATEMENT.lead}
            </h2>
            <div className={styles.bodyCopy}>
              {STATEMENT.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <div className={styles.researchQuestion} role="note">
                <span className={styles.researchQuestionLabel}>Research question</span>
                <p>{STATEMENT.question}</p>
              </div>
              <p className={styles.pull}>
                Image becomes object. Object enters public space. Public space becomes a digital
                environment. The digital environment becomes a sacred space. The sacred space opens
                toward a shared world.
              </p>
            </div>
          </div>
        </section>

        <section
          className={styles.chapter}
          id="heart-and-angel"
          aria-labelledby="heart-and-angel-title"
        >
          <div className={styles.chapterHeader}>
            <SectionLabel index="02">The centre</SectionLabel>
            <div className={styles.chapterTitleRow}>
              <div>
                <h2 className={styles.chapterTitle} id="heart-and-angel-title">
                  {HEART_AND_ANGEL.title}
                </h2>
                <p className={styles.chapterSubtitle}>{HEART_AND_ANGEL.subtitle}</p>
              </div>
              <p className={styles.year}>{HEART_AND_ANGEL.year}</p>
            </div>
            <p className={styles.chapterLede}>{HEART_AND_ANGEL.lead}</p>
            <blockquote className={styles.motto}>
              <p>“{HEART_AND_ANGEL.motto}”</p>
            </blockquote>
          </div>

          <div className={styles.chapterIntro}>
            {HEART_AND_ANGEL.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          <ol className={styles.sequence} aria-label="The development of Heart & Angel">
            {MEDIUM_SEQUENCE.map((medium, index) => (
              <li key={medium}>
                <span className={styles.sequenceIndex} aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{medium}</span>
              </li>
            ))}
          </ol>

          <div className={styles.documentationIntro}>
            <p>{HEART_AND_ANGEL.documentationNote}</p>
            <ul className={styles.kindLegend} aria-label="Documentation key">
              {WORK_KINDS.map((kind) => (
                <li key={kind.id}>
                  <span className={styles.kindLabel}>{kind.label}</span>
                  <span className={styles.kindDescription}>{kind.description}</span>
                </li>
              ))}
            </ul>
          </div>

          <figure className={styles.worldFigure}>
            <div className={styles.worldFrame}>
              <Image
                src={PORTFOLIO_IMAGES.world.src}
                alt={PORTFOLIO_IMAGES.world.alt}
                width={PORTFOLIO_IMAGES.world.width}
                height={PORTFOLIO_IMAGES.world.height}
                sizes="(max-width: 1200px) 100vw, 1200px"
                quality={88}
                loading="eager"
              />
            </div>
            <figcaption className={styles.caption}>
              <span className={styles.captionKind}>
                {WORK_KIND_LABELS[PORTFOLIO_IMAGES.world.record.kind]}
              </span>
              <span className={styles.captionTitle}>{PORTFOLIO_IMAGES.world.record.title}</span>
              <span className={styles.captionMeta}>
                {describeWorkRecord(PORTFOLIO_IMAGES.world.record)}
              </span>
            </figcaption>
          </figure>
        </section>

        {MOVEMENTS.map((movement) => (
          <section
            key={movement.id}
            className={`${styles.movement} ${styles[`movement_${movement.layout}`]}`}
            id={movement.id}
            aria-labelledby={`${movement.id}-title`}
          >
            <div className={styles.movementHeader}>
              <p className={styles.movementIndex} aria-hidden="true">
                {movement.index}
              </p>
              <div>
                <p className={styles.movementMedium}>{movement.medium}</p>
                <h2 className={styles.movementTitle} id={`${movement.id}-title`}>
                  {movement.title}
                </h2>
                <p className={styles.movementChapter}>{movement.chapter}</p>
              </div>
            </div>

            {movement.layout === 'objects' ? (
              <>
                <div className={styles.objectsIntro}>
                  <div className={styles.bodyCopy}>
                    {movement.body.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                </div>
                <div className={styles.objectStrip}>
                  <Figure
                    image={PORTFOLIO_IMAGES.tshirts}
                    className={styles.objectTshirts}
                    sizes="(max-width: 900px) 100vw, 45vw"
                  />
                  <Figure
                    image={PORTFOLIO_IMAGES.mug}
                    className={styles.objectMug}
                    sizes="(max-width: 900px) 50vw, 24vw"
                  />
                  <Figure
                    image={PORTFOLIO_IMAGES.postcards}
                    className={styles.objectPostcards}
                    sizes="(max-width: 900px) 50vw, 24vw"
                  />
                </div>
              </>
            ) : movement.layout === 'public' ? (
              <>
                <div className={styles.publicIntro}>
                  <div className={styles.bodyCopy}>
                    {movement.body.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                  <Figure
                    image={PORTFOLIO_IMAGES.streetSticker}
                    className={styles.streetSticker}
                    sizes="(max-width: 900px) 70vw, 20vw"
                  />
                </div>
                <Figure
                  image={PORTFOLIO_IMAGES.graffiti}
                  className={styles.graffitiFigure}
                  sizes="100vw"
                />
              </>
            ) : movement.layout === 'digital' ? (
              <>
                <div className={styles.digitalIntro}>
                  <div className={styles.bodyCopy}>
                    {movement.body.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                  <div className={styles.digitalArtifacts}>
                    <Figure
                      image={PORTFOLIO_IMAGES.stickerSheet}
                      className={styles.stickerSheet}
                      sizes="(max-width: 900px) 100vw, 34vw"
                    />
                    <Figure
                      image={PORTFOLIO_IMAGES.candle}
                      className={styles.candleFigure}
                      sizes="(max-width: 900px) 70vw, 24vw"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className={styles.imageGrid}>
                <div className={styles.imageGridCopy}>
                  <div className={styles.bodyCopy}>
                    {movement.body.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                </div>
                <div className={styles.imageGridFigures}>
                  {movement.images.map((imageKey) => (
                    <Figure
                      key={imageKey}
                      image={PORTFOLIO_IMAGES[imageKey]}
                      className={styles.imageGridFigure}
                      sizes="(max-width: 900px) 100vw, 32vw"
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        ))}

        <section className={styles.register} id="register" aria-labelledby="register-title">
          <div className={styles.registerHeader}>
            <SectionLabel index="02·A">Documentation register</SectionLabel>
            <h2 className={styles.sectionTitle} id="register-title">
              Work and image register
            </h2>
            <p className={styles.registerNote}>
              Every image in this dossier is listed here with the facts that are actually known.
              Missing dates, dimensions and locations are not filled in.
            </p>
          </div>
          <ol className={styles.registerList} aria-label="Work and image register">
            {register.map(([key, image]) => (
              <li key={key} className={styles.registerItem}>
                <WorkRecordList image={image} />
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.temple} id="temple" aria-labelledby="temple-title">
          <div className={styles.templeHeader}>
            <SectionLabel index="03">Sacred space</SectionLabel>
            <h2 className={styles.templeTitle} id="temple-title">
              {TEMPLE.title}
            </h2>
            <p className={styles.templeSubtitle}>{TEMPLE.subtitle}</p>
          </div>

          <div className={styles.templeTriptych}>
            {TEMPLE.images.map((imageKey, index) => (
              <Figure
                key={imageKey}
                image={PORTFOLIO_IMAGES[imageKey]}
                className={`${styles.templeFigure} ${styles[`templeFigure${index}`]}`}
                sizes="(max-width: 900px) 100vw, 30vw"
              />
            ))}
          </div>

          <div className={styles.templeBody}>
            <div className={styles.templeCopy}>
              <p className={styles.templeRelation}>{TEMPLE.relation}</p>
              {TEMPLE.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>

            <dl className={styles.templeElements}>
              {TEMPLE.elements.map((element) => (
                <div key={element.title}>
                  <dt>{element.title}</dt>
                  <dd>{element.body}</dd>
                </div>
              ))}
            </dl>
          </div>

          <p className={styles.templeLiveNote}>{TEMPLE.liveNote}</p>

          <div className={styles.templeFoot}>
            <p className={styles.templeRitualLabel}>Rituals</p>
            <ul className={styles.rituals}>
              {TEMPLE.rituals.map((ritual) => (
                <li key={ritual.title}>
                  <Link href={ritual.href}>{ritual.title}</Link>
                </li>
              ))}
            </ul>
            <Link className={styles.templeLink} href="/temple">
              Enter the Temple <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </section>

        <section
          className={styles.sharedWorld}
          id="shared-world"
          aria-labelledby="shared-world-title"
        >
          <div className={styles.sharedWorldTop}>
            <SectionLabel index="04">Next chapter</SectionLabel>
            <p className={styles.status}>{SHARED_WORLD.status}</p>
          </div>
          <div className={styles.sharedWorldGrid}>
            <div>
              <h2 className={styles.sharedWorldTitle} id="shared-world-title">
                {SHARED_WORLD.title}
              </h2>
              <div className={styles.sharedWorldCopy}>
                {SHARED_WORLD.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>
            <div className={styles.sharedWorldComposition} aria-hidden="true">
              <div className={styles.sharedWorldOrbit} />
              <p>{SHARED_WORLD.words[0]}</p>
              <p>{SHARED_WORLD.words[1]}</p>
              <p>{SHARED_WORLD.words[2]}</p>
            </div>
          </div>
        </section>

        <section
          className={styles.afterMonument}
          id="after-the-monument"
          aria-labelledby="after-the-monument-title"
        >
          <div className={styles.afterMonumentTop}>
            <SectionLabel index="05">Research direction</SectionLabel>
            <p className={styles.status}>{AFTER_THE_MONUMENT.status}</p>
          </div>
          <div className={styles.afterMonumentGrid}>
            <div className={styles.afterMonumentCopy}>
              <h2 className={styles.afterMonumentTitle} id="after-the-monument-title">
                {AFTER_THE_MONUMENT.title}
              </h2>
              <p className={styles.afterMonumentSubtitle}>{AFTER_THE_MONUMENT.subtitle}</p>
              <p className={styles.afterMonumentLede}>{AFTER_THE_MONUMENT.lede}</p>
              {AFTER_THE_MONUMENT.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <div className={styles.afterQuestion} role="note">
                <span className={styles.researchQuestionLabel}>Research question</span>
                <p>{AFTER_THE_MONUMENT.question}</p>
              </div>
              <div className={styles.afterLists}>
                <div>
                  <h3>Possible methods</h3>
                  <ul>
                    {AFTER_THE_MONUMENT.methods.map((method) => (
                      <li key={method}>{method}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>Possible outcomes</h3>
                  <ul>
                    {AFTER_THE_MONUMENT.outcomes.map((outcome) => (
                      <li key={outcome}>{outcome}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <nav className={styles.sourceLinks} aria-label="After the Monument source material">
                <p>Source material</p>
                {AFTER_THE_MONUMENT.sources.map((source) => (
                  <Link key={source.href} href={source.href}>
                    {source.label} <span aria-hidden="true">→</span>
                  </Link>
                ))}
              </nav>
            </div>
            <Figure
              image={AFTER_THE_MONUMENT.image}
              className={styles.afterMonumentFigure}
              sizes="(max-width: 900px) 100vw, 38vw"
            />
          </div>
        </section>

        <section
          className={styles.otherProjects}
          id="other-projects"
          aria-labelledby="other-projects-title"
        >
          <SectionLabel index="06">Related projects and archives</SectionLabel>
          <h2 className={styles.sectionTitle} id="other-projects-title">
            Other rooms of the same practice
          </h2>
          <p className={styles.sectionIntro}>
            These projects are context, archive and editorial work. They are not substitutes for the
            artwork.
          </p>
          <div className={styles.projectList}>
            {OTHER_PROJECTS.map((project) => (
              <article className={styles.projectRow} key={project.title}>
                <div>
                  <h3 className={styles.projectTitle}>
                    <Link href={project.href}>{project.title}</Link>
                  </h3>
                  <p className={styles.projectKind}>{project.kind}</p>
                </div>
                <p className={styles.projectBody}>{project.body}</p>
                <Link
                  className={styles.projectLink}
                  href={project.href}
                  aria-label={`Open ${project.title}`}
                >
                  Open <span aria-hidden="true">↗</span>
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.biography} id="biography" aria-labelledby="biography-title">
          <SectionLabel index="07">Biography / selected chronology</SectionLabel>
          <div className={styles.biographyGrid}>
            <div>
              <h2 className={styles.sectionTitle} id="biography-title">
                Anton Merkurov
              </h2>
              <p className={styles.bioShort}>{BIOGRAPHY.short}</p>
              <div className={styles.bioExtended}>
                {BIOGRAPHY.extended.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>
            <dl className={styles.facts}>
              {BIOGRAPHY.facts.map((fact) => (
                <div className={styles.factRow} key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className={styles.chronology}>
            <div className={styles.chronologyIntro}>
              <h3>Selected projects and practice</h3>
              <p>{PRACTICE_CHRONOLOGY.note}</p>
            </div>
            <ol className={styles.chronologyList}>
              {PRACTICE_CHRONOLOGY.entries.map((entry) => (
                <li key={`${entry.year}-${entry.title}`}>
                  <p className={styles.chronologyYear}>{entry.year}</p>
                  <div>
                    <h4>{entry.title}</h4>
                    <p>{entry.body}</p>
                    <p className={styles.chronologyMeta}>
                      {entry.kind} ·{' '}
                      <Link href={entry.source}>
                        Source <span aria-hidden="true">→</span>
                      </Link>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          className={styles.residencies}
          id="residencies"
          aria-labelledby="residencies-title"
        >
          <SectionLabel index="08">Residency and institutional context</SectionLabel>
          <h2 className={styles.sectionTitle} id="residencies-title">
            Research propositions
          </h2>
          <p className={styles.sectionIntro}>{RESIDENCY_PROPOSITIONS.intro}</p>
          <ol className={styles.propositionList}>
            {RESIDENCY_PROPOSITIONS.items.map((proposal) => (
              <li key={proposal.number} className={styles.proposition}>
                <p className={styles.propositionNumber} aria-hidden="true">
                  {proposal.number}
                </p>
                <div>
                  <div className={styles.propositionTop}>
                    <h3>{proposal.title}</h3>
                    <p className={styles.propositionStatus}>{proposal.status}</p>
                  </div>
                  <dl className={styles.propositionFields}>
                    <div>
                      <dt>Question</dt>
                      <dd>{proposal.question}</dd>
                    </div>
                    <div>
                      <dt>Possible method</dt>
                      <dd>{proposal.method}</dd>
                    </div>
                    <div>
                      <dt>Possible outcome</dt>
                      <dd>{proposal.outcome}</dd>
                    </div>
                  </dl>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.contact} id="contact" aria-labelledby="contact-title">
          <SectionLabel index="09">Contact / links</SectionLabel>
          <div className={styles.contactGrid}>
            <div>
              <h2 className={styles.contactTitle} id="contact-title">
                For residencies, exhibitions, institutions and commissions.
              </h2>
              <p className={styles.contactBody}>
                Professional enquiries are welcome by email or through the private office. The
                public archive, project pages and social channels are listed alongside.
              </p>
              <a className={styles.email} href={CONTACT.emailHref}>
                {CONTACT.email}
              </a>
            </div>
            <nav className={styles.contactLinks} aria-label="Contact and project links">
              {CONTACT.links.map((link) =>
                'external' in link && link.external ? (
                  <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
                    {link.label} <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <Link key={link.label} href={link.href}>
                    {link.label} <span aria-hidden="true">→</span>
                  </Link>
                )
              )}
            </nav>
          </div>
          <p className={styles.colophon}>
            Anton Merkurov — Selected Works · Edition 2026 · Web artist dossier. A separate A4 PDF
            edition is available from the Save as PDF control.
          </p>
        </section>
      </article>
    </div>
  );
}
