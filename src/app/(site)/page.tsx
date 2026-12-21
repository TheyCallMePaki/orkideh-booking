import { Field } from './Field'
import { Header } from './Header'

/** The home page is not designed yet (brainstorm first); until then, the field, the name, and «به‌زودی». */
export default function Home() {
  return (
    <main className="flex w-full min-w-0 flex-1 flex-col">
      <Field>
        <Header cta />
        <h1 className="mt-[30px] text-[40px] font-bold leading-[1.15]">ارکیده</h1>
        <p className="mt-1.5 text-[15px] text-on-field">مرکز تخصصی پوست، مو و لیزر — به‌زودی</p>
      </Field>
    </main>
  )
}
