// Moodle usernames for accounts the website creates: first initial + last
// name, e.g. "Jane Smith" -> "jsmith". Lowercase a-z and 0-9 only: accents are
// folded (é -> e), and spaces, apostrophes and hyphens are dropped
// ("Mary-Ann O'Neil" -> "moneil"). If the name is taken, a number is added
// (jsmith2, jsmith3, ...). Existing Moodle accounts are matched by email
// before this runs, so they keep their old usernames.

function clean(part: string): string {
  return part
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ł/g, 'l')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function baseMoodleUsername(firstName: string, lastName: string, email: string): string {
  const first = clean(firstName)
  const last = clean(lastName)
  let base = `${first.charAt(0)}${last}`
  // Too little name to go on: fall back to the start of the email address
  if (last.length === 0 || base.length < 2) base = clean(email.split('@')[0]) || 'student'
  return base.substring(0, 90)
}

// Returns the first free username: base, base2, base3, ...
export async function pickFreeMoodleUsername(
  base: string,
  isTaken: (username: string) => Promise<boolean>,
): Promise<string> {
  for (let n = 1; n <= 200; n++) {
    const candidate = n === 1 ? base : `${base}${n}`
    if (!(await isTaken(candidate))) return candidate
  }
  return `${base}${Date.now()}`
}
