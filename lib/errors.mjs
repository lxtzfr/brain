// An error the user can act on: printed as one line, no stack trace.
export class BrainError extends Error {}

export const log = (message) => console.error(`[brain] ${message}`)
