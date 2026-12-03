import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAssistantIntent } from './MobileTabletNav.tsx';

test('resolveAssistantIntent routes module keywords accurately', () => {
  const dayflow = resolveAssistantIntent('open dayflow timetable');
  assert.equal(dayflow[0]?.type, 'tab');
  assert.equal(dayflow[0]?.payload, 'dayflow');

  const vault = resolveAssistantIntent('study vault revision');
  assert.equal(vault[0]?.type, 'tab');
  assert.equal(vault[0]?.payload, 'study-vault');

  const settings = resolveAssistantIntent('open settings backup');
  assert.equal(settings[0]?.type, 'tab');
  assert.equal(settings[0]?.payload, 'settings');
});

test('resolveAssistantIntent extracts focus duration, theme, audio track, and fallback mission capture', () => {
  const focus = resolveAssistantIntent('focus 45');
  assert.ok(focus.some((a) => a.type === 'focus' && a.payload === 45));

  const theme = resolveAssistantIntent('switch to paper light');
  assert.ok(theme.some((a) => a.type === 'theme' && a.payload === 'paper'));

  const audio = resolveAssistantIntent('play brown noise');
  assert.ok(audio.some((a) => a.type === 'audio' && a.payload === 'brown'));

  const fallbackMission = resolveAssistantIntent('Finish OS kernel report');
  assert.equal(fallbackMission[fallbackMission.length - 1]?.type, 'mission');
  assert.equal(fallbackMission[fallbackMission.length - 1]?.payload, 'Finish OS kernel report');
});

test('resolveAssistantIntent returns empty array for blank input', () => {
  assert.deepEqual(resolveAssistantIntent('   '), []);
});
