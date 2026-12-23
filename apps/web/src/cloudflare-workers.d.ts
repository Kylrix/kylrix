declare module 'cloudflare:workers' {
  export class DurableObject<TEnv = unknown> {
    protected ctx: unknown
    protected env: TEnv
    constructor(ctx: unknown, env: TEnv)
  }
}
