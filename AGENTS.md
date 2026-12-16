# Clipnest

Always push verified changes directly to `main` in this repository. Do not open pull requests or publish worktree branches.

Use `agent-push main`. Check that the push fast-forwards the reviewed `origin/main` commit. If `main` has advanced, integrate the new commits and rerun checks rather than overwriting anyone's work.
