import { getDb } from '@/db'
import { listServices } from '@/modules/booking/repo/services'
import { listConcerns } from '@/modules/booking/repo/concerns'
import { ProgressBar } from './ProgressBar'
import { STEPS } from './steps'
import { ServiceRow, toServiceCardData } from './ServiceCard'
import { ConcernLinks } from './ConcernLinks'
import { DraftRestorer } from './DraftRestorer'
import { Field } from '../Field'
import { Header } from '../Header'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'نوبت‌گیری — ارکیده' }

/** Step ۱: pick a service. The concern lines ride the accent field; the services are a price list. */
export default async function NobatPage() {
  const db = getDb()
  const [services, concerns] = await Promise.all([listServices(db), listConcerns(db)])

  return (
    <main className="flex w-full min-w-0 flex-1 flex-col">
      <DraftRestorer />
      <Field>
        <Header />
        <ProgressBar steps={STEPS} current={0} />
        <div className="mt-[30px]">
          <h1 className="text-[40px] font-bold leading-[1.15] tracking-[-0.01em]">نوبت‌گیری</h1>
          <p className="mt-1.5 text-[15px] text-on-field">خدمت مورد نظر خود را انتخاب کنید</p>
        </div>
        <ConcernLinks links={concerns} />
      </Field>
      <div className="mx-auto w-full min-w-0 max-w-3xl px-5 pt-6 pb-8">
        {services.length === 0 ? (
          <p className="text-[15px] text-soft">در حال حاضر خدمتی برای نوبت‌گیری ثبت نشده است. لطفاً با کلینیک تماس بگیرید.</p>
        ) : (
          <section aria-labelledby="services-title">
            <h2 id="services-title" className="flex justify-between pb-2 text-[13px] font-bold text-soft">
              همه‌ی خدمات
              <span className="font-normal">
                <span dir="ltr">{services.length}</span> خدمت
              </span>
            </h2>
            <ul className="m-0 list-none border-b border-line p-0">
              {services.map((s) => (
                <li key={s.id}>
                  <ServiceRow service={toServiceCardData(s)} href={`/nobat/${s.slug}`} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
