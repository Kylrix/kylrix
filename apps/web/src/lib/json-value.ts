/* istanbul ignore file */
export type JsonValue = string | number | boolean | null | undefined | JsonValue[] | JsonObject

export type JsonObject = { [key: string]: JsonValue }
