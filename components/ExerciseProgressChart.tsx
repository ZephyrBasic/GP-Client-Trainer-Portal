import { useEffect, useState } from 'react'
import { StyleSheet, useColorScheme, View } from 'react-native'

import Pressable from './Touchable'
import ThemedText from './ThemedText'
import { PlaceholderInline } from './Placeholder'
import { Colors } from '../constants/Colors'
import { Radius, Space } from '../constants/Layout'
import { shortDateLabel } from '../utils/dateInput'
import { formatSet } from '../utils/formatSet'
import type { ProgressSeries } from '../utils/exerciseProgress'

const CHART_HEIGHT = 112
// The shortest bar drawn, so the lowest Session is still a target to tap.
const MIN_BAR = 6

type Props = {
    series: ProgressSeries
    loading?: boolean
    /** Whose history this is, said when it isn't the reader's own ("for Maya"). */
    who?: string | null
}

/**
 * One Exercise's best Set per Session, oldest to newest.
 *
 * Bars rather than a line, and Views rather than a chart library: the app has
 * no SVG dependency, and a dozen bars need none. The baseline is not zero -
 * 60 kg against 62.5 kg on a zero baseline is two identical bars - so the
 * scale runs from a little under the lowest value to the highest, and the
 * numbers on screen say what the heights mean.
 *
 * Tapping a bar names that Session's date and its best Set; the newest is
 * selected to start, because "where am I now?" is the first question.
 */
const ExerciseProgressChart = ({ series, loading, who }: Props) => {
    const colorScheme = useColorScheme()
    const theme = Colors[colorScheme] ?? Colors.light
    const { points, unit, label } = series
    const [picked, setPicked] = useState<number | null>(null)

    // A different Client or Exercise is a different chart.
    useEffect(() => setPicked(null), [points.length, who])

    const heading = (
        <View style={styles.headRow}>
            <ThemedText variant="label" tone="muted">
                PROGRESS
            </ThemedText>
            <ThemedText variant="small" tone="muted">
                {label} per session{who ? ` · ${who}` : ''}
            </ThemedText>
        </View>
    )

    if (loading) {
        return (
            <View>
                {heading}
                <View style={[styles.card, { backgroundColor: theme.uiBackground }]}>
                    <PlaceholderInline />
                </View>
            </View>
        )
    }

    if (points.length < 2) {
        return (
            <View>
                {heading}
                <View style={[styles.card, { backgroundColor: theme.uiBackground }]}>
                    <ThemedText variant="meta" tone="muted">
                        {points.length === 1
                            ? `One session with this exercise so far${points[0].date ? ` (${shortDateLabel(points[0].date)}: ${formatSet(points[0].set)})` : ''}. The graph starts after the next one.`
                            : `No sessions with this exercise yet${who ? ` for ${who}` : ''}. The graph fills in as sets are logged.`}
                    </ThemedText>
                </View>
            </View>
        )
    }

    const values = points.map((p) => p.value)
    const hi = Math.max(...values)
    const lo = Math.min(...values)
    const floor = Math.max(0, lo - Math.max((hi - lo) * 0.5, hi * 0.1))
    const span = hi - floor || 1
    const sel = picked ?? points.length - 1
    const P = points[sel]
    const first = points[0]
    const change = points[points.length - 1].value - first.value
    const round = (n: number) => Math.round(n * 10) / 10

    return (
        <View>
            {heading}
            <View style={[styles.card, { backgroundColor: theme.uiBackground }]}>
                <View style={styles.readout}>
                    <ThemedText variant="metric" tone="title">
                        {P.value}
                        <ThemedText variant="small" tone="muted">{` ${unit}`}</ThemedText>
                    </ThemedText>
                    <ThemedText variant="small" tone="muted">
                        {P.date ? `${shortDateLabel(P.date)} · ` : ''}
                        {formatSet(P.set)}
                    </ThemedText>
                </View>

                <View style={styles.bars} accessibilityRole="adjustable" accessibilityLabel={`${label}, ${points.length} sessions`}>
                    {points.map((p, i) => {
                        const height = MIN_BAR + ((p.value - floor) / span) * (CHART_HEIGHT - MIN_BAR)
                        const on = i === sel
                        return (
                            <Pressable
                                key={p.sessionId}
                                onPress={() => setPicked(i)}
                                style={styles.barHit}
                                accessibilityRole="button"
                                accessibilityState={{ selected: on }}
                                accessibilityLabel={`${p.date ? shortDateLabel(p.date) : 'Session'}: ${formatSet(p.set)}`}
                            >
                                <View
                                    style={[
                                        styles.bar,
                                        {
                                            height,
                                            backgroundColor: on ? theme.iconColorFocused : theme.accentTint,
                                            borderColor: theme.iconColorFocused,
                                        },
                                    ]}
                                />
                            </Pressable>
                        )
                    })}
                </View>
                <View style={styles.axis}>
                    <ThemedText variant="small" tone="faint">
                        {first.date ? shortDateLabel(first.date) : ''}
                    </ThemedText>
                    <ThemedText variant="small" tone="faint">
                        {points[points.length - 1].date ? shortDateLabel(points[points.length - 1].date) : ''}
                    </ThemedText>
                </View>

                <ThemedText variant="small" tone="muted">
                    {points.length} sessions ·{' '}
                    {change === 0
                        ? 'holding steady'
                        : `${change > 0 ? 'up' : 'down'} ${round(Math.abs(change))} ${unit}${first.date ? ` since ${shortDateLabel(first.date)}` : ''}`}
                    . Tap a bar for that session.
                </ThemedText>
            </View>
        </View>
    )
}

export default ExerciseProgressChart

const styles = StyleSheet.create({
    headRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        gap: Space.sm,
        marginBottom: Space.sm,
    },
    card: {
        borderRadius: Radius.card,
        padding: Space.md,
        gap: Space.sm,
    },
    readout: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        gap: Space.sm,
    },
    bars: {
        height: CHART_HEIGHT,
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: Space.xs,
    },
    barHit: {
        flex: 1,
        height: '100%',
        justifyContent: 'flex-end',
    },
    bar: {
        borderTopLeftRadius: Radius.rail * 2,
        borderTopRightRadius: Radius.rail * 2,
        borderWidth: 1,
    },
    axis: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
})
