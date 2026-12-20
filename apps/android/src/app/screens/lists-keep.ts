// Отбор списка вне показа экрана: возврат с карточки
// собирает экран заново и сбрасывал закладку, порядок и слово поиска.
import { ref } from 'vue'

export type SortName = 'updated' | 'score' | 'rating' | 'nameUp' | 'nameDown'

/** Вид показа: компактные строки и строки с миниатюрой; крупные постеры на телевизоре — шесть на экран.
 *  По умолчанию wide: по списку узнают глазами. */
export type ViewName = 'tiles' | 'slim' | 'wide'

export const ALL_STATUS = 'ALL'
export const keptStatus = ref<string>(ALL_STATUS)

export const keptSort = ref<SortName>('updated')

export const keptView = ref<ViewName>('tiles')

export const keptWord = ref('')
