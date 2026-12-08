import { useState, useEffect } from 'react'
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import styles from './Layout.module.css'

const getIsNativeIOS = () => typeof window !== 'undefined' && window.Capacitor?.getPlatform() === 'ios'

function InstallModal({ onClose }) {
  const isNativeIOS = getIsNativeIOS()
  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <button className={styles.modalClose} onClick={onClose}>✕</button>
        <div className={styles.modalIcon}>📱</div>
        <h2 className={styles.modalTitle}>Скачать ТезТап</h2>
        <p className={styles.modalSub}>Бесплатное приложение для объявлений и услуг Кыргызстана</p>

        <div className={styles.storeBadges}>
          {!isNativeIOS && (
            <a
              href="https://play.google.com/store/apps/details?id=kg.kabarman.app"
              target="_blank"
              rel="noopener noreferrer"
            >
              <img src="/google-play-badge.webp" alt="Get it on Google Play" className={styles.storeBadgeImg} />
            </a>
          )}

          <div className={styles.storeBadgeSoon}>
            <div className={styles.storeBadgeIcon}>🍎</div>
            <div className={styles.storeBadgeText}>
              <div className={styles.storeBadgeLabel}>Скоро в</div>
              <div className={styles.storeBadgeName}>App Store</div>
            </div>
          </div>
        </div>

        <button className={styles.modalBtnOutline} onClick={onClose}>Закрыть</button>
      </div>
    </div>
  )
}

export default function Layout() {
  const loc = useLocation()
  const navigate = useNavigate()
  const [showInstall, setShowInstall] = useState(false)
  const isNativeIOS = getIsNativeIOS()
  const isHome = loc.pathname === '/'

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className="container">
          <div className={styles.headerInner}>
            {!isHome && (
              <button className={styles.backBtn} onClick={() => navigate(-1)}>
                ❮
              </button>
            )}
            <Link to="/" className={styles.logo}>
              <img src="/logo-icon.png" alt="Teztap" className={styles.logoImg} />
              <span>TEZTAP</span>
            </Link>
            <nav className={styles.nav}>
              <Link to="/listings" className={loc.pathname.startsWith('/listings') ? styles.active : ''}>Объявления</Link>
              <Link to="/search"   className={loc.pathname === '/search'           ? styles.active : ''}>Поиск</Link>
            </nav>
            {!isNativeIOS && (
              <div className={styles.headerBtns}>
                <button className="btn btn-primary btn-sm" onClick={() => setShowInstall(true)}>
                  📱 Скачать
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {showInstall && (
        <InstallModal onClose={() => setShowInstall(false)} />
      )}

      <main className={styles.main}>
        <Outlet />
      </main>

      <footer className={styles.footer}>
        <div className="container">
          <div className={styles.footerInner}>
            <div className={styles.footerBrand}>
              <div className={styles.footerLogo}>
                <img src="/logo-icon.png" alt="Teztap" className={styles.footerLogoImg} />
                <span>TEZTAP</span>
              </div>
              <p>Объявления и услуги<br/>Кыргызстана</p>
            </div>
            <div className={styles.footerLinks}>
              <div className={styles.footerCol}>
                <div className={styles.footerTitle}>Навигация</div>
                <Link to="/listings">Объявления</Link>
                <Link to="/search">Поиск</Link>
                <Link to="/post">Подать объявление</Link>
              </div>
              <div className={styles.footerCol}>
                <div className={styles.footerTitle}>Области</div>
                <span>Бишкек · Ош · Чуй</span>
                <span>Иссык-Куль · Жалал-Абад</span>
                <span>Нарын · Талас · Баткен</span>
              </div>
              <div className={styles.footerCol}>
                <div className={styles.footerTitle}>Контакты</div>
                <a href="https://t.me/kabarmanbot">Telegram бот</a>
                <a href="https://t.me/kabarman_admin">Поддержка</a>
              </div>
            </div>
          </div>
          <div className={styles.footerBottom}>
            © 2026 ТезТап — Кыргызстан ·{' '}
            <a href="/terms.html">Правила</a> ·{' '}
            <a href="/privacy.html">Конфиденциальность</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
