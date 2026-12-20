/** Join player names the way the current UI language lists things ("A、B和C" / "A, B, and C"). */
export function joinNames(names: string[], language: string | undefined): string {
  const en = !!language?.startsWith('en');
  // Intl.ListFormat is missing on older phones (iOS < 14.5): fall back to a plain join.
  if (typeof Intl.ListFormat !== 'function') return names.join(en ? ', ' : '、');
  return new Intl.ListFormat(en ? 'en' : 'zh', { style: 'long', type: 'conjunction' }).format(names);
}
