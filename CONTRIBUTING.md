# Contributing

Thanks for helping improve Revenue Companion.

## Ground rules

- Keep the app local-only. Do not add telemetry, hosted services, or remote storage.
- Never add code, examples, or fixtures containing passwords, PPS numbers, payment details, certificates, or private tax documents.
- Keep Revenue Companion clearly distinct from official Revenue services.
- For tax content, cite official Revenue sources and state uncertainty rather than inventing treatment.

## Workflow

1. Fork the repository and create a focused branch.
2. Make the smallest change that solves the problem.
3. Run `npm run check` and `npm test`.
4. Open a pull request using the template.

## Adding agents and skills

- Agents live in `.github/agents/<name>.agent.md` and skills in `.github/skills/<name>/SKILL.md`, with `name` (matching the file or folder) and `description` frontmatter.
- To load a Revenue agent or skill by default, add it to `contextFiles` in `copilot-core.js`.
- Developer agents such as `code-reviewer` are not loaded into the chat.

See [AGENTS.md](AGENTS.md) for project guidance.
