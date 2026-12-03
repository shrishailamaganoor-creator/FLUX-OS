# FLUX — Personal Life & Engineering OS

> **A focused, local-first, zero-cost Personal Operating System engineered for B.Tech students and builders—streamlined around the everyday workflows people actually use most.**

- **Live Web App (PWA):** [https://shrishailamaganoor-creator.github.io/FLUX-OS/](https://shrishailamaganoor-creator.github.io/FLUX-OS/)
- **Interactive Overview Showcase:** [https://shrishailamaganoor-creator.github.io/FLUX-OS/showcase.html](https://shrishailamaganoor-creator.github.io/FLUX-OS/showcase.html)
- **Repository:** [https://github.com/shrishailamaganoor-creator/FLUX-OS](https://github.com/shrishailamaganoor-creator/FLUX-OS)
- **Architecture:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts (plus precompiled static bundle in `./compiled/`)
- **Persistence:** 100% Local-First (`localStorage` + `IndexedDB`) · Zero Backend · Zero Cloud Database · `$0` Operating Cost
- **Offline & Installable:** Progressive Web App (`manifest.webmanifest`, installed title **`FLUX`**, Network-First Service Worker `sw.js` `flux-v3.10.0`, and smart device installer in **System Core**)
- **Design System:** 2 Calibrated Engineering Themes (`Direction A: Obsidian Precision`, `Direction B: Editorial Paper`)

---

## 1. Streamlined Evolution (Focused Execution & Practical Separation)

FLUX-OS is shaped continuously by real student and builder feedback—keeping core workflows fast, scannable, and clutter-free while retiring "good-to-have" modules that rarely got opened:

### Restored & Upgraded for Daily Clarity
- **Front-Page 4-Column Calibrated KPI Strip (`01 // Today`):** Restored directly inside **Today (`Telemetry Workbench`)** as four clickable telemetry cards (`ATTENDANCE AGGREGATE`, `STUDY VAULT & 1-3-7`, `ACTIVE MISSIONS`, `DEEP WORK LOGGED`) paired with a compact **Focus & Blockit + Focus Audio Mini Console**, the `2-Slide Priority Hub` (`Top 3 Priorities` + `Submissions Slide`), **Daily Habit Protocols**, **Instant Capture**, and **Executive Lab** (`Morning Protocol`, `Night Protocol`, `2×2 Decision Matrix`).
- **Separate Academy Matrix & Study Vault (`02 // Academy` & `03 // Study Vault`):** Split back into distinct top-level modules linked cleanly via the **Execution Hub** switcher (`Missions`, `Academy Matrix`, `Study Vault`) with **100% JSON export/import/merge/8-slot persistence linkage** across `subjects`, `topics`, `revisionTopics`, `problemPages`, and `fluxBus` snapshots.
- **Dayflow Precision & Mobile Layout (`02 // Dayflow`):**
  - Separated **Proportional Daily Timetable** and **In-Between Free Gaps** into dedicated panels in Day View.
  - Made the `+ New Exam / Submission` creation drawer collapsible in **Closest Window** so upcoming deadlines stay crisp.
  - Fixed mobile (`390px`) layout fitting across the Mon–Sun Week Strip, `EDITING SELECTED DATE` bar, and 7-column Monthly calendar grid.
- **Standalone Life Wheel & Life in Weeks (`08 // Life Wheel & Weeks`) + Compact 4-Channel Focus Audio:** Kept **Life Wheel & Life in Weeks** (`LifeAuditView`) directly without Pulse clutter, and restored a compact **Focus Audio Console** (`Pink Noise`, `Brown Noise`, `White Noise`, `40Hz Binaural` + sleep timer + output gain) directly inside **Focus & Blockit Lock** and **Today**.
- **Notion-Inspired Mobile & Tablet App Shell (`src/components/MobileTabletNav.tsx`) + Compact PC Settings:** On phones (`320px–430px`) and tablets (`768px–1023px`), FLUX renders a dedicated frosted pill top navigation bar with a left **Workspace/Profile Dropdown** (modules switcher, profile editor, theme toggle, focus audio channels, System Core settings, and wipe action) plus a safe-area **Fixed Bottom Action Bar** (`Search`, `Command Assistant`, `+ Quick Create`). Desktop (`1024px+`) retains its `240px` left sidebar with a compact bottom **⚙ Settings** button next to Operator XP.

### Retired Based on User Feedback
Several modules and overlays were removed because users reported they used them the least and considered them **"good to have" rather than practical** in daily execution:
- **Pulse Telemetry Hub, Hydration (`3000 mL`), Sleep Architecture & 30-Minute Yoga Nidra / NSDR Protocol:** Replaced by the front-page **4-Column KPI Strip** on **Today**, standalone **Life Wheel & Life in Weeks**, and the compact 4-channel Focus Audio synthesizer without guided breathing bloat.
- **Project Lab (`ProjectsView`):** Retired from the Execution Hub so **Missions**, **Academy Matrix**, and **Study Vault** carry every deliverable cleanly without duplicate project boards.
- **Wallet (`BankView` & `MoneyAllocatorView`), Habit Design (`HabitDesignView`), Focus Discipline (`Impulse Delay & Shutdown`), Trajectory (`TrajectoryView`), & Classified Vault Trapdoor (`SecretVaultView`):** Removed financial trackers, 100-vote identity ceremonies, urge delays, trajectory charts, and hidden trapdoors in favor of lean everyday tools.
- **Mobile Voice Dictation:** Removed phone floating mic buttons, touch gestures, and mobile dictation overlays completely—preserving **Voice Dictation HUD** strictly for **desktop (`≥ 768px`, non-touch)** workflows (`Ctrl + Space` & `Float Mini Mic on PC`).

---

## 2. Core Philosophy: Practical Protocols

| Mental Model / Mechanism | Source Inspiration | Target Module in FLUX | Executable Software Protocol |
| :--- | :--- | :--- | :--- |
| ***Getting Things Done (GTD)*** & **Zeigarnik Effect** | David Allen & Bluma Zeigarnik | **Today (`01 // Telemetry Workbench`)** & **`⌘K` Palette** | Interactive **4-Column KPI Strip**, **Instant Capture** for Missions & Courses, persistent Scratchpad & Live Note Pad, **Top 3 Priorities (1-1-1)**, **Submissions Slide**, and unified deadline queue (`≤ 7 days`). |
| **Type 1 vs. Type 2 Decisions & Circadian Launchpad** | Jeff Bezos & Andrew Huberman | **Today (`01B // Executive Lab`)** | Embedded inside **Today**: **Morning Protocol**, **Night Protocol**, and **2×2 Executive Decision Matrix** (*Important vs. Not Important* × *Irreversible vs. Reversible*). |
| **Timeboxing & Availability Gaps** | Cal Newport & Structured Workflows | **Dayflow (`02 // Timeline & Availability Planner`)** | Split **Proportional Daily Timetable** & **In-Between Free Gaps**, collapsible **Exams & Submissions** Closest Window drawer, recurring timetable, and mobile-clean `Day` · `Week` · `Month` views (`Holiday / Free Day / Focus Day` overrides). |
| **Forgetting Curve Spaced Repetition** | Hermann Ebbinghaus | **Study Vault (`04 // 1-3-7 Revision & Problem Vault`)** | Auto-schedules `+1`, `+3`, and `+7` day reviews paired with an unlimited recursive **Problem Vault** notebook—distinct from **Academy Matrix (`03`)** (`75%` attendance & syllabus checklists) and fully JSON-synced. |
| **Calibrated Deep Work & Acoustic Masking** | Cal Newport | **Focus & Blockit Lock (`06`)** | Circular cycle dial (`15m / 25m / 50m / 90m`), **Blockit Lock** containment list, weekly focus goal bars, and compact 4-channel **Web Audio API** soundscapes (`Pink`, `Brown`, `White`, `40Hz Binaural`). |
| **First-Principles Prototyping** | Iterative Engineering Logs | **Innovation Canvas (`07`)** | Spec cards, **Universal File Vault** (PDF, code, images, spreadsheets), interactive **HTML5 Wireframe Sketch Pad**, and **Quick Tradeoff Evaluator**. |
| ***Memento Mori* & Life Audit** | Oliver Burkeman | **Life Wheel & Weeks (`08`)** | 8-domain radar balance audit paired with a `4,680`-week interactive life chronology grid. |

---

## 3. Core Architecture

1. **Today (`01 // Telemetry Workbench` + `Executive Lab` — `DashboardView`, `ExecutiveLabPanel`):**
   - Clickable **4-Column KPI Strip** (`Attendance`, `Study Vault & 1-3-7`, `Active Missions`, `Deep Work Logged`), `2-Slide Priority Hub`, `Daily Habit Protocols`, `Instant Capture`, persisted Scratchpad & Live Note Pad, `Priority Mission & Deadline Queue`, **Focus & Blockit + Compact Audio Mini Console**, and **Executive Lab** tab.
2. **Dayflow (`02 // Structured Timeline & Availability Planner` — `DayflowView`):**
   - Separate **Proportional Daily Timetable** and **In-Between Free Gaps** panels, collapsible **Closest Window** exams/submissions drawer, recurring schedule templates, responsive `Day` · `Week` · `Month` calendar grids, and Inbox backlog (`flux_os_dayflow`).
3. **Academy (`03 // Academic Matrix` — `AcademyView`) & Study Vault (`04 // 1-3-7 Revision & Problem Vault` — `StudyVaultView`):**
   - Independent top-level modules connected via **Execution Hub** (`Missions`, `Academy Matrix`, `Study Vault`). Both `subjects`/`topics` and `revisionTopics`/`problemPages` + `fluxBus` snapshots round-trip seamlessly through JSON Export, Multi-JSON Merge, and 8-Slot Workspace Saves.
4. **Missions (`05 // Mission Control` — `MissionsView`):**
   - Priority List & Board Kanban workflow paired with **Task Completion Trends** (`src/components/TaskCompletionTrends.tsx` & `src/utils/taskTrends.ts`) across Missions, Dayflow blocks, and Submissions.
5. **Focus & Blockit Lock (`06 // Focus Engine & Containment` — `FocusBlockitView`):**
   - Pomodoro timer synced with `fluxBus` streaks/quotas, Blockit Lock target containment, weekly Mon–Sun hour bar matrix, and compact 4-channel **Focus Audio Console** (`Pink`, `Brown`, `White`, `40Hz Binaural`).
6. **Innovation Canvas (`07` — `InnovationCanvasView`):**
   - Offline File Vault + HTML5 Wireframe Canvas + lightweight Pros/Cons Tradeoff Evaluator.
7. **Life Wheel & Weeks (`08 // Balance Audit & Memento Mori` — `LifeAuditView`):**
   - 8-pillar Life Wheel radar scoring paired with interactive Life-in-Weeks timeline visualization.
8. **System Core (`09 // Configuration & Storage` — `SettingsView`):**
   - **Startup Password / PIN (`XOR_BIT_AUTH_V1`)**, **Sidebar Module Visibility**, **Obsidian Precision / Editorial Paper Themes**, **Multi-JSON Merge & 8-Slot Workspace Manager** (linked across Dayflow, Academy, Study Vault, Focus, and `fluxBus`), **Confirm Wipe** (clears `localStorage`, `fluxBus`, Voice HUD settings, and `IndexedDB`), and **Desktop-Only Voice Dictation HUD (`Ctrl + Space` + `Float Mini Mic on PC`)**.

> **Desktop-Only Voice Dictation (`src/components/VoiceHud.tsx`):** Completely disabled on mobile devices, coarse touch pointers, and `< 768px` viewports (no floating mobile mic button or touch gestures). Available on desktop via `Ctrl + Space` (customizable) and **Float Mini Mic on PC**.

---

## 4. Quick Start & Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Ctrl + Space` *(customizable in System Core)* | Desktop Only *(including PIN Lock Screen)* | **Voice Dictation HUD** — press once to start listening (`Enter` or second press to transcribe, verify, and insert into the focused field; `Esc` to cancel). Disabled on mobile/touch viewports. |
| `Ctrl + K` / `⌘ + K` | Global | Toggle the **Command Palette** (jump to modules or search courses, Study Vault topics/notes, Dayflow blocks, missions, Innovation Canvas ideas, and Executive decisions). |
| `/` | Global *(outside editable fields)* | Open the **Command Palette** immediately. |
| `1` – `8` | Global *(outside editable fields)* | Jump across visible sidebar modules (`1` Today, `2` Dayflow, `3` Academy, `4` Study Vault, `5` Missions, `6` Focus & Blockit Lock, `7` Innovation Canvas, `8` Life Wheel & Weeks). |
| `Ctrl + V` / `⌘ + V` | **Innovation Canvas** | Paste any copied file or screenshot directly from your system clipboard into the active Idea Specification Card. |
| `Esc` | Global | Close open modals or Command Palette. |

---

## Credits

Designed, architected, and developed by **Shrishaila M**.
