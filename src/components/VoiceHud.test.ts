import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VOICE_HUD_SETTINGS,
  DEFAULT_VOICE_HUD_HOTKEY,
  VOICE_HUD_STORAGE_KEY,
  sanitizeVoiceHudSettings,
  loadVoiceHudSettings,
  matchesVoiceHudChord,
  validateCapturedShortcut,
  stepAnalyticSpring,
  formatHotkeyChips,
  isMobileVoiceHudDisabled,
  triggerVoiceHudToggle,
  openPcAnywhereMiniWindow,
} from './VoiceHud';

test('sanitizeVoiceHudSettings falls back safely on null or malformed objects', () => {
  const fromNull = sanitizeVoiceHudSettings(null);
  assert.deepEqual(fromNull, DEFAULT_VOICE_HUD_SETTINGS);

  const fromMalformed = sanitizeVoiceHudSettings({
    enabled: 'yes',
    hotkey: { ctrl: false, shift: false, alt: false, meta: false, code: 'KeyA' }, // bare key rejected -> falls back to Ctrl+Space
    clickVolume: 999,
    showOnLockScreen: 123,
  });
  assert.equal(fromMalformed.enabled, true);
  assert.deepEqual(fromMalformed.hotkey, DEFAULT_VOICE_HUD_HOTKEY);
  assert.equal(fromMalformed.clickVolume, 100);
  assert.equal(fromMalformed.showOnLockScreen, true);
});

test('loadVoiceHudSettings recovers from malformed localStorage JSON without throwing', () => {
  const fakeStore: Record<string, string> = {
    [VOICE_HUD_STORAGE_KEY]: '{bad',
  };
  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => fakeStore[k] ?? null,
      setItem: (k: string, v: string) => {
        fakeStore[k] = v;
      },
    },
  };

  try {
    const loaded = loadVoiceHudSettings();
    assert.deepEqual(loaded, DEFAULT_VOICE_HUD_SETTINGS);
  } finally {
    (globalThis as any).window = prevWindow;
  }
});

test('matchesVoiceHudChord matches default Ctrl+Space and macOS Cmd+Space fallback', () => {
  // Exact Ctrl+Space
  assert.equal(
    matchesVoiceHudChord(
      { ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, code: 'Space' },
      DEFAULT_VOICE_HUD_HOTKEY,
      false
    ),
    true
  );

  // Cmd+Space on macOS when Ctrl is not held
  assert.equal(
    matchesVoiceHudChord(
      { ctrlKey: false, shiftKey: false, altKey: false, metaKey: true, code: 'Space' },
      DEFAULT_VOICE_HUD_HOTKEY,
      true
    ),
    true
  );

  // Bare Space does not match
  assert.equal(
    matchesVoiceHudChord(
      { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, code: 'Space' },
      DEFAULT_VOICE_HUD_HOTKEY,
      false
    ),
    false
  );
});

test('validateCapturedShortcut rejects bare keys and reserved FLUX shortcuts, accepts valid chords', () => {
  // Bare key without modifier
  const bare = validateCapturedShortcut({
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    code: 'KeyA',
    key: 'a',
  });
  assert.equal(bare.ok, false);
  if (!bare.ok) {
    assert.equal(bare.reason, 'bare_key');
  }

  // Reserved Ctrl+K
  const reserved = validateCapturedShortcut({
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    code: 'KeyK',
    key: 'k',
  });
  assert.equal(reserved.ok, false);
  if (!reserved.ok) {
    assert.equal(reserved.reason, 'reserved');
  }

  // Valid custom shortcut Ctrl+Shift+Period
  const valid = validateCapturedShortcut({
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    code: 'Period',
    key: '>',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(formatHotkeyChips(valid.hotkey), ['Ctrl', 'Shift', '.']);
  }
});

test('stepAnalyticSpring clamps dt to 50ms and converges cleanly to target width', () => {
  let state = { pos: 0, vel: 0 };
  // Giant dt (e.g. 5 seconds tab switch) must clamp to 50ms and not explode
  state = stepAnalyticSpring(state.pos, state.vel, 224, 5.0);
  assert.ok(state.pos > 0 && state.pos < 300);

  // Step 40 frames at 16ms -> converges to 224
  for (let i = 0; i < 40; i++) {
    state = stepAnalyticSpring(state.pos, state.vel, 224, 0.016);
  }
  assert.equal(state.pos, 224);
  assert.equal(state.vel, 0);
});

test('isMobileVoiceHudDisabled detects mobile UAs, coarse touch pointers, and <768px viewports while allowing 1440px desktop', () => {
  const desktopUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  const finePointer = () => ({ matches: false });
  const coarsePointer = (query: string) => ({ matches: query === '(pointer: coarse)' });

  // SSR / Node without window does not throw and defaults to enabled
  assert.equal(isMobileVoiceHudDisabled(), false);

  // Desktop 1440px with fine pointer -> enabled (disabled === false)
  assert.equal(
    isMobileVoiceHudDisabled({
      userAgent: desktopUa,
      innerWidth: 1440,
      matchMedia: finePointer,
    }),
    false
  );

  // Boundary 768px with desktop UA and fine pointer -> enabled (disabled === false)
  assert.equal(
    isMobileVoiceHudDisabled({
      userAgent: desktopUa,
      innerWidth: 768,
      matchMedia: finePointer,
    }),
    false
  );

  // Narrow mobile viewport widths (< 768px) -> disabled (true)
  assert.equal(
    isMobileVoiceHudDisabled({
      userAgent: desktopUa,
      innerWidth: 390,
      matchMedia: finePointer,
    }),
    true
  );
  assert.equal(
    isMobileVoiceHudDisabled({
      userAgent: desktopUa,
      innerWidth: 767,
      matchMedia: finePointer,
    }),
    true
  );

  // Coarse touch pointer -> disabled (true), even at desktop width
  assert.equal(
    isMobileVoiceHudDisabled({
      userAgent: desktopUa,
      innerWidth: 1440,
      matchMedia: coarsePointer,
    }),
    true
  );

  // Mobile user agents -> disabled (true), even at wide viewport with fine pointer
  const mobileUas = [
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
    'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)',
    'Mozilla/5.0 (BlackBerry; U; BlackBerry 9900; en)',
    'Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; IEMobile/10.0)',
    'Opera/9.80 (J2ME/MIDP; Opera Mini/9.80; U; en)',
    'Custom Mobile Browser',
  ];
  for (const ua of mobileUas) {
    assert.equal(
      isMobileVoiceHudDisabled({
        userAgent: ua,
        innerWidth: 1440,
        matchMedia: finePointer,
      }),
      true,
      `Expected mobile UA to disable VoiceHud: ${ua}`
    );
  }
});

test('triggerVoiceHudToggle and openPcAnywhereMiniWindow no-op on mobile and work on desktop', async () => {
  const prevWindow = (globalThis as any).window;
  const dispatched: string[] = [];
  let pipCalled = false;

  try {
    // Mobile viewport (390px) -> neither triggers events nor opens PC Anywhere mini window
    (globalThis as any).window = {
      innerWidth: 390,
      navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)' },
      matchMedia: () => ({ matches: true }),
      dispatchEvent: (ev: Event) => {
        dispatched.push(ev.type);
        return true;
      },
      documentPictureInPicture: {
        requestWindow: async () => {
          pipCalled = true;
          return null;
        },
      },
    };
    assert.equal(isMobileVoiceHudDisabled(), true);
    triggerVoiceHudToggle();
    const mobilePip = await openPcAnywhereMiniWindow();
    assert.equal(dispatched.length, 0);
    assert.equal(mobilePip, false);
    assert.equal(pipCalled, false);

    // Desktop viewport (1440px) -> triggerVoiceHudToggle dispatches trigger event
    (globalThis as any).window = {
      innerWidth: 1440,
      navigator: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
      },
      matchMedia: () => ({ matches: false }),
      dispatchEvent: (ev: Event) => {
        dispatched.push(ev.type);
        return true;
      },
    };
    assert.equal(isMobileVoiceHudDisabled(), false);
    triggerVoiceHudToggle();
    assert.deepEqual(dispatched, ['flux-voice-hud-trigger']);
  } finally {
    (globalThis as any).window = prevWindow;
  }
});

