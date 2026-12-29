# Changelog

Records every update to this framework, newest first.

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
