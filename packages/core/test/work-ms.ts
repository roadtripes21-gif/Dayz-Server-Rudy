/**
 * How long the processor worked on `fn`, in milliseconds. The clock on the wall also counts the time this test had to wait for other programs, so a limit of 1 second failed on a busy
 * machine though the code did no more work than before (Codex X-14 of 24 Dec 2026). The limits themselves are the same.
 */
export function workMs(fn: () => void): number {
  const from = process.cpuUsage(); fn(); const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
}
