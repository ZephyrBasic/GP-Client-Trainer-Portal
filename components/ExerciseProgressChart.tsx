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

// Plot geometry, matching the reviewed prototype: a left gutter for the value
// ticks, a bottom one for the first and last dates.
const PLOT_HEIGHT = 132
const LEFT = 30
const RIGHT = 10
const TOP = 10
const BOTTOM = 22
const LINE = 2
const DOT = 10
const DOT_ON = 13
// The tap target around each point, bigger than the dot it surrounds.
const HIT = 32

type Props = {
    series: ProgressSeries
    loading?: boolean
    /** Whose history this is, said when it isn't the reader's own ("Maya"). */
    who?: string | null
}

/**
 * One Exercise's best Set per Session, oldest to newest, as a line.
 *
 * Drawn with plain Views - gridlines, a rotated bar per segment, a dot per
 * point - because the app carries no SVG dependency and a dozen points don't
 * need one. It renders the same on web and native.
 *
 * The scale is padded around the data rather than starting at zero: 60 kg
 * against 62.5 kg on a zero baseline is a flat line. The ticks on the left say
 * what the heights mean.
 *
 * One Session is enough to draw: a single point with its readout. Waiting for
 * two hid the page's most useful fact - what they did last time - until the
 * second workout (review feedback, 2026-11).
 *
 * Tapping a point names that Session's date and best Set; the newest is
 * selected to start, because "where am I now?" is the first question.
 */
const ExerciseProgressChart = ({ series, loading, who }: Props) => {
    const colorScheme = useColorScheme()
    const theme = Colors[colorScheme] ?? Colors.light
    const { points, unit, label } = series
    const [picked, setPicked] = useState<number | null>(null)
    const [width, setWidth] = useState(0)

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

    if (loading || points.length === 0) {
        return (
            <View>
                {heading}
                <View style={[styles.card, { backgroundColor: theme.uiBackground }]}>
                    {loading ? (
                        <PlaceholderInline />
                    ) : (
                        <ThemedText variant="meta" tone="muted">
                            No sessions with this exercise yet{who ? ` for ${who}` : ''}. The graph fills in as sets
                            are logged.
                        </ThemedText>
                    )}
                </View>
            </View>
        )
    }

    const values = points.map((p) => p.value)
    const pad = Math.max(1, (Math.max(...values) - Math.min(...values)) * 0.25)
    const lo = Math.max(0, Math.floor(Math.min(...values) - pad))
    const hi = Math.ceil(Math.max(...values) + pad)
    const plotW = Math.max(0, width - LEFT - RIGHT)
    const plotH = PLOT_HEIGHT - TOP - BOTTOM
    const x = (i: number) => LEFT + (points.length === 1 ? plotW / 2 : (plotW * i) / (points.length - 1))
    const y = (v: number) => TOP + plotH * (1 - (v - lo) / (hi - lo || 1))
    const ticks = Array.from(new Set([lo, Math.round((lo + hi) / 2), hi]))

    const sel = Math.min(picked ?? points.length - 1, points.length - 1)
    const P = points[sel]
    const first = points[0]
    const last = points[points.length - 1]
    const change = last.value - first.value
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
                    <ThemedText variant="small" tone="muted" style={styles.readoutSet} numberOfLines={1}>
                        {P.date ? `${shortDateLabel(P.date)} · ` : ''}
                        {formatSet(P.set)}
                    </ThemedText>
                </View>

                <View
                    style={styles.plot}
                    onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
                    accessibilityLabel={`${label} across ${points.length} session${points.length === 1 ? '' : 's'}, from ${first.value} to ${last.value} ${unit}`}
                >
                    {width > 0 ? (
                        <>
                            {ticks.map((t) => (
                                <View key={`g${t}`} pointerEvents="none">
                                    <View
                                        style={[styles.grid, { left: LEFT, right: RIGHT, top: y(t), backgroundColor: theme.lineSoft }]}
                                    />
                                    <ThemedText
                                        variant="small"
                                        tone="faint"
                                        style={[styles.tick, { top: y(t) - 8 }]}
                                    >
                                        {t}
                                    </ThemedText>
                                </View>
                            ))}

                            {/* Where the selected Session sits, dashed so it reads
                                as a marker rather than data. */}
                            <View
                                pointerEvents="none"
                                style={[
                                    styles.marker,
                                    { left: x(sel), top: TOP, height: plotH, borderColor: theme.outline },
                                ]}
                            />

                            {points.slice(1).map((p, i) => {
                                const x1 = x(i)
                                const y1 = y(points[i].value)
                                const x2 = x(i + 1)
                                const y2 = y(p.value)
                                const len = Math.hypot(x2 - x1, y2 - y1)
                                return (
                                    <View
                                        key={`s${p.sessionId}`}
                                        pointerEvents="none"
                                        style={[
                                            styles.segment,
                                            {
                                                width: len,
                                                left: (x1 + x2) / 2 - len / 2,
                                                top: (y1 + y2) / 2 - LINE / 2,
                                                backgroundColor: theme.iconColorFocused,
                                                transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
                                            },
                                        ]}
                                    />
                                )
                            })}

                            {points.map((p, i) => {
                                const on = i === sel
                                const size = on ? DOT_ON : DOT
                                return (
                                    <Pressable
                                        key={p.sessionId}
                                        onPress={() => setPicked(i)}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected: on }}
                                        accessibilityLabel={`${p.date ? shortDateLabel(p.date) : 'Session'}: ${formatSet(p.set)}`}
                                        style={[styles.hit, { left: x(i) - HIT / 2, top: y(p.value) - HIT / 2 }]}
                                    >
                                        <View
                                            style={{
                                                width: size,
                                                height: size,
                                                borderRadius: size / 2,
                                                borderWidth: 2,
                                                borderColor: theme.uiBackground,
                                                backgroundColor: theme.iconColorFocused,
                                            }}
                                        />
                                    </Pressable>
                                )
                            })}

                            <ThemedText variant="small" tone="faint" style={[styles.dateLeft, { left: LEFT }]}>
                                {first.date ? shortDateLabel(first.date) : ''}
                            </ThemedText>
                            {points.length > 1 ? (
                                <ThemedText variant="small" tone="faint" style={[styles.dateRight, { right: RIGHT }]}>
                                    {last.date ? shortDateLabel(last.date) : ''}
                                </ThemedText>
                            ) : null}
                        </>
                    ) : null}
                </View>

                <ThemedText variant="small" tone="muted">
                    {points.length === 1
                        ? 'One session so far. The line starts with the next one.'
                        : `${points.length} sessions · ${
                              change === 0
                                  ? 'holding steady'
                                  : `${change > 0 ? 'up' : 'down'} ${round(Math.abs(change))} ${unit}${first.date ? ` since ${shortDateLabel(first.date)}` : ''}`
                          }. Tap a point for that session's best set.`}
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
    readoutSet: {
        flexShrink: 1,
    },
    plot: {
        height: PLOT_HEIGHT,
        position: 'relative',
    },
    grid: {
        position: 'absolute',
        height: 1,
    },
    tick: {
        position: 'absolute',
        left: 0,
        width: LEFT - 6,
        textAlign: 'right',
        fontVariant: ['tabular-nums'],
    },
    marker: {
        position: 'absolute',
        width: 0,
        borderLeftWidth: 1,
        borderStyle: 'dashed',
    },
    segment: {
        position: 'absolute',
        height: LINE,
        borderRadius: LINE / 2,
    },
    hit: {
        position: 'absolute',
        width: HIT,
        height: HIT,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dateLeft: {
        position: 'absolute',
        bottom: 0,
    },
    dateRight: {
        position: 'absolute',
        bottom: 0,
        textAlign: 'right',
    },
})
