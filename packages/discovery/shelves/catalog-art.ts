// AniList возвращает существующий файл вместо пустого адреса.
export function isDefaultArt(src?: string | null): boolean {
  return (
    !!src &&
    /^(?:https?:)?\/\/(?:[\w-]+\.)*anilist\.co\/(?:file\/anilistcdn\/)?(?:character|staff|media\/(?:anime|manga)\/cover)\/[^/?#]+\/default\.(?:jpg|jpeg|png|webp)(?:[?#]|$)/i.test(
      src,
    )
  )
}
