# Test report

- **Date:** 2026-12-23
- **Environment:** Windows 11 Pro, Adobe Audition 27.0.1, Node.js 26.3.1

## Automated checks

| Check | Result |
|---|---|
| Type check, lint and build | Pass |
| 46 tests against a simulated Audition ([TESTING.md](TESTING.md)) | Pass |
| Release ZIP: built, unpacked by the Windows installer and started | Pass |

## In Audition

`pnpm test:e2e` used all 22 tools through the built server, on audio files it made itself, and passed.

| Area | Checked |
|---|---|
| Files | Open, save, close. Export to WAV, MP3, FLAC, AIFF, OGG and AAC. Conversion to 44.1 kHz, 24-bit and mono, read back from the file |
| Formats | M4A, WMA, Opus, the sound of MP4, MOV, AVI and MXF videos, and 5.1 WAV: opened, measured and closed. Export to mono, stereo and 5.1 |
| Measuring | Peak and silence of known signals |
| Editing | Delete, crop, silence, reverse, invert, copy, undo and redo, favorites, markers, playback |
| Sessions | Create, add and change tracks and clips, solo, undo, mixdown |
| Refusals | Existing files, missing confirmation, folders that are not allowed, wrong document type |

The levels of a created session were measured in its mixdown: volume, clip gain, pan, linear fades, high-pass and low-pass filters, one EQ
band and both shelves gave the expected values.

## With real recordings

| Sample | Source | License |
|---|---|---|
| "Ich bin ein Berliner" speech, John F. Kennedy (OGG, 9:22) | [Wikimedia Commons](https://upload.wikimedia.org/wikipedia/commons/3/3a/Jfk_berlin_address_high.ogg) | Public domain |
| "Consort for Brass", Kevin MacLeod (MP3) | [Wikimedia Commons](https://upload.wikimedia.org/wikipedia/commons/4/4a/Consort_for_Brass_%28ISRC_USUAN1100681%29.mp3) | CC BY 3.0 |

An excerpt of the speech was normalized and mixed with the music in a session with EQ and fades, then mixed down and exported to MP3
and WAV. The server measured -12.41 LUFS for the mixdown. FFmpeg measured -12.4 LUFS.

Version 1.0.0 was also tested on temporary copies of eight songs from a private music library: MP3 and M4A, 44.1 and 48 kHz, mono and
stereo, 31 seconds to 49 minutes long, with accents and apostrophes in the names.

| Checked | Result |
|---|---|
| Loudness of all eight, compared with FFmpeg | Same to 0.1 LU |
| Time for the 49-minute song | 7 s to open, 21 s to measure |
| MP3 and M4A placed in a session at -6 dB | Mixdown exactly 6 dB lower |
| 48 kHz song in a 44.1 kHz session | Refused. Accepted after conversion with `export_audio`. |
| Session of three songs with trims, fades, pan and a high-pass filter | Mixed down and exported to MP3, FLAC and WAV |

Audition limits decoded M4A audio to 0 dBFS, so peaks above that are not reported for M4A files. FFmpeg measured +1.0 dBFS for one song.

## Through the panel

On 2026-12-29 the panel, which connects the server to Audition on macOS, was tested in Audition 27.0.1 **on Windows**, with
`AUDITION_CONNECTION=panel`. Node.js 26.3.1.

| Checked | Result |
|---|---|
| Audition lists the panel under **Window > Extensions** and loads it, with unsigned panels allowed | Pass |
| `pnpm test:e2e`: all 22 tools through the panel | Pass |
| Server started by the Claude desktop app, which Windows gives its own copy of the settings folder | Reaches the panel |
| The two recordings above, in a folder with "ü" and spaces: loudness compared with FFmpeg | Same to 0.1 LU |
| Session of both recordings with a fade, mixed down and exported to WAV and MP3 | Pass. The WAV has the loudness the server measured. |
| Panel closed | The server says that the panel is not running and how to open it |
| `remove-panel` | Removes the panel |

## Problems found in Audition and fixed

| Problem | Now |
|---|---|
| Commands did nothing right after switching documents, because Audition switches only when the script ends | The bridge sends the operation again |
| Waveforms were reported as sessions: ExtendScript evaluates nested `?:` from the left | Rewritten. A lint rule forbids them. |
| Centered tracks were 3 dB too quiet in created sessions | Sessions use Audition's logarithmic pan mode |
| A video opened as a document that the tools could not use or close | `open_file` copies its sound to a new document and closes the video |
| Measuring long files left Audition's peak files (`.pkf`) in the temporary folder | They go into the server's own temporary folder, which is removed when it ends |

## Not tested

- A dialog blocking the real Audition. Only the simulated case is tested.
- Audition versions other than 27.0
- **Audition on macOS.** The panel was tested in Audition on Windows only. The macOS installer runs in CI, without Audition.
