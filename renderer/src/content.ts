export interface Phrase {
  id: string;
  text: string;
  /** Phrases with the same group are scanned together. */
  group: string;
  hint?: string;
}

export const DEFAULT_PHRASES: Phrase[] = [
  { id: 'water', text: 'I need water', hint: 'Ask for a drink', group: 'Needs' },
  { id: 'pillow', text: 'Please adjust my pillow', hint: 'Get comfortable', group: 'Needs' },
  { id: 'caregiver', text: 'Call my caregiver', hint: 'Ask someone to come', group: 'Needs' },
  { id: 'comfortable', text: "I'm comfortable", hint: 'All is well', group: 'Feelings' },
  { id: 'pain', text: 'I am in pain', hint: 'Tell someone it hurts', group: 'Feelings' },
  { id: 'yes', text: 'Yes', hint: 'Agree', group: 'Replies' },
  { id: 'no', text: 'No', hint: 'Disagree', group: 'Replies' },
  { id: 'thanks', text: 'Thank you', hint: 'Show thanks', group: 'Replies' },
];

export interface ReadingPage {
  title: string;
  paragraphs: string[];
}

/** Original short passages written for Hushkey; calm, large-type reading. */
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
