export function stripCliOptions(args: string[], valueOptions: readonly string[]): string[] {
  const valueSet = new Set(valueOptions);
  const operands: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--') break;
    if (valueSet.has(arg)) {
      index += 1;
      continue;
    }
    if (arg.startsWith('--') && arg.includes('=')) continue;
    if (arg.startsWith('-')) continue;
    operands.push(arg);
  }
  return operands;
}
