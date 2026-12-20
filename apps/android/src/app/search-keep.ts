// Слово поиска каталога переживает показ экрана: возврат с карточки
// не должен стирать набранный запрос.
import { ref } from 'vue'

export const searchWord = ref('')

export const historyWord = ref('')
