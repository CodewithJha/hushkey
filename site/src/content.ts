export const REPO = 'https://github.com/CodewithJha/hushkey';
export const RELEASES = REPO + '/releases';

export const BANNER =
  'Interactive Browser Simulator (Keyboard, Dwell & Simulated Breath/Blink) — Live camera sensing runs locally in the Electron desktop app via Presage SmartSpectra SDK.';

export interface Phrase {
  id: string;
  text: string;
  hint: string;
}

export const PHRASES: Phrase[] = [
  { id: 'water', text: 'I need water', hint: 'Ask for a drink' },
  { id: 'pillow', text: 'Please adjust my pillow', hint: 'Get comfortable' },
  { id: 'comfortable', text: "I'm comfortable", hint: 'All is well' },
  { id: 'caregiver', text: 'Call my caregiver', hint: 'Ask someone to come' },
  { id: 'yes', text: 'Yes', hint: 'Agree' },
  { id: 'no', text: 'No', hint: 'Disagree' },
  { id: 'pain', text: 'I am in pain', hint: 'Tell someone it hurts' },
  { id: 'thanks', text: 'Thank you', hint: 'Show thanks' },
];

export interface ReadingPage {
  title: string;
  paragraphs: string[];
}

export const READING: ReadingPage[] = [
  {
    title: 'The window at dawn',
    paragraphs: [
      'The light arrives slowly. First the sky turns the colour of a pale shell, then the rooftops across the lane take on their edges again.',
      'A bird starts, stops, and starts again, as if checking that the morning is really here. Somewhere a kettle begins to sing.',
      'There is nothing to do yet. The day can wait a little longer while the room fills with light.',
    ],
  },
  {
    title: 'By the river',
    paragraphs: [
      'The river does not hurry. It moves around stones, under bridges, past the old steps where children once fed the ducks.',
      'Leaves drift on the surface, turning slowly, keeping their own pace.',
      'Watching water is a kind of rest. You do not have to follow it anywhere.',
    ],
  },
  {
    title: 'A garden after rain',
    paragraphs: [
      'After rain the garden smells of soil and green leaves. Drops hang from the tips of the grass and fall, one by one.',
      'The cat walks along the wall, choosing each step with care, then sits and looks at nothing in particular.',
      'Everything is washed clean and quiet, and the quiet is enough.',
    ],
  },
  {
    title: 'Evening lamps',
    paragraphs: [
      'One by one the lamps come on in the houses along the street. Each window is a small warm square.',
      'Voices carry softly from a kitchen. A radio plays a song from years ago.',
      'The evening settles in, unhurried, and the day folds itself away.',
    ],
  },
];

export const WORKSPACES = [
  { id: 'reading', name: 'Reading', blurb: 'Large type, contrast, page advance' },
  { id: 'phrases', name: 'Quick Phrases', blurb: 'Speak with one select' },
  { id: 'media', name: 'Media', blurb: 'Calm soundscapes' },
  { id: 'help', name: 'Call for Help', blurb: 'Alert a caregiver' },
] as const;

export type WorkspaceId = (typeof WORKSPACES)[number]['id'];
