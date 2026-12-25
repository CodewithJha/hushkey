*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

Imagine you are thirsty. The glass is right there. Your hands cannot lift it.

So you need to tell someone. But typing needs hands, a mouse needs hands, and your phone needs hands. In the 2010 US Census, [about 19.9 million people](https://www.census.gov/newsroom/releases/archives/miscellaneous/cb12-134.html) had difficulty lifting or grasping.

There is good hardware for this, called a switch: a button you press with your cheek, or a tube you puff into. It works, but someone has to buy it, mount it and keep it in reach.

I kept asking one question. **What if the webcam that is already on the computer could be the switch?** Think of sip-and-puff, without the tube.

That is **Hushkey**, a desktop app you control with your breath and your eyes.

![Gesture timings: eyes closed briefly is ignored, about a second selects, two seconds goes back, and one slow breath out moves to the next item](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/gestures.png)

| You do | Hushkey does |
| --- | --- |
| Breathe out slowly | **Next**: the highlight moves |
| Close your eyes for about a second | **Select** |
| Keep them shut for two seconds or more | **Back** |

Nothing to wear. Nothing to plug in.

### First, it asks

The camera is off when you open the app. You read what it will see and what it will keep, and only then you agree. If you say no, the app still works with a keyboard or a mouse.

![Consent screen with the three gestures and a plain description of what happens to the video](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/consent.jpg)

### Then it learns you

A blink that is slow for you may be quick for me, so Hushkey does not use one fixed number. In about a minute it watches you breathe, then asks for two slow breaths out.

![Calibration screen with the live breathing trace from SmartSpectra and a camera preview](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/calibration.jpg)

These are my own numbers from one real calibration:

![My natural blink is 366 ms, so Select needs 915 ms. My resting breath out is 1.4 s and my slow one 3.6 s, so anything past 2.6 s counts as Next](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/numbers.png)

### A practice room where nothing can go wrong

Before anything real, there are three tiles: Sun, Moon, Star. Breathe, close your eyes, keep them shut. Each gesture gets a tick.

![Practice screen: a slow breath out moves the highlight and ticks appear as each gesture works](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/practice.gif)

### Then you have a voice

Four choices: Reading, Quick Phrases, calm Media, and Call for Help. The live breathing wave, eye meter and signal quality stay on screen, so you can always see *why* something did or did not happen.

![Home screen with four choices, live signal meters and a small camera view](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/home.jpg)

In Quick Phrases, "I need water" is inside **Needs**, and the computer can say it out loud. That was the whole point of the glass.

![Quick Phrases screen with groups for Needs, Feelings and Replies](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/phrases.jpg)

### When it matters most

**Call for Help** raises a loud, full-screen alarm. The person who called cannot switch it off by accident: only a caregiver can end it. A caregiver can also turn on an alert page for a phone on the same Wi-Fi.

![Full-screen red HELP alarm with one button for the caregiver](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/help.jpg)

![Caregiver panel: resume, edit phrases, test the alarm, phone alerts and log export](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/caregiver.jpg)

Hushkey does not call emergency services.

## Demo

{% youtube p77CpITleoE %}

That is me, in one room, with an ordinary laptop webcam. In one recorded session, the app's own log shows **19 actions, every one from breath or eyes**: 6 Next, 7 Select, 6 Back.

What is *not* hands-free in the video, and is labelled on screen: the "I need water" shot uses the keyboard (and its voice was added in the edit), Media is shown with the pointer, the HELP alarm is a separate take, and the caregiver panel uses the keyboard. Sped-up parts carry their speed. The narration is AI-generated.

**No camera or key?** The [live site](https://codewithjha.github.io/hushkey/) has a browser simulator, or choose **Use keyboard or mouse instead** in the app.

## Code

{% github CodewithJha/hushkey no-readme %}

**Download:** [Mac (Apple Silicon) or Windows x64](https://github.com/CodewithJha/hushkey/releases/latest), then paste a free API key from [physiology.presagetech.com](https://physiology.presagetech.com/). The Windows build has not been run on Windows yet. The builds are unsigned; the README shows how to open them.

**From source** (Node 22.12+):

```bash
git clone https://github.com/CodewithJha/hushkey.git
cd hushkey && npm ci && npm start
```

102 Vitest tests and 34 Playwright tests run in CI. The switch logic is plain TypeScript with no DOM, so a recorded session (numbers only, never video) can be replayed through it.

## How It Responds to Human Signals

Every gesture comes from `@smartspectra/node-sdk` 3.5.0. Without it, Hushkey cannot read breath or eyes at all.

```ts
export const REQUESTED_METRICS = [
  MetricType.CHEST_BREATHING,
  MetricType.ABDOMEN_BREATHING,
  MetricType.BREATHING_RATE,
  MetricType.FACE_LANDMARKS,
  MetricType.BLINKING,
  MetricType.TALKING,
];

const sdk = new SmartSpectraSDK({
  apiKey: config.apiKey,
  requestedMetrics: REQUESTED_METRICS,
  enableTelemetry: false,
  enableAccumulatedOutput: false,
});
```

| SmartSpectra signal | What Hushkey does with it, live |
| --- | --- |
| Chest breathing trace (abdomen as backup) | Finds a deliberate slow breath out: **Next** |
| Face landmarks | Measures how open your eyes are against *your* open level and times each closure: **Select**, **Back** |
| Blinking | Backup when no landmarks arrive |
| Breathing-rate confidence | Breath gestures work only at 45 or higher |
| Talking | Gestures wait while you speak |
| Camera validation | Tells you what to fix: no face, too dark, moving |

![Architecture: webcam to SmartSpectra to switch engine to screen, all on your computer](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/architecture.png)

### What broke, and what I changed

**1. No face landmarks at 720p.** In my tests, SDK 3.5.0 sent no face landmarks for 1280x720 frames. Hushkey now opens the camera itself and hands the SDK 1280x960.

**2. A blink is not the same as closed eyes.** The blinking flag is not documented to stay on while eyes are held shut, so I did not trust it to time a hold. Hushkey measures eye openness from the face landmarks.

**3. One bad packet could cancel a gesture.** At about 30 packets a second, a single unstable sample could reset a slow breath halfway. The gate now rides out dropouts under half a second, without using the bad samples.

**4. Breathing is not always readable.** In my first recording, calibration did not see two matching slow breaths. A person who depends on this cannot be left on a dead screen, so Hushkey switches to **blinks only**: the highlight moves by itself and closing your eyes still selects.

| Breathing was not read | So it carried on with blinks |
| --- | --- |
| ![Message saying two matching slow breaths were not seen, with a countdown to blinks only](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/breath-failed.jpg) | ![Ready with blinks only, the highlight will move by itself](https://raw.githubusercontent.com/CodewithJha/hushkey/main/docs/story/blinks-only.jpg) |

## Prize Categories

**Best Accessibility or Wellbeing Use**

**Who it is for:** people who cannot comfortably use a keyboard or mouse, and the people who care for them.

**The need:** to read, say something simple and call for help without buying or wearing hardware.

**How it stays usable and respectful:**

- It learns your own timings instead of asking your body to match the app.
- Natural blinks, normal breathing and talking are ignored.
- Gestures are described by time, so sound is never needed.
- You are never stuck: blinks only, keyboard, dwell and a caregiver panel.
- It asks before the camera starts, and consent can be withdrawn.

**Best Overall Human-Sensing App:** here the signals are not numbers on a dashboard. They *are* the controls.

## Consent and Data Handling

- **Consent first.** No camera before you agree. The app's main process refuses camera access without recorded consent.
- **Withdraw any time.** The caregiver panel stops the camera and withdraws consent.
- **Video stays on the computer.** The SDK processes frames locally. Hushkey never records, saves or uploads video.
- **Stored locally:** your consent choice, calibration timings, and any API key or quick phrases you type. The session log stays in memory unless you export it. Raw signal numbers are saved only if you start the app with the `HUSHKEY_RECORD` debug setting.
- **Retention and deletion:** local files stay until you replace them or delete the app's data folder.
- **Network:** the SDK contacts Presage to check the API key. The optional phone alert is off by default, stays on your Wi-Fi, uses plain HTTP, and only says whether help is wanted and since when. I have not yet tried it on a real phone.
- **SDK telemetry is off** (`enableTelemetry: false`). No AI services are used by the app.
- **Not a medical device.** Hushkey does not diagnose, treat or monitor any condition, and it is not for watching anyone without their knowledge.

## What Comes Next

I built and tested Hushkey on myself. It has **not yet been tested with people who use switches**, and that is the next and most important step. If you are one of them, or you care for someone who is, I would love to hear what would make this useful to you.

Because a glass of water should not have to wait for a free pair of hands.
