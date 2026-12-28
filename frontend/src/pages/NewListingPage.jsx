import { useState, useContext, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { listingsApi } from '../utils/api'
import { AppContext } from '../App'
import styles from './RegisterPage.module.css'
import listStyles from './NewListingPage.module.css'
import { fmtMoney } from '../utils/price'

export const CATS = [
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

const STEPS = ['Категория', 'Регион', 'Объявление', 'Фото и контакт']

export default function NewListingPage() {
  const { oblasts, districts } = useContext(AppContext)
  const navigate = useNavigate()
  const fileRef    = useRef()
  const cameraRef  = useRef()

  const [step, setStep]       = useState(0)
  const [error, setError]     = useState('')
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false) // review summary before publishing

  const [form, setForm] = useState({
    category: '', oblast_id: '', district: '',
    title: '', description: '', price: '', currency: 'KGS', is_negotiable: false,
    contact_name: '', contact_phone: '', tg_username: '',
    photos: []
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const filteredDistricts = form.oblast_id
    ? districts.filter(d => String(d.oblast_id) === form.oblast_id)
    : []

  const nextStep = () => {
    setError('')
    if (step === 0 && !form.category) { setError('Выберите категорию'); return }
    if (step === 1 && !form.oblast_id) { setError('Выберите область'); return }
    if (step === 2 && !form.title) { setError('Введите заголовок'); return }
    if (step === 2 && !form.price && !form.is_negotiable) { setError('Укажите цену или выберите "Договорная"'); return }
    setStep(s => s + 1)
  }

  const handleFiles = async (files) => {
    if (!files.length) return
    const remaining = 5 - form.photos.length
    const toUpload = Array.from(files).slice(0, remaining)
    setUploading(true)
    try {
      const fd = new FormData()
      toUpload.forEach(f => fd.append('photos', f))
      const r = await listingsApi.uploadPhotos(fd)
      set('photos', [...form.photos, ...r.data.urls])
    } catch {
      setError('Ошибка загрузки фото. Попробуйте ещё раз.')
    } finally {
      setUploading(false)
    }
  }

  const handleNativePhoto = async (source) => {
    try {
      if (window.Capacitor?.isNativePlatform() && window.Capacitor?.Plugins?.Camera) {
        const image = await window.Capacitor.Plugins.Camera.getPhoto({
          quality: 85,
          allowEditing: false,
          resultType: 'dataUrl',
          source: source === 'camera' ? 'CAMERA' : 'PHOTOS',
        })
        const res = await fetch(image.dataUrl)
        const blob = await res.blob()
        const file = new File([blob], 'photo.jpg', { type: 'image/jpeg' })
        await handleFiles([file])
        return
      }
    } catch (_) {}
    if (source === 'camera') cameraRef.current?.click()
    else fileRef.current?.click()
  }

  // Listings cannot be edited after publishing, so the author reviews a summary first
  const submit = () => {
    if (!form.contact_phone) { setError('Введите номер телефона'); return }
    setError(''); setConfirmOpen(true)
  }

  const publish = async () => {
    setConfirmOpen(false)
    setLoading(true); setError('')
    try {
      const payload = {
        ...form,
        oblast_id:   form.oblast_id || null,
        district_id: districts.find(d => d.name === form.district)?.id || null,
        price:       form.is_negotiable ? null : (form.price ? parseInt(form.price) : null),
      }
      await listingsApi.create(payload)
      navigate('/listings')
    } catch (e) {
      setError(e.response?.data?.error || 'Ошибка отправки')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className="container">
        <div className={styles.formWrap}>
          <div className={styles.formHead}>
            <h1>Подать объявление</h1>
            <p>Бесплатно. Объявление активно 30 дней.</p>
          </div>

          <div className={styles.steps}>
            {STEPS.map((s, i) => (
              <div key={i} className={`${styles.step} ${i === step ? styles.stepActive : ''} ${i < step ? styles.stepDone : ''}`}>
                <div className={styles.stepNum}>{i < step ? '✓' : i + 1}</div>
                <span>{s}</span>
              </div>
            ))}
          </div>

          {error && <div className={styles.error}>{error}</div>}

          <div className={styles.formBody}>
            {step === 0 && (
              <div className="form-group">
                <label className="form-label">Выберите категорию *</label>
                <select
                  className="form-select"
                  value={form.category}
                  onChange={e => set('category', e.target.value)}
                >
                  <option value="">— Выберите категорию —</option>
                  {CATS.map(c => (
                    <option key={c.name} value={c.name}>{c.emoji} {c.name}</option>
                  ))}
                </select>
              </div>
            )}

            {step === 1 && (
              <>
                <div className="form-group">
                  <label className="form-label">Область *</label>
                  <select value={form.oblast_id}
                    onChange={e => { set('oblast_id', e.target.value); set('district', '') }}
                    className="form-select">
                    <option value="">Выберите область</option>
                    {oblasts.map(o => <option key={o.id} value={String(o.id)}>🗺 {o.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Район</label>
                  <select value={form.district} onChange={e => set('district', e.target.value)}
                    className="form-select" disabled={!form.oblast_id}>
                    <option value="">{form.oblast_id ? 'Выберите район (необязательно)' : 'Сначала область'}</option>
                    {filteredDistricts.map(d => <option key={d.id} value={d.name}>📍 {d.name}</option>)}
                  </select>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="form-group">
                  <label className="form-label">Заголовок *</label>
                  <input className="form-input" value={form.title}
                    onChange={e => set('title', e.target.value)}
                    placeholder="Например: Продам Toyota Camry 2018" />
                </div>
                <div className="form-group">
                  <label className="form-label">Описание</label>
                  <textarea className="form-input" rows={4} value={form.description}
                    onChange={e => set('description', e.target.value)}
                    placeholder="Опишите подробнее: состояние, характеристики..." />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span>Цена *</span>
                    <span style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: 10, padding: 3 }}>
                      {[['KGS', 'сом'], ['USD', '$']].map(([code, label]) => (
                        <button key={code} type="button" onClick={() => set('currency', code)}
                          style={{ border: 0, cursor: 'pointer', padding: '5px 14px', borderRadius: 8, fontWeight: 600,
                            background: form.currency === code ? '#F97316' : 'transparent',
                            color: form.currency === code ? '#fff' : '#475569' }}>{label}</button>
                      ))}
                    </span>
                  </label>
                  <input className="form-input" type="number" value={form.price}
                    onChange={e => set('price', e.target.value)}
                    placeholder="50000" disabled={form.is_negotiable} />
                  <label className={listStyles.checkLabel}>
                    <input type="checkbox" checked={form.is_negotiable}
                      onChange={e => { set('is_negotiable', e.target.checked); if (e.target.checked) set('price', '') }} />
                    Договорная цена
                  </label>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="form-group">
                  <label className="form-label">Фото (до 5 штук)</label>
                  <div className={listStyles.photoGrid}>
                    {form.photos.map((url, i) => (
                      <div key={i} className={listStyles.photoThumb}>
                        <img src={url} alt="" />
                        {i === 0 && <div className={listStyles.photoBadge}>Главное</div>}
                        {i > 0 && (
                          <button type="button" className={listStyles.photoMainBtn}
                            title="Сделать главным"
                            onClick={() => {
                              const arr = [...form.photos]
                              arr.splice(i, 1)
                              set('photos', [url, ...arr])
                            }}>⭐</button>
                        )}
                        <button type="button" className={listStyles.photoDeleteBtn}
                          onClick={() => set('photos', form.photos.filter((_, j) => j !== i))}>✕</button>
                      </div>
                    ))}
                    {form.photos.length < 5 && !uploading && (
                      <>
                        <button type="button" className={listStyles.photoAdd}
                          onClick={() => handleNativePhoto('camera')}>
                          📷 Камера
                        </button>
                        <button type="button" className={listStyles.photoAdd}
                          onClick={() => handleNativePhoto('gallery')}>
                          🖼 Галерея
                        </button>
                      </>
                    )}
                    {uploading && <div className={listStyles.photoAdd} style={{display:'flex',alignItems:'center',justifyContent:'center'}}>⏳</div>}
                  </div>
                  <input ref={fileRef} type="file" accept="image/*" multiple hidden
                    onChange={e => handleFiles(e.target.files)} />
                  <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden
                    onChange={e => handleFiles(e.target.files)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Ваше имя</label>
                  <input className="form-input" value={form.contact_name}
                    onChange={e => set('contact_name', e.target.value)}
                    placeholder="Асель или Бакыт" />
                </div>
                <div className="form-group">
                  <label className="form-label">Телефон *</label>
                  <input className="form-input" type="tel" value={form.contact_phone}
                    onChange={e => set('contact_phone', e.target.value)}
                    placeholder="+996 700 123 456" />
                </div>
                <div className="form-group">
                  <label className="form-label">Telegram username</label>
                  <input className="form-input" value={form.tg_username}
                    onChange={e => set('tg_username', e.target.value.replace('@', ''))}
                    placeholder="username (без @)" />
                </div>
              </>
            )}
          </div>

          <div className={styles.formFooter}>
            {step > 0 && (
              <button onClick={() => setStep(s => s - 1)} className="btn btn-outline">← Назад</button>
            )}
            {step < 3
              ? <button onClick={nextStep} className="btn btn-primary">Далее →</button>
              : <button onClick={submit} disabled={loading || uploading} className="btn btn-primary">
                  {loading ? 'Публикация...' : 'Опубликовать ✓'}
                </button>
            }
          </div>
        </div>
      </div>
      {confirmOpen && (
        <div onClick={() => setConfirmOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, padding: 22, width: '100%', maxWidth: 440, maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 20 }}>Проверьте объявление</h3>
            <p style={{ margin: '0 0 16px', color: '#b45309', fontSize: 14 }}>После публикации изменить его будет нельзя</p>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
              {form.photos?.[0]
                ? <img src={form.photos[0]} alt="" style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover' }} />
                : <div style={{ width: 72, height: 72, borderRadius: 10, background: '#f1f5f9' }} />}
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{form.title}</div>
                <div style={{ fontWeight: 700, color: '#F97316', marginTop: 4 }}>
                  {form.is_negotiable ? 'Договорная' : fmtMoney({ ...form, price: form.price || 0 })}
                </div>
              </div>
            </div>
            {[
              ['Категория', form.category],
              ['Место', [oblasts.find(o => String(o.id) === String(form.oblast_id))?.name, form.district].filter(Boolean).join(', ')],
              ['Фото', form.photos?.length || 'без фото'],
              ['Имя', form.contact_name],
            ].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid #f1f5f9', fontSize: 14 }}>
                <span style={{ color: '#64748b' }}>{k}</span><b style={{ textAlign: 'right' }}>{v}</b>
              </div>
            ))}
            <div style={{ background: '#FFF4EA', borderRadius: 12, padding: 14, margin: '16px 0', textAlign: 'center' }}>
              <div style={{ color: '#64748b', fontSize: 14 }}>Покупатели будут звонить на номер</div>
              <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{form.contact_phone}</div>
            </div>
            <button onClick={publish} className="btn btn-primary" style={{ width: '100%' }}>Всё верно, опубликовать</button>
            <button onClick={() => setConfirmOpen(false)} className="btn btn-outline" style={{ width: '100%', marginTop: 10 }}>Исправить</button>
          </div>
        </div>
      )}
    </div>
  )
}
