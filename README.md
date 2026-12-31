<p align="center">
  <img src="public/favicon.svg" alt="Omni icon" width="96" />
</p>

<h1 align="center">Omni Web</h1>

<p align="center">
  An offline-first health and lifestyle web application built with React 19, TypeScript, and Vite.
</p>

Omni Web runs in the browser and stores all data in `localStorage`. It offers a daily health dashboard, a 3D human atlas, 20 organ trackers, lifestyle and medical tools, an AI assistant with local tool actions, clinical exports, and encrypted vault sync between devices.

## Screenshots

All screenshots were captured from the production build served locally.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/web-home.png" width="420" alt="Web dashboard" /><br />Dashboard</td>
    <td align="center"><img src="docs/screenshots/web-body.png" width="420" alt="3D human atlas" /><br />3D human atlas</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/web-ai.png" width="420" alt="AI assistant" /><br />AI assistant</td>
    <td align="center"><img src="docs/screenshots/web-quick-log.png" width="420" alt="Quick Log HUD" /><br />Quick Log HUD</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/web-medical.png" width="420" alt="Medical tools" /><br />Medical tools</td>
    <td align="center"><img src="docs/screenshots/web-command-palette.png" width="420" alt="Command palette" /><br />Command palette</td>
  </tr>
</table>

## Features

- **Offline-first storage.** Health records live in browser `localStorage`. No server or account is required.
- **Dashboard and health score.** Daily metrics, focus profiles, organ status, and quick stats update as readings are logged.
- **3D human atlas.** Interactive anatomy with surface, muscular, skeletal, and organ layers, connected to 20 organ trackers. The model uses BodyParts3D data from DBCLS under CC BY 4.0.
- **Lifestyle and medical hubs.** Habits, caffeine, sleep, activity, glucose, blood pressure, medications, appointments, labs, and the other trackers.
- **AI assistant.** Chat with OpenAI, Anthropic, or Google models. Tool actions cover logging, reports, and MCP access, with a consent step before tool execution.
- **Quick Log HUD.** Keyboard commands such as `w 500`, `bp 120 80`, `glu 95`, `slp 7.5 88`, and `med iron`. Open it with `Ctrl+Shift+O`.
- **Command palette.** Open screens and actions with `Ctrl+K`.
- **Theme Studio.** Light, dark, and custom accents applied across the interface.
- **Encrypted sync vault.** Cross-device transfer through `.omnivault` files using AES-GCM-256.
- **Clinical exports.** Six report formats, including printable doctor dossiers with localized labels.
- **Eight languages.** English, Persian, Arabic, German, Turkish, Chinese, Japanese, and Korean, with right-to-left layout for Persian and Arabic.

## Requirements

- Node.js 20 or newer
- A modern browser

## Getting started

```bash
npm install
npm run dev
```

The dev server listens on `http://localhost:3000`.

Copy `.env.example` to `.env.local` if you use an environment based AI key during development. Keys can also be set in the app settings.

## Build

```bash
npm run build
npm run preview
```

The production bundle is written to `dist/`. Serve that folder from any static host.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Type check with `tsc --noEmit` |
| `npm run test:ai-tools` | Run AI tool loop tests for all providers, CLI, and MCP |

## Project structure

```
src/
  components/              Dashboard, trackers, hubs, dialogs
  components/ai/           AI assistant, providers, tool bridge
  components/bodymap/      3D atlas and model loaders
  components/smart/        Synergy and smart tool panels
  locales/                 Translations for eight languages
  theme/                   Theme engine and tokens
  utils/                   Storage, sync, reports, MCP, data store
  workers/                 Background workers
public/                    Static assets
scripts/
  test-ai-tool-loops.ts    Provider and tool loop checks
docs/screenshots/          README screenshots
```

## Data and privacy

- All health data stays in the browser unless the user exports a file or calls an AI provider.
- AI keys are stored in local settings. No data is sent to any Omni service.
- Vault exports are encrypted with AES-GCM-256 and a user passphrase.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request. Security issues go through [SECURITY.md](SECURITY.md), not public issues.

## License

MIT. See [LICENSE](LICENSE).
