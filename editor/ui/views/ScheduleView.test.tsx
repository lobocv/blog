import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Upcoming } from '../../protocol.ts';
import { ScheduleView } from './ScheduleView.tsx';

afterEach(cleanup);

// Tue 1 Dec 2026, local time.
const now = new Date(2026, 11, 1, 8, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).toISOString();
const post = (kind: 'share' | 'standalone', key: string, title: string, network: string, label: string, when: string) => ({ kind, key, title, network, label, at: when, text: 'Text.' });

const schedule: Upcoming = {
  posts: [
    post('standalone', 'reviews', 'Reviews are a symptom', 'linkedin', 'LinkedIn', at(1, 9)),
    post('share', 'design-docs', 'Why I stopped writing design docs', 'x', 'X', at(3, 12)),
    post('share', 'design-docs', 'Why I stopped writing design docs', 'linkedin', 'LinkedIn', at(8, 9)),
  ],
  failed: [{ kind: 'share', key: 'design-docs', title: 'Why I stopped writing design docs', network: 'Bluesky', reason: "it's no longer in Buffer" }],
};

const setup = (s: Upcoming = schedule) => {
  const onOpen = vi.fn();
  const go = vi.fn();
  const onMove = vi.fn(async () => {});
  const onUnschedule = vi.fn(async () => {});
  render(<ScheduleView schedule={s} now={now} onOpen={onOpen} onMove={onMove} onUnschedule={onUnschedule} go={go} />);
  return { onOpen, onMove, onUnschedule, go };
};

describe('ScheduleView', () => {
  it('marks empty days and counts each week', () => {
    setup();
    expect(screen.getByText('3 posts lined up over the next 2 weeks. Click one to open its share page.')).toBeTruthy();
    expect(screen.getByText('This week: 2')).toBeTruthy();
    expect(screen.getByText('Next week: 1')).toBeTruthy();
    expect(screen.getAllByText('Nothing scheduled')).toHaveLength(11);
    expect(screen.getByText('Tue 1 Dec')).toBeTruthy();
    expect(screen.getByText('Mon 14 Dec')).toBeTruthy();
  });

  it('runs on to the last scheduled day when it is past two weeks out', () => {
    setup({ posts: [post('share', 'late', 'Late post', 'x', 'X', at(20, 9))], failed: [] });
    expect(screen.getByText('Sun 20 Dec')).toBeTruthy();
    expect(screen.getByText('1 post lined up over the next 3 weeks. Click one to open its share page.')).toBeTruthy();
  });

  it('says so when nothing is scheduled', () => {
    setup({ posts: [], failed: [] });
    expect(screen.getByText('Nothing scheduled yet.')).toBeTruthy();
  });

  it("shows a post Buffer couldn't send, with its reason", () => {
    setup();
    expect(screen.getByText("Buffer couldn't post the Bluesky post for “Why I stopped writing design docs”: it's no longer in Buffer. It's back to ready.")).toBeTruthy();
  });

  it("opens a post's share page", () => {
    const { onOpen } = setup();
    fireEvent.click(screen.getByText('Reviews are a symptom'));
    expect(onOpen).toHaveBeenCalledWith('standalone', 'reviews');
    fireEvent.click(screen.getAllByText('Why I stopped writing design docs')[0]);
    expect(onOpen).toHaveBeenCalledWith('share', 'design-docs');
  });

  it('moves and unschedules a post', async () => {
    const { onOpen, onMove, onUnschedule } = setup();
    fireEvent.click(screen.getAllByText('Move')[0]);
    fireEvent.input(screen.getByLabelText('New day'), { target: { value: '2026-12-04' } });
    fireEvent.input(screen.getByLabelText('New time'), { target: { value: '12:30' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
    expect(onMove).toHaveBeenCalledWith(schedule.posts[0], new Date(2026, 11, 4, 12, 30).toISOString());

    fireEvent.click(screen.getAllByText('Unschedule')[1]);
    await waitFor(() => expect(onUnschedule).toHaveBeenCalledWith(schedule.posts[1]));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("shows the server's message when a move fails", async () => {
    const { onMove } = setup();
    onMove.mockRejectedValueOnce(new Error("Pick a time in the future."));
    fireEvent.click(screen.getAllByText('Move')[0]);
    fireEvent.click(screen.getByText('Save'));
    expect(await screen.findByText('Pick a time in the future.')).toBeTruthy();
  });

  it('keeps the keys for typing while picking a new time', () => {
    const { go } = setup();
    fireEvent.click(screen.getAllByText('Move')[0]);
    fireEvent.keyDown(screen.getByLabelText('New time'), { code: 'KeyP' });
    fireEvent.keyDown(screen.getByLabelText('New day'), { code: 'Escape' });
    expect(go).not.toHaveBeenCalled();
  });

  it('goes to the other pages with P, I and T', () => {
    const { go } = setup();
    fireEvent.keyDown(window, { code: 'KeyP' });
    fireEvent.keyDown(window, { code: 'KeyI' });
    fireEvent.keyDown(window, { code: 'KeyT' });
    expect(go.mock.calls).toEqual([['posts'], ['ideas'], ['social']]);
  });
});
