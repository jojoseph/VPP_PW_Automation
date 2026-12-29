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
| `npm run test:games`                     | All game launch tests                               |
| `npm run test:negative`                  | Negative tests                                      |
| `npx playwright test --grep "GAME_001:"` | One test                                            |
| `npx playwright test --grep "@AC-05"`    | Tests for one acceptance criterion                  |
| `npm run report:html`                    | Opens the last Playwright report                    |
| `npm run report:allure`                  | Builds and opens the Allure report; Ctrl+C stops it |
| `npm run report:allure:build`            | Builds the Allure report in `reports/allure`        |

Add `--headed` to a `npx playwright test` command to watch the browser.

## How launching works

Each test opens the behaviour proxy, adds the player if missing, and generates a new launch URL. A URL works only once.

To use another player or proxy, set the values listed in `.env.example` in your `.env` file.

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
