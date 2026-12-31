import { useCallback, useEffect, useState } from 'react';

const SAVED_KEY = 'kaize_saved_post_ids_v1';
const EVENT_NAME = 'kaize_bookmarks_changed';

export function loadSavedPostIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function toggleSavedPostId(postId: string): boolean {
  const current = loadSavedPostIds();
  let added = false;
  if (current.has(postId)) {
    current.delete(postId);
    added = false;
  } else {
    current.add(postId);
    added = true;
  }
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(Array.from(current)));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // ignore
  }
  return added;
}

export function useSavedPosts() {
  const [savedIds, setSavedIds] = useState<Set<string>>(() => loadSavedPostIds());

  useEffect(() => {
    const sync = () => setSavedIds(loadSavedPostIds());
    window.addEventListener(EVENT_NAME, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT_NAME, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggleSave = useCallback((postId: string) => {
    const added = toggleSavedPostId(postId);
    setSavedIds(loadSavedPostIds());
    return added;
  }, []);

  return { savedIds, toggleSave };
}
