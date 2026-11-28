import type { SetField } from '../types/exercise'

export type ProgressPoint = {
    sessionId: string
    date: Date | null
    value: number
    /** The Set that produced `value`, for "12 Nov: 5 reps × 60 kg". */
    set: any
}

export type ProgressSeries = {
    field: SetField
    unit: string
    /** What `value` is, said as a heading: "Top weight", "Most reps". */
    label: string
    /** Oldest first, one per Session that performed the Exercise. */
    points: ProgressPoint[]
}

const UNITS: Record<SetField, string> = { weightKg: 'kg', reps: 'reps', durationSeconds: 's', distanceMeters: 'm' }
const LABELS: Record<SetField, string> = {
    weightKg: 'Top weight',
    reps: 'Most reps',
    durationSeconds: 'Longest hold',
    distanceMeters: 'Longest distance',
}

// Most recent sessions kept. A phone-width chart past this is a smear of bars,
// and the question it answers - "is this going up?" - is about recent work.
export const PROGRESS_MAX_POINTS = 12

/**
 * Which one measurement stands for "better" on this Exercise.
 *
 * Load where there is any, because a lifter progressing a squat adds weight long
 * before they add reps. Otherwise reps, then time, then distance. One number
 * per Session rather than a volume figure: Work Volume is per Exercise and in
 * different units across Exercises (CONTEXT.md), and a single best Set is the
 * thing a Client can read off the chart and recognise from the gym.
 */
export const progressField = (fields: SetField[]): SetField =>
    (['weightKg', 'reps', 'durationSeconds', 'distanceMeters'] as SetField[]).find((f) => fields.includes(f)) ??
    fields[0]

/**
 * One point per completed Session: that Session's best Set of this Exercise.
 *
 * Read from what was performed and nothing else - never targets, never a
 * Version - so a Self-Directed Session counts the same as a prescribed one. A
 * Set with no value in the chosen measurement is skipped rather than read as
 * zero; an unused measurement is absent, not nothing (CONTEXT.md, Set). Ties on
 * the measurement go to the Set with more reps, so "60 kg × 8" beats "60 kg × 5".
 *
 * `sessions` as useSessions returns them: completed only, newest first.
 */
export const exerciseProgress = (
    sessions: any[],
    exercise: { id: string; name?: string; fields: SetField[] }
): ProgressSeries => {
    const field = progressField(exercise.fields)
    const points: ProgressPoint[] = []

    for (const session of sessions) {
        const sets = (session.exercises ?? [])
            .filter((e) => (e.exerciseId ? e.exerciseId === exercise.id : e.name === exercise.name))
            .flatMap((e) => e.sets ?? [])
            .filter((s) => s && typeof s[field] === 'number')
        if (sets.length === 0) continue

        const best = sets.reduce((a, b) =>
            b[field] > a[field] || (b[field] === a[field] && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a
        )
        points.push({
            sessionId: session.id,
            date: session.date?.toDate ? session.date.toDate() : null,
            value: best[field],
            set: best,
        })
        if (points.length === PROGRESS_MAX_POINTS) break
    }

    return { field, unit: UNITS[field], label: LABELS[field], points: points.reverse() }
}
