# Hushkey: product specification

**Hushkey** is a hands-free switch for people with limited hand mobility. A normal webcam reads two deliberate, calm signals through the Presage SmartSpectra SDK: a slow breath out moves to the next item, and a held blink or a double blink selects it. Every action also has a dwell, keyboard and caregiver fallback, so the person is never stuck if the camera signal is poor.

Entry for the Presage SmartSpectra SDK Challenge: Round Two on DEV, aiming at **Best Accessibility or Wellbeing Use**.

> Hushkey is an access tool. It is not a medical device and makes no diagnosis, monitoring or treatment claims.

## 1. Who it is for

- People who cannot reliably use a mouse, keyboard or touch screen: spinal cord injury, ALS/MND, muscular dystrophy, stroke, cerebral palsy, limb difference, temporary injury.
- Caregivers who set the app up and can step in at any time.

Assumptions we design for: the person can breathe deliberately and blink deliberately, can sit facing a screen, and may speak.

## 2. Core interaction

| Input | Meaning | Default rule |
| --- | --- | --- |
| Deliberate slow breath out | **Next item** | Exhale in the calibrated "out" direction lasting at least `deliberateExhaleMs` (at least 1.5x the person's resting exhale) with at least 60% of resting amplitude |
| Held blink | **Select** | Eyes closed for at least `heldBlinkMs` (at least 600 ms, or 2.5x the person's natural blink), then opened |
| Long blink | **Back** | Eyes closed for 2 s (or `heldBlinkMs` + 1 s if that is longer); fires while still closed |
| Double blink | **Select** | Two short blinks whose starts are within 700 ms |
| Single natural blink | Nothing | Ignored on purpose |
| Normal breathing | Nothing | Ignored on purpose |
| Talking | Nothing | All breath and blink gestures are suppressed while talking (plus 800 ms after) |

Scanning: items are highlighted one at a time. Slow exhale advances the highlight; select activates the highlighted item.

## 3. Modes

1. **Reading**: four original short passages in large type; the controls are Previous page, Next page, Smaller text, Larger text, High contrast and Back to workspaces. A progress bar shows the current page. Select activates the highlighted control.
2. **Quick Phrases**: eight everyday phrases ("I need water", "Please adjust my pillow", "I'm comfortable", "Call my caregiver", "Yes", "No", "I am in pain", "Thank you") scanned by group (pick a group, then a phrase). A caregiver can edit them in the caregiver panel; they are saved on the device. Select speaks the phrase with the Web Speech API and shows it in a large "Said:" line (or shows it on screen if speech is unavailable). A Mute speech control silences spoken output while keeping the on-screen line.
3. **Media**: three ambient soundscapes (Soft rain, Slow ocean, Warm drone) generated on the device with the Web Audio API, plus Stop, Quieter, Louder and Back to workspaces. A calm visual stage shows whether a soundscape is playing.
4. **Call for Help**: a workspace with a large CALL FOR HELP button; selecting it turns the whole screen red and repeats a loud alarm until a caregiver acknowledges it. Gestures cannot end the alert. A caregiver can also turn on a phone page on the same Wi-Fi that rings with it. It does not call emergency services.

Every workbench screen shows the current readiness badge and highlights the focused item. After calibration, a practice screen lets the person try Next, Select and Back before using the app.

## 4. SmartSpectra signals used

Requested metrics (`@smartspectra/node-sdk` 3.5.0):

| Metric | Use |
| --- | --- |
| `CHEST_BREATHING` (upper trace) | Breathing movement trace used to find inhales and exhales |
| `ABDOMEN_BREATHING` (lower trace) | Fallback trace when the chest trace is empty |
| `BREATHING_RATE` | Confidence (0-100) used for signal-quality gating; the SDK marks >= 45 as stable |
| `FACE_LANDMARKS` | Eye openness, compared with the person's own open-eye level; blink durations are measured from it |
| `BLINKING` | Fallback blink detection if no landmarks arrive |
| `TALKING` | Talking detection used to suppress gestures |

## 5. Consent

- Every time the app starts, the first screen explains the three gestures, what the camera is used for, that video is processed on the computer and what is saved. The decision is recorded with the consent text version.
- The camera is never requested before the person (or caregiver) explicitly agrees. The OS permission handler in the main process also refuses camera access without recorded consent.
- Declining consent keeps the app usable with dwell, keyboard and caregiver inputs only.
- Consent can be withdrawn from the caregiver panel; withdrawing stops the session.

See [CONSENT_AND_PRIVACY.md](CONSENT_AND_PRIVACY.md).

## 6. Calibration (personal thresholds)

Calibration takes about a minute:

1. **Settle, about 30 s**: the person just sits and breathes. SmartSpectra needs about 30 s of video before it vouches for breathing, so Hushkey waits until the signal has been usable for 3 s (fails after 75 s).
2. **Rest, 15 s**: "Breathe normally and blink normally." Hushkey learns the resting breath cycle, resting exhale duration, breath amplitude and natural blink duration.
3. **Prompt, up to 30 s**: "Breathe out slowly, breathe in, then breathe out slowly again." It finishes as soon as two slow exhales agree (each at least 1.6 x the resting one, the shorter at least 0.6 x the longer). Their direction tells Hushkey which way the trace moves when this person breathes out (cameras and posture can invert the trace): the longer direction, or, if time runs out and only the other one repeated, that one.

**Blinks only**: if breathing cannot be read, the failed screen offers a profile without breathing, and starts it by itself after 20 s when there is no earlier calibration. The highlight then moves by itself every 3 s, a blink selects, and eyes shut for 2 s goes back.

Derived thresholds:

- `deliberateExhaleMs = max(1.5 x resting exhale, min(0.8 x shorter slow exhale, 3 x resting exhale))`
- `heldBlinkMs = max(600 ms, 2.5 x natural blink)`

If fewer than three clear breath segments are seen in the rest phase, or two matching slow exhales are not seen, calibration fails with a plain-language reason and can be retried. Cancel stops calibration in the engine (`hushkey:cancel-calibrate`) and restores the previous profile when one exists. The profile stores derived thresholds only, locally.

During calibration and low-signal states the workbench can show an optional local camera alignment preview. The preview is never recorded or saved.

## 7. Signal quality and confidence gating

Readiness is always visible and honest:

| Readiness | When |
| --- | --- |
| `uncalibrated` | No personal profile yet |
| `calibrating` | Calibration running |
| `ready` | Calibrated, camera validation ok, and a usable signal. Breath gestures need a stable trace with confidence at or above 45; blinks do not. A dropout shorter than 0.5 s is ignored (unstable samples are still never used), so one bad packet cannot cancel a gesture. The badge shows "Ready: blinks only" while breathing is not usable, including when only the chest is out of frame; after 5 s of that, the highlight moves by itself until breathing returns |
| `low_signal` | Camera validation not ok (no face, too dark, motion...; a hidden chest alone only drops breath), neither breath nor blink usable, or frames stopped for more than 2.5 s |
| `paused` | Paused by the person or caregiver, or session stopped |

When readiness is `low_signal`, breath and blink gestures are ignored and the UI says why and suggests a fix (light, position). Fallbacks keep working.

## 8. Talking suppression

When SmartSpectra detects talking (stable detections), breath and blink gestures are suppressed until 800 ms after the last talking detection, because speech changes breathing and blink patterns. The readiness badge shows "Waiting while you talk".

## 9. Debounce and cooldown

- After any emitted action, gesture actions are blocked for 1,200 ms.
- A slow exhale fires once per exhale.
- A closure fires at most once: Select when the eyes open, or Back if they stay shut.
- Repeated dwell or keyboard fallback input within 300 ms is ignored. The caregiver override is never blocked.

## 10. Fallbacks

| Fallback | How |
| --- | --- |
| **Dwell** | Resting the pointer (mouse, or an eye-gaze or head pointer that moves the mouse) on an item for 1.6 s selects it |
| **Keyboard** | Tab or arrow keys move the focus, Enter or Space selects, Escape goes back to the workspaces |
| **Caregiver override** | A "Caregiver override" button on every workbench screen opens a panel that pauses breath and blink actions and offers Resume, Go to workspaces (keep paused), Recalibrate, Stop camera & withdraw consent, Test alarm sound, phone alerts, and session-log export |

Fallbacks work during low signal, before calibration and while talking.

## 11. Session log for judges

A local event log records session start/stop, consent decisions, calibration results (including cancel), readiness changes with quality band, talking episodes, actions with their source, and suppressed gestures with the reason. It never stores video, images, raw traces or personal data. The caregiver panel exports the log as JSON or Markdown. In the Electron app this uses a save dialog; in Keyboard + Dwell Fallback Mode the browser downloads the file.

## 12. Non-goals

- No medical, diagnostic or health monitoring claims.
- No cloud processing of video, no accounts.
- No covert monitoring: nothing runs without explicit consent.
