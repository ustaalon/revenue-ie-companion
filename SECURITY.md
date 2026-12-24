# Security Policy

Revenue Companion is an unofficial, local-only interface for GitHub Copilot CLI. It is not affiliated with Revenue or the Irish Government.

## Supported versions

Security fixes are applied to the latest version on the `main` branch.

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report privately through GitHub: **Security** tab > **Report a vulnerability** on https://github.com/ustaalon/revenue-ie-companion. Include:

- A description of the issue and its impact
- Steps to reproduce
- Affected files or versions, if known

You can expect an initial response within 7 days. Please allow reasonable time for a fix before public disclosure.

**Never include real passwords, PPS numbers, payment details, certificates, or private tax documents in a report.** Use redacted or fabricated examples.

## Security model

- The server binds to `127.0.0.1` only and rejects requests from non-local origins or hosts.
- Only the app's own static files are served.
- Conversations and attachments are stored in your browser and temporary local files; nothing is sent to a Revenue Companion server.
- Messages are passed to GitHub Copilot CLI, which is subject to GitHub's own terms and privacy practices.
- The app never asks for or stores ROS credentials, certificates, or bank and payment details.

## In scope

- Path traversal or exposure of local files through the server
- Cross-origin access to the local API
- Command or argument injection when invoking Copilot CLI
- Unsafe handling of uploaded attachments or rendered Markdown (XSS)

## Out of scope

- Vulnerabilities in GitHub Copilot CLI, Node.js, or your browser (report those upstream)
- Accuracy of tax guidance; always verify with official Revenue sources
