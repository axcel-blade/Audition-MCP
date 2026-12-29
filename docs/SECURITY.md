# Security

Tool inputs come from an AI model, which may have read untrusted content. The server therefore limits what any call can do.

- It runs a fixed list of operations (`audition-scripts/bridge.jsx`). No tool runs code or shell commands from the client.
- Every input is checked against a schema.
- Files can be read and written only inside `ALLOWED_PATHS`. Paths that leave it through `..`, links or network shares are refused.
- Existing files are replaced only with `overwrite: true`, and tools that lose work need `confirm: true`. The AI client sets both,
  so let it ask you before it runs such a tool.
- The server uses stdio and opens no network port. On Windows it installs nothing in Audition and changes no Audition
  setting.
- On macOS a panel in Audition takes requests from a folder in your user account. It runs only the operations in the list above, never code from
  a request. It needs the Adobe setting that allows unsigned panels, which lowers protection for all Adobe applications. Nothing turns this on
  without asking you.
- On Windows, requests pass through a private temporary folder, which is removed when the server ends. Values from the client are written into the
  script only as escaped strings, never as code.
- Results from the mock are labelled as simulated.

To report a vulnerability, follow the [security policy](../SECURITY.md).
