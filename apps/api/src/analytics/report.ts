/** A format-neutral report: the service builds sections once; the xlsx and pdf writers lay them out. */
export type CellKind = 'text' | 'money' | 'int' | 'percent';

export interface Column {
  header: string;
  kind?: CellKind;
}

export interface Section {
  /** Sheet name (<= 31 chars) and PDF heading. */
  title: string;
  /** Label / value pairs (single value column). */
  kpis?: { label: string; value: number | string; kind?: CellKind }[];
  columns?: Column[];
  rows?: (string | number)[][];
  /** Skipped in the PDF (long detail listings). */
  xlsxOnly?: boolean;
}

export interface Report {
  title: string;
  /** Filter / range description lines. */
  subtitle: string[];
  sections: Section[];
  /** The detail listing was cut at the row cap. */
  truncated?: boolean;
}
