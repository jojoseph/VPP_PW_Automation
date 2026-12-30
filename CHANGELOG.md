# Changelog

Records every update to this framework, newest first.

## 0.12.0 - 2026-12-31

### Added

- SINGLE_012 and SINGLE_013 follow the money of bets from the slip to HISTORY: the payout, the sums, the balance and the paid amount. They wait for the result of the event.
- Every test that places a bet attaches `bet-money`: the price, stake, payout, balances, result and paid amount of each bet, read from the messages of the server. The Test Runner app shows it on the Results screen. `src/utils/bet-money.ts` does the sums.
- Self-checks FRAMEWORK_028 to FRAMEWORK_030.

### Changed

- The expected stakes of a single game are 1.00, 10,000.00 and 10.00, as agreed on 2026-12-31. QA2 still uses 0.01, 100 and 0.10, so tests of the stakes fail there until its settings are corrected.
- The expected markets and RTP values are the agreed ones of 2026-12-31. All values were the same already. The second NBA "Total Points" (84.75%) is now expected as Money Line & Total Points, so RULES_004 to RULES_007 fail on QA2 until its name is corrected.

## 0.11.0 - 2026-12-30

### Added

- GUIDE_001 to GUIDE_008 check the Virtual Sports Notice, the six tips after it, and HOW TO PLAY in a single game.
- RULES_001 to RULES_015 compare GAME RULES with the loaded games and with the expected stakes and RTP of every market, and check the stakes on the bet slip.
- SETTINGS_001 to SETTINGS_012 check the languages, the odds formats and Show video.
- API_017 and API_018 check the stakes that the server sends.
- `test-data/game-rules.json` holds the expected stakes and RTP values, for each environment. `SINGLE_MIN_STAKE`, `SINGLE_MAX_STAKE` and `SINGLE_DEFAULT_STAKE` replace the general stakes for one run.
- `test-data/single-game-guide.json` holds the texts of the guide.
- Self-checks FRAMEWORK_022 to FRAMEWORK_025.
- Ten more languages, 20 in all: Turkish, Serbian, French (Belgium), Dutch (Belgium), French (Morocco), Slovak, Finnish, Swedish, French (France) and Portuguese (Brazil).
- A failed test takes a picture of the place of the error, with a red box around it. If the item cannot be found, the picture shows the screen. Tests that go on after a problem use `showProblem()`, because the page has changed when they end. Self-checks FRAMEWORK_026 and FRAMEWORK_027.
- Steps name the values that were used, such as the player, the event, the price and the stakes, so that a QA can repeat a failed test by hand. Use `note()` for a value that a test chooses itself.

### Changed

- SETTINGS_011 expects American odds after the page is loaded again, because American is the default of this project. This was accepted on 2026-12-30, so it is no longer a known issue.
- `ALLURE_RESULTS_DIR` sets the folder of the Allure results. The Test Runner app uses it to keep the reports of each suite.
- Getting a launch link is one step, `Create a launch link`, with its parts under it.
- SINGLE_008 also needs an error message when the session is unknown.
- SETTINGS_004 expects decimal odds with the sign of the currency in the launch link, such as `$1.91` for USD. This is the confirmed format, so it is no longer a known issue. SETTINGS_010 uses the same rule.

### Known issues, seen on QA2 on 2026-12-30

- GUIDE_008 fails: if a new player goes on before the prices are shown, the guide jumps from tip 2 to tip 6.
- SINGLE_008 fails: an unknown session shows no message, only a game that cannot be used.
- LANG_001 and LANG_002 fail in French (France) and Portuguese (Brazil): the whole lobby stays in English. LANG_001 also fails in Dutch: `MONEY LINE`.
- LANG_003 fails in Slovak and Swedish (no currency), and in French (France) and Portuguese (Brazil) (`.` as the decimal sign).
- LANG_005 fails in Finnish: the title of the bet slip lies under a button.
- RULES_011 fails: NBA Re-play lists "NBA Re-Play Total Points" twice, with an RTP of 94.34 % and 84.75 %.
- API_018 fails: the smallest stake (0.01) and the default stake (0.10) cannot be divided by the stake divisor (1.00). This explains SINGLE_011.

## 0.10.0 - 2026-12-30

### Added

- `LANGUAGES` runs every test once in each chosen language. There were ten at first, in `test-data/languages.json`. Run profiles accept `languages`.
- LANG_001 to LANG_005 and API_015 check the lobby in each language. LANG_006 to LANG_010 and API_016 check a single game.
- Page objects name their steps and items, so that a failed test shows what was done.
- Reports are called **Inspired Test Runner** and show when the run started.
- Self-checks FRAMEWORK_018 to FRAMEWORK_021.

### Changed

- Tests find buttons and messages in the chosen language, and read amounts in its format.
- TILE_001 and TILE_004 compare agreed English names, so they are skipped in other languages.
- `SINGLE_LANGUAGE` is gone. Use `LANGUAGES`.

### Known issues, seen on QA2 on 2026-12-30

- A single game always loads English wording. LANG_006, LANG_007, LANG_008 and API_016 fail in `es-ES` and `el-GR`.
- In `es-ES`, the lobby balance has no currency sign (LANG_003), and the bet slip title runs under the buttons (LANG_005).
- In `el-GR`, the lobby still shows "LIVE", "Over" and "Under" (LANG_001).
- MENU_001 fails: seven needed sub games are down or blocked.
- API_004 fails: an amount below zero gives 500 instead of 400.
- API_008 and GAME_011 failed once and then passed four times. The live connection to QA2 is sometimes lost.

## 0.9.0 - 2026-12-30

### Added

- Single Game Launch, through the Virgo wallet, for `qa1`, `qa2`, `dev1` and `dev2`.
- SINGLE_001 to SINGLE_011 and API_010 to API_014, in `tests/single`.
- `MULTI_GAME_URL` and `SINGLE_GAME_URL` open a full game URL instead of creating one.
- `SHARED_BROWSER=1` runs parallel tests as tabs of one browser. Run profiles accept `tabs`, up to 3.
- `src/utils/api-contracts.ts` describes each call, so that results name missing and wrong parameters.
- Recorded calls include headers, status text, timing and size. Results list the pages opened, and where console errors came from.
- MENU_001 and SINGLE_002 record whether each game's video is Streaming or Canned Contents.
- Commands `test:multi` and `test:single`, and self-checks FRAMEWORK_013 to FRAMEWORK_017.

### Changed

- `test:games` includes the single game tests.
- Tests in one file can run at the same time.
- The browser is hidden unless `--headed` is used. The configuration always showed it, which made **Show the browser** in the Test Runner app useless.
- The summary keeps the application details of each launch type.
- `src/utils/global-setup.ts` replaces `clean-allure-results.ts`.

### Known issues

- SINGLE_011 fails: the stake that the slip suggests is refused with `NON_COMPLIANT_BET_SETTLEMENT`.
- API_014 fails: the bet history is requested with `playerUid=undefined`, and a WebSocket address contains `gameid-undefined`.
- With an unknown session, a single game shows no message. SINGLE_008 checks only that no balance is shown.

## 0.8.0 - 2026-12-30

### Added

- API_001 to API_009, in `tests/api`, check the lobby's services and the messages behind a bet.
- Every lobby test records its API calls, WebSocket messages and console errors. Tokens are hidden.
- BET_006 to BET_012 check Open bets, the balance, possible returns, the smallest stake, a double click and wrong stakes.
- `tests/modules.json` describes each module.
- BET_001 to BET_005 place small random bets in every running game, and check the stake limits, the full slip and the live-event messages.
- MENU_001 to MENU_008 check which games and sub games are running, needed and safe to open.
- TILE_001 to TILE_007 check the tiles, icons and wording.
- `test-data/expected-games.json` lists the needed games and their wording. An environment can have its own list.
- Lobby tests attach `app-info`, with the application version. MENU_001 attaches `game-status`. The pipeline summary contains both.
- Framework self-checks FRAMEWORK_011 and FRAMEWORK_012.
- Environments `qa1`, `dev1` and `dev2`.

### Changed

- The Allure report groups tests as Game tests and API tests, by module, and shows only named steps.
- `qa` is now called `qa2`, with the same address. Change `TEST_ENV=qa` to `TEST_ENV=qa2` in your `.env`.
- The pipeline uses `qa2` unless a run profile names another environment.
- Run profiles accept `appVersion`. Prettier ignores profiles, because the app writes them.
- FRAMEWORK_002 checks every environment in the list.

### Fixed

- With two browsers, both used the same player. The game ends a player's session when it is opened again, so the tests disconnected each other. The second browser now uses its own player, such as `1234562`, and adds it if it is missing.

## 0.7.0 - 2026-12-29

### Added

- The pipeline can run a profile from `run-profiles/`, which the Test Runner app writes. It checks the tests, settings and addresses first.
- The pipeline uploads `test-summary`, a small result file without launch links or tokens.
- Framework self-checks FRAMEWORK_008 to FRAMEWORK_010.

### Changed

- Pull requests no longer run game tests on the machine inside the company network.
- Full reports are uploaded only when asked for, and are deleted after one day, because they can contain launch tokens.
- Waiting pipeline runs take their turn instead of cancelling each other, and may take 60 minutes.

## 0.6.1 - 2026-12-29

### Fixed

- Tests wait up to 60 seconds instead of 30 for the lobby, and a whole test may take 150 seconds instead of 60. The game's `main.js` sometimes takes over 30 seconds to download from QA, which made GAME_002, GAME_006 and GAME_011 fail now and then.

### Known issues

- GAME_006 failed once because VPP showed "An Error has occurred. Please Reload the game" for a valid launch. The balance had not arrived 12 seconds after connecting. The cause is not known, and a longer wait does not help.

## 0.6.0 - 2026-12-28

### Added

- `registry:generate`: writes the test catalogue for a future UI to `reports/test-registry.json`. It stops if a test has no ID or criterion, or if an ID is repeated.
- Framework self-checks FRAMEWORK_006 and FRAMEWORK_007.

### Changed

- The project now uses ES modules.

### Known issues

- In the clean-copy rehearsal, GAME_011 failed once on a blank page and then passed 4 times. As with GAME_006 earlier, `/client/v2.23.39.3/static/js/main.js` never finished loading from QA.

## 0.5.0 - 2026-12-28

### Added

- GitHub Actions workflow: code checks on GitHub, game tests on a self-hosted runner. It has not run yet.
- `check:no-ai`, `check` and `validate` commands.

## 0.4.0 - 2026-12-28

### Added

- Allure 3 report, with the commands `report:allure` and `report:allure:build`. Java is not needed.
- Old Allure results are cleared before each run.

### Known issues

- QA is sometimes slow. In one run GAME_006 and GAME_012 failed: a script never finished loading, and a new session was rejected. Both passed when run again.

## 0.3.0 - 2026-12-28

### Added

- Tests GAME_010 to GAME_013: unknown launch values still open the lobby.

## 0.2.0 - 2026-12-28

### Added

- `LauncherPage` and the `launchUrl` fixture: every test creates its own launch URL.
- Tests GAME_007 to GAME_009 and FRAMEWORK_005.
- Settings to change the proxy URL and player.

### Changed

- GAME_006 compares the menu with the backend configuration.
- Two workers instead of one; one retry in CI.

### Removed

- `LAUNCH_TOKEN` and the fixed list of games.

### Fixed

- GAME_001 now passes without a pasted token.

## 0.1.0 - 2026-12-28

### Added

- Project setup: strict TypeScript, ESLint, Prettier and Playwright, with exact versions.
- QA environment settings and clear errors for missing or unknown settings.
- `GameLobbyPage`, the `lobby` fixture, and launch and game test data.
- Framework self-checks FRAMEWORK_001 to FRAMEWORK_004.
- Game launch tests GAME_001 to GAME_006.

### Known issues

- GAME_001 has not passed yet. It needs a fresh launch token; the supplied one is now rejected.
- TypeScript stays on version 6 because the ESLint plugin does not support version 7 yet.

### Not started

- The second-machine test.
