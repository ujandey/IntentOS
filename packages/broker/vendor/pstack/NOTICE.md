# Vendored from pstack

- Source: https://github.com/cursor/plugins/tree/37a77f767cd0a409a746e00bff005f6a9166d218/pstack
- Commit: 37a77f767cd0a409a746e00bff005f6a9166d218 (main on 2026-12-19)
- Author and licence: Copyright (c) 2026 Lauren Tan, MIT. Full text in `LICENSE`.
- Files copied verbatim, unmodified:
  - `playbooks/prototype.md` from `pstack/skills/poteto-mode/playbooks/prototype.md`
  - `playbooks/bug-fix.md` from `pstack/skills/poteto-mode/playbooks/bug-fix.md`

These files are reference data. IntentOS never loads them into a model prompt and never executes them. The typed policies in `src/skills/policies.ts` adapt individual steps and link each one back to its line here. Model directives, subagent delegation, hooks, harness commands, git and shell instructions are rejected; the rejected lines are listed in the same file.

