export interface Dataset {
  tasks: string[];
  nBits: number;
  /** One active bin per feature for each transaction. */
  fp: Uint16Array[];
  labels: Int8Array;
}
