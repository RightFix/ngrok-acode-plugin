# Changelogs

## [2.0.7] - Restore side button and palette commands

- Fixed plugin registration to call `setPluginInit` / `setPluginUnmount` on `window.acode` instead of an unassigned module-local `acode`, restoring the Ngrok side button and all command-palette commands.
- Await plugin initialization inside the registered init callback.
- Isolate side-button setup and command-registration failures so one cannot suppress the other.

## [2.0.6] - Removed the minVersion

- removed the minimum version in the plugin.json file.

## [2.0.5] - Side button parity with Tmux

- Side button now uses the same simple `acode.require('sideButton')` implementation as the Tmux plugin (no icon registration or DOM fallback).
- Side button is created before any module requires; a missing `alert`/`prompt`/`confirm`/`select`/`terminal`/`toast` module can no longer suppress it.

## [2.0.4] - Side button fix

- Icon registration no longer aborts side button creation; falls back to the built-in `public` icon.
- Guard missing/empty `baseUrl` and missing `sideButton` module.
- Add a DOM fallback so the Ngrok button still appears if the sideButton API is unavailable.

## [2.0.3] - Side button and palette commands

- Added a green "Ngrok" side button that opens the ngrok menu.
- Register commands even when only `addCommand` is exposed (add/remove resolved independently).
- Set `requiresView: false` on all palette commands so they work with no file open.

## [2.0.2] - Command API and latest agent

- Resolve the command API once and reuse it for registration and removal, so commands cannot leak on unmount.
- Register commands via the documented `acode.require('commands')` API with `acode.addCommand` and legacy `editor.commands` fallbacks.
- "Update Ngrok" now re-downloads the latest stable ARM64 agent instead of relying on `ngrok update` from older binaries (self-update endpoint changed in agent 3.36.0).
- Verified latest ngrok agent: 3.39.13 (2026-10-22).

## [2.0.1] - Auto-install on download

- Auto-install on plugin download via `firstInit` flag in `setPluginInit`.
- `autoInstall()` prompts user before installing ngrok.
- `autoInstalled` flag prevents duplicate runs on reload.
- Toast feedback on success, skip, or failure fallback.
- License updated to AGPL-3.0.

## [2.0.0] - Command API fix

- Fix `t.add is not a function` crash in command registration.
- Use Commands API `addCommand({ name, description, exec })` / `removeCommand(name)` with fallbacks (`commands` -> `registry` -> `acode.addCommand/removeCommand` -> legacy `editor.commands`).
- Harden `registerCommands` / `destroy` with `try/catch` so init can't abort before setup.
- Fix `destroy()`: removed accidental `rm /usr/local/bin/ngrok` and terminal spawn on unload; destroy now only hides UI and unregisters commands.
- Fix stray quote in `ngrok update"`.
- Align `init()` signature with `setPluginInit(baseUrl, $page, {cacheFileUrl, cacheFile, firstInit})`.
- Add `acode.require('toast')` feedback for install/update/uninstall/errors.
- Switch install/uninstall paths to `/usr/local/bin/ngrok`.
- Package `changelog.md` + `LICENSE` into `dist.zip`.

## [1.1.0] - Update Ngrok

- Users can now update ngrok from the command menu.

## [1.0.1] - Terminal issues

- Terminal closes after installing, uninstalling or configuration of ngrok.

## [1.0.0] - Initial Release

- Install ngrok v3 stable for ARM64 Linux
- Run ngrok HTTP tunnels with custom ports
- Configure ngrok authtoken
- Check ngrok version
- Uninstall ngrok
- Integration with Acode's built-in terminal
