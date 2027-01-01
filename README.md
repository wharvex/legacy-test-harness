# Legacy AI Browser Test Harness

This repository is an MVP for testing a legacy-style application with a modern, AI-agent-shaped browser harness. The deliberately old-fashioned app has no framework, build system, template engine, database, or test framework: it is plain Node `http`, hand-built HTML, forms, cookies, and global in-memory state. The harness is a separate component that plans natural-language test scenarios, controls the app lifecycle, drives Chromium through Puppeteer, records assertions, and preserves screenshot/JSON evidence.

## Why this is a useful simulation

`legacy-app/` resembles a brittle internal application:

- server-rendered pages and `POST`/redirect/`GET` form workflows
- mutable state held in process memory
- old navigation and CSS conventions
- login, order search, order details, and fulfillment status updates
- no pre-existing application test suite

`harness/` supplies the modern testing boundary without changing the app for testability. It exposes explicit tools rather than giving a model an arbitrary shell.

## Requirements

- Node.js 20 or newer
- npm 10 or newer
- Chromium is downloaded by Puppeteer during `npm install`
- No paid service is required for the deterministic demo

## Install and run the end-to-end demo

```powershell
npm install
npm run demo
```

The default request is:

> Sign in as clerk, open order ORD-1002, mark it Shipped, and verify the confirmation.

To supply your own supported request:

```powershell
npm run demo -- --prompt "Please sign in, open order ORD-1001, and mark it Packing."
```

A successful run prints `PASS`, closes the browser, stops the app process tree, and writes:

- `harness/artifacts/latest-result.json`
- `harness/artifacts/ord-1002-updated.png` (or the selected order's equivalent)

The JSON contains the prompt, provider, generated plan, each tool call, assertion result, and cleanup evidence. A failed assertion returns a nonzero process exit code and still attempts browser/app cleanup.

## Running and inspecting the app manually

```powershell
npm run app:build
npm run app:start
```

Open `http://127.0.0.1:4173`. Demo credentials are `clerk` / `ledger1999`. The server state is intentionally reset whenever the process restarts.

## Tool boundary

The planner can use only this registered tool set:

| Tool | Contract |
| --- | --- |
| `app.build` | Build `legacy-app/dist` |
| `app.start` | Start the app and wait for `/health` |
| `app.stop` | Stop the process and descendants |
| `browser.launch` / `browser.close` | Own Puppeteer/Chromium lifecycle |
| `browser.goto` | Open an absolute URL or app-relative path |
| `browser.type` | Replace text in a CSS-selected input |
| `browser.click` | Click and wait for resulting navigation |
| `browser.select` | Select an option by value |
| `browser.expectText` | Assert visible page text |
| `browser.expectUrl` | Assert the current URL |
| `browser.screenshot` | Save a full-page PNG artifact |

Definitions, including required arguments, live in `harness/src/tools.js`. `harness/src/runner.js` validates every model-generated step against that allowlist before invoking it.

## Planner providers

The default `local` planner is deliberately deterministic and free. It recognizes sign-in/order/status requests, produces the same structured tool calls a model would produce, and rejects unsupported requests rather than fabricating evidence.

Set `HARNESS_PROVIDER=openai` to use any OpenAI-compatible chat-completions endpoint:

```powershell
$env:HARNESS_PROVIDER = "openai"
$env:MODEL_BASE_URL = "https://api.openai.com/v1"
$env:MODEL_API_KEY = "<provider-key>"
$env:MODEL_NAME = "gpt-4o-mini"
npm run demo
```

The provider boundary is `harness/src/planners.js`. Add another planner there and select it in `plannerFor` to integrate a different model SDK or endpoint. The model receives tool schemas and returns a constrained JSON plan; it never gets direct shell or browser handles.

Optional environment variables are documented in `.env.example`. Set `PUPPETEER_EXECUTABLE_PATH` to use an existing Chrome/Chromium installation, or leave it unset to use Puppeteer's managed browser.

## Tests

```powershell
npm test
```

The tests cover natural-language-to-plan translation, allowlist/argument validation, pass evidence, and cleanup after an assertion failure. They use Node's built-in test runner and do not add a test framework to the legacy application.

## Repository layout

```text
legacy-app/              Deliberately old-fashioned server-rendered target app
harness/src/             Planner, tool registry, lifecycle manager, browser driver
harness/test/            Focused unit tests for harness behavior
harness/artifacts/       Generated JSON and screenshot evidence (ignored)
```

## Operational notes

- `ProcessManager` waits for the health endpoint, retains child output for startup failures, and stops the descendant process tree.
- Browser and app cleanup run in `finally`-style lifecycle code, including failed plans and failed assertions.
- Screenshots are restricted to file names inside the artifact directory.
- The app is bound to `127.0.0.1`; it is not intended as an internet-facing service.
- This MVP demonstrates a real end-to-end browser flow. More application coverage requires extending `LocalPlanner` or using a configured model provider.
