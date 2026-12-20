// Amount with its currency: "1 500 сом" or "$1 500"
export function fmtMoney(l) {
  const n = Number(l.price).toLocaleString('ru')
  return l.currency === 'USD' ? `$${n}` : `${n} сом`
}
