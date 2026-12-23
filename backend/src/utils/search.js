const sqlLower = require('./sqlLower')

const LETTERS = 'a-zа-яёңөү0-9'
const MIN_STEM = 4
const MAX_WORDS = 6

// Common Russian noun / adjective endings, longest first
const ENDINGS = [
  'иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'иях', 'ией',
  'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ый', 'ий', 'ой', 'ей', 'ую', 'юю', 'ых', 'их',
  'ам', 'ям', 'ах', 'ях', 'ов', 'ев', 'ом', 'ем', 'ия', 'ии', 'ию',
  'а', 'я', 'о', 'е', 'ы', 'и', 'у', 'ю', 'ь', 'й',
]

// "гостиницы" -> "гостиниц", so every form of the word is found
function stem(word) {
  const ending = ENDINGS.find(e => word.endsWith(e) && word.length - e.length >= MIN_STEM)
  return ending ? word.slice(0, -ending.length) : word
}

function searchWords(q) {
  const words = String(q).toLowerCase().split(new RegExp(`[^${LETTERS}]+`)).filter(Boolean)
  const long = words.filter(w => w.length > 2 || /\d/.test(w)) // drop "в", "на", "и"
  return [...new Set(long.length ? long : words)].slice(0, MAX_WORDS)
}

// Every word must be found in the title, category or description.
// Adds its values to params. Returns the WHERE condition and an ORDER BY rank:
// 0 - all words in the title, 1 - in the title or category, 2 - only with the description.
function buildSearch(q, params) {
  const words = searchWords(q)
  if (!words.length) return null

  const matchers = words.map(word => {
    params.push(`%${word}%`)
    const like = `$${params.length}`
    params.push(`(^|[^${LETTERS}])${stem(word)}`)
    const start = `$${params.length}`
    // The word as typed anywhere, or its stem at the start of a word ("отел" must not find "котел")
    return (column) => `(${sqlLower(column)} LIKE ${like} OR ${sqlLower(column)} ~ ${start})`
  })

  const all = (columns) => matchers.map(m => `(${columns.map(m).join(' OR ')})`).join(' AND ')
  const title = "COALESCE(l.title, '')"
  const category = "COALESCE(l.category, '')"
  const description = "COALESCE(l.description, '')"

  return {
    condition: `(${all([title, category, description])})`,
    rank: `CASE WHEN ${all([title])} THEN 0 WHEN ${all([title, category])} THEN 1 ELSE 2 END`,
  }
}

module.exports = { buildSearch }
