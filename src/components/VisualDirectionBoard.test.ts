import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JPEG_QUALITY_FALLBACK,
  JPEG_QUALITY_PRIMARY,
  MAX_IMAGE_DIMENSION,
  MOODBOARD_STORAGE_KEY,
  appendMoodboardItems,
  clampImageDimensions,
  clampCustomAspect,
  getEffectiveAspect,
  loadMoodboardItems,
  parseMoodboardItems,
  removeMoodboardItem,
  saveMoodboardItems,
  updateMoodboardItem,
  type MoodboardItem,
} from './VisualDirectionBoard.tsx';

test('MOODBOARD_STORAGE_KEY and compression constants match spec', () => {
  assert.equal(MOODBOARD_STORAGE_KEY, 'FLUX_VISUAL_DIRECTION_V1');
  assert.equal(MAX_IMAGE_DIMENSION, 960);
  assert.equal(JPEG_QUALITY_PRIMARY, 0.78);
  assert.equal(JPEG_QUALITY_FALLBACK, 0.55);
});

test('clampImageDimensions preserves smaller images and scales larger dimensions proportionally', () => {
  // Within max bounds (unchanged, rounded)
  assert.deepEqual(clampImageDimensions(800, 600), { width: 800, height: 600 });
  assert.deepEqual(clampImageDimensions(960, 960), { width: 960, height: 960 });

  // Landscape > 960px
  const landscape = clampImageDimensions(1920, 1080);
  assert.equal(landscape.width, 960);
  assert.equal(landscape.height, 540);

  // Portrait > 960px
  const portrait = clampImageDimensions(1200, 2400);
  assert.equal(portrait.width, 480);
  assert.equal(portrait.height, 960);

  // Extreme aspect ratio still keeps minimum 1px
  const ultraWide = clampImageDimensions(10000, 5);
  assert.equal(ultraWide.width, 960);
  assert.ok(ultraWide.height >= 1);

  // Invalid or zero dimensions fall back safely
  assert.deepEqual(clampImageDimensions(0, 500), { width: 1, height: 1 });
  assert.deepEqual(clampImageDimensions(-100, 200), { width: 1, height: 1 });
  assert.deepEqual(clampImageDimensions(Number.NaN, 300), { width: 1, height: 1 });
});

test('parseMoodboardItems parses valid entries and filters corrupted/non-image records', () => {
  assert.deepEqual(parseMoodboardItems(null), []);
  assert.deepEqual(parseMoodboardItems(''), []);
  assert.deepEqual(parseMoodboardItems('{not json'), []);
  assert.deepEqual(parseMoodboardItems('{"not":"array"}'), []);

  const payload = JSON.stringify([
    {
      id: 'ref-1',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      name: '  poster.jpg  ',
      width: 640,
      height: 480,
      addedAt: 1700000000000,
    },
    {
      id: '',
      dataUrl: 'data:image/png;base64,abc',
      width: 100,
      height: 100,
      addedAt: 1,
    },
    {
      id: 'bad-url',
      dataUrl: 'javascript:alert(1)',
      width: 100,
      height: 100,
      addedAt: 1,
    },
    null,
    42,
    {
      id: 'ref-2',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      width: -5,
      height: 'bad',
      addedAt: 'bad',
    },
  ]);

  const parsed = parseMoodboardItems(payload);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    id: 'ref-1',
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    name: 'poster.jpg',
    width: 640,
    height: 480,
    addedAt: 1700000000000,
  });
  assert.deepEqual(parsed[1], {
    id: 'ref-2',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    width: 1,
    height: 1,
    addedAt: 0,
  });
});

test('appendMoodboardItems appends without mutation and deduplicates by id', () => {
  const existing: MoodboardItem[] = [
    { id: 'a', dataUrl: 'data:image/jpeg;base64,A', width: 100, height: 100, addedAt: 1 },
    { id: 'b', dataUrl: 'data:image/jpeg;base64,B', width: 200, height: 150, addedAt: 2 },
  ];
  const incoming: MoodboardItem[] = [
    { id: 'b', dataUrl: 'data:image/jpeg;base64,B_DUP', width: 200, height: 150, addedAt: 3 },
    { id: 'c', dataUrl: 'data:image/jpeg;base64,C', width: 300, height: 200, addedAt: 4 },
    { id: 'c', dataUrl: 'data:image/jpeg;base64,C_DUP', width: 300, height: 200, addedAt: 5 },
  ];

  const next = appendMoodboardItems(existing, incoming);
  assert.equal(existing.length, 2);
  assert.equal(next.length, 3);
  assert.deepEqual(
    next.map((item) => item.id),
    ['a', 'b', 'c']
  );
  assert.equal(next[1].dataUrl, 'data:image/jpeg;base64,B');
});

test('removeMoodboardItem removes target id immutably', () => {
  const items: MoodboardItem[] = [
    { id: 'a', dataUrl: 'data:image/jpeg;base64,A', width: 100, height: 100, addedAt: 1 },
    { id: 'b', dataUrl: 'data:image/jpeg;base64,B', width: 200, height: 150, addedAt: 2 },
  ];

  const afterRemove = removeMoodboardItem(items, 'a');
  assert.equal(items.length, 2);
  assert.deepEqual(
    afterRemove.map((i) => i.id),
    ['b']
  );

  const missingId = removeMoodboardItem(items, 'nonexistent');
  assert.equal(missingId.length, 2);
});

test('saveMoodboardItems and loadMoodboardItems handle roundtrip and storage quota failures gracefully', () => {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };

  const sample: MoodboardItem[] = [
    { id: 'ref-1', dataUrl: 'data:image/jpeg;base64,/9j/1', width: 960, height: 540, addedAt: 10 },
  ];

  const okRes = saveMoodboardItems(sample, mockStorage);
  assert.deepEqual(okRes, { ok: true });
  assert.equal(store.has(MOODBOARD_STORAGE_KEY), true);
  assert.deepEqual(loadMoodboardItems(mockStorage), sample);

  // Quota exceeded simulation must not throw and must return clean error
  const fullStorage: Pick<Storage, 'setItem'> = {
    setItem() {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    },
  };

  const errRes = saveMoodboardItems(sample, fullStorage);
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error, 'STORAGE FULL');
});

test('customAspect free-ratio clamping, persistence, and reset in updateMoodboardItem', () => {
  assert.equal(clampCustomAspect(0.1), 0.35);
  assert.equal(clampCustomAspect(9.5), 3.2);
  assert.equal(clampCustomAspect(1.856), 1.86);

  const items: MoodboardItem[] = [
    { id: 'ref-a', dataUrl: 'data:image/jpeg;base64,abc', width: 900, height: 600, addedAt: 1 },
  ];
  assert.equal(getEffectiveAspect(items[0]), 1.33);

  const updated = updateMoodboardItem(items, 'ref-a', {
    customAspect: 0.65,
    span: 2,
    fit: 'contain',
    scale: 1.4,
    posX: 25,
    posY: 75,
  });
  assert.equal(updated[0].customAspect, 0.65);
  assert.equal(getEffectiveAspect(updated[0]), 0.65);
  assert.equal(updated[0].span, 2);
  assert.equal(updated[0].fit, 'contain');

  const reparsed = parseMoodboardItems(JSON.stringify(updated));
  assert.equal(reparsed[0].customAspect, 0.65);

  const reset = updateMoodboardItem(updated, 'ref-a', { customAspect: null, span: 1 });
  assert.equal(reset[0].customAspect, undefined);
  assert.equal(getEffectiveAspect(reset[0]), 1.33);
});
