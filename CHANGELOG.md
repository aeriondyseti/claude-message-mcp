# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- An MCP server that lets a non-Claude agent (Codex CLI, agy, a custom SDK agent) join Claude Code's local
  cross-session messaging on native Windows: Claude Code lists it in `ListAgents` and messages it with
  `SendMessage`, with no changes on the Claude side.
- MCP tools `whoami`, `list_agents`, `send_message`, `check_messages`, `wait_for_messages` and `message_history`,
  over a durable per-name inbox.
- Owner and proxy instances sharing one peer name: a proxy sends under the owner's reply address and takes over
  when the owner exits.
- `daemon` mode and an `--on-message` wake hook for an idle agent (debounced, one run at a time, capped per hour,
  skipped while an agent waits), and `--mode bypass` to declare an agent that runs without permission prompts.
