export function generateEventPattern(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  const c1 = Math.abs(hash) % 360
  const c2 = (c1 + 40) % 360
  const c3 = (c1 + 180) % 360
  const color1 = `hsl(${c1}, 75%, 55%)`
  const color2 = `hsl(${c2}, 70%, 50%)`
  const color3 = `hsl(${c3}, 65%, 45%)`
  const gradients = [
    `linear-gradient(135deg, ${color1} 0%, ${color2} 100%)`,
    `linear-gradient(160deg, ${color1} 0%, ${color2} 50%, ${color3} 100%)`,
    `radial-gradient(ellipse at top left, ${color1}, ${color2} 70%)`,
    `linear-gradient(45deg, ${color1} 0%, ${color2} 50%, ${color1} 100%)`,
    `radial-gradient(circle at 30% 70%, ${color1}, ${color2})`,
  ]
  return gradients[Math.abs(hash) % gradients.length]
}
