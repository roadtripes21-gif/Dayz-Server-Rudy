export type BatchErrorCode =
  | 'bad-path' | 'staged-changes' | 'external-change' | 'stale-proposal' | 'unsafe-result'
  | 'read-back-failed' | 'snapshot-verify-failed' | 'bad-target' | 'nothing-to-roll-back' | 'not-a-repo' | 'git-failed' | 'empty-batch' | 'restore-failed' | 'history-unavailable'
  | 'plan-changed' | 'nothing-to-fix' | 'history-moved' | 'fix-conflict' | 'fix-stale'
  | 'nothing-to-export' | 'export-blocked' | 'export-failed' | 'answer-needed';

export class BatchError extends Error {
  /** R1: the message without any terminal commands (what the screen shows when the "Fix this for me" button is offered). */
  plain?: string;
  /** R1: Studio must not offer a fix for this failure (history moved, so nothing here is provably Studio's). */
  noFix?: boolean;
  /** R1: what Studio recorded about the failed run, so the fix can touch exactly that and nothing else (see failure.ts). */
  recovery?: import('./failure').FailureRecord;
  constructor(public code: BatchErrorCode, message: string) {
    super(message);
    this.name = 'BatchError';
  }
}
