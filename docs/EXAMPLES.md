# Examples

Open Audition, then ask your AI client:

- *"Open interview.wav and tell me its loudness, peak level and the silences longer than two seconds."*
- *"Cut everything before 0:12, normalize it to -0.1 dB, and export it as a 24-bit WAV."*
- *"Put a marker at every silence longer than one second."*
- *"Which favorites do I have? Apply the fade out to the last three seconds."*
- *"Make a session with voice.wav and music.wav. Put a high-pass filter at 80 Hz on the voice, keep the music 18 dB lower, and fade
  it in and out."*
- *"Mix the session down, measure it, and export it as an MP3."*

Relative file names start at the first folder in `ALLOWED_PATHS`. The assistant should ask before it closes a document, deletes a
track or replaces a file.

The prompts `clean_up_recording` and `podcast_session` start the two most common jobs.

Client configs are in [`examples/`](https://github.com/axcel-blade/Audition-MCP/tree/main/examples).
