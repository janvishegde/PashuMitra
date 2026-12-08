export type VoiceErrorCode =
  | 'unavailable'
  | 'permission_denied'
  | 'no_speech'
  | 'aborted'
  | 'failed'

export class VoiceError extends Error {
  readonly code: VoiceErrorCode
  constructor(code: VoiceErrorCode, message: string) {
    super(message)
    this.name = 'VoiceError'
    this.code = code
  }
}
