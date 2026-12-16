import { animalDrawing } from './animalPicture'
import { Icon } from './Icon'

/** An animal's own photo, else a drawing for its species, else a paw. The name is beside it. */
export function AnimalPhoto({ url, species, id }: { url?: string; species?: string; id?: string }) {
  const src = url ?? animalDrawing(species, id)
  return src ? (
    <img className="animal-photo" src={src} alt="" />
  ) : (
    <span className="animal-photo animal-photo--none" aria-hidden="true">
      <Icon name="paw" size={36} />
    </span>
  )
}
