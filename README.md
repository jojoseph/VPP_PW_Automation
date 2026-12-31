# VPP_PW_Automation

Playwright TypeScript tests for Virtuals Plug & Play. Running them needs no AI tool.

## Set up

Needs Node.js 26 LTS and network access to the QA site.

```powershell
npm ci
npx playwright install chromium
Copy-Item .env.example .env   # first time only: this replaces an existing .env
```

## Run

| Command                                  | What it runs                                        |
| ---------------------------------------- | --------------------------------------------------- |
| `npm test`                               | Everything                                          |
| `npm run test:framework`                 | Framework self-checks                               |
| `npm run test:games`                     | All game tests, both launch types                   |
| `npm run test:multi`                     | Multi Game Launch tests                             |
| `npm run test:single`                    | Single Game Launch tests                            |
| `npm run test:negative`                  | Negative tests                                      |
| `npx playwright test --grep "GAME_001:"` | One test                                            |
| `npx playwright test --grep "@AC-05"`    | Tests for one acceptance criterion                  |
| `npm run report:html`                    | Opens the last Playwright report                    |
| `npm run report:allure`                  | Builds and opens the Allure report; Ctrl+C stops it |
| `npm run report:allure:build`            | Builds the Allure report in `reports/allure`        |

Add `--headed` to a `npx playwright test` command to watch the browser.

### Several tests in one browser

```powershell
$env:SHARED_BROWSER = '1'
npx playwright test tests/single --workers=3
Remove-Item Env:SHARED_BROWSER
```

Each test gets its own tab and player. Use at most three tabs, or two browsers without `SHARED_BROWSER`.

### Expected stakes and RTP

`test-data/game-rules.json` holds the values that GAME RULES of a single game must show:

- `stakes` applies to every market. A market can have its own `min`, `max` or `default`.
- `games` lists each game with its markets and their `rtp`.
- `default` is used for every environment. Add a list under a name such as `dev1` if that environment differs.

`SINGLE_MIN_STAKE`, `SINGLE_MAX_STAKE`, `SINGLE_DEFAULT_STAKE` and `SINGLE_STAKE_STEP` replace the general stakes for one run. `SINGLE_STAKE_STEP` is the smallest gap between two stakes (`1` on QA2, so whole amounts only); a decimal stake is refused.

### Languages

```powershell
$env:LANGUAGES = 'es-ES,el-GR'
npx playwright test localization
Remove-Item Env:LANGUAGES
```

Every test runs once in each language. Without `LANGUAGES`, the lobby opens in `en-GB` and a single game in `en-US`. `localization` selects LANG_001 to LANG_010, API_015 and API_016. Leave it out to run all tests.

To add a language, add it to `test-data/languages.json`, and add its words to `test-data/wording.json`. Tests find buttons and messages by those words, or by the English ones if the game is not translated. `test-data/english-texts.json` lists English words that must not appear in another language.

## How launching works

The folder of a test decides how it launches the game.

| Launch type        | Tests in                                 | Launch page                            | Game                                |
| ------------------ | ---------------------------------------- | -------------------------------------- | ----------------------------------- |
| Multi Game Launch  | `tests/games`, `tests/api`               | Behaviour proxy. A URL works only once | A lobby with games and sub games    |
| Single Game Launch | `tests/single/games`, `tests/single/api` | Virgo wallet. A session can be reused  | One game on each tile, no sub games |

The test adds the player if missing, and then creates the launch URL. For a single game it also corrects the wallet's **Base URL** if it does not belong to the environment. Everyone on that environment shares that setting.

To use another player or launch page, set the values listed in `.env.example` in your `.env` file. `MULTI_GAME_URL` and `SINGLE_GAME_URL` skip the launch page and open a full game URL.

To add another way to launch, add it to `src/utils/launch.ts`.

## What a result records

Every test that imports `test` from `src/fixtures/test.ts` records its API calls, WebSocket messages, console errors and pages. Tokens and sessions are hidden. `src/utils/api-contracts.ts` lists the parameters that each call needs, so missing and wrong ones are named.

Reports and traces contain used launch URLs, so share them with care.

The Allure report opens on your computer only, because it contains launch URLs. It covers the latest run: starting a new run clears the old results.

## The list of games

GAME_006 compares the menu with the backend configuration and attaches `games.json` to the report.

## Checks before review

```powershell
npm run typecheck
npm run lint
npm run format:check
```

`npm run check` runs these and the AI dependency check. `npm run validate` also runs every test.

Record every update in `CHANGELOG.md`.

## Test catalogue

`npm run registry:generate` writes `reports/test-registry.json`, a list of scenario tests and environments that a future UI can read. Every test needs an ID such as `GAME_001` and a criterion tag such as `@AC-02`.

## If every game test fails

QA is internal. Check your VPN or office network first: open the behaviour proxy page in a browser.

## GitHub Actions

The workflow is `.github/workflows/tests.yml`. Code checks run on GitHub's own machines. Game tests need a self-hosted runner, because QA is internal.

1. Choose a company machine that can open the QA site and stays on. It needs Git, and Windows needs PowerShell 7.
2. In the GitHub repository, open Settings > Actions > Runners > New self-hosted runner, and follow the steps.
3. Give the runner the extra label `vpp-qa`.

Keep the repository private: anyone who can change the workflow can run code on that machine. Pull requests run only the code checks, not the game tests.

To start the game tests, open Actions > Tests > Run workflow. Enter the name of a file in `run-profiles/` to run that set of tests, or leave it empty to run them all.

Each run uploads `test-summary`, which has no launch links and can be imported into the Test Runner app. Choose `full_reports` to also upload the full reports. They contain used launch URLs and are deleted after one day.
