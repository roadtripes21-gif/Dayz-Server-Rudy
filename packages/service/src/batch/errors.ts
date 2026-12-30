export type BatchErrorCode =
  | 'bad-path' | 'staged-changes' | 'external-change' | 'stale-proposal' | 'unsafe-result'
  | 'read-back-failed' | 'snapshot-verify-failed' | 'bad-target' | 'nothing-to-roll-back' | 'not-a-repo' | 'git-failed' | 'empty-batch' | 'restore-failed' | 'history-unavailable'
  | 'plan-changed' | 'unfinished-run' | 'nothing-to-fix' | 'history-moved' | 'fix-conflict' | 'fix-stale'
  | 'nothing-to-export' | 'export-blocked' | 'export-failed' | 'answer-needed' | 'deletes-not-agreed';

export class BatchError extends Error {
  /** R1: the message without any terminal commands (what the screen shows when the "Fix this for me" button is offered). */
  plain?: string;
  /** R1: Studio must not offer a fix for this failure (history moved, so nothing here is provably Studio's). */
  noFix?: boolean;
  /** R1: what Studio recorded about the failed run, so the fix can touch exactly that and nothing else (see failure.ts). */
  recovery?: import('./failure').FailureRecord;
  /** Which kept note this error is about, when "Fix this for me" can be offered for a run that Studio was stopped in. */
  fixId?: string;
  /** The run failed before it touched anything: nothing of it can be left, whatever Git answers now. */
  untouched?: boolean;
  /** The run was put back, but a name on the disk has other capitals than in Git: the sentence that says so. It is in the message too. */
  capitals?: string;
  constructor(public code: BatchErrorCode, message: string) {
    super(message);
    this.name = 'BatchError';
  }
}
