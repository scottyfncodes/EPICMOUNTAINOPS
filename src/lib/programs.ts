import { useMemo } from 'react'
import { effectiveStatus, lifecycle, type Lifecycle } from '../../shared/programs'
import type { Answer, Program, Status } from '../../shared/types'
import { useAtlas, useToday, type Atlas } from './store'

/** Every program with where it stands today. */
export function usePrograms(): { program: Program; life: Lifecycle }[] {
  const atlas = useAtlas()
  const today = useToday()
  return useMemo(() => atlas.list('program').map((program) => ({ program, life: lifecycle(program, today) })), [atlas, today])
}

/** An answer's displayed trust: the weaker of its own and its programs' current terms. */
export function answerStatus(a: Pick<Answer, 'status' | 'programIds'>, atlas: Atlas, today: string): Status {
  return effectiveStatus(a, (id) => atlas.get<Program>(id), today)
}

export function useAnswerStatus() {
  const atlas = useAtlas()
  const today = useToday()
  return (a: Pick<Answer, 'status' | 'programIds'>) => answerStatus(a, atlas, today)
}
