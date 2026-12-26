// One full form for a phone number, digits only: "0555 123456", "+996 555 123456" -> "996555123456".
// Ownership is decided by the full number: the last 9 digits of a foreign number can match a Kyrgyz one.
function canonicalPhone(phone) {
  const d = String(phone || '').replace(/\D/g, '').replace(/^00/, '')
  if (/^0\d{9}$/.test(d)) return '996' + d.slice(1)
  if (/^\d{9}$/.test(d)) return '996' + d
  if (/^8\d{10}$/.test(d)) return '7' + d.slice(1)
  return d
}

// The same rule in SQL
function phoneSql(column) {
  const d = `REGEXP_REPLACE(REGEXP_REPLACE(COALESCE(${column}, ''), '\\D', '', 'g'), '^00', '')`
  return `(CASE WHEN ${d} ~ '^0[0-9]{9}$' THEN '996' || SUBSTR(${d}, 2)
    WHEN ${d} ~ '^[0-9]{9}$' THEN '996' || ${d}
    WHEN ${d} ~ '^8[0-9]{10}$' THEN '7' || SUBSTR(${d}, 2)
    ELSE ${d} END)`
}

module.exports = { canonicalPhone, phoneSql }
