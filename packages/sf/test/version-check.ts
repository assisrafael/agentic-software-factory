// Checks that every version field agrees and that CHANGELOG.md has a section for it.
export interface VersionSources {
  versions: Record<string, string>; // file path -> its `version`
  changelog: string;
}

export function checkVersions({ versions, changelog }: VersionSources): string[] {
  const problems: string[] = [];
  const entries = Object.entries(versions);
  const expected = entries[0]?.[1];
  for (const [file, v] of entries) {
    if (v !== expected) problems.push(`${file} has version ${v}, expected ${expected} (as in ${entries[0]![0]})`);
  }
  if (expected !== undefined) {
    const escaped = expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`^## ${escaped}(\\s|$)`, 'm').test(changelog)) {
      problems.push(`CHANGELOG.md has no "## ${expected}" section`);
    }
  }
  return problems;
}
