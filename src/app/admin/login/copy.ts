/**
 * The login's words (spec 4b §2), formal like every patient-facing string. A neutral module that
 * imports nothing: the client form and the server handlers both read it.
 */
export const LOGIN_TITLE = 'ورود به پنل'
/** Under the title (Iliya, on the comps, 2026-10-03): a patient who lands on /admin learns it is not for booking. */
export const LOGIN_SUBTITLE = 'ویژه‌ی کارکنان کلینیک'
export const PHONE_LABEL = 'شماره موبایل'
export const SEND_CODE = 'ارسال کد'
/**
 * The code step's line, around the number she typed (Iliya, 2026-10-09: name the number, no more
 * explanation), as the booking flow says it. It echoes her own input and reads the same for every
 * number, staff or not, so it tells no one who is staff.
 */
export const REQUEST_REPLY_BEFORE = 'کد ورود به'
export const REQUEST_REPLY_AFTER = 'ارسال شد.'
export const CODE_HELP = 'اگر کدی نرسید، چند دقیقه بعد دوباره تلاش کنید.'
export const CODE_LABEL = 'کد 6 رقمی'
export const LOGIN = 'ورود'
export const VERIFY_FAILED = 'کد درست نیست یا منقضی شده است.'
export const NEW_CODE = 'درخواست کد جدید'
export const LOGOUT = 'خروج'
