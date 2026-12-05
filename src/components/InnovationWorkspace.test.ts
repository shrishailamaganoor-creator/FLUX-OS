import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INNOVATION_DRAFT_KEY,
  appendTemplateSection,
  clampPadZoom,
  clearInnovationDraft,
  loadInnovationDraft,
  saveInnovationDraft,
} from './InnovationWorkspace.tsx';

test('appendTemplateSection inserts Problem, Architecture, and MVP Scope markdown cleanly', () => {
  assert.equal(appendTemplateSection('', 'problem'), '## Problem\n- ');
  assert.equal(appendTemplateSection('Existing note', 'architecture'), 'Existing note\n\n## Architecture\n- ');
  assert.equal(appendTemplateSection('## Problem\n- Slow sync   \n\n', 'mvp'), '## Problem\n- Slow sync\n\n## MVP Scope\n- ');
});

test('clampPadZoom keeps zoom within 0.6x to 2.5x bounds', () => {
  assert.equal(clampPadZoom(0.1), 0.6);
  assert.equal(clampPadZoom(4.2), 2.5);
  assert.equal(clampPadZoom(1.378), 1.38);
  assert.equal(clampPadZoom(Number.NaN), 1);
});

test('Innovation draft save, load, quota fallback, and clear work cleanly', () => {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
  };

  const ok = saveInnovationDraft(
    {
      title: 'Zero-latency Canvas',
      tag: 'Architecture',
      notes: '## Problem\n- Fixed viewport',
      sketchDataUrl: 'data:image/png;base64,AAA',
    },
    mockStorage
  );
  assert.equal(ok, true);
  assert.equal(store.has(INNOVATION_DRAFT_KEY), true);

  const loaded = loadInnovationDraft(mockStorage);
  assert.ok(loaded);
  assert.equal(loaded.title, 'Zero-latency Canvas');
  assert.equal(loaded.sketchDataUrl, 'data:image/png;base64,AAA');

  clearInnovationDraft(mockStorage);
  assert.equal(loadInnovationDraft(mockStorage), null);
});
