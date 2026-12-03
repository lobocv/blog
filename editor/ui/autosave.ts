import { signal } from '@preact/signals';

export type SaveState = 'saved' | 'saving' | 'failed';

/** A save that found the file changed since the editor last knew it, so wrote nothing. `fileText` is what the file holds. */
export type FileChanged = { fileText: string };

/**
 * Saves the latest text `delayMs` after typing stops, one save at a time.
 * `flush` saves straight away (on a view or window change). A failed save is
 * retried after `retryMs`, and the status line shows it until one succeeds.
 * `saved` is the text the file holds as far as the editor knows, starting at `initial`.
 * Each save carries it as its base; a save the file has moved past writes nothing and its file text goes to `onFileChanged`.
 * While held (an outside edit clashed with Calvin's typing), nothing saves until `resume`.
 */
export function createAutosave(
  save: (text: string, base: string) => Promise<FileChanged | void>,
  { initial, onFileChanged, delayMs = 500, retryMs = 3000 }: { initial: string; onFileChanged?: (fileText: string) => void; delayMs?: number; retryMs?: number },
) {
  const state = signal<SaveState>('saved');
  let saved = initial;
  let pending: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | undefined;
  // While Calvin chooses between his typing and an outside edit, nothing is saved.
  let held = false;

  function schedule(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  }

  function change(text: string) {
    // Eg an outside edit loaded into the editor: the file already has it.
    if (text === saved && pending === undefined && !inFlight) return;
    pending = text;
    if (!held) schedule(delayMs);
  }

  async function flush(): Promise<void> {
    clearTimeout(timer);
    while (inFlight) await inFlight;
    if (pending === undefined || held) return;
    const text = pending;
    pending = undefined;
    state.value = 'saving';
    const base = saved;
    inFlight = save(text, base).then(
      (changed) => {
        if (changed) onFileChanged?.(changed.fileText);
        // Unless an outside edit arrived during the save: its newer text stays known.
        else if (saved === base) saved = text;
        if (pending === undefined) state.value = 'saved';
      },
      () => {
        state.value = 'failed';
        pending ??= text;
        schedule(retryMs);
      },
    );
    await inFlight;
    inFlight = undefined;
  }

  return {
    state,
    change,
    flush,
    /** The text the file holds, as far as the editor knows. */
    saved: () => saved,
    /** Typing that hasn't reached the file yet. */
    unsaved: () => pending !== undefined || Boolean(inFlight),
    /** Records that the file now holds `text` (eg after an outside edit). */
    markSaved(text: string) {
      saved = text;
    },
    /**
     * Records that the file now holds `text` and that Calvin is choosing between it and his typing:
     * drops the waiting save and saves nothing until `resume`. Holding again updates the file's text.
     */
    hold(text: string) {
      clearTimeout(timer);
      saved = text;
      pending = undefined;
      held = true;
    },
    /** Calvin has chosen: saves the editor's text from here on, unless the file already holds it. Does nothing more when not held. */
    resume() {
      held = false;
      if (pending === saved) pending = undefined;
      else if (pending !== undefined) schedule(delayMs);
    },
  };
}
