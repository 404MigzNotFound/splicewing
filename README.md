# Splicewing

Turn a stream into captioned Shorts, a chaptered recap or a ranked countdown. Review each edit, keep reusable workflows and plan releases in Manila time.

[Open Studio](https://404migznotfound.github.io/splicewing/studio.html) · [Quick editor](https://404migznotfound.github.io/splicewing/) · [Release notes](CHANGELOG.md) · [Portfolio](https://404migznotfound.github.io/Personal-Portfolio-Migz/)

[![Browser export and unit tests](https://github.com/404MigzNotFound/splicewing/actions/workflows/deploy.yml/badge.svg)](https://github.com/404MigzNotFound/splicewing/actions/workflows/deploy.yml)

## Studio

Choose **Try the demo** to explore editing without sharing a file. Select any of 17 templates, open its sample player, switch between the source and the styled version, and adjust starting settings before import. Use **Starting style** to adjust captions, crop, motion and sound. The sample uses the built-in sunset. The quick editor's **Studio** button transfers an open video and its current queue to the new workspace.

| Workspace | What you can do |
| --- | --- |
| Projects | Drop a file, add context or timecoded subtitles, choose speech and ranking options, then find up to 12 moments. Reopen or delete individual projects in this browser. |
| Review | Drag across the source strip or jump to a hype marker. Swap moments, keep individual clips, change titles or apply a template in bulk. The strip combines audio energy, frame differences and caption coverage. |
| Clip editor | Compare original and edited previews. Click words to hear them, set boundaries, cut phrases, append extra parts or add timed text. Edit captions and upload metadata. Undo and redo are available until the editor closes. |
| Style & hook | Adjust caption appearance and timing, facecam layout, crop, cold open, pause trimming, loop, profanity filter, effects and a music track you supply. Speech automatically lowers music volume. |
| Exports | Record 1080 × 1920 or 1920 × 1080 clips. Play finished clips on their cards. Each ZIP includes title text, metadata and timed SRTs for captioned clips. Build a chronological recap with chapter text or a countdown from two to five kept clips. |
| Automation | Save a form or a validated JSON script. Run the current project or import an authorized link. Choose a score floor, format, template, title and description rules, upload limits and visibility. |
| Calendar | Add finished clips or an edited file. Add all ready exports, preview each Manila release time, filter by date or format and check the upload log. New drafts have private visibility. |

Local browser storage is separate for each site, browser and device. Studio uses IndexedDB for source files, projects, renders and calendar copies. Removing a project leaves its separate calendar drafts in place. A new export does not silently replace an existing draft. Remove an old draft and add the updated clip when ready. Back up important exports before clearing site data.

### Editing a clip

In **Transcript & cuts**, choose **Correct word** to change the text without moving its timestamp. In **Cut**, drag across words or select a word and press X. Click a struck-through word to restore the cut. Dim words are outside the edit. Use **Add part** to include a separate passage. Generated titles and descriptions follow your edits. Review custom or AI-written text separately.

Use the half-second trim buttons or drag either end of the trim bar. Outside text fields, K plays or pauses, I and O set the boundaries, and the left and right arrows move by 0.1 seconds. Hold Shift for one-second steps. Z, S, F, R and P add zoom, shake, flash, replay and pop text. Delete removes the selected effect. Ctrl or Cmd + Z undoes a change. Add Shift to redo.

In **Style & hook**, choose **Facecam split**. Drag the two source boxes independently and pull their lower-right corners to resize. Keyboard users can focus either box, use arrows to move it and use + or − to resize it. The height slider adjusts how much of the finished frame goes to the facecam.

## Local companion

GitHub Pages supports local video editing, the demo, browser speech, project history, exports, file-only workflows and calendar drafts. For authorized URL imports, desktop transcription, server-side AI keys, MP4 conversion or YouTube uploads, run the local edition on your computer.

1. Install Node.js 24 and download this repository. Start with the project folder open in a terminal.
2. Install FFmpeg and ffprobe on your PATH for media conversion and local speech. For link imports, install yt-dlp and its recommended runtime. For advanced transcription, install Python 3.11 and faster-whisper. Install only what you need.
3. Run the following in PowerShell for the optional Python tools and the editor.

~~~powershell
python -m pip install -U "yt-dlp[default]" faster-whisper
node server.mjs
~~~

Open [local Studio](http://127.0.0.1:4178/studio.html). On macOS or Linux, use python3 for the installation. The server accepts loopback connections only. Keep the terminal open during processing. Stop it with Ctrl+C.

Use only authorized material. YouTube, Twitch and Kick support depends on upstream availability, formats and the installed tools. Links may fail for live, restricted or unsupported content. No browser cookies or account sessions are imported. The source file limit is 4 GB and browser storage must have room for the media. Use a matching file if link import is unavailable. Live workflows capture segments while the editor remains open. Slow processing or a stream ending can leave gaps. Restart recovery reruns an interrupted file-only workflow from its source.

### Speech, ranking and editing

- Browser Whisper downloads a model on demand and works on files up to ten minutes and 200 MB. Advanced local models download on first use and run on the CPU. Fast scanning tests louder minute-long windows at intervals across the recording. Use **Transcribe range** to fill in another section. A full scan can take considerable time.
- Word times come from the speech engine when available. Handwritten and imported caption text uses evenly divided cue times. Pause removal follows caption gaps. The swear filter uses a small English and Tagalog word list. Review timing and errors before posting.
- Face following uses the browser's FaceDetector where supported. **Find facecam** can download MediaPipe from jsDelivr and a small face model from Google. Detection runs locally. Manual positioning works offline. Fonts use local installations. MP4 is preferred in Studio. If the browser produces WebM, the companion converts it with FFmpeg. Keep the tab visible throughout real-time recording.
- Optional AI providers use GROQ_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY in the local server environment. Set a corresponding provider model variable such as GROQ_MODEL to override a default. Restart the server and choose a provider. Only the selected transcript excerpts and their IDs go to the provider. Check charges and data policies before enabling this option.

### YouTube setup

Enable YouTube Data API v3 in your Google Cloud project and create a [Desktop OAuth client](https://developers.google.com/identity/protocols/oauth2/native-app). In local Studio, open **Automation**, select your client JSON, choose **Connect YouTube**, then authorize the intended channel on Google. Never commit the client JSON. The server requests only the upload scope and holds authorization in memory. Disconnect or stop the server to clear its session.

Start with **Prepare files only** and **Save dates only**. To send videos, check the audience, metadata, visibility, upload limits and the confirmation. **Scheduled** submits a private video with a future release time. For delayed submission, leave the local edition running, connected and awake. Missed times require rescheduling. Auto-post starts disabled. Enabling it authorizes the selected public release rules for later batch exports. Review the uploads log and YouTube Studio before retrying a failed transfer. Duplicate checks cover recorded clip IDs in this browser. A new import creates new IDs. Account quotas and [Google's upload restrictions](https://developers.google.com/youtube/v3/docs/videos/insert) apply.

## Quick editor



Click **Find clips** on the built-in sunset demo for a quick test. No sign-in or API key is required.

| Source | How to start |
| --- | --- |
| Local video or saved stream | Choose **Open video** or drop a browser-compatible video on the page. |
| Live stream | Choose **Stream** and share a tab or window you have permission to record. Enable tab audio in the browser picker. **Stop & clip** starts analysis. Use **Save source recording** before changing sources. |
| YouTube video, Short or stream replay | Choose **YouTube**. Pair its URL with your original file or a copy of [your upload from YouTube Studio](https://support.google.com/youtube/answer/56100). |
| YouTube link with SRT or WebVTT | Pair the link with timed subtitles. Review the suggested moments using **Watch** links, then **Attach matching video** for video export. The plan uses the last cue as its end time. Check that the video and captions use the same timeline. |

The quick editor processes media you supply. It does not extract video from YouTube or publish to your channel. Use footage you own or have permission to edit. The quick editor keeps the project in memory. Opening another source or reloading clears the edit.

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

## Quick editor limits

- The speech option downloads [Transformers.js](https://github.com/huggingface/transformers.js) and [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny) on first use. Audio is decoded locally. To limit memory use, waveform analysis and transcription accept videos up to 200 MB and ten minutes. Longer recordings use sparse scene samples and any supplied captions. SRT and VTT imports accept up to 3,000 cues and 2 MB.
- Tab capture requires a supported desktop browser and permission. It stops at 20 minutes or roughly 256 MB. For longer streams, open a saved recording. Some sharing modes provide video only.
- Export runs in real time using browser codecs, usually WebM in Chrome or Edge. Keep the page visible. Smaller batches use less memory. Framing, position and caption styling are shared across the batch.
- Space or K toggles playback. I and O set the in and out points. M toggles audio. Shortcuts pause while a field, button or dialog has focus.

## Run and test

Run the editor with node server.mjs. The key is optional. No build step is required.

~~~sh
node --test tests/clips.cjs tests/automation.cjs tests/production.cjs
npm install --prefix ../splicewing-checks --ignore-scripts playwright-core@1.58.2
NODE_PATH=../splicewing-checks/node_modules CHROME_BIN="$(command -v google-chrome)" node --test tests/*.cjs
~~~

The browser suite uses synthetic footage, a simulated display picker and simulated responses for Groq and live stream imports. It exercises actual browser recording, clip planning, audio exclusion, subtitle timing, cancellation, project recovery, recaps, countdowns, draft scheduling and ZIP output. Loopback tests simulate Google authorization, private uploads, duplicate prevention and disconnect. They never publish a video. A [separate speech check](https://github.com/404MigzNotFound/splicewing/actions/workflows/speech.yml) uses synthetic speech to test both browser and CPU transcription. It also loads the optional face detector and checks a blank frame. Check face tracking with your own footage before posting.
