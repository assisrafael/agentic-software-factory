# Security lens

Look for weaknesses an attacker could use. Check each area and record only what you can point to.

- **Injection**: untrusted input reaching a SQL query, shell command, template, regex, HTML output, deserialiser or `eval` without escaping, parameterisation or validation.
- **Secrets**: credentials, tokens or keys committed in code, config, fixtures, CI files or history; secrets written to logs, errors or URLs; weak or hard-coded defaults. Never copy the value.
- **Authentication and authorisation**: endpoints, commands or jobs that skip a login or permission check, checks done only on the client, missing ownership checks (access to another user's data), weak session or token handling, overly broad roles and scopes.
- **Unsafe command execution**: shell strings built from input, `shell: true`, unchecked arguments that start with `-`, running downloaded or repository-controlled code, CI steps that run untrusted pull request content with write access or secrets.
- **Path handling**: path traversal (`..`, absolute paths, symlinks) from untrusted names, unsafe archive extraction, predictable temporary files, files written with permissive modes.
- **Dependency risk**: known-vulnerable or unmaintained packages, unpinned or floating versions, install scripts, unpinned CI actions, a missing lockfile.
- **Data exposure and cryptography**: sensitive data sent or stored in clear, home-made or weak cryptography, disabled TLS verification, verbose errors that leak internals.

Rank each finding by impact and how easy it is to exploit.

CI setup quality (missing jobs, tooling, test setup) belongs to the devops lens; only CI as an attack surface is recorded here.
