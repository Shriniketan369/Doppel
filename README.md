# Doppel

Meet your other self. Doppel is a digital counterpart that you create, teach and talk with, by text or voice. It runs entirely in the browser.

## Deploy to GitHub Pages

1. In the repository, open **Settings, Pages** and set **Source** to **GitHub Actions**.
2. Open **Actions, Deploy to GitHub Pages** and choose **Run workflow**.
3. The site appears at `https://<owner>.github.io/<repository>/`.

Nothing is published until you run that workflow. Paths are relative, so the same build also works on a custom domain.

To talk, choose a model in setup or under **Library, Model**:

- **Free, on this computer** (default): Qwen3.5 in a 2.4 GB or 1.1 GB form. No key, account or cost. It downloads once, and runs on the graphics chip. It needs a current Chrome, Edge or Safari on a computer, and its answers are simpler than a large hosted model's.
- **Claude**, or any OpenAI-compatible service, with your own key. These may charge you. Never put a key in this repository.

## Run it locally

Node 22 or newer.

```sh
npm install
npm run dev            # development server
npm test               # unit tests
npm run build          # type check and production build, in dist/
npm run test:browser   # end-to-end tests on the build; needs Chrome (set CHROME=/path/to/chrome)
                       # add "-- device" and MODEL_DIR=<files of Qwen3.5-2B-q4f32_1-MLC> for the real free model, GPU=1 to include a reply
```

## How it is built

| Part | Where | What it does |
| --- | --- | --- |
| Avatar | `src/avatar` | three.js scene, face and body shapes, skin, hair, hologram, facial animation. Knows nothing about the rest of the app |
| Voice | `src/voice` | Browser speech recognition and speech, sentence queue, mouth shapes |
| Identity and context | `src/core/context.ts` | Turns the structured profile and relevant memories into one request |
| Memory | `src/core/memory.ts` | Retrieval, and the check that a suggested memory quotes something you wrote |
| Models | `src/core/ai` | One interface, three implementations: a free model in the browser, Claude, and OpenAI-compatible services |
| Simulation | `src/core/simulate.ts` | Structured what-if results that separate facts from assumptions |
| Accounts | `src/core/vault.ts` | Encrypted storage in IndexedDB |
| Screens | `src/ui` | React components |

### Decisions

- **No server.** GitHub Pages serves static files only, so accounts, memory and history live on the device. The approved server design (FastAPI, Postgres, LiveKit) is still the route to sync, sign-in from any device and faster voice.
- **Vite instead of Next.js.** A fully static app gains nothing from a server framework.
- **three.js without a React wrapper.** One figure animated every frame is simpler to control directly.
- **Shapes are applied on the CPU once per edit**, so adjusting a face costs nothing per frame.

- **The free model runs in the browser** through [WebLLM](https://github.com/mlc-ai/web-llm), in a background worker. Free hosted tiers were not built in: Google's terms for its free Gemini tier, for example, ask people not to submit personal information, and a counterpart is made of it.
- **A 4,096-token window** keeps the free model within ordinary graphics memory. Very long profiles are shortened and older messages left out before each request.

### Security

- The free model's compiled runtime is served from `public/llm`. Its weights come from Hugging Face at a fixed published version.
- Records use AES-256-GCM. The key is wrapped with one derived from the passphrase (PBKDF2, SHA-256, 600,000 rounds). A forgotten passphrase cannot be reset.
- Every `*.github.io` project of the same owner shares one browser origin. Another site you publish there could read the encrypted records or, if malicious, attack an unlocked session. Use a custom domain if that matters.
- The API key is used from the browser. Set a spending limit on it with your provider.
- A content security policy limits scripts to this site. Connections to any https address are allowed, because you may choose your own model service.

## Status

**Working:** accounts, setup, identity, memory with approval and sources, conversations, streaming, simulation, voice turn-taking, both appearance modes, dashboard, backups, deletion.

**Not included:** sync between devices, sign-in from another device, password reset, your own face or voice, languages other than English.

**Checked for the free model:** the real 1.1 GB model downloads, survives an interruption and starts in Chrome. Replies, memory suggestions and simulations were tried with these prompts on both sizes, in a separate program on the processor.

**Not yet verified:** a free-model reply inside the browser on real graphics hardware; a live reply from a real hosted account (tests use a local stand-in); voice with a real microphone and real system voices (tests replace the browser's speech interfaces); frame rate on real graphics hardware; Safari and Firefox.

**Known limits:** mouth shapes are estimated from spelling, because browser voices do not report sounds. Voice quality depends on the browser and system. Firefox has no speech recognition by default. Hair choices are few.

## Character and licences

The character comes from the MPFB example in [TalkingHead](https://github.com/met4citizen/TalkingHead) and the base mesh, targets and textures of [MakeHuman](https://github.com/makehumancommunity/makehuman), all released under CC0. It depicts no real person. `tools/character` holds the scripts that prepare it. The Geist and Sora fonts use the SIL Open Font License. The free model is [Qwen3.5](https://huggingface.co/Qwen), packaged by [MLC](https://huggingface.co/mlc-ai); WebLLM and the files in `public/llm` are under Apache 2.0.
