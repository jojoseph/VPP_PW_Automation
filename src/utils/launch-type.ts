/** Multi Game Launch opens a lobby with games and sub games. Single has one game on each tile. */
export type LaunchType = 'multi' | 'single';

/** The folder of a test decides how its game is launched. */
export function launchTypeOf(file: string): LaunchType {
  const inside = file.replaceAll('\\', '/').split('/tests/').at(-1)!;
  return inside.startsWith('single/') ? 'single' : 'multi';
}
