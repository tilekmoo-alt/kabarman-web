// Old category names still sent by older app versions -> current names.
// Applied when a listing is created, when the feed is filtered, and once at startup.
const LEGACY_CATEGORIES = {
  'Транспорт': 'Авто',
  'Электроника': 'Бытовая техника',
  'Суточные квартиры': 'Недвижимость',
  'Хостел': 'Гостиницы и отели',
  'А-фреймы и барнхаусы': 'Гостиницы и отели',
  'Отели и гостиницы': 'Гостиницы и отели',
  'Домашние животные': 'Агробазар',
  'Скот и животные': 'Агробазар',
  'Арашан': 'Агробазар',
  'Стройматериалы': 'Ремонт, строители',
  'Еда и продукты': 'Еда',
  'Одежда и обувь': 'Барахолка',
  'Спорт': 'Барахолка',
  'Для детей': 'Барахолка',
  'Отдам даром': 'Барахолка',
}

const currentCategory = (name) => LEGACY_CATEGORIES[name] || name

module.exports = { LEGACY_CATEGORIES, currentCategory }
