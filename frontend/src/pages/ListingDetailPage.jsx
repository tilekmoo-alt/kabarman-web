import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { listingsApi, reportApi } from '../utils/api'
import styles from './ListingDetailPage.module.css'
import { fmtMoney } from '../utils/price'

export default function ListingDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [listing, setListing]   = useState(null)
  const [loading, setLoading]   = useState(true)
  const [photo, setPhoto]       = useState(0)
  const [reported, setReported] = useState(false)

  const handleReport = async () => {
    await reportApi.send('listing', listing.id).catch(() => {})
    setReported(true)
  }

  // Counts a tap on a contact button, once per button while the page is open
  const counted = useRef(new Set())
  const countContact = (kind) => {
    const key = `${listing.id}:${kind}`
    if (counted.current.has(key)) return
    counted.current.add(key)
    listingsApi.contact(listing.id, kind).catch(() => {})
  }

  const handleShare = async () => {
    const shareData = {
      title: listing.title,
      text: `${listing.title} — ${listing.price ? fmtMoney(listing) : 'Договорная'}`,
      url: `https://kabarman.kg/listings/${listing.id}`,
    }
    try {
      if (window.Capacitor?.isNativePlatform()) {
        await window.Capacitor.Plugins.Share.share(shareData)
        return
      }
    } catch (_) {}
    if (navigator.share) navigator.share(shareData).catch(() => {})
  }

  useEffect(() => {
    listingsApi.getOne(id)
      .then(r => setListing(r.data))
      .catch(() => navigate('/listings'))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) return <div className={styles.loading}>Загрузка...</div>
  if (!listing) return null

  const price = listing.is_negotiable
    ? 'Договорная'
    : listing.price
    ? fmtMoney(listing)
    : 'Бесплатно'

  const wa = `https://wa.me/${listing.contact_phone.replace(/\D/g,'')}?text=${encodeURIComponent('Здравствуйте! Вижу ваше объявление на ТезТап.')}`
  const tg = listing.tg_username ? `https://t.me/${listing.tg_username}` : null

  return (
    <div className={styles.page}>
      <div className="container">

        <div className={styles.back}>
          <Link to="/listings">← Все объявления</Link>
        </div>

        <div className={styles.layout}>

          {/* Фото */}
          <div className={styles.gallery}>
            {listing.photos?.length > 0 ? (
              <>
                <div className={styles.photoWrap}>
                  <img
                    src={listing.photos[photo]}
                    alt={listing.title}
                    className={styles.mainPhoto}
                  />
                  {listing.photos.length > 1 && (
                    <>
                      <button
                        className={`${styles.arrow} ${styles.arrowLeft}`}
                        onClick={() => setPhoto(i => (i - 1 + listing.photos.length) % listing.photos.length)}
                      >‹</button>
                      <button
                        className={`${styles.arrow} ${styles.arrowRight}`}
                        onClick={() => setPhoto(i => (i + 1) % listing.photos.length)}
                      >›</button>
                      <div className={styles.photoCount}>{photo + 1} / {listing.photos.length}</div>
                    </>
                  )}
                </div>
                {listing.photos.length > 1 && (
                  <div className={styles.thumbs}>
                    {listing.photos.map((url, i) => (
                      <img key={i} src={url} alt=""
                        className={`${styles.thumb} ${i === photo ? styles.thumbActive : ''}`}
                        onClick={() => setPhoto(i)}
                      />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className={styles.noPhoto}>📷</div>
            )}
          </div>

          {/* Инфо */}
          <div className={styles.info}>
            <div className={styles.meta}>
              <span className="badge badge-primary">{listing.category}</span>
              {listing.district_name && <span className="badge badge-gray">📍 {listing.district_name}</span>}
              {listing.oblast_name   && <span className="badge badge-gray">🗺 {listing.oblast_name}</span>}
            </div>

            <h1 className={styles.title}>{listing.title}</h1>
            <div className={styles.price}>{price}</div>

            {listing.description && (
              <div className={styles.desc}>
                <div className={styles.descLabel}>Описание</div>
                <p>{listing.description}</p>
              </div>
            )}

            <div className={styles.contact}>
              <div className={styles.contactLabel}>Контакт</div>
              {listing.contact_name && (
                <div className={styles.contactName}>👤 {listing.contact_name}</div>
              )}
              <div className={styles.contactPhone}>📞 {listing.contact_phone}</div>
            </div>

            <div className={styles.actions}>
              <a href={wa} target="_blank" onClick={() => countContact('whatsapp')} className="btn btn-primary">
                💬 Написать в WhatsApp
              </a>
              {tg && (
                <a href={tg} target="_blank" onClick={() => countContact('telegram')} className="btn btn-outline">
                  ✈️ Telegram
                </a>
              )}
              <a href={`tel:${listing.contact_phone}`} onClick={() => countContact('call')} className="btn btn-outline">
                📞 Позвонить
              </a>
              <button onClick={handleShare} className="btn btn-outline">
                ↑ Поделиться
              </button>
            </div>

            <div className={styles.date}>
              Опубликовано: {new Date(listing.created_at).toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>

            <button onClick={handleReport} disabled={reported} className={styles.reportBtn}>
              {reported ? '✅ Жалоба отправлена' : '🚩 Пожаловаться'}
            </button>
          </div>

        </div>
      </div>
    </div>
  )
}
