# Splicewing releases

## v0.5.0

- Pick a video layout directly in Projects, change one clip or reframe all kept clips. The quick editor now includes fit, blur and white frame alongside crop.
- Import a short section of a long recording. Keep the original time offset in the exported metadata.
- Transcribe missing speech before AI ranking. See which picks used the provider and when Studio fell back to local scoring.
- Convert local MP4 exports with incompatible codecs to H.264 and AAC. Verify the downloaded video and subtitles against a real recording.

## v0.4.0

- Correct individual words, drag to cut phrases and restore cuts from the transcript. Generated text and captions follow edited timings.
- Adjust facecam and gameplay crops separately. Try on-device face detection or place both boxes by hand.
- Preview styles before import, jump to hype markers and add effects with shortcuts or speech timing.
- Optionally render after import. Play finished clips on their cards, check audio and picture warnings and download a title file with each clip.
- Add all ready videos to the calendar, filter by day and preview Manila release slots. Automatic posting has its own time settings.

## v0.3.1

- Check live status before automatic imports and keep recorded videos at full length.
- Start multi-segment capture without a previous project. Keep individual exports out of batch posting rules.
- Improve contrast for editorial captions and identify local-only speech models in the browser edition.

## v0.3.0

- Open [Splicewing Studio](https://404migznotfound.github.io/splicewing/studio.html) to save projects and review highlights on the full recording timeline.
- Edit words, join sections, add timed effects and preview 17 templates. Export full-HD clips, recaps and countdowns.
- Prepare reusable workflows and a posting calendar in Manila time. Drafts and file preparation work without a connected account.
- Use the [optional local companion](https://github.com/404MigzNotFound/splicewing#local-companion) for authorized video links, long-form speech, AI ranking, MP4 conversion and YouTube OAuth uploads.

## v0.2.0

- Find and preview up to eight non-overlapping clips from footage, recorded streams or timed YouTube captions.
- Frame Shorts vertically, adjust individual trims and export a ZIP of videos, subtitle files and a JSON publishing plan.
- Exclude marked segments or silence affected clips before export.
- Optionally rank candidate transcripts with Groq through the local Node.js companion. Local scoring works without a key.

[Open Splicewing](https://404migznotfound.github.io/splicewing/) · [Groq setup](https://github.com/404MigzNotFound/splicewing#groq)

## v0.1.0

- Trim and reframe one local video or try the built-in animated demo.
- Edit timed captions, import SRT or WebVTT, or request an on-device Whisper transcript.
- Find caption-dense highlights and export video or a clip-relative SRT file.

[Open Splicewing](https://404migznotfound.github.io/splicewing/)
