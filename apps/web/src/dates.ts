// Dates the screens share. Formatting lives in @airledger/domain (format.ts).
import { addDays, londonDate, type IsoDate } from "@airledger/domain";

/** Today in the UK, whatever the device's time zone: the businesses and their records are UK ones (review B20). */
export const todayIso = (): IsoDate => londonDate(new Date());

/** Monday of the week a date is in. */
export const mondayOf = (iso: string): IsoDate =>
  addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
