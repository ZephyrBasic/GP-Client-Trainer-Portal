import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import Pressable from '../../../../components/Touchable'
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router'

import ThemedView from '../../../../components/ThemedView'
import ThemedText from '../../../../components/ThemedText'
import ThemedTextInput from '../../../../components/ThemedTextInput'
import ThemedButton from '../../../../components/ThemedButton'
import OfflineBanner from '../../../../components/OfflineBanner'
import { PlaceholderRows } from '../../../../components/Placeholder'
import ScreenEnter from '../../../../components/ScreenEnter'
import ScreenSubtitle from '../../../../components/ScreenSubtitle'
import Spacer from '../../../../components/Spacer'
import SectionLabel from '../../../../components/SectionLabel'
import ExercisePicker from '../../../../components/ExercisePicker'
import ExerciseSetEditor from '../../../../components/ExerciseSetEditor'
import ExerciseReorderList, { reorderItemsFrom } from '../../../../components/ExerciseReorderList'
import ReorderButton from '../../../../components/ReorderButton'
import AddButton from '../../../../components/AddButton'
import FieldError from '../../../../components/FieldError'
import UnsavedChangesSheet from '../../../../components/UnsavedChangesSheet'
import { showToast } from '../../../../components/Toast'
import FolderPicker from '../../../../components/FolderPicker'
import { Space, SCREEN_PADDING } from '../../../../constants/Layout'
import { FontFamily } from '../../../../constants/Type'
import { useAuth } from '../../../../contexts/AuthContext'
import { draftsFrom, useExerciseDraft } from '../../../../hooks/useExerciseDraft'
import { useLeave } from '../../../../hooks/useLeave'
import { useOffline } from '../../../../hooks/useOffline'
import { useTemplateFolders } from '../../../../hooks/useTemplateFolders'
import {
    publishTemplateVersion,
    useTemplateVersion,
    useWorkoutTemplate,
} from '../../../../hooks/useWorkoutTemplates'
import { blankTargetError, storedSetFrom } from '../../../../utils/setDraft'

/**
 * Editing a Workout Template.
 *
 * The load is two reads: the Template holds identity and a pointer, the Version
 * it points at holds the contents. Saving does not write back to that Version -
 * it publishes a new one (ADR 0002), because Sessions cite the exact Version
 * they ran and rewriting it would silently change what a Client appears to have
 * been asked to do. The screen only ever says "save", though: Versions are how
 * history stays honest, not something an author should have to think about.
 *
 * Serves either author. A Workout Template is one kind of thing whoever wrote it,
 * so a Client editing their own saved routine gets this same screen and the same
 * versioning - the two differences are guarded below, and both are about
 * authorship rather than role: only the author may edit, and only a Trainer has
 * anyone to assign to.
 */
const EditWorkoutTemplate = () => {
    const { templateId } = useLocalSearchParams<{ templateId: string }>()
    const router = useRouter()
    const { profile } = useAuth()
    const navigation = useNavigation()

    // The way off the screen the author was asked about, held while the
    // unsaved-changes sheet is up and run once they've answered it.
    const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
    // Set just before leaving on purpose - after a save, or a discard - so the
    // guards below let that one departure through.
    const leaving = useRef(false)
    // Read by the guards through a ref so they don't resubscribe on every keystroke.
    const dirtyRef = useRef(false)

    const guard = useCallback((go: () => void) => {
        if (dirtyRef.current && !leaving.current) setPendingLeave(() => go)
        else go()
    }, [])

    // As in templates/new: a Client only ever edits their own from Today, so
    // their back and save go there; a Trainer's go down the Library.
    const { leave, fromToday } = useLeave({
        home: '/workouts/templates',
        homeLabel: 'Library',
        toToday: profile?.role !== 'trainer',
        guard,
    })

    // Every other way off: the header's back arrow, a swipe, a replace.
    // useLeave's guard covers the back controls it draws itself.
    useEffect(
        () =>
            navigation.addListener('beforeRemove', (e: any) => {
                if (!dirtyRef.current || leaving.current) return
                e.preventDefault()
                setPendingLeave(() => () => navigation.dispatch(e.data.action))
            }),
        [navigation]
    )

    // A web tab closed or refreshed. The browser draws its own prompt and
    // ignores any text offered, so this only switches it on.
    useEffect(() => {
        if (Platform.OS !== 'web') return
        const onUnload = (e: BeforeUnloadEvent) => {
            if (!dirtyRef.current || leaving.current) return
            e.preventDefault()
            e.returnValue = ''
        }
        window.addEventListener('beforeunload', onUnload)
        return () => window.removeEventListener('beforeunload', onUnload)
    }, [])

    const {
        template,
        loading: templateLoading,
        offline: templateOffline,
        retry: retryTemplate,
    } = useWorkoutTemplate(templateId)
    const {
        version,
        loading: versionLoading,
        offline: versionOffline,
        retry: retryVersion,
    } = useTemplateVersion(templateId, template?.currentVersionId)
    // Only to offer a folder to file this in; a Client's own Templates have none.
    const { folders } = useTemplateFolders(profile?.role === 'trainer' ? profile.uid : null)
    const offline = useOffline(templateOffline, versionOffline)

    // Either read can be the one that timed out, and the banner offers a single
    // button, so retry means retry both.
    const retry = () => {
        retryTemplate()
        retryVersion()
    }

    const [name, setName] = useState('')
    const [pickerOpen, setPickerOpen] = useState(false)
    // The Exercises as compact draggable rows instead of their Set editors
    // (components/ExerciseReorderList), and whether one is held right now.
    const [reordering, setReordering] = useState(false)
    const [dragging, setDragging] = useState(false)
    // Each drawn under what it is about, all at once (.claude/rules/ui.md).
    const [errors, setErrors] = useState<{ name?: string; exercises?: string; form?: string; sets?: Record<number, string> }>({})
    const [saving, setSaving] = useState(false)
    const nameRef = useRef<TextInput>(null)
    const scrollRef = useRef<ScrollView>(null)

    // Starts empty and is filled from the stored Version by the effect below;
    // an Exercise added afterwards gets the hook's default single blank row.
    const { exercises, setExercises, pickExercise, updateSet, addSet, removeSet, removeExercise, moveExercise } =
        useExerciseDraft()

    // Which Version the form on screen was filled from. The snapshot helper
    // subscribes with includeMetadataChanges, so a Version's document arrives
    // more than once (cache, then server confirmation) with identical contents;
    // without this guard the second delivery would wipe whatever the Trainer had
    // typed since the first. It also means publishing - which repoints the
    // Template at a new Version - correctly reloads the form from what was just
    // written, for the case where the navigation away doesn't happen.
    const [loadedVersionId, setLoadedVersionId] = useState(null)

    useEffect(() => {
        if (!version || version.id === loadedVersionId) return
        setName(template?.name ?? '')
        setExercises(draftsFrom(version.exercises))
        setLoadedVersionId(version.id)
    }, [version, template, loadedVersionId])

    const handlePickExercise = (exercise) => {
        setPickerOpen(false)
        pickExercise(exercise)
        setErrors((prev) => ({ ...prev, exercises: undefined }))
    }

    const targetExercises = exercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        fields: ex.fields,
        // Blank boxes stand, exactly as when the Template was authored: the
        // number of target Sets is part of the prescription. storedSetFrom is
        // the one place a measurement becomes a number, and it stores an empty
        // box as null rather than 0.
        sets: ex.sets.map((set) => storedSetFrom(set, ex.fields)),
    }))

    // Saving an unchanged draft would mint a Version identical to the one it
    // replaces, and every Client's history would then cite two Versions for
    // one workout. Compared as stored, so "50" retyped as "50.0" is no change.
    const unchanged = useMemo(() => {
        if (!version) return false
        const stored = (list) => JSON.stringify(list.map((ex) => [ex.exerciseId, ex.sets]))
        const loaded = draftsFrom(version.exercises).map((ex) => ({
            exerciseId: ex.exerciseId,
            sets: ex.sets.map((set) => storedSetFrom(set, ex.fields)),
        }))
        return name.trim() === (template?.name ?? '') && stored(targetExercises) === stored(loaded)
    }, [version, template, name, targetExercises])

    // Nothing to lose until the form has been filled from the stored Version.
    dirtyRef.current = Boolean(loadedVersionId) && !unchanged

    // `then` is where to go once saved: the departure the sheet was asked
    // about, or by default the same way back as the back button.
    const handleSave = async (then: () => void = leave) => {
        const trimmedName = name.trim()
        const sets = Object.fromEntries(
            exercises
                .map((ex, i) => [i, blankTargetError(ex.sets, ex.fields)])
                .filter(([, message]) => message)
        )
        const found = {
            name: trimmedName ? undefined : 'Name the template.',
            exercises: exercises.length === 0 ? 'Add at least one exercise.' : undefined,
            sets,
        }
        setErrors(found)
        // Invalid edits can't be saved, so the sheet steps aside for the
        // errors rather than leaving without them.
        if (found.name || found.exercises || Object.keys(sets).length) setPendingLeave(null)
        if (found.name) return nameRef.current?.focus()
        if (found.exercises || Object.keys(sets).length) return scrollRef.current?.scrollToEnd({ animated: true })

        setSaving(true)
        try {
            await publishTemplateVersion({
                templateId,
                name: trimmedName,
                exercises: targetExercises,
                currentVersionNumber: template?.currentVersionNumber,
            })
            leaving.current = true
            setPendingLeave(null)
            then()
            showToast('Changes saved')
        } catch (err) {
            setErrors({ form: err.message || 'Failed to save your changes.' })
            setPendingLeave(null)
            setSaving(false)
        }
    }

    const handleDiscard = () => {
        const go = pendingLeave
        leaving.current = true
        setPendingLeave(null)
        go?.()
    }

    // Only the author edits, and this is the affordance rather than the
    // enforcement - the rules refuse an update from anyone else, and refuse it
    // for both directions at once, since they test authorship and never a role.
    // A Client cannot open their Trainer's prescription and a Trainer cannot
    // open their Client's own routine, and both are denied by the same clause.
    //
    // Said plainly rather than by hiding the button: an assigned Client can read
    // this Template, so they may well arrive here from a link, and a form that
    // silently refuses to save is worse than one that says why.
    if (template && profile && template.authorId !== profile.uid) {
        return (
            <ThemedView style={styles.container}>
                <ThemedText variant="heading" tone="title">
                    {template.name}
                </ThemedText>
                <Spacer height={Space.sm} />
                <ThemedText variant="meta" tone="muted">
                    This workout belongs to whoever wrote it, and only they can change it. Yours are the ones
                    under &quot;Your own&quot;.
                </ThemedText>
            </ThemedView>
        )
    }

    // The Version is loaded before the form exists, so there is nothing to show
    // and nothing safe to save until it arrives.
    if (!loadedVersionId) {
        return (
            <ThemedView style={styles.container}>
                <OfflineBanner visible={offline} onRetry={retry} />
                {/* A Version already here is one the effect above is about to
                    load into the form, not a missing one - without `version` in
                    this test the failure copy painted for that frame. */}
                {templateLoading || versionLoading || version ? (
                    <PlaceholderRows />
                ) : (
                    <ThemedText variant="body" tone="muted">
                        This template isn&apos;t available.
                    </ThemedText>
                )}
            </ThemedView>
        )
    }

    return (
        <ThemedView style={styles.container}>
            <ScreenEnter play={fromToday}>
                <ScrollView
                    ref={scrollRef}
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    scrollEnabled={!dragging}
                >
                    <OfflineBanner visible={offline} onRetry={retry} />

                    <ScreenSubtitle>Editing</ScreenSubtitle>

                    {/* Assigning is reached from the Template, because "who is doing
                        this workout?" is a question about this Template and nothing
                        else. It leaves unsaved edits behind, which is correct: an
                        Assignment points at the Template, not at a draft.
                    
                        Trainers only, and not because a Client is forbidden to
                        prescribe - the rules would deny it - but because a Client
                        has no clients, so the roster behind this link is empty by
                        construction. A Client's own Template is simply not
                        prescribed. */}
                    {profile?.role === 'trainer' ? (
                        <>
                            <Pressable
                                onPress={() => router.push(`/workouts/templates/assign/${templateId}`)}
                                style={styles.link}
                            >
                                <ThemedText tone="accent" style={styles.addLink}>
                                    Assign to clients →
                                </ThemedText>
                            </Pressable>
                            <Spacer height={Space.lg} />
                        </>
                    ) : null}

                    <ThemedText variant="meta" tone="muted" style={styles.label}>
                        Name
                    </ThemedText>
                    <ThemedTextInput
                        ref={nameRef}
                        accessibilityLabel="Name"
                        value={name}
                        onChangeText={(text) => {
                            setName(text)
                            setErrors((prev) => ({ ...prev, name: undefined }))
                        }}
                        placeholder="Name this template"
                        autoCapitalize="words"
                        editable={!saving}
                        invalid={Boolean(errors.name)}
                    />
                    <FieldError>{errors.name}</FieldError>

                    {profile?.role === 'trainer' && folders.length > 0 ? (
                        <>
                            <Spacer height={Space.lg} />
                            <FolderPicker
                                templateId={templateId}
                                folderId={template?.folderId}
                                folders={folders}
                                disabled={saving}
                            />
                        </>
                    ) : null}

                    <Spacer height={Space.xl} />
                    <View style={styles.sectionHead}>
                        <SectionLabel>EXERCISES</SectionLabel>
                        {exercises.length > 1 || reordering ? (
                            <ReorderButton reordering={reordering} onPress={() => setReordering(!reordering)} disabled={saving} />
                        ) : null}
                    </View>

                    {exercises.length === 0 ? (
                        <>
                            <Spacer height={Space.sm} />
                            <ThemedText variant="meta" tone="muted">
                                Add an exercise from the catalog, then set the targets for each set.
                            </ThemedText>
                        </>
                    ) : null}

                    {reordering ? (
                        <>
                            <Spacer height={Space.md} />
                            <ExerciseReorderList
                                items={reorderItemsFrom(exercises)}
                                onMove={(from, to) => {
                                    moveExercise(from, to)
                                    // Set errors are keyed by position, which just changed.
                                    setErrors((prev) => ({ ...prev, sets: undefined }))
                                }}
                                onDragChange={setDragging}
                            />
                        </>
                    ) : exercises.map((exercise, exIndex) => (
                        <View key={`${exercise.exerciseId}-${exIndex}`}>
                            <Spacer height={Space.xl} />
                            <ExerciseSetEditor
                                name={exercise.name}
                                exerciseId={exercise.exerciseId}
                                fields={exercise.fields}
                                sets={exercise.sets}
                                hint="Targets. Leave a box blank if it doesn't apply."
                                editable={!saving}
                                error={errors.sets?.[exIndex]}
                                onChangeSet={(setIndex, field, value) => {
                                    updateSet(exIndex, setIndex, field, value)
                                    if (errors.sets?.[exIndex]) setErrors((prev) => ({ ...prev, sets: { ...prev.sets, [exIndex]: undefined } }))
                                }}
                                onAddSet={() => addSet(exIndex)}
                                onRemoveSet={(setIndex) => removeSet(exIndex, setIndex)}
                                onRemoveExercise={() => removeExercise(exIndex)}
                            />
                        </View>
                    ))}

                    <Spacer height={Space.xl} />
                    {/* Hidden while reordering, so "Done" is the one way back
                        to the Sets and nothing lands in a list being sorted. */}
                    {reordering ? null : (
                        <AddButton label="Add exercise" onPress={() => setPickerOpen(true)} disabled={saving} />
                    )}
                    <FieldError>{errors.exercises}</FieldError>
                    <FieldError>{errors.form}</FieldError>

                    <Spacer height={Space.xxl} />
                    <ThemedButton onPress={() => handleSave()} disabled={saving || unchanged}>
                        <ThemedText variant="cardTitle" tone="onPrimary">
                            {saving ? 'Saving...' : unchanged ? 'No changes to save' : 'Save changes'}
                        </ThemedText>
                    </ThemedButton>
                    <Spacer height={Space.xl} />
                </ScrollView>
            </ScreenEnter>

            <ExercisePicker
                visible={pickerOpen}
                onSelect={handlePickExercise}
                onClose={() => setPickerOpen(false)}
            />
            <UnsavedChangesSheet
                visible={Boolean(pendingLeave) && !saving}
                onClose={() => setPendingLeave(null)}
                onSave={() => handleSave(pendingLeave ?? leave)}
                onDiscard={handleDiscard}
            />
        </ThemedView>
    )
}

export default EditWorkoutTemplate

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: SCREEN_PADDING,
    },
    scrollContent: {
        paddingBottom: Space.xl,
    },
    label: {
        marginBottom: Space.xs + 2,
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    addLink: {
        fontFamily: FontFamily.label,
        fontSize: 13,
    },
    link: {
        minHeight: 44,
        justifyContent: 'center',
        alignSelf: 'flex-start',
    },
})
