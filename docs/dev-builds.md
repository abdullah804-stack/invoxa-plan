# Development builds and the floating tools button

The round gear that can appear on top of the app is **not** part of Invoxa.
Nothing in `apps/mobile/app/` or `apps/mobile/src/` renders a floating button;
the gear is the Expo **development-tools button**, and it exists only in a
development build (an EAS profile with `developmentClient: true`, or a locally
built dev client).

A **preview** or **production** build has no development menu at all, so no real
user can ever see the gear. UI checks must therefore be done on the preview
build.

## Turning it off in a development build

Two things can remove it, both from the dev build itself:

1. **From the menu.** Open the dev menu (shake the phone, long-press with three
   fingers, or press `m` in the Metro terminal), find the **Tools button**
   switch, and turn it off. The setting is remembered by the build.
2. **From the app.** `src/lib/devMenu.ts` turns it off after mount, through the
   native `DevMenuPreferences` module
   (`setPreferencesAsync({ showFloatingActionButton: false })`) and, on Expo SDK
   58 and later, through `DevMenu.setToolsButtonVisible(false)`. Both are native
   modules that ship inside the dev client; neither needs a package in
   `package.json`, and both are absent from a preview or production binary, so
   the call is a no-op there.

`expo-dev-menu` and `expo-dev-client` are **not** dependencies of this
repository. If a binary shows the gear, that binary was built from a local,
uncommitted change that added them, or it is Expo Go, which always shows its own
menu chrome.

## Building the preview app for UI checks

```bash
npm run build:preview
```

That runs `eas build --profile preview --platform android` from `apps/mobile`
(see `apps/mobile/eas.json`: an internal-distribution APK). Install the APK, and
check Home, the carousels, the keyboard and back navigation there. The gear
cannot appear in that build.

## Native changes that need a rebuild

- `app.json` now sets `backgroundColor` (`#000000`) at the top level and under
  `android`, so the native window behind the app is black instead of white.
- `expo-system-ui` would let the window follow the light/dark theme at runtime.
  It is **not** installed in this repository yet; `src/lib/systemUi.ts` calls its
  native module only if the binary has it. To switch it on:

  ```bash
  npx expo install expo-system-ui
  ```

  then rebuild. Until then the launch colour from `app.json` is what shows.

Both are native: an EAS rebuild is required for them to take effect.
