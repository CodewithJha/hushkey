import { Simulator } from './Simulator';
import { Pipeline } from './Pipeline';
import { BreathInstrument, type InstrumentSignals } from './BreathInstrument';
import { BANNER, DESKTOP_APP, REPO } from './content';
import appHome from '../../docs/assets/workbench-home.png';

const NAV = [
  ['simulator', 'Simulator'],
  ['pipeline', 'Pipeline'],
  ['privacy', 'Privacy'],
  ['setup', 'Setup'],
] as const;

const SETUP = `git clone ${REPO}.git
cd hushkey
npm ci

# Free Presage API key: https://physiology.presagetech.com
cp .env.example .env        # then set PRESAGE_API_KEY

npm start                   # builds main, preload and renderer, launches Electron`;

function HeroInstrument() {
  const signals: InstrumentSignals = {
    breath: 0.5,
    exhale: 0,
    blink: 0,
    talking: false,
    lowSignal: false,
    paused: false,
    selectPulse: 0,
    nextPulse: 0,
    confidence: 84,
  };
  return <BreathInstrument signals={signals} idle label="Idle breath-wave instrument" />;
}

export function App() {
  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>

      <div className="honest-banner" role="note">
        {BANNER}
      </div>

      <header className="site-header">
        <a href="#top" className="wordmark">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M3 13c2.5-5 5.5-5 9-1s6.5 4 9-1" />
          </svg>
          Hushkey
        </a>
        <nav aria-label="Sections">
          {NAV.map(([id, label]) => (
            <a key={id} href={'#' + id}>
              {label}
            </a>
          ))}
        </nav>
        <a className="header-github" href={REPO}>
          GitHub
        </a>
      </header>

      <main id="main">
        <section id="top" className="hero wrap">
          <div className="hero-copy">
            <p className="eyebrow">Hands-free switch · breath and blink</p>
            <h1>
              <span>A slow breath out.</span>
              <em>A held blink.</em>
              <span>Full control.</span>
            </h1>
            <p className="lede">
              Control a computer with your breath and eyes. Hushkey is a hands-free switch for people with limited hand
              mobility: the webcam, read live by the Presage SmartSpectra SDK, is the switch. Breathe out slowly for
              Next. Close your eyes about a second for Select, two seconds for Back.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="#simulator">
                Play the simulator
              </a>
              <a className="btn" href={DESKTOP_APP}>
                Get the desktop app
              </a>
              <a className="text-link" href={REPO}>
                View source
              </a>
            </div>
          </div>
          <HeroInstrument />
          <ul className="gestures" aria-label="Gestures">
            {[
              ['Next', 'Breathe out slowly', 'The highlight moves on.'],
              ['Select', 'Close your eyes about a second, then open', 'Or blink twice.'],
              ['Back', 'Keep your eyes shut for two seconds', 'Natural blinks are ignored.'],
            ].map(([action, how, note]) => (
              <li key={action}>
                <strong>{action}</strong>
                {how}
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </section>

        <figure className="app-shot wrap">
          <img src={appHome} width={2560} height={1600} alt="The Hushkey desktop app: live SmartSpectra signals above four large choices, with Reading highlighted" />
          <figcaption>The desktop app, reading a test video of a generated face, not a real person.</figcaption>
        </figure>

        <section id="simulator" className="wrap section">
          <div className="section-head">
            <h2>Try the switch in this browser.</h2>
            <p>
              Hold Space or the Exhale button until the ribbon is full: the highlight moves on. Press Enter or Blink to
              select, and Shut eyes 2 s to go back. Talking, a weak breathing signal and caregiver pause behave as they
              do in the desktop app.
            </p>
          </div>
          <Simulator />
        </section>

        <section id="pipeline" className="wrap section">
          <div className="section-head">
            <h2>From a chest movement to a switch press.</h2>
            <p>Select a stage to read what it does. Every stage is visible in the desktop app; this page simulates the same rules.</p>
          </div>
          <Pipeline />
        </section>

        <section id="privacy" className="wrap section">
          <div className="section-head">
            <h2>The camera asks first. And keeps what it sees to itself.</h2>
          </div>
          <ul className="privacy-list">
            {[
              ['Explicit first-launch consent', 'Nothing starts until the person agrees. Keyboard and dwell mode sit beside the camera choice.'],
              ['Telemetry off', 'SmartSpectra is started with enableTelemetry: false. Hushkey sends no usage reports.'],
              ['Zero raw video saved', 'Frames are analysed in memory and never written to disk. Only derived breath and blink timings drive the switch.'],
              ['On-device processing', 'Live sensing runs inside the Electron app on the local machine. This GitHub Pages site never opens a camera.'],
              ['Withdraw any time', 'The caregiver override can pause the switch, stop the camera, and withdraw consent.'],
              ['Zero medical claims', 'Hushkey is an access tool. It does not diagnose, treat, or monitor health, and it does not present vital signs as medical information.'],
            ].map(([title, body]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="setup" className="wrap section">
          <div className="section-head">
            <h2>Download it, or run from source.</h2>
          </div>
          <div className="setup-grid">
            <pre className="setup-code">
              <code>{SETUP}</code>
            </pre>
            <div className="setup-notes">
              <p>
                Easiest: <a href={REPO + '/releases/latest'}>download the app for Mac (Apple Silicon) or Windows (x64)</a>,
                then paste a free API key from <a href="https://physiology.presagetech.com">physiology.presagetech.com</a>{' '}
                on the first screen.
              </p>
              <p>
                From source you need Node.js 22.12 or newer, a webcam, and a desktop OS supported by{' '}
                <code>@smartspectra/node-sdk</code>. Live camera sensing needs the native SDK, so it runs in the Electron
                desktop app.
              </p>
              <p>
                You can also put the key in <code>PRESAGE_API_KEY</code>. Without a key the app still starts, and keyboard
                plus dwell keep working.
              </p>
              <a className="text-link" href={REPO + '#readme'}>
                Full README on GitHub
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer wrap">
        <p className="wordmark">Hushkey</p>
        <p>Built by Priyanshu Jha for the Presage SmartSpectra SDK challenge on DEV. Not a medical device.</p>
        <a href={REPO}>github.com/CodewithJha/hushkey</a>
      </footer>
    </>
  );
}
