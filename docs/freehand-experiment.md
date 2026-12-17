# FreeHand experiment

This branch tests the model-facing simplification from [Microsoft FreeHand](https://github.com/microsoft/FreeHand), not a port of its runtime. Pi runs with one shell tool and a short descriptive prompt. The normal pi-native launcher and permissions are unchanged. This experiment has no pi-native prompts inside the container; Docker isolates the host. Pi still manages context; this experiment does not implement transcript editing or a model-visible usage meter.

Use a trusted, local Linux image containing a pinned Pi CLI (the profile was designed for Pi 1.10.0). The launcher will not pull an image. Point it at a **disposable copy** of a project below your home, with no secrets or real git credentials inside. The model can rewrite everything in that copy without a prompt, so don't pass a working checkout you need to preserve. No host home, browser profile, Docker socket or Pi config is mounted automatically.

```sh
node scripts/pi-freehand.mjs my-local-pi-image:1.10.0 ~/freehand-fixture
```

This starts Pi with container networking disabled. To deliberately make a model call with an approved OpenAI API model, set a scoped, short-lived `OPENAI_API_KEY` in the host environment and add `--model ID --online-openai -- 'task'`. Online mode enables container egress; the key is available inside that container, including to shell commands. Never use your normal account token or a real repo with secrets for this benchmark. No browser or external tools are included. The temporary agent state is discarded on exit. Report correctness, input/cache/output tokens and time before comparing this profile with stock pi-native.
