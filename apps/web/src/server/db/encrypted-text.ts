import { customType } from 'drizzle-orm/sqlite-core'
import { decryptAtRestValue, encryptAtRestValue } from '../at-rest'

export const encryptedText = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'text'
  },
  toDriver(value: string) {
    return encryptAtRestValue(value)
  },
  fromDriver(value: string) {
    return decryptAtRestValue(value)
  },
})
