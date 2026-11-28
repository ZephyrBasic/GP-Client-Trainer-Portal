import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import ThemedText from './ThemedText'
import ThemedButton from './ThemedButton'
import ThemedCard from './ThemedCard'
import SectionLabel from './SectionLabel'
import Spacer from './Spacer'
import { Space } from '../constants/Layout'
import { elapsedSecondsBetween, formatAgo } from '../utils/elapsed'

type Props = {
    /** The Session the Client started on their own phone and has not finished. */
    session: any
    clientName?: string | null
    onEnd: () => void
    ending?: boolean
}

/**
 * A Session the Client left open on their own phone, seen from the Trainer's.
 *
 * One open Session per Client (ADR 0003) is right, but it used to leave a
 * Trainer standing in front of their Client with every Start button greyed out
 * and no way forward but asking for the Client's phone. This lets the Trainer
 * end it from here.
 *
 * Ending is a discard, never a save, and the confirm says so. The Sets a Client
 * ticks off live only on their device until they finish (utils/liveSessionDraft):
 * the open Session document holds none of them, so there is nothing on this side
 * to save. What the Client did is lost unless they finish on their own phone
 * first, and the confirm offers that as the alternative rather than hiding it.
 */
const ClientOpenSessionCard = ({ session, clientName, onEnd, ending }: Props) => {
    const [confirming, setConfirming] = useState(false)

    if (!session) return null

    const first = (clientName ?? '').trim().split(' ')[0] || 'Your client'
    const name = session.templateName || 'Session without a plan'
    const elapsed = elapsedSecondsBetween(session.startedAt?.toMillis?.())

    return (
        <ThemedCard muted>
            <SectionLabel>{`OPEN ON ${first.toUpperCase()}'S PHONE`}</SectionLabel>
            <Spacer height={Space.xs} />
            <ThemedText variant="cardTitle" tone="title">
                {name}
            </ThemedText>
            <ThemedText variant="meta" tone="muted">
                Started {formatAgo(elapsed)}. You can&apos;t start a session with {first} while it&apos;s open.
            </ThemedText>
            <Spacer height={Space.sm} />

            {confirming ? (
                <>
                    <ThemedText variant="meta" tone="body">
                        End {first}&apos;s session? It closes on their phone and any sets they checked off
                        are not saved. To keep them, ask {first} to finish it on their phone instead.
                    </ThemedText>
                    <Spacer height={Space.sm} />
                    <View style={styles.actions}>
                        <ThemedButton
                            variant="ghost"
                            onPress={() => setConfirming(false)}
                            disabled={ending}
                            style={styles.action}
                        >
                            <ThemedText variant="small" tone="body" style={styles.label}>
                                Keep it
                            </ThemedText>
                        </ThemedButton>
                        <ThemedButton variant="destructive" onPress={onEnd} disabled={ending} style={styles.action}>
                            <ThemedText variant="small" tone="onPrimary" style={styles.label}>
                                {ending ? 'Ending...' : 'Yes, end it'}
                            </ThemedText>
                        </ThemedButton>
                    </View>
                </>
            ) : (
                <ThemedButton variant="danger" onPress={() => setConfirming(true)}>
                    <ThemedText variant="small" tone="danger" style={styles.label}>
                        End their session
                    </ThemedText>
                </ThemedButton>
            )}
        </ThemedCard>
    )
}

export default ClientOpenSessionCard

const styles = StyleSheet.create({
    actions: {
        flexDirection: 'row',
        gap: Space.sm,
    },
    action: {
        flex: 1,
    },
    label: {
        fontWeight: '600',
    },
})
