import { useMemo, useState } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { doc } from 'firebase/firestore'

import ThemedView from '../../../../components/ThemedView'
import ThemedText from '../../../../components/ThemedText'
import BackPill from '../../../../components/BackPill'
import ThemedButton from '../../../../components/ThemedButton'
import ActiveSessionBanner from '../../../../components/ActiveSessionBanner'
import ClientOpenSessionCard from '../../../../components/ClientOpenSessionCard'
import PrescribedWorkoutList from '../../../../components/PrescribedWorkoutList'
import WeeklyCompletionCard from '../../../../components/WeeklyCompletionCard'
import WorkoutListItem from '../../../../components/WorkoutListItem'
import OfflineBanner from '../../../../components/OfflineBanner'
import SectionLabel from '../../../../components/SectionLabel'
import Spacer from '../../../../components/Spacer'
import { Space, SCREEN_PADDING } from '../../../../constants/Layout'
import { db } from '../../../../firebase/config'
import { useAuth } from '../../../../contexts/AuthContext'
import { discardSession, startSession, useSessions } from '../../../../hooks/useSessions'
import { useTrainerAssignments } from '../../../../hooks/useAssignments'
import { useWorkoutTemplates } from '../../../../hooks/useWorkoutTemplates'
import { useFirestoreDoc } from '../../../../hooks/useFirestoreSnapshot'
import { useLeave } from '../../../../hooks/useLeave'
import { useOffline } from '../../../../hooks/useOffline'
import { clearLiveSessionDraft } from '../../../../utils/liveSessionDraft'
import { weeklyCompletion } from '../../../../utils/weeklyCompletion'
import { sessionsThisWeek } from '../../../../utils/workoutStats'

// Progress media is out of scope while the core tracking loop is built (see
// CLAUDE.md, "Current scope"). A tab gates itself with `href: null`; an in-page link
// has no such affordance, so this flag stands in for one. The ./progress screen it
// points at, its hook and its rules are all untouched. Annotated `boolean` so the
// gated branch stays live code to the typechecker.
const PROGRESS_MEDIA_ENABLED: boolean = false

/**
 * Reviewing one Client.
 *
 * The screen the Trainer's half of the loop ends at. It draws its own header -
 * a circular back button, the Client's name, how much is prescribed to them -
 * the same reason Today and the live Session draw theirs (see
 * app/(tabs)/clients/[clientId]/_layout.tsx). Below it, one raised card says
 * how much of this week's expected work has happened; below that, every
 * Session says which workout it ran and how it went, and a Modified one opens
 * in place to the itemisation that justifies the verdict.
 *
 * The history on it is a **read**. Sessions belong to the Client who performed
 * them, so there is no control here that edits one, and a Trainer who disagrees
 * with a record talks to their Client rather than editing it. That is not a
 * limitation to work around: a history a Trainer can quietly rewrite is not a
 * record.
 *
 * The one write is starting a Session *for* the Client - the Trainer running
 * the workout on their own phone, to show a new Client how the app works. It
 * lands in the Client's history like any other, and the rules let the Trainer
 * finish or discard it only while it is live and only if they started it.
 * After that it is the Client's record.
 *
 * The verdict and the diff are both read straight off the Session, never
 * recomputed (ADR 0002). Recomputing would need the Version and the Assignment,
 * and an Assignment is mutable - so adjusting a Client's loads today would
 * change what last month's Session appeared to be asked for.
 */
const ClientDetail = () => {
    const { clientId } = useLocalSearchParams<{ clientId: string }>()
    const router = useRouter()
    // Back to the Roster even when nothing is under this screen - a direct
    // link or a refresh - where back() had nowhere to go and did nothing.
    const { leave } = useLeave({ home: '/clients', homeLabel: 'Clients' })
    const { profile } = useAuth()
    const insets = useSafeAreaInsets()

    const {
        sessions,
        activeSession,
        loading,
        offline: sessionsOffline,
        retry: retrySessions,
    } = useSessions(clientId)
    const [starting, setStarting] = useState(false)
    const [discarding, setDiscarding] = useState(false)
    const [startError, setStartError] = useState('')

    const {
        data: clientProfile,
        offline: profileOffline,
        retry: retryProfile,
    } = useFirestoreDoc(() => (clientId ? doc(db, 'users', clientId) : null), [clientId])

    // Every Assignment this Trainer has made, narrowed to this Client in memory.
    // The trainerId filter is not garnish - the read rule grants an Assignment to
    // its named Client or its owning Trainer, and rules are not filters, so a
    // query that constrains neither is rejected outright rather than trimmed.
    const {
        assignments: allAssignments,
        offline: assignmentsOffline,
        retry: retryAssignments,
    } = useTrainerAssignments(profile?.role === 'trainer' ? profile.uid : null)
    const assignments = useMemo(
        () => allAssignments.filter((assignment) => assignment.clientId === clientId),
        [allAssignments, clientId]
    )
    const activeAssignments = assignments.filter((a) => a.active !== false)
    const completion = weeklyCompletion(sessions, assignments)

    const {
        templates,
        offline: templatesOffline,
        retry: retryTemplates,
    } = useWorkoutTemplates(profile?.role === 'trainer' ? profile.uid : null)

    const doneThisWeekByTemplate = sessionsThisWeek(sessions).reduce((counts, session) => {
        if (session.templateId) counts[session.templateId] = (counts[session.templateId] ?? 0) + 1
        return counts
    }, {})

    // Named the same way the header figure sums them: each active Assignment's
    // workout and how much of it has happened, so a Trainer can see *which*
    // prescription is behind rather than only that the total is. Only drawn
    // once every name is on hand - a half-named breakdown would read as a
    // different roster than the one summed above it.
    const breakdown =
        activeAssignments.length > 0 &&
        activeAssignments.every((a) => templates.some((t) => t.id === a.templateId))
            ? activeAssignments.map((a) => ({
                  name: templates.find((t) => t.id === a.templateId).name,
                  done: doneThisWeekByTemplate[a.templateId] ?? 0,
                  target: a.timesPerWeek ?? 1,
              }))
            : undefined

    // One open Session per Client still holds (ADR 0003), whoever starts it.
    // A Session the Trainer started can be resumed or discarded from here; one
    // the Client started blocks starting, but the Trainer can end it (see
    // ClientOpenSessionCard) for the in-person case.
    const ownOpen = activeSession && activeSession.startedBy === profile?.uid ? activeSession : null
    const blocked = Boolean(activeSession) || starting

    // Same call Today makes, plus `startedBy`, which is what the rules check.
    // The Version is captured now and travels with the Session (ADR 0002).
    const start = async (template?: any) => {
        setStartError('')
        setStarting(true)
        try {
            const sessionId = await startSession({
                clientId,
                startedBy: profile.uid,
                ...(template
                    ? { templateId: template.id, versionId: template.currentVersionId, templateName: template.name }
                    : {}),
            })
            router.push(`/clients/${clientId}/live/${sessionId}`)
        } catch (err) {
            setStartError(err.message || 'Could not start this session.')
        }
        setStarting(false)
    }

    const discard = async () => {
        setDiscarding(true)
        try {
            clearLiveSessionDraft(ownOpen.id)
            await discardSession(ownOpen.id)
        } catch (err) {
            setStartError(err.message || 'Could not discard this session.')
        }
        setDiscarding(false)
    }

    // A Session the Client left open on their own phone. Deleting it is all
    // there is to do: it holds no performed Sets (they live on the Client's
    // device until completion), and the Client's live screen is subscribed to
    // the document, so it closes there as it does for a discard elsewhere.
    const endClientSession = async () => {
        setDiscarding(true)
        try {
            await discardSession(activeSession.id)
        } catch (err) {
            setStartError(err.message || 'Could not end this session.')
        }
        setDiscarding(false)
    }

    const offline = useOffline(sessionsOffline, profileOffline, assignmentsOffline, templatesOffline)
    const retry = () => {
        retrySessions()
        retryProfile()
        retryAssignments()
        retryTemplates()
    }

    return (
        <ThemedView style={styles.container}>
            <View style={[styles.header, { paddingTop: insets.top + Space.md }]}>
                <BackPill onPress={leave} label="Back to Clients" />
                <View style={styles.headerText}>
                    <ThemedText variant="title" tone="title" numberOfLines={1}>
                        {clientProfile?.name ?? 'Client'}
                    </ThemedText>
                    <ThemedText variant="small" tone="muted">
                        {activeAssignments.length} workout template{activeAssignments.length === 1 ? '' : 's'} prescribed
                    </ThemedText>
                </View>
            </View>

            <FlatList
                data={sessions}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.listContent}
                ListHeaderComponent={
                    <>
                        <OfflineBanner visible={offline} onRetry={retry} />
                        {PROGRESS_MEDIA_ENABLED ? (
                            <>
                                <ThemedButton onPress={() => router.push(`/clients/${clientId}/progress`)}>
                                    <ThemedText variant="body" tone="onPrimary">
                                        View progress photos and videos
                                    </ThemedText>
                                </ThemedButton>
                                <Spacer height={Space.lg} />
                            </>
                        ) : null}
                        <WeeklyCompletionCard completion={completion} breakdown={breakdown} />
                        <Spacer height={Space.lg} />

                        {ownOpen ? (
                            <>
                                <ActiveSessionBanner
                                    session={ownOpen}
                                    onResume={() => router.push(`/clients/${clientId}/live/${ownOpen.id}`)}
                                    onDiscard={discard}
                                    discarding={discarding}
                                />
                                <Spacer height={Space.lg} />
                            </>
                        ) : activeSession ? (
                            <>
                                <ClientOpenSessionCard
                                    session={activeSession}
                                    clientName={clientProfile?.name}
                                    onEnd={endClientSession}
                                    ending={discarding}
                                />
                                <Spacer height={Space.lg} />
                            </>
                        ) : null}

                        {activeAssignments.length > 0 ? (
                            <PrescribedWorkoutList
                                label="WORKOUTS"
                                assignments={activeAssignments}
                                onStart={start}
                                doneThisWeek={doneThisWeekByTemplate}
                                disabled={blocked}
                            />
                        ) : (
                            <>
                                <SectionLabel>WORKOUTS</SectionLabel>
                                <Spacer height={Space.sm} />
                                <ThemedText variant="meta" tone="muted">
                                    Nothing assigned yet. Assign a workout from its template in your Library.
                                </ThemedText>
                            </>
                        )}
                        <Spacer height={Space.sm} />
                        <ThemedButton variant="ghost" onPress={() => start()} disabled={blocked}>
                            <ThemedText tone={blocked ? 'muted' : 'body'}>Start without a plan</ThemedText>
                        </ThemedButton>
                        {startError ? (
                            <ThemedText variant="meta" tone="danger" style={styles.startError}>
                                {startError}
                            </ThemedText>
                        ) : null}
                        <Spacer height={Space.xl} />
                        {!loading && sessions.length > 0 && (
                            <SectionLabel style={styles.historyLabel}>HISTORY</SectionLabel>
                        )}
                    </>
                }
                ItemSeparatorComponent={() => <Spacer height={Space.sm} />}
                ListEmptyComponent={
                    !loading && (
                        <ThemedText variant="body" tone="muted" style={styles.empty}>
                            This client hasn&apos;t logged any sessions yet.
                        </ThemedText>
                    )
                }
                renderItem={({ item }) => (
                    // Opens the whole Session - every Set and the Client's notes
                    // - rather than expanding the row into only its differences.
                    <WorkoutListItem
                        workout={item}
                        onPress={() => router.push(`/clients/${clientId}/session/${item.id}`)}
                    />
                )}
            />
        </ThemedView>
    )
}

export default ClientDetail

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Space.md + 2,
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: Space.lg,
    },
    headerText: {
        gap: 2,
    },
    listContent: {
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: Space.xxl,
    },
    historyLabel: {
        marginBottom: Space.xs,
    },
    empty: {
        marginTop: Space.sm,
    },
    startError: {
        marginTop: Space.sm,
    },
})
