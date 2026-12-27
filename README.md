# Splicewing

Turn a video or stream recording into a queue of Shorts. Find moments worth keeping, preview the crop and export the selected clips with captions and a timestamped publishing plan.

[Open the editor](https://404migznotfound.github.io/splicewing/) · [Release notes](CHANGELOG.md) · [Portfolio](https://404migznotfound.github.io/Personal-Portfolio-Migz/)

[![Browser export and unit tests](https://github.com/404MigzNotFound/splicewing/actions/workflows/deploy.yml/badge.svg)](https://github.com/404MigzNotFound/splicewing/actions/workflows/deploy.yml)

## Try Auto Clip

Click **Find clips** on the built-in sunset demo for a quick test. No sign-in or API key is required.

| Source | How to start |
| --- | --- |
| Local video or saved stream | Choose **Open video** or drop a browser-compatible video on the page. |
| Live stream | Choose **Stream** and share a tab or window you have permission to record. Enable tab audio in the browser picker. **Stop & clip** starts analysis. Use **Save source recording** before changing sources. |
| YouTube video, Short or stream replay | Choose **YouTube**. Pair its URL with your original file or a copy of [your upload from YouTube Studio](https://support.google.com/youtube/answer/56100). |
| YouTube link with SRT or WebVTT | Pair the link with timed subtitles. Review the suggested moments using **Watch** links, then **Attach matching video** for video export. The plan uses the last cue as its end time. Check that the video and captions use the same timeline. |

Splicewing processes media you supply. It does not extract video from YouTube or publish to your channel. Use footage you own or have permission to edit. The browser keeps the project in memory. Opening another source or reloading clears the edit.

1. Choose a target length and up to eight clips. **Auto** adapts to available time. **Frame for Shorts** selects 720 × 1280. Adjust the horizontal crop with **Position**.
2. Import subtitles or enable **Generate missing captions** to transcribe an uncaptioned file locally. To approve a draft first, use **Transcribe speech** in the caption panel. Check names, timing and spelling.
3. Mark any sections you need to exclude or mute before analysis. Choose **Find clips**. The planner scores scene changes, audio peaks, speech density and sentence endings. It fits non-overlapping clips within the available time. Short segments can produce shorter or fewer picks.
4. Click a title to load that trim or choose **Preview**. Adjust the timeline and click **Use trim** on that card to save the revision. Changes to captions or cleanup ranges clear the queue so stale titles and timings cannot be exported.
5. Check the clips to keep. **Save plan** downloads JSON with source timestamps, titles, mute settings and YouTube links where available. **Export ZIP** records the selected clips in queue order, includes a matching clip-relative SRT wherever captions exist, and adds plan.json. Choose caption style **Off** to keep subtitles separate.
6. Keep the editor tab visible until recording finishes. Download the ZIP and review each clip before uploading. **Export clip** records just the current trim.

## Copyright cleanup

Enter times in seconds or copy the current trim. **Exclude segment** keeps marked footage out of suggestions. A manual selection spanning an exclusion exports the remaining parts as separate clips. **Mute whole clip** drops the entire audio track of every intersecting output. Captions touching either kind of range are omitted from overlays, subtitles and ranking excerpts. Review a few frames on both sides of each cut and allow a margin for browser playback timing.

These edits apply to your exported copy. Splicewing cannot identify ownership, guarantee copyright clearance or resolve an existing claim. For an upload with a claim, review [YouTube Studio's claim editing tools](https://support.google.com/youtube/answer/2902117).

## Groq

The public editor ranks locally. For optional semantic ranking, download this repository and run the included companion with Node.js 24. It serves the editor on your computer and reads a [Groq API key](https://console.groq.com/keys) from its environment. Keep the key out of browser code, commits and screenshots.

In PowerShell 7, open the project directory and run the following commands.

~~~powershell
$env:GROQ_API_KEY = Read-Host 'Groq API key' -MaskInput
node server.mjs
~~~

In Bash, use the following commands.

~~~bash
read -rs -p 'Groq API key: ' GROQ_API_KEY
export GROQ_API_KEY
node server.mjs
~~~

Open [the local editor](http://127.0.0.1:4178/), enable **Rank with Groq** and use **Find clips** with captions. Only candidate IDs and up to 16 transcript excerpts of 420 characters each go to Groq. API charges may apply. The companion calls the [chat completions API](https://console.groq.com/docs/quickstart) with llama-3.3-70b-versatile for suggested titles, descriptions and ranking. Model responses cannot set clip times. If the provider is unavailable, local scoring remains available.

Stop the server with Ctrl+C. Remove the key from the shell with Remove-Item Env:GROQ_API_KEY in PowerShell or unset GROQ_API_KEY in Bash.

## Processing and limits

- The speech option downloads [Transformers.js](https://github.com/huggingface/transformers.js) and [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny) on first use. Audio is decoded locally. To limit memory use, waveform analysis and transcription accept videos up to 200 MB and ten minutes. Longer recordings use sparse scene samples and any supplied captions. SRT and VTT imports accept up to 3,000 cues and 2 MB.
- Tab capture requires a supported desktop browser and permission. It stops at 20 minutes or roughly 256 MB. For longer streams, open a saved recording. Some sharing modes provide video only.
- Export runs in real time using browser codecs, usually WebM in Chrome or Edge. Keep the page visible. Smaller batches use less memory. Framing, position and caption styling are shared across the batch.
- Space or K toggles playback. I and O set the in and out points. M toggles audio. Shortcuts pause while a field, button or dialog has focus.

## Run and test

Run the editor with node server.mjs. The key is optional. No build step is required.

~~~sh
node --test tests/clips.cjs tests/automation.cjs
npm install --prefix ../splicewing-checks --ignore-scripts playwright-core@1.58.2
NODE_PATH=../splicewing-checks/node_modules CHROME_BIN="$(command -v google-chrome)" node --test tests/*.cjs
~~~

The browser suite uses synthetic footage, a simulated display picker and a mock Groq response. It exercises actual browser recording, clip planning, audio exclusion, subtitle timing, cancellation and ZIP output. A [separate speech check](https://github.com/404MigzNotFound/splicewing/actions/workflows/speech.yml) generates synthetic speech and runs the real transcription model.
