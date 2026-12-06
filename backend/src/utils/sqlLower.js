// PostgreSQL LOWER() не переводит кириллицу в нижний регистр, если у базы локаль "C".
// TRANSLATE делает это явно и не зависит от настроек базы (русский + кыргызский алфавит).
const UPPER = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯҢӨҮ'
const LOWER = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюяңөү'

module.exports = function sqlLower(expr) {
  return `TRANSLATE(LOWER(${expr}), '${UPPER}', '${LOWER}')`
}
