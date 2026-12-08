// Модерация пользовательского контента (App Store Guideline 1.2)

// Корни нецензурных и оскорбительных слов (рус. + кыргыз.).
// Ищем только в начале слова, чтобы не ловить обычные слова вроде «колебался».
const BAD_ROOTS = [
  'хуй', 'хуе', 'хуё', 'хуя', 'пизд', 'ебат', 'ебан', 'ебал', 'ебуч', 'еблан', 'ёбан', 'заеб', 'наеб', 'уеб',
  'бляд', 'блят', 'мудак', 'мудил', 'пидор', 'пидар', 'гандон', 'залуп', 'шлюх', 'дроч',
  'сигейин', 'сигем', 'сигип', 'амыңды', 'амынды', 'котоку',
]
const BAD_RE = new RegExp(`(^|[^а-яёңөүa-z])(${BAD_ROOTS.join('|')})`, 'i')

function containsBadWords(...texts) {
  return texts.some(t => t && BAD_RE.test(String(t).toLowerCase()))
}

// Последние 9 цифр номера: 0555 123456, +996 555 123456 и 996555123456 → 555123456
function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  return digits.slice(-9)
}

module.exports = { containsBadWords, normalizePhone }
