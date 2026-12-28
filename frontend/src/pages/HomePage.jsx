import { useContext, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AppContext } from '../App'
import { listingsApi } from '../utils/api'
import styles from './HomePage.module.css'
import { fmtMoney } from '../utils/price'

const LISTING_CATS = [
  { emoji: '🏠', name: 'Недвижимость' },
  { emoji: '🚗', name: 'Авто' },
  { emoji: '⚙️', name: 'Автозапчасти' },
  { emoji: '🚜', name: 'Спецтехника' },
  { emoji: '🏨', name: 'Гостиницы и отели' },
  { emoji: '💼', name: 'Работа' },
  { emoji: '🍎', name: 'Еда' },
  { emoji: '🏪', name: 'Бизнес' },
  { emoji: '🚕', name: 'Такси' },
  { emoji: '💊', name: 'Аптека' },
  { emoji: '🌾', name: 'Сельхозтехника' },
  { emoji: '🔨', name: 'Ремонт, строители' },
  { emoji: '🛠', name: 'Услуги' },
  { emoji: '🍽', name: 'Кафе, рестораны' },
  { emoji: '🔌', name: 'Бытовая техника' },
  { emoji: '📱', name: 'Телефоны и электроника' },
  { emoji: '🛋', name: 'Мебель' },
  { emoji: '🐑', name: 'Агробазар' },
  { emoji: '🏡', name: 'Все для дома' },
  { emoji: '🛍', name: 'Барахолка' },
  { emoji: '🛒', name: 'Куплю' },
  { emoji: '🎓', name: 'Образование, курсы' },
  { emoji: '🎉', name: 'Развлечения' },
  { emoji: '📦', name: 'Другое' },
]

export default function HomePage() {
  const { categories } = useContext(AppContext)
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [recent, setRecent] = useState([])
  const [catsOpen, setCatsOpen] = useState(false)
  const catsRef = useRef(null)

  useEffect(() => {
    listingsApi.getAll({ limit: 12 })
      .then(r => setRecent(r.data.listings || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const handleClick = (e) => {
      if (catsRef.current && !catsRef.current.contains(e.target)) {
        setCatsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const handleSearch = (e) => {
    e.preventDefault()
    const q = search.trim()
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search')
  }

  const handleCatClick = (name) => {
    setCatsOpen(false)
    navigate(`/listings?category=${encodeURIComponent(name)}`)
  }

  return (
    <div className={styles.page}>

      {/* Hero */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.heroContent}>
            <div className={styles.heroTag}>Кыргызстан</div>
            <h1 className={styles.heroTitle}>
              Покупай. Продавай. Находи.
            </h1>
            <p className={styles.heroSub}>
              Объявления о товарах и справочник бизнеса — всё в одном месте
            </p>

            <div className={styles.searchRow}>
              <div className={styles.searchCombined} ref={catsRef}>
                {/* Кнопка категорий */}
                <div className={styles.catDropWrap}>
                  <button
                    type="button"
                    className={`${styles.catDropBtn} ${catsOpen ? styles.catDropBtnOpen : ''}`}
                    onClick={() => setCatsOpen(v => !v)}
                  >
                    <span>☰</span><span className={styles.catBtnLabel}> Категории</span>
                    <span className={styles.catDropArrow}>{catsOpen ? '▲' : '▼'}</span>
                  </button>
                  {catsOpen && (
                    <div className={styles.catDropMenu}>
                      {LISTING_CATS.map(c => (
                        <button
                          key={c.name}
                          type="button"
                          className={styles.catDropItem}
                          onClick={() => handleCatClick(c.name)}
                        >
                          <span>{c.emoji}</span>
                          <span>{c.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className={styles.searchDivider} />

                {/* Строка поиска */}
                <form onSubmit={handleSearch} className={styles.searchBox}>
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Что ищете?"
                    className={styles.searchInput}
                  />
                  <button type="submit" className={styles.searchBtn}>🔍 Найти</button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Главное действие */}
      <section className={styles.actionsSection}>
        <div className="container">
          <div className={styles.actionCards}>
            <Link to="/post" className={styles.actionCard}>
              <div className={styles.actionIcon}>📢</div>
              <div className={styles.actionText}>
                <div className={styles.actionTitle}>Подать объявление</div>
                <div className={styles.actionSub}>Продайте товар или предложите услугу — бесплатно</div>
              </div>
              <span className={styles.actionArrow}>→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Свежие объявления */}
      {recent.length > 0 && (
        <section className={styles.section} style={{ paddingTop: 0 }}>
          <div className="container">
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Свежие объявления</h2>
              <Link to="/listings" className={styles.seeAll}>Смотреть все →</Link>
            </div>
            <div className={styles.recentGrid}>
              {recent.map(l => <MiniCard key={l.id} l={l} />)}
            </div>
            <div style={{ textAlign: 'center', marginTop: 28 }}>
              <Link to="/listings" className="btn btn-outline">Все объявления →</Link>
            </div>
          </div>
        </section>
      )}

    </div>
  )
}

function MiniCard({ l }) {
  const price = l.is_negotiable
    ? 'Договорная'
    : l.price
    ? fmtMoney(l)
    : 'Бесплатно'

  return (
    <Link to={`/listings/${l.id}`} className={styles.miniCard}>
      {l.photos?.[0]
        ? <img src={l.photos[0]} alt={l.title} className={styles.miniImg} loading="lazy" />
        : <div className={styles.miniImgEmpty}><span>Нет фото</span></div>
      }
      <div className={styles.miniBody}>
        <div className={styles.miniCat}>{l.category}</div>
        <div className={styles.miniTitle}>{l.title}</div>
        <div className={styles.miniPrice}>{price}</div>
        {l.district_name && <div className={styles.miniLoc}>📍 {l.district_name}</div>}
      </div>
    </Link>
  )
}
