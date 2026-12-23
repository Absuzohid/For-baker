import { useMemo, useState } from 'react'
import LoginPage from './LoginPage.jsx'

const STORAGE_KEY = 'nonXisoblagichV1'
const ACCOUNTS_STORAGE_KEY = 'nonXisoblagichReactAccountsV1'
const ACTIVE_ACCOUNT_KEY = 'nonXisoblagichReactActiveAccountV1'
const DEFAULT_BREAD_PRICE = 4500
const UZBEK_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
]

function localToday() {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60000
  return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

function normalizeRecords(records, defaultPrice) {
  return records.map((record) => ({
    ...record,
    distributions: (record.distributions || []).map((item) => {
      const days = Number.isInteger(item.days) && item.days > 0 ? item.days : 1
      const price = item.price === undefined || item.price === null ? defaultPrice : item.price
      return {
        ...item,
        days,
        price,
        total: Number.isFinite(item.total) && item.price !== undefined && item.price !== null
          ? item.total
          : item.quantity * days * price,
      }
    }),
  }))
}

function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (!saved?.records || !Array.isArray(saved.records)) return []
    const savedPrice = Number(saved.breadPrice)
    const defaultPrice = Number.isSafeInteger(savedPrice) && savedPrice > 0 ? savedPrice : DEFAULT_BREAD_PRICE
    return normalizeRecords(saved.records, defaultPrice)
  } catch {
    return []
  }
}

function loadBreadPrice() {
  return DEFAULT_BREAD_PRICE
}

function loadAccounts() {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNTS_STORAGE_KEY))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function loadActiveAccount() {
  const phone = localStorage.getItem(ACTIVE_ACCOUNT_KEY)
  return loadAccounts().find((account) => account.phone === phone) || null
}

const INITIAL_ACCOUNT = loadActiveAccount()

function normalizeName(value) {
  return value.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('uz')
}

function normalizePhone(value) {
  return value.normalize('NFKC').replace(/[^\d+]/g, '')
}

function isValidPhone(phone) {
  const digits = phone.replace(/\D/g, '')
  return /^\+?\d+$/.test(phone) && digits.length >= 7 && digits.length <= 15
}

async function hashPassword(password, salt) {
  if (!crypto.subtle) throw new Error('Bu qurilmada parolni xavfsiz tekshirish imkoni yoq.')
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const digest = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    hash: 'SHA-256',
    salt,
    iterations: 150000,
  }, key, 256)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function createPasswordSalt() {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(salt, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function saltBytes(value) {
  return Uint8Array.from(value.match(/.{2}/g), (byte) => Number.parseInt(byte, 16))
}

function loadPayments() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return saved?.payments && Array.isArray(saved.payments) ? saved.payments : []
  } catch {
    return []
  }
}

function formatNumber(value) {
  return new Intl.NumberFormat('uz-UZ').format(Number(value) || 0)
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return dateString
  return `${date.getDate()}-${UZBEK_MONTHS[date.getMonth()]}, ${date.getFullYear()}-yil`
}

function shiftDate(dateString, dayOffset) {
  const date = new Date(`${dateString}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return null
  date.setDate(date.getDate() + dayOffset)
  if (!Number.isFinite(date.getTime())) return null
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function shopBalanceThroughDate(records, payments, shop, date, inclusive = true) {
  const matchesDate = (itemDate) => inclusive ? itemDate <= date : itemDate < date
  const key = shop.toLocaleLowerCase('uz')
  const charges = records
    .filter((record) => matchesDate(record.date))
    .flatMap((record) => record.distributions)
    .filter((item) => item.shop.toLocaleLowerCase('uz') === key)
    .reduce((sum, item) => sum + item.total, 0)
  const paid = payments
    .filter((payment) => matchesDate(payment.date) && payment.shop.toLocaleLowerCase('uz') === key)
    .reduce((sum, payment) => sum + payment.amount, 0)
  return charges - paid
}

function App() {
  const [accounts, setAccounts] = useState(loadAccounts)
  const [user, setUser] = useState(INITIAL_ACCOUNT)
  const [records, setRecords] = useState(() => INITIAL_ACCOUNT
    ? normalizeRecords(INITIAL_ACCOUNT.records || loadRecords(), INITIAL_ACCOUNT.breadPrice || DEFAULT_BREAD_PRICE)
    : loadRecords())
  const [payments, setPayments] = useState(() => INITIAL_ACCOUNT?.payments || loadPayments())
  const [breadPrice, setBreadPrice] = useState(() => INITIAL_ACCOUNT?.breadPrice || loadBreadPrice())
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [activeTab, setActiveTab] = useState('calculate')
  const [selectedDate, setSelectedDate] = useState(localToday)
  const [totalBread, setTotalBread] = useState('')
  const [shopInputs, setShopInputs] = useState(() => Array.from({ length: 4 }, () => ({ shop: '', quantity: '' })))
  const [calculatorShop, setCalculatorShop] = useState('')
  const [requestedDays, setRequestedDays] = useState('1')
  const [shopSearch, setShopSearch] = useState('')
  const [paymentAmounts, setPaymentAmounts] = useState({})
  const [toast, setToast] = useState('')

  const record = records.find((item) => item.date === selectedDate)

  const distributed = record
    ? record.distributions.reduce((sum, item) => sum + item.quantity * item.days, 0)
    : 0
  const dailyTotal = record
    ? record.distributions.reduce((sum, item) => sum + item.total, 0)
    : 0
  const calculatedBreadPreview = record
    ? record.distributions.reduce((sum, item) => sum + item.quantity * item.days, 0)
    : 0
  const previousDebtTotal = useMemo(() => {
    const shopNames = new Set([
      ...records.flatMap((day) => day.distributions.map((item) => item.shop)),
      ...payments.map((payment) => payment.shop),
    ])
    return Array.from(shopNames).reduce((sum, shop) => (
      sum + Math.max(shopBalanceThroughDate(records, payments, shop, selectedDate, false), 0)
    ), 0)
  }, [records, payments, selectedDate])
  const paidOnSelectedDate = payments
    .filter((payment) => payment.date === selectedDate)
    .reduce((sum, payment) => sum + payment.amount, 0)
  const calculatedTotalPreview = record
    ? record.distributions.reduce((sum, item) => sum + item.total, 0)
    : 0

  const shopTotals = useMemo(() => {
    const totals = new Map()
    records.forEach((day) => {
      day.distributions.forEach((item) => {
        const current = totals.get(item.shop) || { quantity: 0, total: 0, paid: 0, distributions: 0, unpriced: 0 }
        current.quantity += item.quantity * item.days
        current.total += item.total
        current.distributions += 1
        if (item.price === undefined || item.price === null) current.unpriced += 1
        totals.set(item.shop, current)
      })
    })
    payments.forEach((payment) => {
      const current = totals.get(payment.shop) || { quantity: 0, total: 0, paid: 0, distributions: 0, unpriced: 0 }
      current.paid += payment.amount
      totals.set(payment.shop, current)
    })
    return Array.from(totals.entries())
      .map(([name, info]) => [name, { ...info, balance: info.total - info.paid }])
      .filter(([name]) => name.toLowerCase().includes(shopSearch.trim().toLowerCase()))
      .sort(([a], [b]) => a.localeCompare(b, 'uz'))
  }, [records, payments, shopSearch])

  const shopNames = useMemo(() => {
    return Array.from(new Set(records.flatMap((day) => day.distributions.map((item) => item.shop))))
  }, [records])

  const selectedCalculatorShop = shopNames.includes(calculatorShop) ? calculatorShop : (shopNames[0] || '')
  const requestedDaysNumber = Number(requestedDays)
  const requestedDaysValid = Number.isSafeInteger(requestedDaysNumber) && requestedDaysNumber > 0
  const calculationStartDate = requestedDaysValid
    ? shiftDate(selectedDate, 1 - requestedDaysNumber)
    : null
  const calculatorDailyEntries = useMemo(() => {
    const normalizedShop = selectedCalculatorShop.toLocaleLowerCase('uz')
    if (!normalizedShop || !calculationStartDate) return []
    return records
      .filter((day) => day.date >= calculationStartDate && day.date <= selectedDate)
      .map((day) => ({
        date: day.date,
        quantity: day.distributions
          .filter((item) => item.shop.toLocaleLowerCase('uz') === normalizedShop)
          .reduce((sum, item) => sum + item.quantity, 0),
      }))
      .filter((day) => day.quantity > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
  }, [records, selectedCalculatorShop, selectedDate, calculationStartDate])

  const calculatorBreadCount = calculatorDailyEntries.reduce((sum, day) => sum + day.quantity, 0)
  const calculatorTotal = calculationStartDate
    ? calculatorBreadCount * breadPrice
    : null
  const calculatorTotalIsSafe = calculatorTotal !== null && Number.isSafeInteger(calculatorTotal)

  function persist(nextRecords, nextPayments = payments, nextBreadPrice = breadPrice) {
    if (!user) {
      showToast('Avval hisobingizga kiring.')
      return
    }

    setRecords(nextRecords)
    setPayments(nextPayments)
    setBreadPrice(nextBreadPrice)
    const updatedAccount = {
      ...user,
      records: nextRecords,
      payments: nextPayments,
      breadPrice: nextBreadPrice,
    }
    const nextAccounts = accounts.map((account) => account.phone === user.phone ? updatedAccount : account)
    setUser(updatedAccount)
    setAccounts(nextAccounts)
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(nextAccounts))
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, updatedAccount.phone)
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      records: nextRecords,
      payments: nextPayments,
      breadPrice: nextBreadPrice,
    }))
  }

  function showToast(message) {
    setToast(message)
    window.clearTimeout(showToast.timer)
    showToast.timer = window.setTimeout(() => setToast(''), 2600)
  }

  async function authenticate({ firstName: enteredFirstName, phone: enteredPhone, password, createAccount }) {
    const firstName = enteredFirstName.trim().replace(/\s+/g, ' ')
    if (!normalizeName(firstName)) {
      setAuthMessage('Ismingizni kiriting.')
      return
    }
    const suppliedPhone = normalizePhone(enteredPhone)
    if (!isValidPhone(suppliedPhone)) {
      setAuthMessage('Telefon raqamini 7 dan 15 tagacha raqam bilan kiriting.')
      return
    }
    if (createAccount && password.length < 6) {
      setAuthMessage('Parol kamida 6 ta belgidan iborat bolsin.')
      return
    }

    setAuthBusy(true)
    setAuthMessage('')
    try {
      const digestSalt = createPasswordSalt()
      const digest = await hashPassword(password, saltBytes(digestSalt))
      if (createAccount) {
        if (accounts.some((account) => account.phone === suppliedPhone)) {
          setAuthMessage('Bu telefon raqamiga hisob avval yaratilgan. Mavjud hisobga kiring.')
          return
        }
        const legacyData = accounts.length ? null : (() => {
          try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY))
          } catch {
            return null
          }
        })()
        const account = {
          firstName,
          phone: suppliedPhone,
          passwordSalt: digestSalt,
          passwordHash: digest,
          records: normalizeRecords(Array.isArray(legacyData?.records) ? legacyData.records : [], DEFAULT_BREAD_PRICE),
          payments: Array.isArray(legacyData?.payments) ? legacyData.payments : [],
          breadPrice: DEFAULT_BREAD_PRICE,
        }
        const nextAccounts = [...accounts, account]
        setAccounts(nextAccounts)
        setUser(account)
        setRecords(account.records)
        setPayments(account.payments)
        setBreadPrice(account.breadPrice)
        localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(nextAccounts))
        localStorage.setItem(ACTIVE_ACCOUNT_KEY, account.phone)
        setAuthMessage('')
      } else {
        const account = accounts.find((item) => item.phone === suppliedPhone)
        const enteredHash = account?.passwordSalt
          ? await hashPassword(password, saltBytes(account.passwordSalt))
          : ''
        if (!account || normalizeName(account.firstName) !== normalizeName(firstName) || account.passwordHash !== enteredHash) {
          setAuthMessage('Ism, telefon raqami yoki parol mos kelmadi.')
          return
        }
        setUser(account)
        setRecords(normalizeRecords(account.records || [], account.breadPrice || DEFAULT_BREAD_PRICE))
        setPayments(account.payments || [])
        setBreadPrice(account.breadPrice || DEFAULT_BREAD_PRICE)
        localStorage.setItem(ACTIVE_ACCOUNT_KEY, account.phone)
      }
    } catch (error) {
      console.error('Hisobga kirishda xatolik:', error)
      setAuthMessage(error.message || 'Hisobga kirib bolmadi.')
    } finally {
      setAuthBusy(false)
    }
  }

  function signOut() {
    localStorage.removeItem(ACTIVE_ACCOUNT_KEY)
    setUser(null)
    setRecords([])
    setPayments([])
    setBreadPrice(DEFAULT_BREAD_PRICE)
  }

  function openDate(date) {
    setSelectedDate(date)
    updateRecordFields(records, date)
  }

  function changeDate(date) {
    setSelectedDate(date)
    updateRecordFields(records, date)
  }

  function saveBread() {
    const value = Number(totalBread)
    if (!Number.isInteger(value) || value < 0) {
      showToast('Iltimos, non sonini togri kiriting.')
      return
    }
    const existing = records.find((item) => item.date === selectedDate)
    const nextRecord = existing
      ? { ...existing, totalBread: value }
      : { date: selectedDate, totalBread: value, distributions: [] }
    const nextRecords = existing
      ? records.map((item) => item.date === selectedDate ? nextRecord : item)
      : [...records, nextRecord].sort((a, b) => b.date.localeCompare(a.date))
    persist(nextRecords)
    showToast('Tayyorlangan nonlar soni saqlandi.')
  }

  function submitDistribution(event) {
    event.preventDefault()
    const entries = shopInputs.map((item, index) => ({
      row: index + 1,
      shop: item.shop.trim().replace(/\s+/g, ' '),
      quantityText: item.quantity.trim(),
      quantity: Number(item.quantity),
    }))
    const incomplete = entries.find((item) => (item.shop && !item.quantityText) || (!item.shop && item.quantityText))
    if (incomplete) return showToast(`${incomplete.row}-qatorga dokon nomi va non sonini kiriting.`)
    const filledEntries = entries.filter((item) => item.shop && item.quantityText)
    if (!filledEntries.length) return showToast('Kamida bitta dokon va non sonini kiriting.')
    if (filledEntries.some((item) => !Number.isInteger(item.quantity) || item.quantity <= 0)) {
      return showToast('Har bir dokon uchun non sonini togri kiriting.')
    }

    const normalizedNames = filledEntries.map((item) => item.shop.toLocaleLowerCase('uz'))
    if (new Set(normalizedNames).size !== normalizedNames.length) {
      return showToast('Bir dokon nomini faqat bitta qatorda kiriting.')
    }

    const existing = records.find((item) => item.date === selectedDate)
    const currentRecord = existing || { date: selectedDate, totalBread: 0, distributions: [] }
    const alreadyDistributed = filledEntries.reduce((sum, item) => sum + item.quantity, 0)
    if (currentRecord.totalBread > 0 && alreadyDistributed > currentRecord.totalBread) {
      if (!window.confirm('Berilayotgan nonlar tayyorlangan jami sondan oshib ketmoqda. Baribir qoshilsinmi?')) return
    }

    const previousByShop = new Map(currentRecord.distributions.map((item) => [item.shop.toLocaleLowerCase('uz'), item]))
    const nextDistributions = filledEntries.map((entry) => {
      const previous = previousByShop.get(entry.shop.toLocaleLowerCase('uz'))
      const days = previous?.days || 1
      const price = previous?.price ?? breadPrice
      return {
        id: previous?.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        shop: entry.shop,
        quantity: entry.quantity,
        days,
        price,
        total: price === null ? 0 : entry.quantity * days * price,
      }
    })
    const nextRecord = { ...currentRecord, distributions: nextDistributions }
    const nextRecords = existing
      ? records.map((day) => day.date === selectedDate ? nextRecord : day)
      : [...records, nextRecord].sort((a, b) => b.date.localeCompare(a.date))
    persist(nextRecords)
    showToast('Dokonlar uchun non sonlari saqlandi.')
  }

  function recordPayment(shop) {
    const amount = Number(paymentAmounts[shop])
    const balanceAtDate = shopBalanceThroughDate(records, payments, shop, selectedDate)
    if (!Number.isInteger(amount) || amount <= 0) {
      showToast('Tolov summasini togri kiriting.')
      return
    }
    if (balanceAtDate <= 0) {
      showToast('Bu dokonning tolanmagan qarzi yoq.')
      return
    }
    if (amount > balanceAtDate) {
      showToast(`Tolov qoldiq qarzdan oshmasin: ${formatNumber(balanceAtDate)} so'm.`)
      return
    }
    const payment = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      date: selectedDate,
      shop,
      amount,
    }
    persist(records, [...payments, payment])
    setPaymentAmounts((current) => ({ ...current, [shop]: '' }))
    showToast(`${shop} dokonidan ${formatNumber(amount)} so'm tolov saqlandi.`)
  }

  function deleteDistribution(id) {
    if (!window.confirm('Bu qoshilgan nonlar malumoti ochirilsinmi?')) return
    const nextRecord = {
      ...record,
      distributions: record.distributions.filter((item) => item.id !== id),
    }
    persist(records.map((item) => item.date === selectedDate ? nextRecord : item))
    showToast('Malumot ochirildi.')
  }

  function clearAll() {
    if (!window.confirm('Hamma kunlar va dokonlar boyicha barcha malumotlar butunlay ochirilsinmi?')) return
    if (!window.confirm('Oxirgi tasdiq: barcha saqlangan malumotlar qaytarib bolmaydi. Ochiraymi?')) return
    persist([], [])
    showToast('Barcha malumotlar ochirildi.')
  }

  function exportData() {
    const blob = new Blob([JSON.stringify({ records, payments, breadPrice }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `non-hisobi-${localToday()}.json`
    link.click()
    URL.revokeObjectURL(url)
    showToast('Zaxira nusxa tayyorlandi.')
  }

  function importData(event) {
    const file = event.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result)
        if (!imported?.records || !Array.isArray(imported.records)
          || (imported.payments !== undefined && !Array.isArray(imported.payments))) {
          throw new Error('Noto‘g‘ri fayl')
        }
        if (!window.confirm('Joriy malumotlar fayldagi malumotlar bilan almashtirilsinmi?')) return
        const importedPrice = DEFAULT_BREAD_PRICE
        persist(normalizeRecords(imported.records, importedPrice), imported.payments || [], importedPrice)
        showToast('Zaxira nusxa tiklandi.')
      } catch {
        showToast('Bu zaxira nusxa fayli emas.')
      } finally {
        event.target.value = ''
      }
    }
    reader.readAsText(file)
  }

  if (!user) {
    return (
      <LoginPage
        busy={authBusy}
        message={authMessage}
        onAuthenticate={authenticate}
      />
    )
  }

  return (
    <>
      <header className="app-header">
        <div>
          <p className="eyebrow">Kunlik hisob</p>
          <h1>Non xisoblagich</h1>
        </div>
        <div className="header-actions">
          <span className="sync-status" role="status">{user.firstName} · {user.phone}</span>
          <button className="secondary-button" type="button" onClick={() => changeDate(localToday())}>Bugungi sana</button>
          <button className="secondary-button" type="button" onClick={signOut}>Hisobdan chiqish</button>
        </div>
      </header>

      <main>
        <nav className="tabs" aria-label="Bosh menyu">
          <button className={`tab ${activeTab === 'register' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('register')}>Hisobga olish</button>
          <button className={`tab ${activeTab === 'shops' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('shops')}>Dokonlar</button>
          <button className={`tab ${activeTab === 'calculate' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('calculate')}>Hisoblash</button>
          <button className={`tab ${activeTab === 'history' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('history')}>Tarix</button>
        </nav>

        {activeTab === 'register' && (
          <section className="tab-panel active">
            <div className="date-row">
              <label htmlFor="recordDate">Sana</label>
              <input id="recordDate" type="date" value={selectedDate} onChange={(event) => changeDate(event.target.value)} />
            </div>

            <article className="card">
              <h2>Bir kunda tayyorlangan nonlar</h2>
              <div className="field">
                <label htmlFor="totalBread">Jami non soni</label>
                <input id="totalBread" type="number" min="0" step="1" inputMode="numeric" placeholder="Masalan: 500" value={totalBread} onChange={(event) => setTotalBread(event.target.value)} />
              </div>
              <button className="primary-button" type="button" onClick={saveBread}>Saqlash</button>
            </article>

            <article className="card">
              <h2>Bugun 4 ta dokon uchun</h2>
              <form onSubmit={submitDistribution}>
                <div className="shop-entry-list">
                  {shopInputs.map((item, index) => (
                    <div className="shop-entry-row" key={index}>
                      <span className="shop-entry-number">{index + 1}</span>
                      <div className="field">
                        <label htmlFor={`shop-name-${index}`}>Dokon nomi</label>
                        <input
                          id={`shop-name-${index}`}
                          type="text"
                          list="shopSuggestions"
                          autoComplete="off"
                          placeholder="Masalan: Markaziy dokon"
                          value={item.shop}
                          onChange={(event) => setShopInputs((current) => current.map((shop, row) => (
                            row === index ? { ...shop, shop: event.target.value } : shop
                          )))}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={`shop-count-${index}`}>Nechta non</label>
                        <input
                          id={`shop-count-${index}`}
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          placeholder="Masalan: 100"
                          value={item.quantity}
                          onChange={(event) => setShopInputs((current) => current.map((shop, row) => (
                            row === index ? { ...shop, quantity: event.target.value } : shop
                          )))}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <datalist id="shopSuggestions">
                  {shopNames.map((name) => <option key={name} value={name} />)}
                </datalist>
                <button className="primary-button" type="submit">Saqlash</button>
              </form>
            </article>

            <article className="card">
              <div className="card-heading">
                <h2>Bu kundagi berilgan nonlar</h2>
                <button className="secondary-button small" type="button" onClick={() => window.print()}>Chop etish</button>
              </div>
              <div className="list">
                {!record?.distributions.length ? (
                  <div className="empty">Bu kunda dokonlarga non berilmagan.</div>
                ) : record.distributions.map((item) => (
                  <div className="list-item" key={item.id}>
                    <div>
                      <strong>{item.shop}</strong>
                      <div className="details">{formatNumber(item.quantity)} ta non</div>
                    </div>
                    <div className="item-actions">
                      <button className="delete-button" type="button" onClick={() => deleteDistribution(item.id)}>Ochirish</button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="summary">
                <div className="summary-box">Jami tayyorlangan<strong>{formatNumber(record?.totalBread || 0)} ta</strong></div>
                <div className="summary-box">Dokonlarga berilgan<strong>{formatNumber(distributed)} ta</strong></div>
                <div className="summary-box">Qolgan (sana jami)<strong>{formatNumber(Math.max((record?.totalBread || 0) - distributed, 0))} ta</strong></div>
                <div className="summary-box summary-full">Umumiy pul<strong>{formatNumber(dailyTotal)} so'm</strong></div>
              </div>
            </article>
          </section>
        )}

        {activeTab === 'shops' && (
          <section className="tab-panel active">
            <article className="card">
              <h2>Dokonlar boyicha umumiy hisob</h2>
              <p className="muted">Bu yerda tanlangan kun emas, barcha saqlangan kunlar boyicha har bir dokon olgan jami non va jami qarz ko‘rsatiladi. Dokon qidiruvi orqali kerakli dokon hisobini topishingiz mumkin.</p>
              <div className="date-row">
                <label htmlFor="paymentDate">Tolov sanasi</label>
                <input id="paymentDate" type="date" value={selectedDate} onChange={(event) => changeDate(event.target.value)} />
              </div>
              <div className="field search-field">
                <label htmlFor="shopSearch">Dokon qidirish</label>
                <input id="shopSearch" type="search" placeholder="Dokan nomini yozing" value={shopSearch} onChange={(event) => setShopSearch(event.target.value)} />
              </div>
              <div className="list">
                {!shopTotals.length ? (
                  <div className="empty">Dokan malumotlari topilmadi.</div>
                ) : shopTotals.map(([name, info]) => (
                  <div className="list-item" key={name}>
                    <div>
                      <strong>{name}</strong>
                      <div className="details">
                        {formatNumber(info.quantity)} ta non · {info.distributions} ta berish
                        <br />Jami hisob: {formatNumber(info.total)} so'm · Tolangan: {formatNumber(info.paid)} so'm
                        <br /><strong>Qoldiq qarz: {formatNumber(info.balance)} so'm</strong>
                        {info.unpriced > 0 && <><br /><span className="warning-text">{info.unpriced} ta berishda narx hali kiritilmagan.</span></>}
                      </div>
                    </div>
                    <div className="payment-entry">
                      {info.balance > 0 ? (
                        <>
                          <label htmlFor={`payment-${name}`}>Tolov summasi (so'm)</label>
                          <div className="payment-controls">
                            <input
                              id={`payment-${name}`}
                              type="number"
                              min="1"
                              step="1"
                              inputMode="numeric"
                              placeholder="Qisman yoki toliq"
                              value={paymentAmounts[name] || ''}
                              onChange={(event) => setPaymentAmounts((current) => ({ ...current, [name]: event.target.value }))}
                            />
                            <button className="primary-button small" type="button" onClick={() => recordPayment(name)}>Tolovni saqlash</button>
                          </div>
                        </>
                      ) : <span className="paid-label">Qarzi yoq</span>}
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>
        )}

        {activeTab === 'calculate' && (
          <section className="tab-panel active">
            <article className="card">
              <h2>Hisoblash paneli</h2>
              <div className="date-row">
                <label htmlFor="calculateDate">Hisob sana</label>
                <input
                  id="calculateDate"
                  type="date"
                  value={selectedDate}
                  onChange={(event) => changeDate(event.target.value)}
                />
              </div>

              <div className="summary calculate-summary">
                <div className="summary-box">Bugun tayyorlandi<strong>{formatNumber(record?.totalBread || 0)} ta</strong></div>
                <div className="summary-box">Dokonlarga berildi<strong>{formatNumber(calculatedBreadPreview)} ta</strong></div>
                <div className="summary-box">Qoldi<strong>{formatNumber(Math.max((record?.totalBread || 0) - calculatedBreadPreview, 0))} ta</strong></div>
                <div className="summary-box">Avvalgi qarz<strong>{formatNumber(previousDebtTotal)} so'm</strong></div>
                <div className="summary-box">Bugungi hisob<strong>{formatNumber(calculatedTotalPreview)} so'm</strong></div>
                <div className="summary-box summary-full">Jami qoldiq qarz<strong>{formatNumber(Math.max(previousDebtTotal + calculatedTotalPreview - paidOnSelectedDate, 0))} so'm</strong></div>
              </div>
            </article>

            <article className="card">
              <h2>Dokon va kunlar boyicha hisoblash</h2>
              <p className="muted">Dastur tanlangan dokonning har bir kundagi saqlangan non sonlarini jamlaydi. Narx doimiy saqlanadi: {formatNumber(breadPrice)} so'm.</p>
              <div className="form-grid calculator-form">
                <div className="field">
                  <label htmlFor="calculatorShop">Dokonni tanlang</label>
                  <select
                    id="calculatorShop"
                    value={selectedCalculatorShop}
                    onChange={(event) => setCalculatorShop(event.target.value)}
                    disabled={!shopNames.length}
                  >
                    {!shopNames.length && <option value="">Dokonlar hali yoq</option>}
                    {shopNames.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="requestedDays">Necha kunlik non</label>
                  <input
                    id="requestedDays"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={requestedDays}
                    onChange={(event) => setRequestedDays(event.target.value)}
                  />
                </div>
              </div>
              {!selectedCalculatorShop ? (
                <div className="empty">Hisoblash uchun avval dokonlarga non yozing.</div>
              ) : !calculationStartDate ? (
                <div className="empty">Kun sonini 1 yoki undan katta butun son qilib kiriting.</div>
              ) : (
                <div className="calculator-result">
                  <div>
                    <span>Hisob oraligi</span>
                    <strong>{formatDate(calculationStartDate)} — {formatDate(selectedDate)}</strong>
                    <small>{formatNumber(requestedDaysNumber)} kun</small>
                  </div>
                  <div className="calculator-day-list">
                    <span>Har kunlik saqlangan nonlar</span>
                    {calculatorDailyEntries.length ? calculatorDailyEntries.map((day) => (
                      <span key={day.date}>{formatDate(day.date)}: {formatNumber(day.quantity)} ta</span>
                    )) : <span>Bu oraliqda non berilmagan.</span>}
                    {requestedDaysNumber > calculatorDailyEntries.length && (
                      <small>{formatNumber(requestedDaysNumber - calculatorDailyEntries.length)} kunlik yozuv yoq, ular 0 ta deb olindi.</small>
                    )}
                  </div>
                  <div className="calculator-total">
                    <span>Jami: {formatNumber(calculatorBreadCount)} ta × {formatNumber(breadPrice)} so'm</span>
                    <strong>{calculatorTotalIsSafe ? `${formatNumber(calculatorTotal)} so'm` : 'Hisob juda katta'}</strong>
                  </div>
                </div>
              )}
            </article>

            <article className="card">
              <h2>Tanlangan kundagi hisoblar</h2>
              <div className="list">
                {!record?.distributions.length ? (
                  <div className="empty">Bu sana uchun dokonlarga non yozilmagan.</div>
                ) : (
                  record.distributions.map((item) => {
                    const previousBalance = Math.max(shopBalanceThroughDate(records, payments, item.shop, selectedDate, false), 0)
                    const paidToday = payments
                      .filter((payment) => payment.date === selectedDate && payment.shop.toLocaleLowerCase('uz') === item.shop.toLocaleLowerCase('uz'))
                      .reduce((sum, payment) => sum + payment.amount, 0)
                    return (
                      <div className="list-item calculate-item" key={item.id}>
                        <div>
                          <strong>{item.shop}</strong>
                          <div className="details">Berilgan: {formatNumber(item.quantity)} ta non</div>
                        </div>
                        <div className="calculate-line-total">
                            Avvalgi qarz: {formatNumber(previousBalance)} so'm
                            <br />Bugungi hisob: {formatNumber(item.total)} so'm
                            <br />Qoldiq qarz: <strong>{formatNumber(Math.max(previousBalance + item.total - paidToday, 0))} so'm</strong>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </article>
          </section>
        )}

        {activeTab === 'history' && (
          <section className="tab-panel active">
            <article className="card">
              <div className="card-heading">
                <h2>Kunlar tarixi</h2>
                <button className="danger-button small" type="button" onClick={clearAll}>Barcha malumotlarni ochirish</button>
              </div>
              <div className="list">
                {!records.length ? (
                  <div className="empty">Hali tarix boyicha malumot yoq.</div>
                ) : records.map((item) => {
                  const count = item.distributions.reduce((sum, dayItem) => sum + dayItem.quantity * dayItem.days, 0)
                  const total = item.distributions.reduce((sum, dayItem) => sum + dayItem.total, 0)
                  return (
                    <div className="list-item" key={item.date}>
                      <div>
                        <strong>{formatDate(item.date)}</strong>
                        <div className="details">Tayyorlangan: {formatNumber(item.totalBread)} ta · Berilgan: {formatNumber(count)} ta · Pul: {formatNumber(total)} so'm</div>
                      </div>
                      <div className="item-actions">
                        <button className="open-button" type="button" onClick={() => { openDate(item.date); setActiveTab('register') }}>Ochish</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </article>
            <article className="card">
              <h2>Zaxira nusxa</h2>
              <p className="muted">Malumotlar telefon yoki kompyuterga yuklanadi.</p>
              <div className="button-row">
                <button className="secondary-button" type="button" onClick={exportData}>Malumotlarni saqlash</button>
                <label className="secondary-button file-button" htmlFor="importFile">Malumotni tiklash</label>
                <input id="importFile" type="file" accept=".json,application/json" hidden onChange={importData} />
              </div>
            </article>
          </section>
        )}
      </main>

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  )
}

export default App
