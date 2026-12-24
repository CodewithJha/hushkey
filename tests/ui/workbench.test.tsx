/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import './setup';
import { App } from '../../renderer/src/App';

const errors: string[] = [];

beforeEach(() => {
  errors.length = 0;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(' '));
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openFallback(user: ReturnType<typeof userEvent.setup>) {
  render(<App />);
  await user.click(screen.getByRole('button', { name: /continue with keyboard \/ dwell/i }));
}

describe('workbench fallback UI', () => {
  it('opens the consent gate, then every workspace control works', async () => {
    const user = userEvent.setup();
    await openFallback(user);

    expect(screen.getByText(/keyboard \+ dwell fallback mode/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /export json/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /export markdown/i })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Reading' }));
    expect(screen.getByRole('heading', { name: /the window at dawn/i })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /next page/i }));
    expect(screen.getByRole('heading', { name: /by the river/i })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /larger text/i }));
    await user.click(screen.getByRole('button', { name: /high contrast/i }));
    expect(screen.getByRole('button', { name: /standard contrast/i })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /back to workspaces/i }));

    await user.click(screen.getByRole('button', { name: 'Quick Phrases' }));
    await user.click(screen.getByRole('button', { name: /^needs/i }));
    await user.click(screen.getByRole('button', { name: /i need water/i }));
    expect(screen.getByText(/said:/i)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /back to groups/i }));
    await user.click(screen.getByRole('button', { name: /mute speech/i }));
    expect(screen.getByText(/speech is muted/i)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /back to workspaces/i }));

    await user.click(screen.getByRole('button', { name: 'Media' }));
    await user.click(screen.getByRole('button', { name: /soft rain/i }));
    expect(screen.getByText(/playing: rain/i)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^stop$/i }));
    expect(screen.getByText(/nothing playing/i)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /back to workspaces/i }));

    await user.click(screen.getByRole('button', { name: 'Call for Help' }));
    await user.click(screen.getByRole('button', { name: /call for help/i }));
    expect(screen.getByRole('alert').textContent).toMatch(/help requested/i);
    await user.click(screen.getByRole('button', { name: /acknowledge alert/i }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/help alert acknowledged/i)).toBeTruthy();

    expect(errors.filter((e) => !/not wrapped in act/i.test(e))).toEqual([]);
  });

  it('exports a JSON log as a browser download in fallback mode', async () => {
    const user = userEvent.setup();
    const created: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      created.push('blob');
      return 'blob:hushkey-test';
    });
    await openFallback(user);
    await user.click(screen.getByRole('button', { name: /export json/i }));
    expect(created.length).toBeGreaterThan(0);
    expect(screen.getByText(/downloaded json log/i)).toBeTruthy();
  });

  it('lets a caregiver add a phrase that is kept and spoken', async () => {
    const user = userEvent.setup();
    await openFallback(user);
    await user.click(screen.getByRole('button', { name: /caregiver override/i }));
    await user.click(screen.getByRole('button', { name: /edit quick phrases/i }));
    await user.click(screen.getByRole('button', { name: /add phrase/i }));
    await user.type(screen.getByRole('textbox', { name: 'Phrase 9' }), 'Open the window');
    const groupOfNew = screen.getByRole('combobox', { name: 'Group of phrase 9' });
    await user.clear(groupOfNew);
    await user.type(groupOfNew, 'Room');
    await user.click(screen.getByRole('button', { name: /save phrases/i }));
    await user.click(screen.getByRole('button', { name: /resume hands-free control/i }));

    // A fresh start, as after closing and reopening the app.
    cleanup();
    await openFallback(user);
    await user.click(screen.getByRole('button', { name: 'Quick Phrases' }));
    await user.click(screen.getByRole('button', { name: /^room/i }));
    await user.click(screen.getByRole('button', { name: /open the window/i }));
    expect(screen.getByText(/said:/i).parentElement!.textContent).toContain('Open the window');
    localStorage.clear();
  });

  it('opens caregiver override, pauses, and resumes', async () => {
    const user = userEvent.setup();
    await openFallback(user);
    await user.click(screen.getByRole('button', { name: /caregiver override/i }));
    expect(screen.getByRole('dialog', { name: /caregiver control/i })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /resume hands-free control/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
