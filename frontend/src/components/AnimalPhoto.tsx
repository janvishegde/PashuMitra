import { Icon } from './Icon'

/** An animal's own photo, or a plain paw when none has been saved. The name is shown beside it. */
export function AnimalPhoto({ url }: { url?: string }) {
  return url ? (
    <img className="animal-photo" src={url} alt="" />
  ) : (
    <span className="animal-photo animal-photo--none" aria-hidden="true">
      <Icon name="paw" size={36} />
    </span>
  )
}
