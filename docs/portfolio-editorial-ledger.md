# /portfolio — editorial fact ledger

This ledger records the first-party evidence behind the portfolio's factual
claims. It is an editorial working note, not a substitute for owner approval.

Legend: **A** = first-party page in this repository; **B** = repository data /
public asset; **C** = proposal or explicitly unverified status.

## Identity and biography

| Claim                                                                                                     | Source                                                          | Confidence  | Published status                            |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------- | ------------------------------------------- |
| Anton Merkurov is an artist and writer.                                                                   | A `/isakeyforall`, `/unframed`, `/portfolio`                    | High        | Published                                   |
| Heart & Angel began in 2015 with simple drawn hearts.                                                     | A `/isakeyforall`; `lib/pierrot/concepts.ts`                    | High        | Published as “From 2015”                    |
| The practice moves through drawing, painting, objects, public space, digital environments and the Temple. | A `/heartandangel`, `/heartandangel/about`, `/temple`; B assets | High        | Published                                   |
| Great-grandson of sculptor Sergey Dmitrievich Merkurov (1881–1952).                                       | A `/heritage`, `/isakeyforall`                                  | High        | Published as one sentence of family context |
| Born in Moscow; initially chose a path in technology and new media.                                       | A `/isakeyforall`                                               | Medium-high | Published without a current residence       |
| Earlier professional work in media, communications, photography and digital strategy.                     | A `/isakeyforall`, `/media`                                     | High        | Published as secondary background           |
| Current residence                                                                                         | No first-party evidence retained after audit                    | —           | **Not published**                           |

The previously published dual-city residence line was removed from
`lib/portfolio/content.ts` and from the portfolio verification note. No
replacement residence is inferred from accounts, IP addresses or server data.

## Works and documentation

| Record                              | Evidence                                                                                                                       | Status                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| All 14 image records                | Public Supabase Storage assets already used by `/heartandangel` and `/temple`; visual inspection of alt text and image content | Published with descriptive titles                          |
| Original paintings / drawings       | Images `IMG_1511`, `IMG_1510`, `IMG_1508`                                                                                      | Published as original or documentary photograph            |
| Objects and editions                | Images `IMG_1522`, `IMG_1521`, `IMG_1516`, `IMG_1524`                                                                          | Published as editions / objects                            |
| Public-space documentation          | Images `IMG_1513`, `IMG_1517`                                                                                                  | Published as intervention documentation; locations omitted |
| Digital works                       | `World.png`, `IMG_1525`, Temple assets                                                                                         | Published as digital works                                 |
| Dates, dimensions and edition sizes | Not present in first-party records                                                                                             | **Omitted, not estimated**                                 |
| Image credit                        | Assets are held in the artist’s public gallery storage                                                                         | Published as “Artist’s archive”                            |

## The Temple

| Claim                                                                                           | Source                                                                                           | Confidence | Published status                  |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------- | --------------------------------- |
| Central shared heart, Vigil, light response, whisper/traces, Chronicles, Chambers, ritual links | A `/temple` implementation (`app/temple/TempleClient.tsx`, `lib/vigil/*`, `components/temple/*`) | High       | Published as implemented features |
| Chronicles are a rolling public record kept in UTC.                                             | `app/temple/TempleClient.tsx`, `components/temple/TempleChronicles`                              | High       | Published                         |
| A Shared World is in development, not a live Temple feature.                                    | `lib/portfolio/content.ts`; `/portfolio#shared-world`                                            | High       | Published as “In development”     |
| Audience numbers or growth metrics                                                              | No first-party metric in the repository                                                          | —          | **Not published**                 |

## After the Monument

| Claim                                                                                    | Source                                    | Confidence                                                | Published status                                             |
| ---------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------ |
| Dynamo Stadium reliefs removed in 2012, conserved 2016–2023, reinstalled at Arena Plaza  | A `/heritage#dynamo`                      | High (first-party summary; press links exist on the page) | Published as documented context                              |
| Kyiv Lenin monument toppled in 2013; Anton Merkurov interviewed by Moskovsky Komsomolets | A `/heritage#masks`                       | High                                                      | Published as documented context                              |
| 2021 3D digitisation of Lenin’s death mask, 3D print and digital animation on Rarible    | A `/heritage#digital`                     | High                                                      | Published as documented context                              |
| “After the Monument” as a distinct research direction                                    | Owner brief + the archive materials above | Medium                                                    | Published as **Research direction**, not a completed project |
| Fieldwork, partners, institutional support or exhibition outcomes                        | No first-party evidence                   | —                                                         | **Not published**                                            |

## Chronology

`PRACTICE_CHRONOLOGY` is labelled “Selected projects and practice”, not an
exhibition history. Every entry has a first-party source route. No awards,
collections, residencies, sales or conventional exhibition record are asserted.

## Residency propositions

The three propositions are marked **Proposal** in the page. Their questions,
methods and outcomes are editorial proposals, not claims of past activity.

## Owner questions before wider publication

1. Should any current residence or working location be published? If yes, what
   exact wording is approved?
2. Can the owner supply documented dates, dimensions, materials and edition
   sizes for the 14 images? They are currently omitted.
3. Is “After the Monument” the approved public title and is “Research
   direction” the correct status?
4. Should the 2014 Muzeon archive exhibition and the 2021 Rarible edition be
   described differently in a CV context?
5. Are the image credits “Artist’s archive” correct for every asset, including
   the Temple panels and the 3D-printed mask photograph?
6. The same retired dual-city residence formulation also appears on
   `/isakeyforall` and in a line on `/unframed`. Those routes are outside this
   task; should they be corrected separately?
