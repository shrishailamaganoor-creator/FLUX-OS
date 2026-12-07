import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebBlockitFallback, type BlockitLockStatus } from '../plugins/BlockitBlocker';
import {
  BLOCKIT_PERMISSION_ITEMS,
  buildNativeSchedulePayload,
  createBlockitBag,
  filterInstalledApps,
  formatCountdownDuration,
  hasMissingAndroidPermissions,
  isStrictLockError,
  normalizeBlockitBags,
  normalizeBlockitSchedules,
  resolveActiveBag,
  togglePackageInBag
} from './blockitState';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
}

test('createWebBlockitFallback handles startLock, STRICT_LOCK_ACTIVE, and parachute unlock', async () => {
  const plugin = createWebBlockitFallback(createMemoryStorage());
  const events: BlockitLockStatus[] = [];
  const listener = await plugin.addListener('lockStateChanged', (status) => {
    events.push(status);
  });

  const apps = await plugin.getInstalledApps();
  assert.ok(apps.apps.length > 0);

  const perms = await plugin.checkPermissions();
  assert.equal(perms.allGranted, true);

  const started = await plugin.startLock({
    durationMinutes: 25,
    allowedPackages: ['com.android.dialer'],
    isStrict: true,
    parachuteCount: 1,
    label: 'DEEP CODE'
  });
  assert.equal(started.isActive, true);
  assert.equal(started.isStrict, true);
  assert.equal(started.activeSourceLabel, 'DEEP CODE');
  assert.deepEqual(started.allowedPackages, ['com.android.dialer']);

  await assert.rejects(() => plugin.stopLock(), (err: any) => {
    assert.equal(err.code, 'STRICT_LOCK_ACTIVE');
    assert.equal(isStrictLockError(err), true);
    return true;
  });

  // First parachute unlocks immediately and decrements count to 0
  const parachute1 = await plugin.useParachute();
  assert.equal(parachute1.unlocked, true);
  assert.equal(parachute1.parachuteCount, 0);

  const afterUnlock = await plugin.getStatus();
  assert.equal(afterUnlock.isEnforcementActive, false);

  // Start another strict lock with 0 parachutes -> triggers 60s cooldown
  await plugin.startLock({ durationMinutes: 15, isStrict: true });
  const parachute2 = await plugin.useParachute();
  assert.equal(parachute2.unlocked, false);
  assert.equal(parachute2.parachuteCount, 0);
  assert.ok(parachute2.remainingCooldownMillis > 0);

  await listener.remove();
  assert.ok(events.length >= 3);
});

test('createWebBlockitFallback persists schedules and enforces strict schedule guard', async () => {
  const plugin = createWebBlockitFallback(createMemoryStorage());
  const saved = await plugin.setSchedules({
    schedules: [
      {
        id: 's1',
        name: 'Morning Study',
        enabled: true,
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: '00:00',
        endTime: '23:59',
        isStrict: true,
        allowedPackages: ['com.android.dialer']
      }
    ]
  });
  assert.equal(saved.schedules.length, 1);

  const fetched = await plugin.getSchedules();
  assert.equal(fetched.schedules[0].name, 'Morning Study');

  const status = await plugin.getStatus();
  assert.equal(status.isScheduleActive, true);
  assert.equal(status.isEnforcementActive, true);
  assert.equal(status.isStrict, true);

  await assert.rejects(() => plugin.setSchedules({ schedules: [] }), (err: any) => {
    return isStrictLockError(err);
  });
});

test('App Bag helpers normalize, toggle packages, filter installed apps, and build schedule payloads', () => {
  const defaultBags = normalizeBlockitBags([]);
  assert.equal(defaultBags.length, 2);

  const custom = createBlockitBag('Lecture Bag');
  const updated = togglePackageInBag([...defaultBags, custom], custom.id, 'com.spotify.music');
  const resolved = resolveActiveBag(updated, custom.id);
  assert.deepEqual(resolved.packages, ['com.spotify.music']);

  const removed = togglePackageInBag(updated, custom.id, 'com.spotify.music');
  assert.deepEqual(resolveActiveBag(removed, custom.id).packages, []);

  const filtered = filterInstalledApps(
    [
      { appName: 'Phone', packageName: 'com.android.dialer', icon: '' },
      { appName: 'Spotify', packageName: 'com.spotify.music', icon: '' }
    ],
    'spot'
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].packageName, 'com.spotify.music');

  const normalizedSchedules = normalizeBlockitSchedules([
    { id: 'k1', name: 'Lab Lock', days: [1, 3], startTime: '9:05', endTime: '11:30', isStrict: true, bagId: custom.id }
  ]);
  const payload = buildNativeSchedulePayload(normalizedSchedules, updated);
  assert.equal(payload[0].startTime, '09:05');
  assert.deepEqual(payload[0].allowedPackages, ['com.spotify.music']);
});

test('hasMissingAndroidPermissions and formatCountdownDuration report accurate states', () => {
  assert.equal(
    hasMissingAndroidPermissions({
      usageAccess: true,
      overlay: true,
      batteryOptimization: false,
      accessibility: true,
      notifications: false,
      allGranted: true
    }),
    true
  );
  assert.equal(
    hasMissingAndroidPermissions({
      usageAccess: true,
      overlay: true,
      batteryOptimization: true,
      accessibility: true,
      notifications: true,
      deviceAdmin: false,
      allGranted: true
    }),
    false
  );
  assert.equal(
    BLOCKIT_PERMISSION_ITEMS.some((item) => item.key === 'deviceAdmin' && !item.requiredForCore),
    true
  );
  assert.equal(formatCountdownDuration(65_000), '01:05');
  assert.equal(formatCountdownDuration(3_665_000), '01:01:05');
});

test('createWebBlockitFallback startSession supports durationMs, strict, and launchApp', async () => {
  const storage = createMemoryStorage();
  const plugin = createWebBlockitFallback(storage);
  const started = await plugin.startSession({
    durationMs: 120_000,
    allowedPackages: ['com.spotify.music'],
    strict: true,
    label: '2M TEST'
  });
  assert.equal(started.isActive, true);
  assert.equal(started.isStrict, true);
  assert.deepEqual(started.allowedPackages, ['com.spotify.music']);
  assert.ok(started.remainingMillis > 100_000 && started.remainingMillis <= 120_000);
  const launched = await plugin.launchApp({ packageName: 'com.spotify.music' });
  assert.equal(launched.launched, false);
});
