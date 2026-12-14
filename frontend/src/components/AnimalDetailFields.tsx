import { useId } from 'react'
import { MAX_AGE_YEARS, type AnimalDetails } from '../animals/animalService'
import { useI18n } from '../i18n/useI18n'

/** Suggestions only: any breed can be typed. */
const BREEDS: Record<string, string[]> = {
  cattle: ['Hallikar', 'Amrit Mahal', 'Khillari', 'Deoni', 'Malnad Gidda', 'Krishna Valley', 'HF cross', 'Jersey cross'],
  buffalo: ['Murrah', 'Surti', 'Mehsana', 'Pandharpuri'],
}

/** Breed, sex and approximate age. All optional. */
export function AnimalDetailFields({
  species,
  value,
  onChange,
}: {
  species: string
  value: AnimalDetails
  onChange: (next: AnimalDetails) => void
}) {
  const { t } = useI18n()
  const listId = useId()
  const set = (patch: Partial<AnimalDetails>) => onChange({ ...value, ...patch })

  return (
    <>
      <label>
        {t('know.breed')}
        <input list={listId} value={value.breed} maxLength={80} onChange={(e) => set({ breed: e.target.value })} />
      </label>
      <datalist id={listId}>
        {(BREEDS[species] ?? []).map((b) => <option key={b} value={b} />)}
      </datalist>
      <label>
        {t('know.sex')}
        <select value={value.sex} onChange={(e) => set({ sex: e.target.value as AnimalDetails['sex'] })}>
          <option value="">{t('watch.unsure')}</option>
          <option value="female">{t('know.female')}</option>
          <option value="male">{t('know.male')}</option>
        </select>
      </label>
      <fieldset className="age-fields">
        <legend>{t('know.age')}</legend>
        <label>
          {t('know.years')}
          <input type="number" inputMode="numeric" min={0} max={MAX_AGE_YEARS} value={value.years} onChange={(e) => set({ years: e.target.value })} />
        </label>
        <label>
          {t('know.months')}
          <input type="number" inputMode="numeric" min={0} max={36} value={value.months} onChange={(e) => set({ months: e.target.value })} />
        </label>
      </fieldset>
    </>
  )
}
