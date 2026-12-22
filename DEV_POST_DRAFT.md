---
title: "Hushkey: a hands-free breath and blink calm switch for limited hand mobility"
published: false
tags: devchallenge, presagechallenge
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

**Hushkey** is a desktop switch for people with limited hand mobility. A deliberate **slow breath out** moves to the next item. A **held blink** or **double blink** selects it. The same Next and Select actions, plus Back, Pause and Resume, stay available through dwell selection, keyboard input, and caregiver controls.

The point is access, not a dashboard. Many switch setups need extra hardware, fitting, or reliable head movement. Hushkey uses a normal webcam and two movements many people can still make on purpose: breathing out slowly and blinking deliberately. SmartSpectra supplies the live camera signals. Hushkey decides when those signals are trustworthy enough to press the switch.

What makes it usable rather than just clever:

- **Personal calibration.** Hushkey spends 15 seconds learning how the person breathes and blinks at rest, then asks for one slow breath out. Thresholds come from that person. Cancel stops calibration in the engine and restores the previous profile when one exists.
- **Live switch instruments.** An exhale-cadence ribbon, a blink-hold meter and a signal-quality gauge show whether Next and Select can fire, including when talking suppresses gestures. The instruments use derived timings and quality bands, never raw traces.
- **An honest readiness indicator.** The app always shows whether it is uncalibrated, calibrating, ready, low on signal, or paused, and why. It does not act on a signal it cannot trust.
- **A talking guard.** While the person is talking, breath and blink gestures are ignored, so ordinary conversation does not trigger the switch.
- **Four calm workspaces.** Reading (large type, font size, high contrast), spoken Quick Phrases with a mute control, on-device ambient Media, and a local Call for Help alert.
- **Session log export.** The workbench can export the local event log as JSON or Markdown. The log never includes video or raw traces.
- **Fallbacks that always work.** Dwell selection, keyboard input, and caregiver controls stay available, so a weak camera signal never locks someone out.

Hushkey is an accessibility input tool. It is not a medical device and makes no diagnostic or health claims.

## Demo

**Demo video (≤3 minutes):** [ADD DEMO VIDEO URL]

The screenshots below are from the current build. Workbench shots were captured from the built renderer in Keyboard + Dwell Fallback Mode, so the instruments are visible and gated. Showcase shots were captured from the redesigned GitHub Pages site, which runs a browser simulator rather than the camera. Live webcam sensing, calibration and `PRESAGE_API_KEY` require the Electron desktop app on a computer with a webcam. I am not claiming a live webcam run in these stills.

![Desktop consent screen](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/electron-consent.png)

![Switch workbench with instruments and session-log export](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/workbench-home.png)

![Quick Phrases with speech controls](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/workbench-phrases.png)

![Reading workspace with high contrast and font controls](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/workbench-reading.png)

![Call for Help alert](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/workbench-help.png)

![Showcase site hero](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/showcase-hero.png)

![Showcase breath and blink simulator](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/showcase-preview.png)

![Showcase simulator speaking a Quick Phrase](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/showcase-preview-phrases.png)

![Showcase site on mobile](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/assets/showcase-mobile.png)

Live site (documentation and browser simulator): [https://codewithjha.github.io/hushkey/](https://codewithjha.github.io/hushkey/)

Live SmartSpectra sensing runs in the desktop Electron app with `@smartspectra/node-sdk` 3.5.0, because it needs the SDK's native runtime. The hosted site does not use the camera. It offers a keyboard, dwell, and simulated breath/blink demo of the same four workspaces and gates.

## Code

[https://github.com/CodewithJha/hushkey](https://github.com/CodewithJha/hushkey)

The repository has setup instructions, a `.env.example` file for the API key, architecture and state-machine diagrams, `npm test` for the engine and workbench UI, and `npm run test:e2e` for Playwright coverage of the renderer and showcase.

Verified locally on this revision: **72** Vitest unit and UI tests across **15** files, and **28** Playwright end-to-end tests (**18** renderer, **10** showcase).

Judges can try the workspaces without a camera:

1. Open the [live site](https://codewithjha.github.io/hushkey/) and use the browser simulator: hold Space to simulate a slow exhale, press Enter to simulate a held blink, or use dwell and the labelled Hold to exhale / Blink to select buttons. Talking, Low Light, and Caregiver Pause show the gates.
2. Or clone the repo, run `npm ci && npm start`, and choose **Use keyboard / dwell instead** if a webcam or API key is not available.
3. Live breath and blink control needs a desktop with a webcam, the Electron app, and `PRESAGE_API_KEY`.

## How It Responds to Human Signals

Hushkey uses the Presage SmartSpectra Node SDK (`@smartspectra/node-sdk`, version 3.5.0) inside Electron. The renderer runs the SDK's renderer entry point, which captures the webcam and passes frames to the native runtime in the main process through the SDK's IPC bridge. Each metrics packet is decoded and normalised into a plain signal frame.

The live Presage signals it uses:

| SmartSpectra signal | How Hushkey uses it |
| --- | --- |
| Chest breathing movement trace (`breathing.upperTrace`, with `breathing.lowerTrace` as a fallback) | Split into inhales and exhales. An exhale that lasts clearly longer than the person's resting exhale counts as a deliberate slow breath out. The workbench ribbon fills as that exhale builds toward Next. |
| Breathing-rate confidence (`breathing.rate[].confidence`) | Feeds the signal quality gate. Below 45 out of 100, the SDK's own stability threshold, breath gestures are not trusted. |
| Face landmarks (`face.landmarks`) | Show how open the eyes are. Hushkey compares that with the person's own open-eye level and times each closure, to tell a held blink or a double blink from a natural blink. The blink-hold meter fills toward Select. `face.blinking` is the fallback. |
| Talking detection (`face.talking`) | Suppresses breath and blink gestures while the person is speaking. |
| Camera validation status | Marks the switch as low signal when the SDK reports the camera view is not ready. |

The pipeline, in order:

1. **Signal Quality Gate.** Every frame is checked for confidence, stability, freshness, camera validation, and talking. If a check fails, the app shows "low signal" and stops deriving breath and blink gestures.
2. **Personal Calibration.** A 15-second rest phase learns the resting breath cycle, breath amplitude, and natural blink length. A second phase, up to 8 seconds, asks for one slow breath out, which shows which way the trace moves on exhale for this person and camera. A held blink is defined relative to the person's own natural blink length. Cancel stops calibration in the engine.
3. **Switch State Machine.** A deliberate slow exhale emits `NEXT_ITEM`. A held blink (at least 600 ms, or longer if the person's natural blinks are long) or a double blink (two short blinks within 700 ms) emits `SELECT`. After each gesture action, a 1.2 second cooldown blocks accidental repeats. `BACK`, `PAUSE` and `RESUME` come from the dwell, keyboard and caregiver fallbacks.
4. **Calm Workbench.** It offers four workspaces (Reading, Quick Phrases, Media and Call for Help), always shows the readiness state and live instruments, can export the session log, and accepts the same actions from dwell, keyboard, or a caregiver.

## Prize Categories

**Best Accessibility or Wellbeing Use**

Hushkey is for people with limited hand mobility who want to control a computer without a mouse, keyboard, or extra switch hardware. It is designed to be usable and respectful:

- It calibrates to each person's own breathing and blinking, and calibration can be cancelled.
- It always shows whether the signal can be trusted, and it never acts on a weak or stale signal.
- The breath ribbon, blink-hold meter and signal gauge make the switch readable to the person and to a caregiver.
- Reading, spoken phrases, ambient media and a local help alert are all reachable with one switch.
- It ignores gestures while the person talks.
- It keeps dwell, keyboard, and caregiver fallbacks available at all times.
- It asks before using the camera and turns SDK telemetry off.

**Best Overall Human-Sensing App**

Hushkey is also entered for the overall prize. It combines several live SmartSpectra signals, breathing movement, breathing-rate confidence, blinks, and talking, and turns them into real-time control through a quality gate and personal calibration, rather than displaying the signals on a dashboard.

## Consent and Data Handling

- **Camera consent.** Before the camera is used, the app asks for explicit camera consent and remembers the decision locally. If the consent text changes, it asks again, and the SDK API key is passed to the app's window only after consent is granted. The operating system's camera permission prompt appears before the camera opens, and the system camera indicator shows when it is in use. The user can pause sensing or quit the app at any time, which stops the SDK session and releases the camera.
- **Processing.** Camera frames are processed by the SmartSpectra SDK on the user's own computer to produce breathing, blink, and talking signals.
- **Storage.** The app stores two small files in its own data folder on the user's computer: the camera consent decision (`consent.json`) and the personal calibration profile (`calibration.json`, which holds derived thresholds only, not signal data). It also keeps a local session event log in memory, recording gesture triggers, readiness changes, fallback use and calibration outcomes including cancel, but never video, images, raw signal traces, names or other personal data. The workbench can export the log as JSON or Markdown. An optional alignment preview stays on the device and is never recorded.
- **Local status endpoint.** Hushkey runs a read-only status endpoint on `127.0.0.1` that shows the current status and session summary to caregiver tools or judges on the same computer. It never serves video, frames or raw signals, and other machines cannot reach it.
- **Sharing.** Hushkey has no backend, no accounts, and no analytics of its own, and it does not send camera frames, breathing data, or blink data to any server run by this project.
- **Retention and deletion.** The consent decision and calibration profile stay on the user's computer until they are replaced or the app's data folder is removed. The in-memory session log is cleared when the app closes unless the user exported it, and exported files stay wherever the user saved them until the user deletes them. The API key is read from a local `.env` file or environment variable and is never committed to the repository.
- **SDK telemetry.** The SmartSpectra SDK sends session summaries and device readiness reports to Presage when telemetry is on, which is the default. Hushkey sets `enableTelemetry: false`, so the SDK does not start a telemetry session or send these reports.
- **Optional AI services.** Hushkey does not use the SDK's LLM insights feature or any other AI service at runtime.
- **No covert monitoring.** Hushkey is meant to be used by the person in front of the camera, knowingly and by choice. It is not designed to observe anyone without their consent.
- **No medical use.** Hushkey does not diagnose, treat, or make health decisions.
