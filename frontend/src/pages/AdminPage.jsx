import { useState, useEffect, useCallback, useRef } from 'react'
import { adminApi } from '../utils/api'
import { fmtMoney } from '../utils/price'
import { CATS } from './NewListingPage'
import styles from './AdminPage.module.css'

const TOKEN_KEY = 'kabarman_admin_token'

const num = (n) => Number(n || 0).toLocaleString('ru-RU')
const date = (d) => new Date(d).toLocaleDateString('ru-RU', { timeZone: 'Asia/Bishkek' })
const dateTime = (d) => new Date(d).toLocaleString('ru-RU', { timeZone: 'Asia/Bishkek', dateStyle: 'short', timeStyle: 'short' })
// "2026-12-23" -> "23.12"
const shortDay = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`
const priceOf = (l) => l.is_negotiable ? 'Договорная' : l.price ? fmtMoney(l) : 'Бесплатно'

function logout() {
  localStorage.removeItem(TOKEN_KEY)
  window.location.reload()
}

// An expired session goes back to the login form, any other error is shown to the user
function errorText(err) {
  if (err.response?.status === 401) { logout(); return '' }
  return err.response?.data?.error || 'Нет связи с сервером. Попробуйте ещё раз.'
}

function useLoad(load) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    setError('')
    return load().then(r => setData(r.data)).catch(e => setError(errorText(e)))
  }, [load])
  useEffect(() => { reload() }, [reload])
  return { data, setData, error, reload }
}

function State({ error, reload }) {
  if (!error) return <div className={styles.empty}>Загрузка...</div>
  return (
    <div className={styles.empty}>
      <p>{error}</p>
      <button className="btn btn-outline btn-sm" onClick={reload}>Повторить</button>
    </div>
  )
}

// ── Install on the phone ──────────────────────────────────
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
// iPadOS presents itself as a Mac, but has a touch screen
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

function InstallButton({ label = 'Установить на телефон' }) {
  const [installed, setInstalled] = useState(isInstalled)
  const [help, setHelp] = useState(false)
  useEffect(() => {
    const done = () => { setInstalled(true); setHelp(false) }
    window.addEventListener('appinstalled', done)
    return () => window.removeEventListener('appinstalled', done)
  }, [])
  if (installed) return null

  const install = async () => {
    const prompt = window.installPrompt
    if (!prompt) return setHelp(true)
    window.installPrompt = null // the browser allows using it only once
    try { await prompt.prompt() } catch { setHelp(true) }
  }

  return (
    <>
      <button type="button" className="btn btn-primary btn-sm" onClick={install}>{label}</button>
      {help && (
        <div className={styles.modalBack} onMouseDown={e => e.target === e.currentTarget && setHelp(false)}>
          <div className={styles.modal} role="dialog" aria-label="Как установить">
            <h3>Как установить на телефон</h3>
            {isApple() ? (
              <ol className={styles.steps}>
                <li>Откройте эту страницу в <b>Safari</b></li>
                <li>Нажмите <b>«Поделиться»</b>: квадрат со стрелкой вверх</li>
                <li>Прокрутите вниз и выберите <b>«На экран „Домой“»</b></li>
                <li>Нажмите <b>«Добавить»</b></li>
              </ol>
            ) : (
              <ol className={styles.steps}>
                <li>Откройте эту страницу на телефоне в <b>Chrome</b></li>
                <li>Нажмите меню <b>⋮</b> справа вверху</li>
                <li>Выберите <b>«Добавить на главный экран»</b> или <b>«Установить приложение»</b></li>
              </ol>
            )}
            <p className={styles.note}>Адрес страницы: kabarman.kg/admin. Если иконка «ТезТап Админ» уже есть на экране, ставить её ещё раз не нужно.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setHelp(false)}>Понятно</button>
          </div>
        </div>
      )}
    </>
  )
}

function LoginForm({ onLogin }) {
  const [form, setForm] = useState({ username: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      const r = await adminApi.login(form)
      localStorage.setItem(TOKEN_KEY, r.data.token)
      onLogin()
    } catch (err) {
      setError(err.response?.data?.error || 'Нет связи с сервером. Попробуйте ещё раз.')
    } finally { setLoading(false) }
  }

  return (
    <div className={styles.loginWrap}>
      <div className={styles.loginBox}>
        <div className={styles.loginLogo}>TEZTAP</div>
        <h2>Вход для администратора</h2>
        {error && <div className={styles.error}>{error}</div>}
        <form onSubmit={submit} className={styles.loginForm}>
          <input className="form-input" placeholder="Логин" autoComplete="username" autoCapitalize="none"
            value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} />
          <input className="form-input" type="password" placeholder="Пароль" autoComplete="current-password"
            value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
          <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
            {loading ? 'Вход...' : 'Войти'}
          </button>
        </form>
        <div className={styles.loginInstall}><InstallButton /></div>
      </div>
    </div>
  )
}

// ── Statistics ────────────────────────────────────────────
function Tile({ value, label }) {
  return (
    <div className={styles.tile}>
      <div className={styles.tileNum}>{num(value)}</div>
      <div className={styles.tileLabel}>{label}</div>
    </div>
  )
}

// One bar per day. The chosen day is written above the chart, so it works with a finger as well as a mouse
function DailyChart({ days }) {
  const [picked, setPicked] = useState(null)
  const max = Math.max(1, ...days.map(d => d.count))
  const current = days[picked ?? days.length - 1]
  return (
    <section className={styles.card}>
      <h3>Новые объявления по дням</h3>
      <p className={styles.chartValue}>
        <b>{num(current.count)}</b> {picked === null || picked === days.length - 1 ? 'сегодня' : `за ${shortDay(current.day)}`}
      </p>
      <div className={styles.chart} onMouseLeave={() => setPicked(null)}>
        <span className={styles.chartMax}>{num(max)}</span>
        {days.map((d, i) => (
          <button key={d.day} type="button" className={styles.barSlot}
            aria-label={`${shortDay(d.day)}: ${d.count}`}
            onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)} onClick={() => setPicked(i)}>
            <span className={`${styles.bar} ${i === (picked ?? days.length - 1) ? styles.barPicked : ''}`}
              style={{ height: `${(d.count / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className={styles.chartAxis}>
        <span>{shortDay(days[0].day)}</span>
        <span>{shortDay(days[Math.floor(days.length / 2)].day)}</span>
        <span>{shortDay(days[days.length - 1].day)}</span>
      </div>
    </section>
  )
}

function Bars({ title, note, rows, empty = 'Пока нет данных' }) {
  const max = Math.max(1, ...rows.map(r => r.count))
  return (
    <section className={styles.card}>
      <h3>{title}</h3>
      {note && <p className={styles.note}>{note}</p>}
      {rows.length === 0 && <p className={styles.note}>{empty}</p>}
      {rows.map(r => (
        <div key={r.key ?? r.name} className={styles.hRow}>
          <div className={styles.hText}>
            <span className={styles.hName}>{r.href
              ? <a href={r.href} target="_blank" rel="noreferrer">{r.name}</a>
              : r.name}</span>
            <span className={styles.hCount}>{r.detail && <small>{r.detail}</small>} {num(r.count)}</span>
          </div>
          <div className={styles.hTrack}><div className={styles.hBar} style={{ width: `${(r.count / max) * 100}%` }} /></div>
        </div>
      ))}
    </section>
  )
}

function StatsTab() {
  const { data: s, error, reload } = useLoad(adminApi.getStats)
  if (!s || error) return <State error={error} reload={reload} />
  const since = s.views.since ? `Считаем с ${date(s.views.since)}` : 'Подсчёт только начался'
  const contactsSince = s.contacts.since ? `Считаем с ${date(s.contacts.since)}` : 'Подсчёт только начался'
  return (
    <>
      <div className={styles.tiles}>
        <Tile value={s.active} label="Активных объявлений" />
        <Tile value={s.today} label="Новых сегодня" />
        <Tile value={s.yesterday} label="Новых вчера" />
        <Tile value={s.week} label="За 7 дней" />
        <Tile value={s.month} label="За 30 дней" />
        <Tile value={s.sellers} label="Продавцов (по номерам)" />
        <Tile value={s.users} label="Пользователей с аккаунтом" />
        <Tile value={s.users_today} label="Новых аккаунтов сегодня" />
        <Tile value={s.views.today} label="Просмотров сегодня" />
        <Tile value={s.views.month} label="Просмотров за 30 дней" />
        <Tile value={s.contacts.today} label="Обращений сегодня" />
        <Tile value={s.contacts.month} label="Обращений за 30 дней" />
      </div>
      <DailyChart days={s.daily} />
      <div className={styles.cards}>
        <Bars title="Категории" note="Активные объявления" rows={s.categories} />
        <Bars title="Области" note="Активные объявления" rows={s.oblasts} />
        <Bars title="Города и районы" note="Первые 10" rows={s.districts} />
        <Bars title="Самые просматриваемые" note={`За 30 дней. ${since}`}
          rows={s.top_views.map(l => ({ key: l.id, name: l.title, count: l.count, href: `/listings/${l.id}` }))} />
        <Bars title="Обращения к продавцам" note={`Нажатия на кнопки связи за 30 дней. ${contactsSince}`}
          rows={[['Позвонить', s.contacts.call], ['WhatsApp', s.contacts.whatsapp], ['Telegram', s.contacts.telegram]]
            .filter(([, count]) => count > 0).map(([name, count]) => ({ name, count }))} />
        <Bars title="Кому чаще звонят и пишут" note="За 30 дней"
          rows={s.top_contacts.map(l => ({ key: l.id, name: l.title, count: l.count, href: `/listings/${l.id}` }))} />
        <Bars title="Что ищут" note="За 30 дней" rows={s.searches} />
        <Bars title="Искали и не нашли" note="За 30 дней. Подсказка, каких объявлений не хватает" rows={s.not_found} />
        <Bars title="Переходы по ссылке на приложение" note="kabarman.kg/app за 30 дней"
          rows={s.clicks.map(c => ({
            name: c.src, count: c.count,
            detail: `Android ${c.android}, iPhone ${c.ios}${c.other ? `, компьютер ${c.other}` : ''}`,
          }))} />
      </div>
      <p className={styles.note}>
        Всего подано за всё время: {num(s.total)}. Установки смотрите в App Store Connect и Google Play Console.
      </p>
    </>
  )
}

// ── Listings ──────────────────────────────────────────────
const STATUSES = [['active', 'Активные'], ['hidden', 'Скрытые'], ['expired', 'Срок вышел'], ['all', 'Все']]

const HIDDEN = { owner: 'Снял владелец', deleted: 'Удалил владелец' }

function EditForm({ listing, onSaved, onClose }) {
  const [f, setF] = useState({
    title: listing.title || '', description: listing.description || '', category: listing.category || '',
    price: listing.price ?? '', is_negotiable: !!listing.is_negotiable, currency: listing.currency || 'KGS',
    contact_name: listing.contact_name || '', contact_phone: listing.contact_phone || '',
    contact_phone2: listing.contact_phone2 || '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const field = (key) => ({ value: f[key], onChange: e => setF(p => ({ ...p, [key]: e.target.value })) })
  const names = CATS.map(c => c.name)

  const save = async (e) => {
    e.preventDefault()
    if (!window.confirm('Сохранить изменения в объявлении?')) return
    setSaving(true); setError('')
    try {
      const r = await adminApi.updateListing(listing.id, f)
      onSaved(r.data)
    } catch (err) { setError(errorText(err)); setSaving(false) }
  }

  return (
    <div className={styles.modalBack} onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className={styles.modal} onSubmit={save}>
        <h3>Объявление #{listing.id}</h3>
        <label>Название<input className="form-input" {...field('title')} /></label>
        <label>Категория
          <select className="form-select" {...field('category')}>
            {!names.includes(f.category) && <option>{f.category}</option>}
            {names.map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>Описание<textarea className="form-input" rows={5} {...field('description')} /></label>
        <div className={styles.formRow}>
          <label>Цена<input className="form-input" inputMode="numeric" {...field('price')} /></label>
          <label>Валюта
            <select className="form-select" {...field('currency')}>
              <option value="KGS">сом</option><option value="USD">$</option>
            </select>
          </label>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={f.is_negotiable}
            onChange={e => setF(p => ({ ...p, is_negotiable: e.target.checked }))} /> Договорная
        </label>
        <label>Имя<input className="form-input" {...field('contact_name')} /></label>
        <div className={styles.formRow}>
          <label>Телефон<input className="form-input" type="tel" {...field('contact_phone')} /></label>
          <label>Второй телефон<input className="form-input" type="tel" {...field('contact_phone2')} /></label>
        </div>
        {error && <div className={styles.error}>{error}</div>}
        <div className={styles.actions}>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Сохраняем...' : 'Сохранить'}</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Отмена</button>
        </div>
      </form>
    </div>
  )
}

function ListingsTab() {
  const [input, setInput] = useState('')
  const [filter, setFilter] = useState({ q: '', status: 'active', category: '', page: 1 })
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const [editing, setEditing] = useState(null)
  const last = useRef(0)

  const load = useCallback(() => {
    const request = ++last.current
    setError('')
    adminApi.getListings(filter)
      .then(r => { if (request === last.current) setData(r.data) })
      .catch(e => { if (request === last.current) setError(errorText(e)) })
  }, [filter])
  useEffect(() => { load() }, [load])

  const change = (patch) => setFilter(f => ({ ...f, page: 1, ...patch }))

  const act = async (l, action, question) => {
    if (!window.confirm(question)) return
    setBusy(l.id)
    try {
      await adminApi.listingAction(l.id, action)
      load()
    } catch (e) { alert(errorText(e)) } finally { setBusy(null) }
  }

  const ban = async (l) => {
    const reason = window.prompt(`Заблокировать номер ${l.contact_phone}?\nВсе его объявления будут скрыты, новые подать нельзя.\n\nПричина:`)
    if (reason === null) return
    setBusy(l.id)
    try {
      const r = await adminApi.addBan({ phone: l.contact_phone, reason })
      alert(`Номер заблокирован. Скрыто объявлений: ${r.data.hidden}`)
      load()
    } catch (e) { alert(errorText(e)) } finally { setBusy(null) }
  }

  return (
    <>
      <form className={styles.filters} onSubmit={e => { e.preventDefault(); change({ q: input.trim() }) }}>
        <input className="form-input" type="search" placeholder="Название, телефон или #номер"
          value={input} onChange={e => { setInput(e.target.value); if (!e.target.value) change({ q: '' }) }} />
        <button className="btn btn-primary btn-sm">Найти</button>
        <select className="form-select" aria-label="Статус" value={filter.status} onChange={e => change({ status: e.target.value })}>
          {STATUSES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select className="form-select" aria-label="Категория" value={filter.category} onChange={e => change({ category: e.target.value })}>
          <option value="">Все категории</option>
          {CATS.map(c => <option key={c.name}>{c.name}</option>)}
        </select>
      </form>

      {(!data || error) ? <State error={error} reload={load} /> : (
        <>
          <p className={styles.note}>Найдено: {num(data.total)}</p>
          {data.listings.length === 0 && <div className={styles.empty}>Ничего не найдено</div>}
          {data.listings.map(l => (
            <article key={l.id} className={styles.item}>
              {l.photos?.[0]
                ? <img className={styles.photo} src={l.photos[0]} alt="" loading="lazy" />
                : <div className={styles.photo} />}
              <div className={styles.itemBody}>
                <div className={styles.itemTitle}>
                  {l.is_active && !l.is_expired
                    ? <a href={`/listings/${l.id}`} target="_blank" rel="noreferrer">{l.title}</a>
                    : l.title}
                  {!l.is_active && <span className={styles.tagHidden}>{HIDDEN[l.hidden_by] || 'Скрыто'}</span>}
                  {l.is_active && l.is_expired && <span className={styles.tagHidden}>Срок вышел</span>}
                </div>
                <div className={styles.meta}>
                  #{l.id} · {l.category} · {priceOf(l)} · {l.district_name || l.oblast_name || 'место не указано'}
                </div>
                <div className={styles.meta}>
                  <a href={`tel:${l.contact_phone}`}>{l.contact_phone}</a>{l.contact_name && ` · ${l.contact_name}`}
                </div>
                <div className={styles.meta}>
                  Подано {date(l.created_at)}{l.expires_at && `, до ${date(l.expires_at)}`} · просмотров {num(l.views)} · обращений {num(l.contacts)}
                  {l.reports > 0 && <b> · жалоб {l.reports}</b>}
                </div>
                <div className={styles.actions}>
                  <button disabled={busy === l.id} onClick={() => setEditing(l)}>Исправить</button>
                  {l.is_active
                    ? <button disabled={busy === l.id} onClick={() => act(l, 'hide', `Скрыть «${l.title}»? Его можно будет вернуть.`)}>Скрыть</button>
                    : l.hidden_by !== 'deleted' && <button disabled={busy === l.id} onClick={() => act(l, 'restore', `Вернуть «${l.title}»? Его снова увидят все.`)}>Вернуть</button>}
                  {l.is_active && !l.is_expired && <button disabled={busy === l.id} onClick={() => act(l, 'bump', `Поднять «${l.title}» на первое место в списке?`)}>Поднять</button>}
                  {l.is_active && <button disabled={busy === l.id}
                    onClick={() => act(l, 'extend', `Продлить «${l.title}» на 30 дней, считая с сегодня?`)}>Продлить</button>}
                  <button disabled={busy === l.id} className={styles.danger} onClick={() => ban(l)}>Заблокировать номер</button>
                </div>
              </div>
            </article>
          ))}
          {data.pages > 1 && (
            <div className={styles.pager}>
              <button className="btn btn-outline btn-sm" disabled={data.page <= 1}
                onClick={() => setFilter(f => ({ ...f, page: f.page - 1 }))}>Назад</button>
              <span>{data.page} из {data.pages}</span>
              <button className="btn btn-outline btn-sm" disabled={data.page >= data.pages}
                onClick={() => setFilter(f => ({ ...f, page: f.page + 1 }))}>Дальше</button>
            </div>
          )}
        </>
      )}
      {editing && <EditForm listing={editing} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load() }} />}
    </>
  )
}

// ── Reports ───────────────────────────────────────────────
const REPORT_TYPES = { listing: 'Жалоба на объявление', block: 'Пользователь заблокировал автора', provider: 'Жалоба на компанию' }

function ReportsTab({ onChange }) {
  const { data, error, reload } = useLoad(adminApi.getReports)
  const [busy, setBusy] = useState(null)
  if (!data || error) return <State error={error} reload={reload} />

  const act = async (r, action) => {
    const question = action === 'hide'
      ? `Скрыть «${r.title}»? Его можно будет вернуть.`
      : 'Отклонить жалобу? Объявление останется, а жалоба исчезнет из списка.'
    if (!window.confirm(question)) return
    setBusy(r.id)
    try {
      await adminApi.reportAction(r.id, action)
      await reload()
      onChange()
    } catch (e) { alert(errorText(e)) } finally { setBusy(null) }
  }

  if (data.length === 0) return <div className={styles.empty}>Новых жалоб нет</div>
  return data.map(r => (
    <article key={r.id} className={styles.item}>
      {r.photos?.[0] ? <img className={styles.photo} src={r.photos[0]} alt="" loading="lazy" /> : <div className={styles.photo} />}
      <div className={styles.itemBody}>
        <div className={styles.meta}>{REPORT_TYPES[r.type] || r.type} · {dateTime(r.created_at)}</div>
        <div className={styles.itemTitle}>
          {r.type === 'provider' ? `Компания #${r.target_id}`
            : <a href={`/listings/${r.target_id}`} target="_blank" rel="noreferrer">{r.title}</a>}
        </div>
        {r.reason && <div className={styles.reason}>Причина: {r.reason}</div>}
        {r.type !== 'provider' && <div className={styles.meta}>#{r.target_id} · {r.category} · {r.contact_phone}</div>}
        {r.description && <p className={styles.desc}>{r.description}</p>}
        <div className={styles.actions}>
          {r.type !== 'provider' && <button disabled={busy === r.id} className={styles.danger} onClick={() => act(r, 'hide')}>Скрыть объявление</button>}
          <button disabled={busy === r.id} onClick={() => act(r, 'dismiss')}>Отклонить жалобу</button>
        </div>
      </div>
    </article>
  ))
}

// ── Users ─────────────────────────────────────────────────
function UsersTab() {
  const [input, setInput] = useState('')
  const [filter, setFilter] = useState({ q: '', page: 1 })
  const load = useCallback(() => adminApi.getUsers(filter), [filter])
  const { data, error, reload } = useLoad(load)
  const [busy, setBusy] = useState(null)

  const act = async (u, action) => {
    const name = u.name || `#${u.id}`
    if (!window.confirm(action === 'block'
      ? `Заблокировать пользователя «${name}»? Все его объявления будут скрыты, войти и подать новые он не сможет.`
      : `Разблокировать «${name}»? Скрытые объявления сами не вернутся.`)) return
    setBusy(u.id)
    try {
      await adminApi.userAction(u.id, action)
      await reload()
    } catch (e) { alert(errorText(e)) } finally { setBusy(null) }
  }

  return (
    <>
      <form className={styles.filters} onSubmit={e => { e.preventDefault(); setFilter({ q: input.trim(), page: 1 }) }}>
        <input className="form-input" type="search" placeholder="Имя, телефон или почта" value={input}
          onChange={e => { setInput(e.target.value); if (!e.target.value) setFilter({ q: '', page: 1 }) }} />
        <button className="btn btn-primary btn-sm">Найти</button>
      </form>
      {(!data || error) ? <State error={error} reload={reload} /> : (
        <>
          <p className={styles.note}>Найдено: {num(data.total)}</p>
          {data.users.length === 0 && <div className={styles.empty}>{filter.q ? 'Никого не нашли' : 'Пока никто не зарегистрировался'}</div>}
          {data.users.map(u => (
            <article key={u.id} className={styles.item}>
              <div className={styles.itemBody}>
                <div className={styles.itemTitle}>
                  {u.name || 'Без имени'}{u.blocked_at && <span className={styles.tagHidden}>Заблокирован</span>}
                </div>
                <div className={styles.meta}>
                  #{u.id} · вход: {[u.telegram && 'Telegram', u.google && 'Google', u.apple && 'Apple'].filter(Boolean).join(', ')}
                </div>
                <div className={styles.meta}>
                  {u.phone ? <><a href={`tel:+${u.phone}`}>+{u.phone}</a> подтверждён</> : 'Номер не подтверждён'}
                  {u.email && ` · ${u.email}`}
                </div>
                <div className={styles.meta}>
                  Аккаунт с {date(u.created_at)} · объявлений {num(u.listings)}, активных {num(u.active)}
                </div>
                <div className={styles.actions}>
                  {u.blocked_at
                    ? <button disabled={busy === u.id} onClick={() => act(u, 'unblock')}>Разблокировать</button>
                    : <button disabled={busy === u.id} className={styles.danger} onClick={() => act(u, 'block')}>Заблокировать</button>}
                </div>
              </div>
            </article>
          ))}
          {data.pages > 1 && (
            <div className={styles.pager}>
              <button className="btn btn-outline btn-sm" disabled={data.page <= 1}
                onClick={() => setFilter(f => ({ ...f, page: f.page - 1 }))}>Назад</button>
              <span>{data.page} из {data.pages}</span>
              <button className="btn btn-outline btn-sm" disabled={data.page >= data.pages}
                onClick={() => setFilter(f => ({ ...f, page: f.page + 1 }))}>Дальше</button>
            </div>
          )}
        </>
      )}
    </>
  )
}

// ── Banned phones ─────────────────────────────────────────
function BansTab() {
  const { data, error, reload } = useLoad(adminApi.getBans)
  const [form, setForm] = useState({ phone: '', reason: '' })

  const add = async (e) => {
    e.preventDefault()
    if (!window.confirm(`Заблокировать ${form.phone}? Все его объявления будут скрыты.`)) return
    try {
      const r = await adminApi.addBan(form)
      setForm({ phone: '', reason: '' })
      alert(`Номер заблокирован. Скрыто объявлений: ${r.data.hidden}`)
      reload()
    } catch (err) { alert(errorText(err)) }
  }
  const remove = async (phone) => {
    if (!window.confirm(`Разблокировать 0${phone}? Скрытые объявления сами не вернутся.`)) return
    try { await adminApi.removeBan(phone); reload() } catch (err) { alert(errorText(err)) }
  }

  return (
    <>
      <form className={styles.filters} onSubmit={add}>
        <input className="form-input" type="tel" required placeholder="Номер, например 0555 123456"
          value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
        <input className="form-input" placeholder="Причина"
          value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
        <button className="btn btn-primary btn-sm">Заблокировать</button>
      </form>
      {(!data || error) ? <State error={error} reload={reload} /> : data.length === 0
        ? <div className={styles.empty}>Заблокированных номеров нет</div>
        : data.map(b => (
          <div key={b.phone} className={styles.line}>
            <div>
              <b>0{b.phone}</b>
              <div className={styles.meta}>{date(b.created_at)}{b.reason && ` · ${b.reason}`}</div>
            </div>
            <button className="btn btn-outline btn-sm" onClick={() => remove(b.phone)}>Разблокировать</button>
          </div>
        ))}
    </>
  )
}

// ── App versions ──────────────────────────────────────────
function SettingsTab() {
  const { data, setData, error, reload } = useLoad(adminApi.getSettings)
  const [message, setMessage] = useState('')
  if (!data || error) return <State error={error} reload={reload} />
  const field = (key) => ({ value: data[key] || '', onChange: e => { setMessage(''); setData(d => ({ ...d, [key]: e.target.value })) } })

  const save = async (e) => {
    e.preventDefault()
    if (!window.confirm(`Последняя версия ${data.latest_version}, минимальная ${data.min_version}. Она уже вышла в обоих магазинах?`)) return
    try {
      const r = await adminApi.saveSettings(data)
      setData(r.data)
      setMessage('Сохранено')
    } catch (err) { setMessage(errorText(err)) }
  }

  return (
    <form className={`${styles.card} ${styles.settings}`} onSubmit={save}>
      <h3>Обновление приложения</h3>
      <label>Последняя версия<input className="form-input" {...field('latest_version')} />
        <small>У кого версия старее, увидит предложение обновиться. Меняйте, когда новая версия вышла и в App Store, и в Google Play.</small>
      </label>
      <label>Минимальная версия<input className="form-input" {...field('min_version')} />
        <small>У кого версия старее, не сможет пользоваться приложением, пока не обновится. Меняйте только в крайнем случае.</small>
      </label>
      {message && <p role="status">{message}</p>}
      <div className={styles.actions}><button className="btn btn-primary btn-sm">Сохранить</button></div>
    </form>
  )
}

// ── AI ────────────────────────────────────────────────────
const dollars = (n) => `$${n.toFixed(n < 0.1 ? 4 : 2)}`

function AiTab() {
  const { data, setData, error, reload } = useLoad(adminApi.getAi)
  const [message, setMessage] = useState('')
  if (!data || error) return <State error={error} reload={reload} />
  const set = (key, value) => { setMessage(''); setData(d => ({ ...d, [key]: value })) }

  const save = async (e) => {
    e.preventDefault()
    try {
      const r = await adminApi.saveAi({ enabled: data.enabled, model: data.model, dailyLimit: data.dailyLimit })
      setData(r.data)
      setMessage('Сохранено')
    } catch (err) { setMessage(errorText(err)) }
  }

  return (
    <>
      <form className={`${styles.card} ${styles.settings}`} onSubmit={save}>
        <h3>Заполнение объявлений с ИИ</h3>
        {!data.has_key && <p className={styles.error}>В Railway нет ключа ANTHROPIC_API_KEY. Без него ИИ не работает.</p>}
        <p className={styles.meta}>Сегодня: {num(data.today)}. За месяц: {num(data.month)}, примерно {dollars(data.month_cost)} вместе с проверками.</p>
        <label className={styles.check}>
          <input type="checkbox" checked={data.enabled} onChange={e => set('enabled', e.target.checked)} /> Показывать кнопку «Заполнить с ИИ» в приложении
        </label>
        <label>Модель
          <select className="form-input" value={data.model} onChange={e => set('model', e.target.value)}>
            {data.models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label>Сколько раз в день на всех
          <input className="form-input" type="number" min="0" max="10000" value={data.dailyLimit} onChange={e => set('dailyLimit', e.target.value)} />
          <small>Когда лимит закончится, ИИ до завтра не сработает, объявления подаются как обычно. Одному человеку можно {data.user_limit} раз в день.</small>
        </label>
        {message && <p role="status">{message}</p>}
        <div className={styles.actions}><button className="btn btn-primary btn-sm">Сохранить</button></div>
      </form>
      <AiTest models={data.models} />
    </>
  )
}

// Compares what people wrote with what AI suggests. The listings do not change
function AiTest({ models }) {
  const [ids, setIds] = useState('')
  const [rows, setRows] = useState([])
  const [progress, setProgress] = useState('')

  const run = async (e) => {
    e.preventDefault()
    const list = [...new Set(ids.match(/\d+/g) || [])].slice(0, 30)
    setRows([])
    for (const [i, id] of list.entries()) {
      setProgress(`Проверяем ${i + 1} из ${list.length}...`)
      const results = await Promise.all(models.map(m =>
        adminApi.testAi(id, m.id).then(r => r.data).catch(err => ({ error: errorText(err) }))))
      setRows(r => [...r, { id, results }])
    }
    setProgress('')
  }
  const total = (i) => rows.reduce((n, r) => n + (r.results[i].cost || 0), 0)

  return (
    <div className={styles.card} style={{ marginTop: 14 }}>
      <h3>Проверить ИИ</h3>
      <p className={styles.note}>Введите номера объявлений через запятую, до 30. Сами объявления не изменятся.</p>
      <form className={styles.testForm} onSubmit={run}>
        <input className="form-input" value={ids} onChange={e => setIds(e.target.value)} placeholder="981, 973, 971" aria-label="Номера объявлений" />
        <button className="btn btn-primary btn-sm" disabled={!!progress || !/\d/.test(ids)}>Проверить</button>
      </form>
      {progress && <p role="status">{progress}</p>}
      {rows.map(({ id, results }) => {
        const listing = results.find(r => !r.error)
        return (
          <div key={id} className={styles.testRow}>
            {listing ? <img src={listing.photo} alt="" /> : <div />}
            <div>
              <div><b>№{id}. {listing?.title}</b> <span className={styles.meta}>{listing?.category}</span></div>
              {results.map((r, i) => (
                <div key={models[i].id} className={styles.testAnswer}>
                  <div className={styles.meta}>{models[i].name}{r.cost != null && ` · ${r.seconds.toFixed(1)} с · ${dollars(r.cost)}`}</div>
                  {r.error ? r.error : !r.suggestion ? 'Не понял, что на фото' : (
                    <>
                      <b>{r.suggestion.title}</b> <span className={styles.meta}>{r.suggestion.category}</span>
                      <div>{r.suggestion.description}</div>
                      {r.suggestion.ask.length > 0 && <div className={styles.meta}>Попросит дописать: {r.suggestion.ask.join(', ')}</div>}
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}
      {rows.length > 0 && !progress && <p className={styles.note}>Всего: {models.map((m, i) => `${m.name} ${dollars(total(i))}`).join(', ')}</p>}
    </div>
  )
}

function LogTab() {
  const { data, error, reload } = useLoad(adminApi.getLog)
  if (!data || error) return <State error={error} reload={reload} />
  if (data.length === 0) return <div className={styles.empty}>Действий пока не было</div>
  return data.map(r => (
    <div key={r.id} className={styles.line}>
      <div>
        <b>{r.username}</b>: {r.action} {r.target}
        <div className={styles.meta}>{dateTime(r.created_at)}{r.details && ` · ${r.details}`}</div>
      </div>
    </div>
  ))
}

// ── Page ──────────────────────────────────────────────────
const TABS = [
  ['stats', 'Статистика'], ['listings', 'Объявления'], ['reports', 'Жалобы'],
  ['users', 'Пользователи'], ['bans', 'Блокировки'], ['ai', 'ИИ'], ['settings', 'Настройки'], ['log', 'Журнал'],
]

function Dashboard() {
  const [tab, setTab] = useState('stats')
  const [reports, setReports] = useState(0)
  const countReports = useCallback(() => {
    adminApi.getReports().then(r => setReports(r.data.length)).catch(errorText)
  }, [])
  useEffect(() => { countReports() }, [countReports])

  return (
    <div className={styles.dash}>
      <header className={styles.dashHeader}>
        <div className={styles.dashLogo}>TEZTAP</div>
        <div className={styles.headerButtons}>
          <InstallButton label="Установить" />
          <button onClick={logout} className="btn btn-outline btn-sm">Выйти</button>
        </div>
      </header>
      <nav className={styles.tabs}>
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} aria-current={tab === key ? 'page' : undefined}
            className={tab === key ? styles.tabActive : styles.tab}>
            {label}{key === 'reports' && reports > 0 && <span className={styles.badge}>{reports}</span>}
          </button>
        ))}
      </nav>
      <main className={styles.main}>
        {tab === 'stats' && <StatsTab />}
        {tab === 'listings' && <ListingsTab />}
        {tab === 'reports' && <ReportsTab onChange={countReports} />}
        {tab === 'users' && <UsersTab />}
        {tab === 'bans' && <BansTab />}
        {tab === 'ai' && <AiTab />}
        {tab === 'settings' && <SettingsTab />}
        {tab === 'log' && <LogTab />}
      </main>
    </div>
  )
}

export default function AdminPage() {
  const [auth, setAuth] = useState(!!localStorage.getItem(TOKEN_KEY))
  useEffect(() => {
    const previous = document.title
    document.title = 'ТезТап: админка'
    // Keep the admin panel out of search engines
    const meta = document.createElement('meta')
    meta.name = 'robots'; meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => { document.title = previous; meta.remove() }
  }, [])
  if (!auth) return <LoginForm onLogin={() => setAuth(true)} />
  return <Dashboard />
}
