export type Tap = { typed: boolean; suggestion: string | null }
export type TapEvent =
  | { kind: 'suggest'; text: string; shown: boolean }
  | { kind: 'box'; text: string | undefined }
  | { kind: 'submit' }
  | null
export const EMPTY_TAP: Readonly<Tap>
export function tapStep(state: Tap, ev: TapEvent): Tap
export function tapRecord(state: Tap, session: string, now: number): string
export function sessionOf(transcriptPath: unknown): string | null
export function tapPath(home: unknown, terminal: unknown): string | null
