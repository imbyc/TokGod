# Third-party notices

`data/pricing.json` is derived (by `scripts/build-pricing.ts`) from:

- TokenTracker `src/lib/pricing/curated-overrides.json` and `seed-snapshot.json` — MIT License, Copyright (c) 2026 xiufengsun. https://github.com/xiufengsun/TokenTracker
- The seed snapshot itself comes from LiteLLM `model_prices_and_context_window.json` — MIT License, Copyright (c) 2023 Berri AI. https://github.com/BerriAI/litellm

No TokenTracker source code is included; only price data. Record-key formats for Claude Cowork ledgers are kept compatible with the TokenTracker cowork adapter so that both can coexist without double counting.


## Native updater and runtime

- Tauri 2 (MIT or Apache-2.0) and React 18 (MIT). See `desktop/src-tauri/Cargo.lock` and `desktop/bun.lock` for exact dependency versions. Updates use the Tauri updater.
- Bundled Bun runtime: https://github.com/oven-sh/bun — MIT and bundled-component licenses in `Bun-LICENSE.md`, included in the app. Runtime version comes from the local build tool; record it when distributing a release.

## Artwork and trademarks

The macOS and Windows dashboards include the following 128 × 128 PNGs, originally extracted from the respective installed macOS applications. They identify usage sources only.

| Asset | Product | Brand owner | Reference |
| --- | --- | --- | --- |
| `desktop/assets/icons/codex.png` | Codex | OpenAI | https://openai.com/brand/ |
| `desktop/assets/icons/claude.png` | Claude | Anthropic | https://www.anthropic.com/ |
| `desktop/assets/icons/antigravity.png` | Antigravity | Google | https://antigravity.google/ |
| `desktop/assets/icons/cursor.png` | Cursor | Cursor / Anysphere | https://cursor.com/brand |

These third-party icons and marks are excluded from the project's MIT license. Their respective owners retain their rights. TokGod is independent and is not affiliated with or endorsed by the providers. This notice does not grant permission to redistribute the artwork; separate redistribution permissions have not been verified.

The TokGod pets and generic fallback pictograms are project artwork. User-supplied icon overrides stay on the local device.
