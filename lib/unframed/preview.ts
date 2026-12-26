/**
 * Free UNFRAMED preview: the Introduction and the Prologue, taken verbatim
 * from the same manuscript file the paid reader serves. Nothing is rewritten
 * or invented here; the excerpt is a slice of the canonical source, cut at
 * the start of Part I so no paid chapter text can leak into the preview.
 */

const INTRODUCTION_HEADING = 'INTRODUCTION: UNFRAMED';
const PART_ONE_HEADING = /^#\s+PART\s+I\b/m;

export const UNFRAMED_PREVIEW_LABEL = 'Introduction & Prologue';

export function extractUnframedPreview(manuscript: string): string | null {
  if (!manuscript) return null;

  // The heading also appears in the table of contents near the top of the
  // file (as "## INTRODUCTION: UNFRAMED"). The body section is the plain
  // heading line that follows the contents, so anchor on a line that is
  // exactly the heading and take the last such occurrence before Part I.
  const lines = manuscript.split('\n');
  let startLine = -1;

  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() === INTRODUCTION_HEADING) {
      startLine = index;
    }
    if (startLine >= 0 && PART_ONE_HEADING.test(lines[index])) {
      break;
    }
  }

  if (startLine < 0) return null;

  const rest = lines.slice(startLine).join('\n');
  const partOne = PART_ONE_HEADING.exec(rest);
  const excerpt = (partOne ? rest.slice(0, partOne.index) : rest)
    // Drop the manuscript's escaped "\#" section separators at the edges.
    .replace(/^\s*\\#\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return excerpt || null;
}
