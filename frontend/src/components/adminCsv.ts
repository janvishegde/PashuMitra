/** A spreadsheet file. A value that a spreadsheet would run as a formula is kept as text. */
export function toCsv(columns: string[], rows: string[][]): string {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`
  return [columns, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
}
