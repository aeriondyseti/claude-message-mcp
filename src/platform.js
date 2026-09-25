import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function assertSupportedPlatform() {
  if (process.platform !== 'win32') {
    throw new Error('claude-message-mcp currently supports native Windows only (Claude Code named-pipe inboxes). '
      + 'Unix-socket support is not implemented yet.');
  }
}

export function claudeConfigDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

export function sessionsDir() {
  return path.join(claudeConfigDir(), 'sessions');
}

export function pidDomain() {
  return `win32:${os.hostname().toLowerCase()}`;
}

export function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/**
 * Process creation times as Windows FILETIME strings (what Claude Code records as `procStartFt`).
 * Returns a Map pid -> FILETIME string; pids that are gone are absent.
 */
export async function processStartTimes(pids) {
  const ids = [...new Set(pids)].filter((p) => Number.isInteger(p) && p > 0);
  if (ids.length === 0) return new Map();
  const script = `Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.StartTime.ToFileTimeUtc())" }`;
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, timeout: 15_000,
  }).catch((e) => ({ stdout: e.stdout ?? '' }));
  const out = new Map();
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^(\d+) (\d+)$/.exec(line.trim());
    if (m) out.set(Number(m[1]), m[2]);
  }
  return out;
}
