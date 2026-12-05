# FLUX-OS Organization & Engineering Standards

## Navigation & Layout Split
- **Desktop (`>= 1024px`, `lg:`):** Fixed/sticky `240px` left sidebar (`hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto`) containing **Today**, **Dayflow**, **Academy**, **Missions**, **Focus & Blockit Lock**, **Innovation Canvas**, and **Life Wheel & Weeks**, plus a compact **⚙ Settings** button in the bottom-left footer beside Operator XP.
- **Mobile & Tablet (`< 1024px`):** Reusable `MobileTabletNav` (`src/components/MobileTabletNav.tsx`) with rounded pill section controls, left Workspace/Profile dropdown (modules, profile, theme, 4-channel audio, System Core, wipe), and safe-area fixed bottom action bar (`Search`, `Command Assistant`, `+ Quick Create`). Do not break or alter desktop UI when editing mobile/tablet navigation.
- **Study Vault Visibility:** Keep `Study Vault` excluded from the primary left sidebar navigation and mobile pill bar; keep it reachable via **Execution Hub** (`Missions` / `Academy Matrix` / `Study Vault`) and the Command Palette (`Ctrl+K` / `/`).

## Active Workspace Organization
- **Today (`DashboardView`):** Keep `Top 3 Priorities / Submissions Slide`, `Daily Habit Protocols`, `Countdown`, expanded **Focus Timer & Noise Cancellation** (4-channel Web Audio synthesizer: `Pink`, `Brown`, `White`, `40Hz Binaural` + timer presets), **18-Hour Signal vs. Noise Protocol** (`SignalNoiseProtocol.tsx`: strictly max **3 tasks**, clickable `MEAL` / `EXERCISE` recovery blocks, **no `04 // AGENTS` panel**), and the paper-lab **Visual Direction** moodboard (`VisualDirectionBoard.tsx`: drag-drop, tap upload, top-right `+` button, `<canvas>` compression -> `localStorage` `FLUX_VISUAL_DIRECTION_V1`).
- **Retired Modules (Do Not Re-Add Unless Explicitly Requested):** Wallet/Money Allocator, Habit Design (`Identity & Stacks`), Impulse Delay/Shutdown ceremonies, Trajectory charts, Classified Vault Trapdoor (`08 & 09`), Project Lab, Pulse telemetry (Hydration, Sleep Architecture, 30-minute Yoga Nidra/NSDR timer), and Mobile Voice Dictation HUD (Voice HUD stays desktop `>= 768px` non-touch only).

## UI Copy, Branding & Themes
- Support both **Obsidian Precision** (`#09090B` / `#FAFAFA`) and **Editorial Paper** (`#FAF8F5` / `#1A1917`).
- Keep UI text terse: essential headers, metrics, buttons, and 1–3 word tags only — zero verbose helper paragraphs.
- Keep maker credits out of the application UI/footers (`README.md` only).
