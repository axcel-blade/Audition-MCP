# Limitations

## From Audition

- **Effects:** scripts cannot choose an effect or its settings. Save the settings as a favorite in Audition, and `apply_favorite` can use it.
- **Open sessions:** scripts cannot change volume, pan, EQ, effects or fades. `create_session` sets volume, pan, EQ and fades for a new
  session. Change them later in Audition itself.
- `create_session` makes stereo sessions. Every source file needs the session's sample rate; convert others with `export_audio`.
- A dialog that is open in Audition blocks every tool until it is closed.
- Recording, spectral editing, noise prints, automation and video export are not available.

## From this server

- Windows only. The command that passes a script to the open Audition was tested only there.
- Tested with Audition 27.0. See the [test report](TEST_REPORT.md) for what was not tested.
- The server does not start Audition.
- Tools run one at a time.
- After `OUTCOME_UNKNOWN`, Audition may still finish the work. Check before trying again.
- The server uses stdio only, so clients that need a web address cannot connect.
