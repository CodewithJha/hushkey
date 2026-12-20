import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type * as React from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'motion/react';
import { SwitchPreview } from './SwitchPreview';

const Scenes = lazy(() => import('./Scenes').then((m) => ({ default: m.Scenes })));

const REPO = 'https://github.com/CodewithJha/hushkey';
const RELEASES = REPO + '/releases';

const NAV = [
  ['how', 'How it works'],
  ['preview', 'Preview'],
  ['privacy', 'Privacy'],
  ['setup', 'Setup'],
  ['verify', 'Verify'],
] as const;

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {}
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-glacier font-mono text-xs tracking-[0.22em] uppercase">{children}</p>;
}

const SETUP = `git clone ${REPO}.git
cd hushkey
npm install

# Free Presage API key: https://physiology.presagetech.com
cp .env.example .env        # then set PRESAGE_API_KEY

npm start                   # builds main, preload and renderer, launches Electron`;

export function App() {
  const hero = useRef<HTMLElement>(null);
  const pipeline = useRef<HTMLDivElement>(null);
  const privacy = useRef<HTMLDivElement>(null);
  const pipelineScroll = useRef(0);
  const [gl, setGl] = useState(false);

  const { scrollYProgress } = useScroll({ target: pipeline, offset: ['start end', 'end start'] });
  useEffect(() => scrollYProgress.on('change', (v) => (pipelineScroll.current = v)), [scrollYProgress]);
  const { scrollYProgress: heroProgress } = useScroll({ target: hero, offset: ['start start', 'end start'] });
  const heroY = useTransform(heroProgress, [0, 1], [0, 120]);
  const heroOpacity = useTransform(heroProgress, [0, 0.9], [1, 0.15]);

  useEffect(() => setGl(webglAvailable()), []);

  return (
    <>
      <a href="#main" className="bg-amber text-night sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:px-4 focus:py-2">
        Skip to content
      </a>

      {gl && (
        <SceneBoundary>
          <Suspense fallback={null}>
            <Scenes hero={hero} pipeline={pipeline} privacy={privacy} pipelineScroll={pipelineScroll} />
          </Suspense>
        </SceneBoundary>
      )}

      {/* Left rail navigation: a vertical index instead of a sticky top bar. */}
      <nav aria-label="Sections" className="fixed top-1/2 left-4 z-40 hidden -translate-y-1/2 2xl:block">
        <p className="display mb-6 text-2xl [writing-mode:vertical-rl] rotate-180">Hushkey</p>
        <ol className="rule space-y-4 border-l pl-4">
          {NAV.map(([id, label], i) => (
            <li key={id}>
              <a href={'#' + id} className="text-fog-dim hover:text-glacier font-mono text-xs tracking-wider uppercase">
                0{i + 1} {label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 pt-6 2xl:hidden">
        <a href="#top" className="display text-2xl">
          Hushkey
        </a>
        <a href={REPO} className="rule rounded-full border px-4 py-1.5 text-sm">
          GitHub
        </a>
      </header>

      <main id="main" className="relative z-10">
        {/* HERO */}
        <section id="top" className="relative mx-auto grid min-h-[92vh] max-w-7xl items-center gap-10 px-6 pt-16 pb-24 lg:grid-cols-[1.05fr_0.95fr] 2xl:pl-36">
          <motion.div style={{ y: heroY, opacity: heroOpacity }}>
            <Eyebrow>Presage SmartSpectra SDK · on-device</Eyebrow>
            <h1 className="display mt-5 text-[clamp(3rem,7.5vw,6.4rem)] leading-[0.95]">
              A slow breath out.
              <br />
              <em className="text-glacier not-italic">A held blink.</em>
              <br />
              Full control.
            </h1>
            <p className="text-fog-dim mt-7 max-w-xl text-xl leading-relaxed">
              Hushkey is a desktop switch for people with limited hand mobility. It watches chest breathing and blinks
              through a normal webcam, turns a deliberate slow exhale into <strong className="text-fog">next</strong> and a
              held blink into <strong className="text-fog">select</strong>, and opens four calm workspaces: reading, spoken
              phrases, ambient media and calling for help.
            </p>
            <div className="mt-9 flex flex-wrap gap-4">
              <a href={RELEASES} className="bg-glacier text-night rounded-full px-7 py-3.5 text-lg font-bold transition hover:-translate-y-0.5">
                Get the desktop app
              </a>
              <a href={REPO} className="rule hover:border-glacier rounded-full border px-7 py-3.5 text-lg font-semibold transition hover:-translate-y-0.5">
                View source
              </a>
              <a href="#preview" className="text-amber px-2 py-3.5 text-lg font-semibold underline-offset-4 hover:underline">
                Try the switch preview ↓
              </a>
            </div>
            <dl className="rule mt-12 grid max-w-xl grid-cols-3 gap-6 border-t pt-6">
              {[
                ['0', 'frames leave the device'],
                ['false', 'enableTelemetry'],
                ['4', 'workspaces, one switch'],
              ].map(([k, v]) => (
                <div key={v}>
                  <dt className="display text-glacier text-4xl">{k}</dt>
                  <dd className="text-fog-dim mt-1 text-sm">{v}</dd>
                </div>
              ))}
            </dl>
          </motion.div>
          <div ref={hero as React.RefObject<HTMLDivElement>} className="relative min-h-[380px] lg:min-h-[560px]" aria-hidden>
            {!gl && <div className="border-glacier/30 absolute inset-10 rounded-full border-[28px] opacity-60" />}
            <p className="text-fog-dim absolute right-2 bottom-2 font-mono text-[11px] tracking-wider uppercase">
              Breath ring · swells on inhale, settles on exhale
            </p>
          </div>
        </section>

        <div className="rule overflow-hidden border-y py-3" aria-hidden>
          <div className="marquee-track text-fog-dim flex w-max gap-12 font-mono text-sm tracking-[0.2em] uppercase">
            {Array.from({ length: 2 }).flatMap((_, k) =>
              ['Slow exhale → next', 'Held blink → select', 'Double blink → select', 'Talking suppresses gestures', 'Keyboard + dwell fallback', 'Caregiver override'].map(
                (t) => <span key={k + t}>{t} ·</span>,
              ),
            )}
          </div>
        </div>

        {/* HOW IT WORKS */}
        <section id="how" className="mx-auto max-w-7xl px-6 py-28 2xl:pl-36">
          <Reveal>
            <Eyebrow>How Hushkey works</Eyebrow>
            <h2 className="display mt-4 max-w-3xl text-[clamp(2.4rem,5vw,4.4rem)] leading-tight">
              From a chest movement to a switch press, with an honest gate in between.
            </h2>
          </Reveal>
          <div ref={pipeline} className="relative mt-12 min-h-[320px] lg:min-h-[420px]" aria-hidden />
          <ol className="mt-6 grid gap-px md:grid-cols-3">
            {[
              ['01', 'Signal', 'The Presage SmartSpectra SDK for Node.js reads the webcam and reports the chest breathing trace, breathing-rate confidence, blinks and talking.', 'glacier'],
              ['02', 'Confidence gate', 'Each frame is checked: camera ready, fresh, confident (≥ 45/100), stable. Talking suppresses every gesture. The screen always shows Calibrating, Ready, Low Signal — Hold Still or Talking Suppressed.', 'amber'],
              ['03', 'Switch action', 'A slow exhale longer than the person’s calibrated resting exhale moves focus. A blink held longer than their natural blink selects. Keyboard, dwell and the caregiver can always do the same.', 'moss'],
            ].map(([n, t, d, tone], i) => (
              <Reveal key={n} delay={i * 0.12} className="rule border-t py-8 md:pr-8">
                <span className={'font-mono text-sm ' + (tone === 'amber' ? 'text-amber' : tone === 'moss' ? 'text-moss' : 'text-glacier')}>{n}</span>
                <h3 className="display mt-2 text-4xl">{t}</h3>
                <p className="text-fog-dim mt-3 text-lg leading-relaxed">{d}</p>
              </Reveal>
            ))}
          </ol>
          <Reveal className="rule bg-deep/60 mt-10 rounded-3xl border p-7">
            <h3 className="display text-3xl">Personal calibration</h3>
            <p className="text-fog-dim mt-2 max-w-3xl text-lg">
              For 15 seconds the person breathes and blinks normally while Hushkey learns their resting breath cycle and
              natural blink length. Then it asks for one slow breath out (up to 8 seconds) to learn which way their
              breathing trace moves on exhale. If too few clear breaths are seen, it says so and asks to try again.
            </p>
          </Reveal>
        </section>

        {/* PREVIEW */}
        <section id="preview" className="mx-auto max-w-7xl px-6 py-24 2xl:pl-36">
          <Reveal className="mb-10 grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
            <div>
              <Eyebrow>Interactive preview</Eyebrow>
              <h2 className="display mt-4 text-[clamp(2.4rem,5vw,4.4rem)] leading-tight">Scan, then select.</h2>
            </div>
            <p className="text-fog-dim text-lg leading-relaxed">
              The same switch board as the desktop app, driven here by keyboard or pointer dwell. Focus the preview, press
              Tab or → to move the amber ring, Enter or Space to select, or rest the pointer on a tile for 1.6 seconds.
            </p>
          </Reveal>
          <Reveal>
            <SwitchPreview />
          </Reveal>
        </section>

        {/* PRIVACY */}
        <section id="privacy" className="mx-auto grid max-w-7xl gap-12 px-6 py-28 lg:grid-cols-[0.9fr_1.1fr] 2xl:pl-36">
          <div ref={privacy} className="relative min-h-[340px] lg:min-h-[520px]" aria-hidden>
            {!gl && <div className="border-moss/40 absolute inset-12 rounded-full border-[10px]" />}
          </div>
          <div>
            <Reveal>
              <Eyebrow>Privacy & consent</Eyebrow>
              <h2 className="display mt-4 text-[clamp(2.4rem,5vw,4.4rem)] leading-tight">The camera asks first. And keeps what it sees to itself.</h2>
            </Reveal>
            <ul className="mt-10 space-y-0">
              {[
                ['Explicit consent gate', 'On first launch Hushkey explains what the camera does. Nothing starts until the person agrees, and keyboard / dwell mode is offered right beside it.'],
                ['On-device processing', 'SmartSpectra runs inside the Electron app on the local machine. Hushkey does not upload video or signals.'],
                ['enableTelemetry=false', 'The SDK is configured with telemetry disabled.'],
                ['No recording', 'Frames are analysed in memory and never saved. Only derived breath and blink timings drive the switch.'],
                ['Withdraw any time', 'The caregiver override can stop the camera and withdraw consent.'],
                ['No medical claims', 'Hushkey is an access tool. It does not diagnose, monitor health or display vital signs as medical information.'],
              ].map(([t, d], i) => (
                <Reveal key={t} delay={i * 0.05} className="rule grid gap-2 border-t py-5 sm:grid-cols-[220px_1fr]">
                  <h3 className="text-xl font-bold">{t}</h3>
                  <p className="text-fog-dim text-lg">{d}</p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* SETUP */}
        <section id="setup" className="mx-auto max-w-7xl px-6 py-24 2xl:pl-36">
          <Reveal>
            <Eyebrow>Setup & desktop build</Eyebrow>
            <h2 className="display mt-4 text-[clamp(2.4rem,5vw,4.4rem)] leading-tight">Run it from source.</h2>
          </Reveal>
          <div className="mt-10 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <Reveal className="rule bg-night/70 overflow-x-auto rounded-3xl border p-6">
              <pre className="font-mono text-[15px] leading-7">
                <code>{SETUP}</code>
              </pre>
            </Reveal>
            <Reveal delay={0.1} className="space-y-4 text-lg">
              <p className="text-fog-dim">
                Requirements: Node.js 22.12 or newer, a webcam, and a desktop OS supported by{' '}
                <code className="text-glacier font-mono">@smartspectra/node-sdk</code>. The SDK is a native Node module, so
                live sensing only works in the Electron desktop build, not in a browser tab.
              </p>
              <p className="text-fog-dim">
                Without a camera, the desktop app and this site both work in Keyboard + Dwell mode. That mode never shows
                simulated signals.
              </p>
              <a href={REPO + '#readme'} className="text-amber inline-block font-semibold underline-offset-4 hover:underline">
                Full README on GitHub →
              </a>
            </Reveal>
          </div>
        </section>

        {/* VERIFY */}
        <section id="verify" className="mx-auto max-w-7xl px-6 py-24 2xl:pl-36">
          <Reveal>
            <Eyebrow>Judge verification checklist</Eyebrow>
            <h2 className="display mt-4 text-[clamp(2.4rem,5vw,4.4rem)] leading-tight">What to check, and where.</h2>
          </Reveal>
          <ol className="mt-10 grid gap-4 md:grid-cols-2">
            {[
              ['Consent gate appears before any camera use', 'Launch the desktop app: the privacy screen offers “I agree — start the camera” or keyboard / dwell.'],
              ['Calibration is personal and honest', 'Watch the 15 s rest phase and the slow-exhale prompt; the readiness badge shows Calibrating, then Ready or a failure reason.'],
              ['Low signal is reported, not hidden', 'Cover the camera or step away: the badge changes to “Low Signal — Hold Still” and gestures stop.'],
              ['Talking does not trigger actions', 'Speak while the switch is ready: the badge shows “Talking Suppressed”.'],
              ['Slow exhale moves, held blink selects', 'In the workbench, breathe out slowly to move focus; hold a blink to open a workspace.'],
              ['Fallback works everywhere', 'Open the desktop renderer in a browser or use the preview above with Tab / Enter / dwell, or the labelled preview exhale and blink buttons.'],
              ['Caregiver override', 'The “Caregiver override” button is visible on every workbench screen and pauses breath and blink actions.'],
              ['Session log export', 'The workbench can export the local session log as JSON or Markdown. The log never includes video or raw traces.'],
              ['Engine tests', 'Run npm run check in the repo for typecheck, lint and unit tests of the gate, calibration and trackers.'],
            ].map(([t, d], i) => (
              <Reveal key={t} delay={(i % 2) * 0.08} className="rule bg-deep/50 flex gap-5 rounded-2xl border p-6">
                <span className="border-glacier/50 text-glacier mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-md border font-mono text-sm">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-xl font-bold">{t}</h3>
                  <p className="text-fog-dim mt-1 text-lg">{d}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </section>
      </main>

      <footer className="rule relative z-10 mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 border-t px-6 py-10 2xl:pl-36">
        <p className="display text-2xl">Hushkey</p>
        <p className="text-fog-dim text-sm">
          Built by Priyanshu Jha for the Presage SmartSpectra SDK challenge on DEV. Not a medical device.
        </p>
        <a href={REPO} className="text-glacier text-sm underline-offset-4 hover:underline">
          github.com/CodewithJha/hushkey
        </a>
      </footer>
    </>
  );
}
