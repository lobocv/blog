import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosave } from './autosave.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('autosave', () => {
  it('saves once, with the latest text, after typing stops', async () => {
    const saved: string[] = [];
    const a = createAutosave(async (t) => void saved.push(t), 500, 3000, 'start');
    a.change('a');
    await vi.advanceTimersByTimeAsync(300);
    a.change('ab');
    await vi.advanceTimersByTimeAsync(499);
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(saved).toEqual(['ab']);
    expect(a.state.value).toBe('saved');
  });

  it('saves straight away on flush, and not again after', async () => {
    const saved: string[] = [];
    const a = createAutosave(async (t) => void saved.push(t), 500, 3000, 'start');
    a.change('x');
    await a.flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual(['x']);
  });

  it('does nothing on flush when there is nothing new', async () => {
    const save = vi.fn(async () => {});
    await createAutosave(save, 500, 3000, 'start').flush();
    expect(save).not.toHaveBeenCalled();
  });

  it('runs one save at a time and keeps typing made during a save', async () => {
    const saved: string[] = [];
    let release = () => {};
    const a = createAutosave((t) => new Promise<void>((r) => (release = () => (saved.push(t), r()))), 500, 3000, 'start');
    a.change('one');
    await vi.advanceTimersByTimeAsync(500);
    a.change('two');
    const second = a.flush();
    expect(a.state.value).toBe('saving');
    release();
    await vi.advanceTimersByTimeAsync(0);
    release();
    await second;
    expect(saved).toEqual(['one', 'two']);
    expect(a.state.value).toBe('saved');
  });

  it('shows a failed save and retries it', async () => {
    let fail = true;
    const saved: string[] = [];
    const a = createAutosave(async (t) => {
      if (fail) throw new Error('offline');
      saved.push(t);
    }, 500, 3000, 'start');
    a.change('x');
    await vi.advanceTimersByTimeAsync(500);
    expect(a.state.value).toBe('failed');
    fail = false;
    await vi.advanceTimersByTimeAsync(3000);
    expect(saved).toEqual(['x']);
    expect(a.state.value).toBe('saved');
  });

  it("knows what the file holds, and doesn't save text it already has", async () => {
    const saved: string[] = [];
    const a = createAutosave(async (t) => void saved.push(t), 500, 3000, 'start');
    expect(a.saved()).toBe('start');
    a.change('start');
    expect(a.unsaved()).toBe(false);
    a.change('typed');
    expect(a.unsaved()).toBe(true);
    await a.flush();
    expect([a.saved(), a.unsaved()]).toEqual(['typed', false]);
    a.markSaved('outside');
    a.change('outside');
    await vi.advanceTimersByTimeAsync(600);
    expect(saved).toEqual(['typed']);
  });

  it('saves nothing while held, then saves the chosen text', async () => {
    const saved: string[] = [];
    const a = createAutosave(async (t) => void saved.push(t), 500, 3000, 'start');
    a.change('mine');
    a.hold('theirs');
    await vi.advanceTimersByTimeAsync(600);
    await a.flush();
    a.change('more');
    await vi.advanceTimersByTimeAsync(600);
    expect(saved).toEqual([]);
    a.resume();
    await vi.advanceTimersByTimeAsync(500);
    expect(saved).toEqual(['more']);
  });

  it("saves nothing after choosing the file's own text", async () => {
    const saved: string[] = [];
    const a = createAutosave(async (t) => void saved.push(t), 500, 3000, 'start');
    a.change('mine');
    a.hold('theirs');
    a.change('theirs');
    a.resume();
    await vi.advanceTimersByTimeAsync(600);
    expect(saved).toEqual([]);
  });
});
