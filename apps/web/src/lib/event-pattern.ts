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
  const patterns = [
    `<rect width='100' height='100' fill='${color1}'/><polygon points='0,100 100,0 100,100' fill='${color2}'/>`,
    `<rect width='100' height='100' fill='${color1}'/><circle cx='72' cy='28' r='38' fill='${color2}'/><circle cx='24' cy='78' r='26' fill='${color3}'/>`,
    `<rect width='100' height='100' fill='${color1}'/><rect x='50' width='50' height='100' fill='${color2}'/><rect y='60' width='100' height='40' fill='${color3}'/>`,
    `<rect width='100' height='100' fill='${color1}'/><polygon points='0,0 100,0 50,100' fill='${color2}'/><polygon points='0,100 30,45 55,100' fill='${color3}'/>`,
    `<rect width='100' height='100' fill='${color1}'/><circle cx='28' cy='30' r='30' fill='${color2}'/><rect y='65' width='100' height='35' fill='${color3}'/>`,
  ]
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'>${patterns[Math.abs(hash) % patterns.length]}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / 100% 100% no-repeat`
}
