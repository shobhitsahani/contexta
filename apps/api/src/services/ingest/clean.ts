/**
 * Text cleanup applied to every parser.
 *
 * Deliberately conservative: headers, footers and hyphenated words inside a
 * line are left alone. Only artifacts that hurt reading and token counts are
 * removed.
 */
export function cleanText(input: string): string {
  let text = input.split('\u0000').join('');
  text = text.replace(/\r\n?/g, '\n');
  text = text.replace(/[ \t]+$/gm, '');
  text = text.replace(/\n{3,}/g, '\n\n');
  // Re-join words split by a hyphen at a line end, but only when the next
  // line starts lowercase (otherwise it is likely a real compound or list).
  text = text.replace(/([A-Za-z])-\n([a-z])/g, '$1$2');
  return text.trim();
}

export function isPageEmpty(text: string, thresholdChars: number): boolean {
  return text.trim().length < thresholdChars;
}

export function countEmptyPages(
  pages: Array<{ text: string }>,
  thresholdChars: number,
): number {
  return pages.filter((page) => isPageEmpty(page.text, thresholdChars)).length;
}
