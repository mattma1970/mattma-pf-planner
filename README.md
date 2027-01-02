# Financial Planner

A web application for Australian financial planning with scenario analysis.

## Features (Phase 1 - MVP)

- **Configurable Accounts**: Create income, expense, asset, and liability accounts with custom growth profiles
- **Year-by-Year Forecasting**: Spreadsheet-style view showing projections for each year
- **Australian Tax Calculation**: 2024-25 marginal tax rates applied to income
- **Account Lifecycle**: Set start/end conditions (by year or age) with transfer behavior
- **One-Time Events**: Model inheritances, property sales, and other non-recurring items
- **Assumptions Management**: Configure CPI, investment growth, and superannuation growth rates
- **Charts**: Net worth over time and income vs expenses visualizations
- **Local Persistence**: Data saved in browser (IndexedDB)
- **AI Scenario Chat** (optional): Experimental chat panel that proposes plan changes as overlays you review before applying — runs against any OpenAI-compatible endpoint, including a fully local model (see below). Conversation history persists across tabs and reloads, with configurable context-window management (see below)
- **Scenarios tab**: Save proposed overlays to a scenario library, compare them side-by-side against the live plan on a multi-line chart (net worth, liquid assets, total assets, income, expenses), and preview any saved scenario in the spreadsheet without touching the stored plan. Scenario descriptions are editable inline, scenarios can be reordered to line up with the chart legend, and hovering a scenario doubles its chart line thickness so it's easy to identify
- **Account monitors**: watch specific accounts (e.g. your bank account, a reverse mortgage) and flag any scenario that breaches your rules — balance falling below a red/amber threshold (overdrawn, below a buffer) or a liability being drawn on too early. Draw rules come in two mutually exclusive flavours: set a guard year (e.g. "not before 2050") and any draw before it is flagged, or leave it blank and any scenario drawing earlier than the live plan does is flagged. Breaches appear as chips under each scenario in the library; click a chip for a drill-down chart with the scenario vs current-plan balances, threshold lines, and breach-year shading. Monitors are configured via **⚙️ Monitors** in the Scenarios tab and are plan-level settings, so every scenario is judged against the same rules

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

Open http://localhost:5173 in your browser.

### Build

```bash
npm run build
```

### Test

```bash
npm test           # Run all tests
npm run test:watch # Watch mode
```

## AI Scenario Chat (optional local LLM)

The AI Scenario Chat panel (experimental) proposes plan changes as overlays for
your review before anything is applied. It talks to any OpenAI-compatible
endpoint. For a fully local setup, the repo ships a script that serves
**Qwen4-35B-A3B (UD-IQ4_XS)** via llama-server in Docker — CPU-only by default.

THIS IS A LARGE DOWNLOAD!!!!

### Run the model locally

Prerequisites: Docker, ~32 GB disk for the model, ~32 GB RAM recommended (a
smaller machine works via mmap, at the cost of slower first tokens).

1. **Download the model** (~32 GB, cached in `~/.cache/huggingface`):

   ```bash
   hf download unsloth/Qwen4-35B-A3B-GGUF --include "*UD-IQ4_XS*"
   # or: huggingface-cli download unsloth/Qwen4-35B-A3B-GGUF --include "*UD-IQ4_XS*"
   ```

2. **Start the server**:

   ```bash
   scripts/serve-qwen4-cpu.sh
   ```

   The first run builds a small Docker image (`llama-qwen4`) from a prebuilt
   llama.cpp binary tree with Qwen4 support — it defaults to
   `~/.unsloth/llama.cpp/build`; override with `LLAMA_BUILD_DIR=/path/to/llama.cpp/build`.
   The model is mounted read-only and never copied.

3. **Connect the app**: open **AI Scenario Chat** → ⚙️ (LLM settings) and set:
   - **Endpoint**: `http://localhost:8080/v1`
   - **Model**: `qwen4-35b-a3b` (any name works; llama-server ignores it)

### Conversation history & context window

- **History persists**: the conversation is saved to browser storage, so navigating away from the Scenarios tab or reloading the page doesn't lose it — the chat reopens with the transcript intact.
- **Context window management**: only the most recent N conversation turns are sent to the model (default **2**). Configure it in ⚙️ (LLM settings) under *"Conversation turns retained in context"*. Older turns stay visible in the transcript but are **greyed out** to show they're not part of the AI's context.
- **Context-used indicator**: the chat header shows a *"Context used"* bar — tokens used / context window and a percentage. It uses the exact prompt-token count reported by the model server after each reply, falling back to a rough estimate (≈4 chars/token) beforehand.
- **Non-overlapping epochs**: the AI is instructed to keep the epoch timeline overlap-free — if a new epoch overlaps an existing one, the existing epoch is adjusted or split so the new request takes priority over the years it covers.

### Script options

| Variable / flag | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Host port to listen on |
| `--gpu` | off | Pass the GPU through instead of forcing CPU |
| `NGL` | `-1` (all layers) | Layers to offload in `--gpu` mode |
| `MODEL_PATH` | auto-detected | Absolute path to the GGUF shard 1 file |
| `LLAMA_BUILD_DIR` | `~/.unsloth/llama.cpp/build` | llama.cpp build tree used to build the Docker image |
| `HF_HOME` | `~/.cache/huggingface` | Hugging Face cache location |

Stop the server with Ctrl-C (the container is removed automatically).

### Notes

- Works with **Ollama** too: start it with `OLLAMA_ORIGINS=*` so the browser
  can reach it, then use endpoint `http://localhost:11434/v1`.
- Larger instruct models follow the overlay schema far better than small ones.

## Running on Windows

### Prerequisites

1. **Install Node.js**: Download and install Node.js 20+ from [nodejs.org](https://nodejs.org/)
2. **Install Git** (optional): Download from [git-scm.com](https://git-scm.com/download/win)

### Setup

Open PowerShell or Command Prompt and run:

```powershell
# Clone the repository (if using Git)
git clone https://github.com/canvanauts/mattma-pf-planner.git
cd mattma-pf-planner

# Install dependencies
npm install

# Start the development server
npm run dev
```

Open http://localhost:5173 in your browser.

### Troubleshooting

- **npm not recognized**: Ensure Node.js is added to your PATH. Restart your terminal after installing Node.js.
- **Permission errors**: Run PowerShell as Administrator, or use `npm config set prefix` to change the global install location.
- **Port 5173 in use**: The dev server will automatically try the next available port.

## Project Structure

```
src/
├── schemas/       # Zod schemas and TypeScript types
├── engine/        # Pure calculation functions (tax, forecasting)
├── actions/       # Business logic operations
├── data/          # IndexedDB persistence layer
├── store/         # Zustand state management
├── hooks/         # React hooks for data access
├── components/
│   ├── ui/           # Reusable UI components
│   ├── spreadsheet/  # Forecast table view
│   ├── charts/       # Visualizations
│   └── configuration/ # Account/assumption editors
└── test/          # Test fixtures and setup
```

## Documentation

See the [docs](./docs) folder for:
- [PRD.md](./docs/PRD.md) - Product requirements
- [ARCHITECTURE.md](./docs/ARCHITECTURE.md) - System architecture
- [TECH_STACK.md](./docs/TECH_STACK.md) - Technology choices
- [USER_STORIES.md](./docs/USER_STORIES.md) - User stories
- [TESTING_STRATEGY.md](./docs/TESTING_STRATEGY.md) - Testing approach

## Tech Stack

- **React 19** + TypeScript + Vite
- **TanStack Table** - Spreadsheet rendering
- **Recharts** - Charts
- **Zustand** - State management
- **Dexie.js** - IndexedDB wrapper
- **Zod** - Schema validation
- **Tailwind CSS** - Styling
- **Vitest** - Testing

## License

MIT
