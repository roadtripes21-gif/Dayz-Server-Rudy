export interface Span {
  start: number; // inclusive byte offset
  end: number; // exclusive byte offset
}

export type IssueCode =
  | 'mixed-eol'
  | 'unsupported-encoding'
  | 'invalid-utf8'
  | 'syntax'
  | 'duplicate-key'
  | 'unsupported-xml-construct'
  | 'unsupported-schema'
  | 'empty';

/** A reason a file cannot be edited losslessly. Any issue makes a file "unsafe" (read-only). */
export interface Issue {
  code: IssueCode;
  message: string;
  offset?: number;
}
