import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '../offline/db'

/** The newest photo saved on this phone for each animal, as object URLs. */
export function useAnimalPhotos(): Map<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let made: string[] = []
    const sub = liveQuery(() => db.photos.orderBy('created_at').toArray()).subscribe({
      next: (all) => {
        const newest = new Map(all.map((p) => [p.animal_id, p.image]))
        const next = new Map([...newest].map(([id, image]) => [id, URL.createObjectURL(image)]))
        made.forEach((url) => URL.revokeObjectURL(url))
        made = [...next.values()]
        setUrls(next)
      },
      error: () => {},
    })
    return () => {
      sub.unsubscribe()
      made.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])
  return urls
}
