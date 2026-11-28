import { useState } from 'react'
import { Modal, ScrollView, StyleSheet, useColorScheme, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'

import ThemedText from './ThemedText'
import BackPill from './BackPill'
import SectionLabel from './SectionLabel'
import VideoEmbed from './VideoEmbed'
import ExerciseProgressChart from './ExerciseProgressChart'
import Pressable from './Touchable'
import { useAuth } from '../contexts/AuthContext'
import { useClients } from '../hooks/useClients'
import { useSessions } from '../hooks/useSessions'
import { exerciseProgress } from '../utils/exerciseProgress'
import { Colors } from '../constants/Colors'
import { Radius, Space } from '../constants/Layout'
import { fieldsFor, tagValues, titleCase } from '../utils/exerciseSearch'

const FIELD_LABELS = {
    weightKg: 'Weight',
    reps: 'Reps',
    distanceMeters: 'Distance',
    durationSeconds: 'Time',
}

const FIELD_ICONS = {
    weightKg: 'barbell-outline',
    reps: 'repeat-outline',
    distanceMeters: 'trail-sign-outline',
    durationSeconds: 'stopwatch-outline',
}

type Props = {
    exercise: any
    onClose: () => void
    /**
     * Whose progress to chart. Given wherever the Session or targets belong to
     * one Client - live, a Client's targets. Absent, a Client sees their own,
     * and a Trainer picks which of their Clients to look at.
     */
    clientId?: string | null
    /** What the back control says; it depends on what this was opened over. */
    backLabel?: string
}

/**
 * The how-to page for one exercise, reached from the play button in the picker
 * and beside every Exercise name in a set editor.
 *
 * It is a stacked modal rather than a pushed route on purpose: the picker is
 * itself a Modal, and on native a Modal sits above the navigator, so a pushed
 * screen would open *behind* it. Layering keeps the client's search and filter
 * state intact underneath, so closing this returns them exactly where they were.
 *
 * Top to bottom: how this person has been doing on it, what it trains and how
 * it's logged, then the demo. Progress leads because the page is mostly opened
 * mid-workout to decide what to lift next, and the video is for the times the
 * movement itself is in question (review feedback, 2026-11).
 */
const ExerciseInfoModal = ({ exercise, onClose, clientId, backLabel = 'Back to exercise list' }: Props) => {
    const colorScheme = useColorScheme()
    const theme = Colors[colorScheme] ?? Colors.light
    // Real device insets rather than a hardcoded padding - a Dynamic Island needs
    // more room than a status bar, and Android varies again. Zero on web.
    const insets = useSafeAreaInsets()
    const { profile } = useAuth()
    const isTrainer = profile?.role === 'trainer'

    // A Trainer opening this from the Library or a Template has no one Client
    // in view, so they choose; anywhere else the Client is given or is the reader.
    const choosing = isTrainer && !clientId
    const { clients } = useClients(choosing && exercise ? profile.uid : null)
    const [chosen, setChosen] = useState<string | null>(null)
    const chosenClient = clients.find((c) => c.uid === chosen) ?? clients[0] ?? null
    const whose = clientId ?? (choosing ? chosenClient?.uid : profile?.uid) ?? null
    const { sessions, loading: sessionsLoading } = useSessions(exercise ? whose : null)

    if (!exercise) return null

    const series = exerciseProgress(sessions, { id: exercise.id, name: exercise.name, fields: fieldsFor(exercise) })
    const whoName = isTrainer
        ? ((choosing ? chosenClient?.name : clients.find((c) => c.uid === clientId)?.name) ?? '').split(' ')[0] || null
        : null

    const muscles = tagValues(exercise, 'muscle')
    const equipment = tagValues(exercise, 'equipment')
    const role = tagValues(exercise, 'role')[0]
    const fields = fieldsFor(exercise)

    const Chip = ({ label, icon }: { label: string, icon?: any }) => (
        <View style={[styles.chip, { backgroundColor: theme.uiBackground, borderColor: theme.line }]}>
            {icon ? <Ionicons name={icon} size={13} color={theme.iconColor} /> : null}
            <ThemedText variant="small" tone="body">{label}</ThemedText>
        </View>
    )

    const Section = ({ title, children }) => (
        <View style={styles.section}>
            <SectionLabel style={styles.sectionLabel}>{title}</SectionLabel>
            <View style={styles.chipRow}>{children}</View>
        </View>
    )

    return (
        <Modal visible animationType="slide" onRequestClose={onClose}>
            <View style={[styles.container, { backgroundColor: theme.background }]}>
                <View style={[
                    styles.header,
                    { paddingTop: insets.top + 8, borderBottomColor: theme.line },
                ]}>
                    {/* The app's one back control (components/BackPill); this was
                        a green "‹ Back" text link that screen readers could not
                        find at all. */}
                    <BackPill onPress={onClose} label={backLabel} />
                </View>

                <ScrollView
                    contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}
                    showsVerticalScrollIndicator={false}
                >
                    <ThemedText variant="heading" tone="title">{exercise.name}</ThemedText>
                    {role ? (
                        <View style={styles.roleRow}>
                            <View style={[styles.roleDot, { backgroundColor: theme.iconColorFocused }]} />
                            <ThemedText variant="small" tone="muted">
                                {titleCase(role)}
                            </ThemedText>
                        </View>
                    ) : null}

                    <View style={styles.section}>
                        {choosing && clients.length > 1 ? (
                            <View style={[styles.chipRow, styles.whoRow]}>
                                {clients.map((c) => {
                                    const on = c.uid === chosenClient?.uid
                                    return (
                                        <Pressable
                                            key={c.uid}
                                            onPress={() => setChosen(c.uid)}
                                            accessibilityRole="radio"
                                            accessibilityState={{ selected: on }}
                                            style={[
                                                styles.chip,
                                                on
                                                    ? { backgroundColor: theme.accentTint, borderColor: theme.iconColorFocused }
                                                    : { backgroundColor: theme.uiBackground, borderColor: theme.line },
                                            ]}
                                        >
                                            <ThemedText variant="small" tone={on ? 'accent' : 'body'}>
                                                {(c.name ?? 'Client').split(' ')[0]}
                                            </ThemedText>
                                        </Pressable>
                                    )
                                })}
                            </View>
                        ) : null}
                        {choosing && clients.length === 0 ? (
                            <ThemedText variant="meta" tone="muted">
                                Progress shows here once you have clients logging this exercise.
                            </ThemedText>
                        ) : (
                            <ExerciseProgressChart series={series} loading={sessionsLoading && whose != null} who={whoName} />
                        )}
                    </View>

                    {muscles.length ? (
                        <Section title="Trains">
                            {muscles.map((m) => <Chip key={m} label={titleCase(m)} />)}
                        </Section>
                    ) : null}

                    {equipment.length ? (
                        <Section title="Equipment">
                            {equipment.map((e) => <Chip key={e} label={titleCase(e)} />)}
                        </Section>
                    ) : null}

                    <Section title="Logged as">
                        {fields.map((f) => (
                            <Chip key={f} label={FIELD_LABELS[f] ?? f} icon={FIELD_ICONS[f]} />
                        ))}
                    </Section>

                    <View style={styles.section}>
                        <SectionLabel style={styles.sectionLabel}>How to do it</SectionLabel>
                        {exercise.videoUrl ? (
                            <VideoEmbed url={exercise.videoUrl} clip={exercise.clip} />
                        ) : (
                            <View style={[styles.noVideo, { backgroundColor: theme.uiBackground }]}>
                                <Ionicons name="videocam-off-outline" size={26} color={theme.iconColor} />
                                <ThemedText variant="small" tone="muted">
                                    No how-to video for this one yet.
                                </ThemedText>
                            </View>
                        )}
                    </View>
                </ScrollView>
            </View>
        </Modal>
    )
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        paddingHorizontal: 12,
        paddingBottom: 8,
        borderBottomWidth: 1,
    },
    body: {
        paddingHorizontal: Space.lg,
        paddingTop: Space.xl,
    },
    roleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 6,
    },
    roleDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
    },
    whoRow: {
        marginBottom: Space.md,
    },
    noVideo: {
        width: '100%',
        aspectRatio: 16 / 9,
        borderRadius: Radius.hero,
        alignItems: 'center',
        justifyContent: 'center',
        gap: Space.sm,
    },
    section: {
        marginTop: Space.xxl,
    },
    sectionLabel: {
        marginBottom: Space.md,
    },
    chipRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Space.sm,
    },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderWidth: 1,
        borderRadius: Radius.pill,
        paddingVertical: Space.sm,
        paddingHorizontal: Space.md + 1,
    },
})

export default ExerciseInfoModal
