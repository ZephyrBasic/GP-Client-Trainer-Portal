import { useMemo, useState } from 'react'
import { FlatList, StyleSheet, useColorScheme, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Pressable from '../../../../components/Touchable'
import { useRouter } from 'expo-router'

import ThemedView from '../../../../components/ThemedView'
import ThemedText from '../../../../components/ThemedText'
import ThemedCard from '../../../../components/ThemedCard'
import ThemedButton from '../../../../components/ThemedButton'
import OfflineBanner from '../../../../components/OfflineBanner'
import ScreenSubtitle from '../../../../components/ScreenSubtitle'
import Spacer from '../../../../components/Spacer'
import FadeIn from '../../../../components/FadeIn'
import { PlaceholderRows } from '../../../../components/Placeholder'
import SectionLabel from '../../../../components/SectionLabel'
import FolderSheet from '../../../../components/FolderSheet'
import { Colors } from '../../../../constants/Colors'
import { useTemplateFolders } from '../../../../hooks/useTemplateFolders'
import { Space, SCREEN_PADDING } from '../../../../constants/Layout'
import { useAuth } from '../../../../contexts/AuthContext'
import { useTrainerAssignments } from '../../../../hooks/useAssignments'
import { useClients } from '../../../../hooks/useClients'
import { useOffline } from '../../../../hooks/useOffline'
import { useWorkoutTemplates } from '../../../../hooks/useWorkoutTemplates'

/**
 * The Templates this person authored.
 *
 * Keyed on the signed-in uid rather than on a role, so it serves a Client's own
 * saved Templates unchanged once those exist. Prescribed Templates - the ones a
 * Client can see because a Trainer assigned them - arrive with Assignments and
 * belong in a second list, not this one.
 */
// Group key for Templates in no folder. Not a valid Firestore id, so it can't
// collide with a real folder's.
const UNFILED = '__unfiled__'

type FolderGroup = { id: string; name: string; folder: any | null; items: any[] }
type LibraryRow =
    | { key: string; kind: 'header'; group: FolderGroup; open: boolean }
    | { key: string; kind: 'empty' }
    | { key: string; kind: 'template'; item: any }

const WorkoutTemplates = () => {
    const { profile } = useAuth()
    const colorScheme = useColorScheme()
    const theme = Colors[colorScheme] ?? Colors.light
    const router = useRouter()
    const { templates, loading, offline: templatesOffline, retry: retryTemplates } =
        useWorkoutTemplates(profile?.uid)
    // Only for the count in the subtitle - "who is looking at these?" is the
    // question a Trainer opens this list with, and the answer is one number.
    const { clients, loading: clientsLoading, offline: clientsOffline, retry: retryClients } = useClients(
        profile?.role === 'trainer' ? profile.uid : null
    )
    // Only to count who is on each Template. One subscription for the whole
    // roster rather than a read per row: the Trainer's Assignments are already
    // fetched as one query elsewhere, and "assigned to 3 clients" is the answer
    // this list exists to give.
    const {
        assignments,
        offline: assignmentsOffline,
        retry: retryAssignments,
    } = useTrainerAssignments(profile?.role === 'trainer' ? profile.uid : null)
    // Folders are a Trainer's filing (hooks/useTemplateFolders). A Client's own
    // saved Templates stay one flat list: there are a handful, and nobody asked.
    const isTrainer = profile?.role === 'trainer'
    const { folders, error: foldersError, offline: foldersOffline, retry: retryFolders } = useTemplateFolders(
        isTrainer ? profile.uid : null
    )
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
    const [sheet, setSheet] = useState<{ folder: any | null } | null>(null)

    const offline = useOffline(templatesOffline, clientsOffline, assignmentsOffline, foldersOffline)

    const retry = () => {
        retryTemplates()
        retryClients()
        retryAssignments()
        retryFolders()
    }

    // One flat list of rows - folder headers and the Templates under them - so
    // the FlatList keeps virtualising however the Library is filed. A Template
    // pointing at a folder that no longer exists is Unfiled, never hidden.
    const rows = useMemo((): LibraryRow[] => {
        if (!isTrainer || folders.length === 0) {
            return templates.map((item): LibraryRow => ({ key: item.id, kind: 'template', item }))
        }
        const known = new Set(folders.map((f) => f.id))
        const groups: FolderGroup[] = [
            ...folders.map((f) => ({ id: f.id, name: f.name, folder: f, items: templates.filter((t) => t.folderId === f.id) })),
            { id: UNFILED, name: 'Unfiled', folder: null, items: templates.filter((t) => !t.folderId || !known.has(t.folderId)) },
        ]
        return groups
            .filter((g) => g.id !== UNFILED || g.items.length > 0)
            .flatMap((g): LibraryRow[] => {
                const open = !collapsed[g.id]
                const header: LibraryRow = { key: `h-${g.id}`, kind: 'header', group: g, open }
                if (!open) return [header]
                if (g.items.length === 0) return [header, { key: `e-${g.id}`, kind: 'empty' }]
                return [header, ...g.items.map((item): LibraryRow => ({ key: item.id, kind: 'template', item }))]
            })
    }, [isTrainer, folders, templates, collapsed])

    const sheetTemplateIds = sheet?.folder
        ? templates.filter((t) => t.folderId === sheet.folder.id).map((t) => t.id)
        : []

    // Inactive Assignments do not count - an unassigned Client is not on this
    // workout, however much of their record survives (ADR 0004).
    const assignedCount = assignments.reduce((counts, assignment) => {
        if (assignment.active !== false) {
            counts[assignment.templateId] = (counts[assignment.templateId] ?? 0) + 1
        }
        return counts
    }, {})

    return (
        <ThemedView style={styles.container}>
            <FlatList
                data={rows}
                keyExtractor={(row) => row.key}
                contentContainerStyle={styles.listContent}
                ListHeaderComponent={
                    <>
                        <OfflineBanner visible={offline} onRetry={retry} />
                        {/* Blank until both counts are real - "0 templates"
                            on the way to "4 templates" is a flicker. */}
                        <ScreenSubtitle>
                            {loading || clientsLoading ? (
                                ' '
                            ) : (
                                <>
                                    {templates.length} template{templates.length === 1 ? '' : 's'}
                                    {profile?.role === 'trainer'
                                        ? ` · ${clients.length} client${clients.length === 1 ? '' : 's'}`
                                        : ''}
                                </>
                            )}
                        </ScreenSubtitle>
                        {/* Said rather than shown as no folders: a refused read
                            looks exactly like an empty Library otherwise, and
                            New folder would then seem to do nothing. */}
                        {isTrainer && foldersError ? (
                            <>
                                <ThemedCard muted>
                                    <ThemedText variant="meta" tone="muted">
                                        Folders couldn&apos;t be loaded, so templates are shown unfiled.
                                    </ThemedText>
                                </ThemedCard>
                                <Spacer height={Space.md} />
                            </>
                        ) : null}
                    </>
                }
                ListFooterComponent={
                    <>
                        {/* Under the list, not over it. The Trainer opens this
                            screen to look at what they already wrote far more
                            often than to write another one, and a button above
                            the fold pushes the answer down. */}
                        <Spacer height={Space.lg} />
                        <ThemedButton onPress={() => router.push('/workouts/templates/new')}>
                            <ThemedText variant="cardTitle" tone="onPrimary">
                                New template
                            </ThemedText>
                        </ThemedButton>
                        {isTrainer ? (
                            <>
                                <Spacer height={Space.sm} />
                                <ThemedButton variant="ghost" onPress={() => setSheet({ folder: null })}>
                                    <ThemedText variant="body" tone="body">
                                        New folder
                                    </ThemedText>
                                </ThemedButton>
                            </>
                        ) : null}
                    </>
                }
                ItemSeparatorComponent={() => <Spacer height={Space.sm + 2} />}
                ListEmptyComponent={
                    loading ? (
                        <PlaceholderRows />
                    ) : (
                        <FadeIn>
                            <ThemedText variant="body" tone="muted" style={styles.empty}>
                                No templates yet. Tap &quot;New template&quot; to build a workout you can reuse.
                            </ThemedText>
                        </FadeIn>
                    )
                }
                renderItem={({ item: row, index }) => {
                    if (row.kind === 'header') {
                        const { group, open } = row
                        return (
                            <View style={[styles.folderHead, index > 0 && styles.folderHeadGap]}>
                                <Pressable
                                    onPress={() => setCollapsed((c) => ({ ...c, [group.id]: !c[group.id] }))}
                                    style={styles.folderToggle}
                                    accessibilityRole="button"
                                    accessibilityState={{ expanded: open }}
                                    accessibilityLabel={`${group.name}, ${group.items.length} template${group.items.length === 1 ? '' : 's'}`}
                                >
                                    <Ionicons
                                        name={open ? 'chevron-down' : 'chevron-forward'}
                                        size={14}
                                        color={theme.iconColor}
                                    />
                                    <SectionLabel>{group.name.toUpperCase()}</SectionLabel>
                                    <ThemedText variant="small" tone="faint">
                                        {group.items.length}
                                    </ThemedText>
                                </Pressable>
                                {group.folder ? (
                                    <Pressable
                                        onPress={() => setSheet({ folder: group.folder })}
                                        style={styles.folderEdit}
                                        accessibilityLabel={`Edit folder ${group.name}`}
                                    >
                                        <ThemedText variant="meta" tone="accent">
                                            Edit
                                        </ThemedText>
                                    </Pressable>
                                ) : null}
                            </View>
                        )
                    }
                    if (row.kind === 'empty') {
                        return (
                            <ThemedCard muted>
                                <ThemedText variant="meta" tone="muted">
                                    No templates here yet. Move one in from its editor.
                                </ThemedText>
                            </ThemedCard>
                        )
                    }
                    const item = row.item
                    return (
                    // Opening a Template is editing it, and editing publishes a
                    // new Version - so the row goes straight to the editor rather
                    // than through a read-only detail screen it would only have
                    // to offer an "Edit" button on.
                    <Pressable onPress={() => router.push(`/workouts/templates/${item.id}`)}>
                        {/* Drawn like every other: an unassigned Template was
                            greyed out and read as disabled, when it is fully
                            editable. The line under the name says who has it. */}
                        <ThemedCard>
                            <View style={styles.titleRow}>
                                <ThemedText
                                    variant="cardTitle"
                                    tone="title"
                                    style={styles.name}
                                    numberOfLines={1}
                                >
                                    {item.name}
                                </ThemedText>
                            </View>
                            <ThemedText variant="small" tone="muted" style={styles.version}>
                                {[
                                    item.currentVersionExerciseCount
                                        ? `${item.currentVersionExerciseCount} exercise${item.currentVersionExerciseCount === 1 ? '' : 's'}`
                                        : null,
                                    assignedCount[item.id]
                                        ? `assigned to ${assignedCount[item.id]} client${assignedCount[item.id] === 1 ? '' : 's'}`
                                        : 'not assigned',
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </ThemedText>
                        </ThemedCard>
                    </Pressable>
                    )
                }}
            />
            {isTrainer ? (
                <FolderSheet
                    visible={Boolean(sheet)}
                    onClose={() => setSheet(null)}
                    ownerId={profile.uid}
                    folders={folders}
                    folder={sheet?.folder ?? null}
                    templateIds={sheetTemplateIds}
                />
            ) : null}
        </ThemedView>
    )
}

export default WorkoutTemplates

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: SCREEN_PADDING,
    },
    listContent: {
        paddingBottom: Space.xxl,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: Space.sm + 2,
    },
    name: {
        flex: 1,
    },
    version: {
        marginTop: 2,
    },
    empty: {
        marginTop: Space.sm,
    },
    folderHead: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Space.xs,
    },
    folderHeadGap: {
        marginTop: Space.md,
    },
    folderToggle: {
        flex: 1,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Space.sm,
    },
    folderEdit: {
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: Space.sm,
        alignItems: 'center',
        justifyContent: 'center',
    },
})
