import { writeFileSync, readdirSync, statSync } from 'node:fs'
writeFileSync(
  'lib/assets.json',
  JSON.stringify(
    Object.fromEntries(
      readdirSync('public/samples').map((f) => [f, statSync('public/samples/' + f).size]),
    ),
    null,
    2,
  ),
)
