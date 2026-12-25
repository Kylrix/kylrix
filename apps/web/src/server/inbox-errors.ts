export class InboxError extends Error {
  status: number
  code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'InboxError'
    this.status = status
    this.code = code
  }
}
