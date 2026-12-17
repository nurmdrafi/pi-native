# FreeHand experiment

This branch tests the model-facing simplification from [Microsoft FreeHand](https://github.com/microsoft/FreeHand), not a port of its runtime. Pi runs with one shell tool and its stock system prompt. It does not override Pi’s normal context-discovery or trust behavior. The normal pi-native launcher and permissions are unchanged. This experiment has no pi-native prompts inside the container; Docker isolates the host. Pi still manages context; this experiment does not implement transcript editing or a model-visible usage meter.

Use a trusted, local Linux image containing a pinned Pi CLI (the profile was designed for Pi 1.10.0). The launcher will not pull an image. Point it at a **disposable copy** of a project below your home, with no secrets or real git credentials inside. The model can rewrite everything in that copy without a prompt, so don't pass a working checkout you need to preserve. No host home, browser profile, Docker socket or Pi config is mounted automatically.

```sh
node scripts/pi-freehand.mjs my-local-pi-image:1.10.0 ~/freehand-fixture
```

This starts Pi with container networking disabled. To deliberately make a model call with an approved OpenAI API model, set a scoped, short-lived `OPENAI_API_KEY` in the host environment and add `--model ID --online-openai -- 'task'`. Online mode enables container egress; the key is available inside that container, including to shell commands. Never use your normal account token or a real repo with secrets for this benchmark. No browser or external tools are included. The temporary agent state is discarded on exit. Report correctness, input/cache/output tokens and time before comparing this profile with stock pi-native.

## Design rules for this branch

These are contributor rules, not model instructions. Run ordinary `pi` from the checked-out branch for normal Pi settings, tools and context discovery. The separate container launcher is only for isolated Bash comparisons and has no custom context file. FreeHand's [published prompt](https://github.com/microsoft/FreeHand/blob/main/src/freehand/prompt.md) describes the loop and its interfaces without assigning a recipe. The [paper](https://arxiv.org/html/2612.02442v1#S3) separates workflow choice, shell execution, and context management; test them separately.

- **Model chooses the workflow.** No mandatory plan, role handoff, fixed search order, instruction refresh, or required script. Scripts and familiar project tools are available if already in the fixture; don't register a workflow engine.
- **One shell, stock prompt.** Leave the prompt to Pi. Keep benchmark checks outside model context. Don't add specialized tool schemas to solve a single fixture.
- **Isolation before convenience.** Keep launcher and container checks outside the model. A prompt is not an isolation boundary. Don't grant host execution or import host credentials, config, or real logs. Project instructions follow Pi’s normal trust behavior.
- **Measure first.** For a deliberately authorized headless run, put `--json` before `--` to emit Pi's JSON event stream, including assistant usage where provided. Keep that data outside the model prompt in the first comparison; don't infer billed usage from bytes.
- **Context comes next, not by assertion.** Pi still manages history and compaction. Test bounded model-directed pruning separately, without changing original audit history or tool-call pairing. A per-turn model-visible meter is also a separate hypothesis; avoid adding it until the operator can measure its overhead.
