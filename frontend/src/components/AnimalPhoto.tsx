import { animalDrawing, demoPhoto } from './animalPicture'
import { Icon } from './Icon'

/** An animal's own photo, else a drawing for its species, else a paw. The name is beside it. */
export function AnimalPhoto({ url, species, id, breed, tag }: { url?: string; species?: string; id?: string; breed?: string | null; tag?: string | null }) {
  const src = url ?? demoPhoto(species, breed, tag) ?? animalDrawing(species, id)
  return src ? (
    <img className="animal-photo" src={src} alt="" />
  ) : (
    <span className="animal-photo animal-photo--none" aria-hidden="true">
      <Icon name="paw" size={36} />
    </span>
  )
}
