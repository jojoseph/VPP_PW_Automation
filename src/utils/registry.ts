/** The parts of Playwright's JSON test list that the registry needs. */
export interface ListedSuite {
  specs?: { title: string; file: string; tags: string[] }[];
  suites?: ListedSuite[];
}

export interface RegistryEntry {
  id: string;
  title: string;
  file: string;
  criterion: string;
  tags: string[];
}

/** Lists every scenario test for a future UI. Throws if an ID or criterion is missing or repeated. */
export function buildRegistry(suites: ListedSuite[]): RegistryEntry[] {
  const specs = suites.flatMap(function collect(suite): NonNullable<ListedSuite['specs']> {
    return [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(collect)];
  });
  const seen = new Set<string>();

  return specs
    .map((spec) => ({ ...spec, file: spec.file.replaceAll('\\', '/') }))
    .filter((spec) => !spec.file.startsWith('framework/'))
    .map(({ title, file, tags }) => {
      const match = /^([A-Z]+_\d{3}): (.+)$/.exec(title);
      if (!match) throw new Error(`Test has no ID such as GAME_001: "${title}" in ${file}`);
      const [, id, name] = match;
      if (seen.has(id)) throw new Error(`Test ID ${id} is used more than once.`);
      seen.add(id);

      const names = tags.map((tag) => tag.replace(/^@/, ''));
      const criterion = names.find((tag) => /^(?:SG-[A-Z]+-)?AC-?\d+$/.test(tag));
      if (!criterion)
        throw new Error(`${id} has no acceptance criterion tag such as @AC-01 or @SG-SLP-AC01.`);
      return { id, title: name, file, criterion, tags: names.filter((tag) => tag !== criterion) };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
