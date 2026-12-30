import { mkdirSync, writeFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';
import { chosenLanguages } from './language';
import { launchTypeOf, type LaunchType } from './launch-type';

/** Removes launch links and tokens, so that the summary is safe to download and share. */
export function redact(text: string): string {
  return stripVTControlCharacters(text)
    .replace(/https?:\/\/[^\s"'<>]*\?[^\s"'<>]*/gi, '[link removed]')
    .replace(/(token["']?\s*[=:]\s*["']?)[^\s"'&,}]+/gi, '$1[removed]')
    .replace(/\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '[removed]');
}

/** Writes test-summary/test-summary.json, which the Test Runner app can import. */
export default class SummaryReporter implements Reporter {
  private suite?: Suite;
  private browsers = 1;

  onBegin(config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.browsers = config.workers;
  }

  onEnd(result: FullResult): void {
    const tests = (this.suite?.allTests() ?? []).map((test) => {
      const [id] = test.title.split(':');
      const last = test.results.at(-1);
      const ran = !!last && last.status !== 'interrupted';
      const error = test.results.findLast((item) => item.error)?.error?.message;
      return {
        id,
        title: test.title.slice(id.length + 2),
        file: test.location.file.replaceAll('\\', '/').split('/tests/').at(-1),
        launch: launchTypeOf(test.location.file),
        // With chosen languages, each one is a project of its own.
        language: chosenLanguages().length ? test.parent.project()?.name : undefined,
        outcome: ran ? test.outcome() : 'not run',
        seconds: test.results.reduce((total, item) => total + item.duration, 0) / 1000,
        error: error && redact(error),
      };
    });
    /** The latest attachment with this name, for each launch type. */
    const attached = (name: string, launch: LaunchType): unknown => {
      const body = (this.suite?.allTests() ?? [])
        .filter((test) => launchTypeOf(test.location.file) === launch)
        .flatMap((test) => test.results)
        .flatMap((item) => item.attachments)
        .findLast((item) => item.name === name);
      return body?.body && JSON.parse(redact(body.body.toString('utf8')));
    };
    const types: LaunchType[] = ['multi', 'single'];
    const apps = types.map((launch) => [launch, attached('app-info', launch)]);
    const games = types.flatMap((launch) =>
      ((attached('game-status', launch) ?? []) as object[]).map((game) => ({ ...game, launch })),
    );
    const summary = {
      type: 'test-runner-results',
      version: 1,
      languages: chosenLanguages(),
      profile: process.env.PROFILE || undefined,
      environment: process.env.TEST_ENV,
      startedAt: result.startTime.toISOString(),
      seconds: result.duration / 1000,
      browsers: this.browsers,
      stopped: result.status === 'interrupted' || result.status === 'timedout',
      apps: Object.fromEntries(apps),
      games,
      tests,
    };
    mkdirSync('test-summary', { recursive: true });
    writeFileSync('test-summary/test-summary.json', JSON.stringify(summary, null, 2));
  }

  printsToStdio(): boolean {
    return false;
  }
}
