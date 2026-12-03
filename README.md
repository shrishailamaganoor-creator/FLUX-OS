# FLUX — Personal Life & Engineering OS

> **A focused, local-first, zero-cost Personal Operating System engineered for B.Tech students and builders—streamlined around the everyday workflows people actually use most.**

- **Live Web App (PWA):** [https://shrishailamaganoor-creator.github.io/FLUX-OS/](https://shrishailamaganoor-creator.github.io/FLUX-OS/)
- **Repository:** [https://github.com/shrishailamaganoor-creator/FLUX-OS](https://github.com/shrishailamaganoor-creator/FLUX-OS)
- **Architecture:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts (plus precompiled static bundle in `./compiled/`)
- **Persistence:** 100% Local-First (`localStorage` + `IndexedDB`) · Zero Backend · Zero Cloud Database · `$0` Operating Cost
- **Offline & Installable:** Progressive Web App (`manifest.webmanifest`, installed title **`FLUX`**, Network-First Service Worker `sw.js` `flux-v3.8.0`, and smart device installer in **System Core**)
- **Design System:** 2 Calibrated Engineering Themes (`Direction A: Obsidian Precision`, `Direction B: Editorial Paper`)

---

## 1. Streamlined Evolution (What Was Merged & Retired)

FLUX-OS was tightened around practical daily execution after user feedback highlighted clear patterns between what gets opened every day and what mostly sits untouched:

### Merged for Zero Context-Switching
- **Today + Executive Lab (`01 // Today`):** Combines **Telemetry Workbench** (`Top 3 Priorities`, `Submissions Slide`, `Daily Habit Protocols`, `Quick Capture`, `Priority Mission & Deadline Queue`, and `Task Completion Trends`) with **Executive Lab** (`Morning Protocol`, `Night Protocol`, and `2×2 Executive Decision Matrix`) inside one top-level hub switcher.
- **Academy + Study Vault (`02 // Academy & Vault`):** Combines **Course & Attendance Matrix** (`75%` attendance math & syllabus checklists) with **Study Vault & 1-3-7 Revision Matrix** (`+1 / +3 / +7` spaced repetition + recursive Problem Vault notebook) in one unified academic workspace, alongside Execution Hub links to **Missions** and **Project Lab**.

### Retired Based on User Feedback
Several modules were removed because users consistently reported they used them the least and felt those features were **"good to have" rather than practical** in daily routines:
- **Wallet (`BankView` & `MoneyAllocatorView`):** Campus expense ledger, savings pots, Pay-Yourself-First allocator, and `₹` mission bounties—removed in favor of zero financial busywork inside the study OS.
- **Habit Design (`HabitDesignView` & `Identity & Stacks`):** 100-vote identity bars, cue-routine stacking cards, and scorecard ceremonies—replaced by simple daily habit check-ins inside **Today**.
- **Focus Discipline (`10m Impulse & Urge Delay` & `Daily Shutdown Ritual`):** Replaced bloat inside **Focus & Blockit Lock** so only practical Pomodoro sprints, Blockit distraction containment, and weekly deep-work quotas remain.
- **Classified Vault Trapdoor (`SecretVaultView — 08 & 09`):** Hidden `Memory Vault` + `Experience Archive` and `H → O` / `Alt+V` trapdoors removed.
- **Trajectory (`TrajectoryView`):** Standalone baseline-to-now metric charts and abstract roadmaps removed.
- **Mobile Voice Dictation:** Removed phone floating mic button, touch gestures, and mobile dictation overlays completely—preserving **Voice Dictation HUD** strictly for **desktop (`≥ 768px`, non-touch)** workflows (`Ctrl + Space` & `Float Mini Mic on PC`).

---

## 2. Core Philosophy: Practical Protocols

| Mental Model / Mechanism | Source Inspiration | Target Module in FLUX | Executable Software Protocol |
| :--- | :--- | :--- | :--- |
| ***Getting Things Done (GTD)*** & **Zeigarnik Effect** | David Allen & Bluma Zeigarnik | **Today (`01 // Telemetry Workbench`)** & **`⌘K` Palette** | Rapid **Instant Capture** for Missions & Courses, persistent Scratchpad & Live Note Pad, **Top 3 Priorities (1-1-1)**, **Submissions Slide**, and unified deadline queue (`≤ 7 days`). |
| **Type 1 vs. Type 2 Decisions & Circadian Launchpad** | Jeff Bezos & Andrew Huberman | **Today (`01B // Executive Lab`)** | Embedded directly inside **Today**: **Morning Protocol**, **Night Protocol**, and **2×2 Executive Decision Matrix** (*Important vs. Not Important* × *Irreversible vs. Reversible*). |
| **Timeboxing & Availability Gaps** | Cal Newport & Structured Workflows | **Dayflow (`04 // Timeline & Availability Planner`)** | **Timeline & Inbox** + **Exams & Submissions** sub-tabs across `Day` · `Week` · `Month` views, free-gap pills (`"2h 15m free • + Add"`), recurring timetable, and `Holiday / Free Day / Focus Day` overrides. |
| **Forgetting Curve Spaced Repetition** | Hermann Ebbinghaus | **Academy & Vault (`02 // Study Vault`)** | Unified with **Course & Attendance Matrix**: auto-schedules `+1`, `+3`, and `+7` day reviews paired with an unlimited nested **Problem Vault** notebook. |
| **Calibrated Deep Work & Containment** | Cal Newport | **Focus & Blockit Lock (`05`)** | Circular cycle dial (`15m / 25m / 50m / 90m`), target containment list (**Blockit Lock**), weekly focus hour goals, and auto-synced daily deep-work quota. |
| **First-Principles Prototyping** | Iterative Engineering Logs | **Innovation Canvas (`06B`)** | Spec cards, **Universal File Vault** (PDF, code, images, spreadsheets), interactive **HTML5 Wireframe Sketch Pad**, and **Quick Tradeoff Evaluator**. |
| **Autonomic Recovery & *Memento Mori*** | Andrew Huberman & Oliver Burkeman | **Pulse (`08`)** | Read-only KPI matrix, live 40 Hz / Pink / Brown / White / NSDR **Web Audio API** synthesis, `4s–4s–6s` breathing cadence, Hydration & Sleep tracking, plus **Life Wheel & Life in Weeks** sub-tab. |

---

## 3. Core Architecture

1. **Today (`01 // Telemetry Workbench` + `Executive Lab` — `DashboardView`, `ExecutiveLabPanel`):**
   - Switch seamlessly between **Telemetry Workbench** (`4-column KPI Strip`, `2-Slide Priority Hub`, `Daily Habit Protocols`, `Countdown`, `Instant Capture`, persisted Scratchpad & Live Note Pad, `Priority Mission & Deadline Queue`, and `Deep Work` status card) and **Executive Lab** (`Morning Protocol`, `Night Protocol`, and `2×2 Decision Matrix`).
   - Includes **Task Completion Trends** (`src/components/TaskCompletionTrends.tsx` & `src/utils/taskTrends.ts`) aggregating completions across Missions, Dayflow blocks, and Submissions.
2. **Dayflow (`04 // Structured Timeline & Availability Planner` — `DayflowView`):**
   - Visual daily/weekly/monthly schedule, in-between free gap slotter, recurring classes, exam/submission proximity tracker, and Inbox backlog (`flux_os_dayflow`).
3. **Academy & Vault (`02 // Academic Matrix` + `Study Vault` — `AcademyView`, `StudyVaultPanel`, `MissionsView`, `ProjectsView`):**
   - Switch between **Course & Attendance Matrix** (`75%` attendance tracker + unit syllabus checklists) and **Study Vault & 1-3-7 Revision** (due review queue + monthly review calendar + nested Problem Vault notebook).
   - Connected via **Execution Hub** bar to **Missions** (List/Board view + Task Completion Trends) and **Project Lab**.
4. **Focus & Blockit Lock (`05 // Focus Engine & Containment` — `FocusBlockitView`):**
   - Pomodoro timer synced with `fluxBus` milestones/streaks, Blockit Lock target list, weekly Mon–Sun hour bar matrix, and auto-synced daily quota.
5. **Innovation Canvas (`06B` — `InnovationCanvasView`):**
   - Offline File Vault + Wireframe Canvas + lightweight Pros/Cons Tradeoff Evaluator.
6. **Pulse (`08 // Telemetry Workbench & Bio-State` — `PulseView`, `LifeAuditView`):**
   - Calibrated KPI overview (Attendance, Study Vault `1-3-7`, Active Missions, XP/Level), Hydration (`3000 mL`), Sleep Architecture, synthesized **NSDR & Audio** console, and **Life Wheel & Life in Weeks** sub-tab.
7. **System Core (`14 // Configuration & Storage` — `SettingsView`):**
   - **Startup Password / PIN (`XOR_BIT_AUTH_V1`)**, **Sidebar Module Visibility**, **Obsidian Precision / Editorial Paper Themes**, **Multi-JSON Merge & 8-Slot Workspace Manager**, full **Confirm Wipe** (clears `localStorage`, `fluxBus`, Voice HUD settings, and `IndexedDB`), and **Desktop-Only Voice Dictation HUD (`Ctrl + Space` + `Float Mini Mic on PC`)**.

> **Desktop-Only Voice Dictation (`src/components/VoiceHud.tsx`):** Completely disabled on mobile devices, coarse touch pointers, and `< 768px` viewports (no floating mobile mic button or touch gestures). Available on desktop via `Ctrl + Space` (customizable) and **Float Mini Mic on PC**.

---

## 4. Quick Start & Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Ctrl + Space` *(customizable in System Core)* | Desktop Only *(including PIN Lock Screen)* | **Voice Dictation HUD** — press once to start listening (`Enter` or second press to transcribe, verify, and insert into the focused field; `Esc` to cancel). Disabled on mobile/touch viewports. |
| `Ctrl + K` / `⌘ + K` | Global | Toggle the **Command Palette** (jump to modules or search courses, Study Vault topics/notes, Dayflow blocks, missions, projects, Innovation Canvas ideas, and Executive decisions). |
| `/` | Global *(outside editable fields)* | Open the **Command Palette** immediately. |
| `1` – `6` | Global *(outside editable fields)* | Jump across visible sidebar modules (`1` Today, `2` Dayflow, `3` Academy & Vault, `4` Focus & Blockit Lock, `5` Innovation Canvas, `6` Pulse). |
| `Ctrl + V` / `⌘ + V` | **Innovation Canvas** | Paste any copied file or screenshot directly from your system clipboard into the active Idea Specification Card. |
| `Esc` | Global | Close open modals or Command Palette. |

---

## Credits

Designed, architected, and developed by **Shrishaila M**.
