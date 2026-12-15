/** Шаги сетки, кратные удобному числу: 1, 2, 2.5, 5 или 10 на степень десяти. */
const TICK_STEPS = [1, 2, 2.5, 5, 10] as const

/** Круглые деления шкалы от нуля до потолка. Делений — сколько просили, шаг округляется вверх,
 * чтобы верхняя линия была не ниже самой высокой колонки. Дробный шаг (2.5) берётся только на десятках. */
export function niceTicks(top: number, want = 4): number[] {
  if (!(top > 0)) return [0]

  const rough = top / Math.max(1, want)
  const power = 10 ** Math.floor(Math.log10(rough))
  const ladder = top < 20 ? ([1, 2, 5, 10] as const) : TICK_STEPS
  const step = (ladder.find((m) => m * power >= rough) ?? 10) * power

  const ticks: number[] = []
  // Деление берём и выше самой высокой колонки: иначе пик упирался бы в край поля, а подпись последней линии врала бы (44 читалось бы как 40).
  for (let value = 0; value < top + step; value += step) {
    ticks.push(Math.round(value * 100) / 100)
  }
  return ticks
}
