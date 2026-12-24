import { useCallback, useEffect, useRef, useState } from "react";

const SAVE_AFTER_MS = 700;

/**
 * What the person is changing, over what is stored. A change is saved shortly
 * after the last keystroke, and at once by `flush`. A field that fails to save
 * keeps what was typed, and the next save sends it again.
 */
export function useDraft<T extends object, Changes extends Partial<T> & { name?: string }>(stored: T | undefined, save: (changes: Changes) => Promise<unknown>, onError: (cause: unknown) => void) {
  const [draft, setDraft] = useState({} as Changes);
  const unsaved = useRef({} as Changes);
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ save, onError });
  latest.current = { save, onError };

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    while (saving.current) await saving.current;
    const changes = unsaved.current;
    if (!Object.keys(changes).length) return true;
    unsaved.current = {} as Changes;
    let done = false;
    saving.current = latest.current.save(changes).then(
      () => { done = true; },
      (cause) => { unsaved.current = { ...changes, ...unsaved.current }; latest.current.onError(cause); },
    );
    await saving.current;
    saving.current = null;
    return done;
  }, []);

  const change = useCallback((changes: Changes, now = false) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    unsaved.current = { ...unsaved.current, ...changes };
    clearTimeout(timer.current);
    // An agent or team without a name is not saved; the last name stays until there is one.
    if (unsaved.current.name !== undefined && !unsaved.current.name.trim()) delete unsaved.current.name;
    if (now) void flush();
    else timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  }, [flush]);

  // What is stored caught up with a saved field: the field shows the stored value again.
  useEffect(() => {
    if (!stored) return;
    setDraft((prev) => {
      const next = Object.fromEntries(Object.entries(prev).filter(([key, value]) => key in unsaved.current || saving.current || stored[key as keyof T] !== value)) as Changes;
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [stored]);

  const pending = useCallback(() => Object.keys(unsaved.current).length > 0 || saving.current !== null, []);
  return { shown: stored ? { ...stored, ...draft } as T : undefined, change, flush, pending };
}
