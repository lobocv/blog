import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SocialView } from './SocialView.tsx';

const thoughts = [
  { date: '2026-11-28', text: 'Reviews are a symptom' },
  { date: '2026-11-27', text: 'Graphs beat grep', series: 'trellis' },
];

const posts = [{ id: '2026-11-26-older-thought', title: 'Older thought', written: 3, posted: 1 }];

afterEach(cleanup);

const key = (code: string) => fireEvent.keyDown(window, { code });

function setup() {
  const onAdd = vi.fn(async () => {});
  const onRemove = vi.fn(async () => {});
  const onToIdeas = vi.fn(async () => {});
  const onStart = vi.fn(async () => {});
  const onOpen = vi.fn();
  const go = vi.fn();
  render(<SocialView thoughts={thoughts} posts={posts} onAdd={onAdd} onRemove={onRemove} onToIdeas={onToIdeas} onStart={onStart} onOpen={onOpen} go={go} />);
  const box = screen.getByLabelText('A new thought') as HTMLInputElement;
  return { onAdd, onRemove, onToIdeas, onStart, onOpen, go, box };
}

describe('SocialView', () => {
  it('opens with the thought box focused, and ↵ adds the thought and clears the box', async () => {
    const { onAdd, box } = setup();
    expect(document.activeElement).toBe(box);
    fireEvent.input(box, { target: { value: 'A new thought' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onAdd).toHaveBeenCalledWith('A new thought');
    await waitFor(() => expect(box.value).toBe(''));
  });

  it("doesn't treat typing in the box as list keys", () => {
    const { go, box } = setup();
    fireEvent.keyDown(box, { code: 'KeyP', key: 'p' });
    expect(go).not.toHaveBeenCalled();
  });

  it('after Esc, moves a thought to the ideas with M and goes to posts with P', () => {
    const { onToIdeas, go, box } = setup();
    fireEvent.keyDown(box, { key: 'Escape' });
    key('KeyJ');
    key('KeyM');
    expect(onToIdeas).toHaveBeenCalledWith(thoughts[1]);
    key('KeyP');
    expect(go).toHaveBeenCalledWith('posts');
  });

  it('asks before removing a thought', () => {
    const { onRemove, box } = setup();
    fireEvent.keyDown(box, { key: 'Escape' });
    key('Backspace');
    expect(screen.getByText(/Remove this thought\?/)).toBeTruthy();
    key('Enter');
    expect(onRemove).toHaveBeenCalledWith(thoughts[0]);
  });

  it('removes a thought with its button, after a click to confirm', () => {
    const { onRemove } = setup();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1]);
    expect(screen.getByText(/Remove this thought\?/)).toBeTruthy();
    expect(onRemove).not.toHaveBeenCalled();
    const row = screen.getByText(/Remove this thought\?/).closest('li')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledWith(thoughts[1]);
  });

  it('Keep cancels a removal, and To ideas moves a thought', () => {
    const { onRemove, onToIdeas } = setup();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByText(/Remove this thought\?/)).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'To ideas' })[0]);
    expect(onToIdeas).toHaveBeenCalledWith(thoughts[0]);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('↵ makes a post from a thought, once, and opens a post further down', () => {
    const { onStart, onOpen, box } = setup();
    fireEvent.keyDown(box, { key: 'Escape' });
    key('Enter');
    key('Enter');
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith(thoughts[0]);
    key('KeyJ');
    key('KeyJ');
    key('Enter');
    expect(onOpen).toHaveBeenCalledWith('2026-11-26-older-thought');
  });

  it("lists posts with how far along they are, and doesn't remove them", () => {
    const { onRemove, box } = setup();
    expect(screen.getByText('1 of 3 posted')).toBeTruthy();
    fireEvent.keyDown(box, { key: 'Escape' });
    key('KeyJ');
    key('KeyJ');
    key('Backspace');
    expect(screen.queryByText(/Remove this thought\?/)).toBeNull();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('N goes back to the box', () => {
    const { box } = setup();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(document.activeElement).not.toBe(box);
    key('KeyN');
    expect(document.activeElement).toBe(box);
  });
});

describe('SocialView schedule key', () => {
  it('W goes to the schedule page once the box is left', () => {
    const { go, box } = setup();
    fireEvent.keyDown(box, { key: 'Escape' });
    key('KeyW');
    expect(go).toHaveBeenCalledWith('schedule');
  });
});
