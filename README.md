# Splicewing

Trim a local video, reframe it for a vertical feed and burn in captions. Try it immediately with a silent, animated sunset built into the editor.

[**Open Splicewing**](https://404migznotfound.github.io/splicewing/) · [Release notes](CHANGELOG.md) · [Portfolio](https://404migznotfound.github.io/Personal-Portfolio-Migz/)

[![Browser export and unit tests](https://github.com/404MigzNotFound/splicewing/actions/workflows/deploy.yml/badge.svg)](https://github.com/404MigzNotFound/splicewing/actions/workflows/deploy.yml)

## Make your first clip

1. Choose **Open video** or drag a video onto the page. Use footage you own or have permission to edit. Loading another video clears the current edit.
2. Drag the green handles to trim, or enter start and end times in seconds. Scrub the filmstrip to review a frame.
3. Choose **9:16**, **1:1** or **16:9**. Use **Position** to move the crop across the source.
4. Add and time your own captions, import SRT or WebVTT, or expand **Transcribe speech**. Review the draft before applying it. **Find a highlight** suggests up to 15 seconds of concentrated speech using the caption text and timestamps.
5. Choose **Export clip**, keep the tab visible for the duration of your selection and download the recording. **Save SRT** exports a separate subtitle file with timestamps relative to the trim.

| Shortcut | Action |
| --- | --- |
| Space or K | Play or pause |
| I or O | Set the in or out point |
| M | Toggle source audio |

Shortcuts are inactive while editing a field or operating a button. Changing the source or reloading the page clears the workspace. Save your captions and finished clip before leaving.

## Processing and limits

The editor uses a single source video and one continuous selection. It works in memory. It has no account, upload endpoint or project storage. Export uses browser codecs, normally WebM in Chrome or Edge. Source decoding, recording formats and performance depend on the browser. The output is a real-time recording, so avoid overloading the device while recording.

Speech recognition is optional. Running it downloads [Transformers.js](https://github.com/huggingface/transformers.js) and [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny). The browser sends requests for the runtime and model files. Audio is decoded locally and only the selected audio samples go to the worker. Transcription accepts videos up to 200 MB and ten minutes to limit memory use. Some browsers can play a video without supporting audio extraction from its container. Manual captions and subtitle import remain available.

## Inside the editor

```mermaid
flowchart TD
  V[Local video] --> C[Crop and draw]
  V --> A[Decode audio]
  A --> W[Optional Whisper worker]
  W --> D[Review draft]
  D --> T[Caption timeline]
  T --> C
  T --> S[Rebased SRT]
  C --> R[MediaRecorder]
  V -->|Audio unless muted| R
```

[Clip math](clips.js) separates source timestamps from export timestamps. [The editor](editor.js) uses the same canvas for preview and recording so framing and caption placement match. [The worker](speech.js) isolates inference and can be terminated without resetting the timeline.

## Run and test

Use `python -m http.server 8000` and open [localhost](http://localhost:8000/). There is no build step. For development checks, use Node.js 24 and Chrome.

```sh
node --test tests/clips.cjs
npm install --prefix ../splicewing-checks --ignore-scripts playwright-core@1.58.2
NODE_PATH=../splicewing-checks/node_modules CHROME_BIN="$(command -v google-chrome)" node --test tests/*.cjs
```

The browser suite records a demo clip and a synthetic input with an audio track. It exercises mobile layouts, trim, caption import, cancellation and subtitle export without downloading a speech model. For a contribution, include a reproducible input or a synthetic fixture, expected timing and the tested browser. Never attach private source footage to a public issue.

A [separate speech check](https://github.com/404MigzNotFound/splicewing/actions/workflows/speech.yml) generates a synthetic voice fixture in CI, loads the real model and verifies that captions stay pending until approved. It runs when the worker changes or on manual dispatch.
