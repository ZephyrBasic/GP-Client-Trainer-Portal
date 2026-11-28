import { useEffect, useRef, useState } from 'react'
import { StyleSheet, TextInput } from 'react-native'

import BottomSheet from './BottomSheet'
import FieldError from './FieldError'
import Pressable from './Touchable'
import Spacer from './Spacer'
import ThemedButton from './ThemedButton'
import ThemedText from './ThemedText'
import ThemedTextInput from './ThemedTextInput'
import { Space } from '../constants/Layout'
import {
    createTemplateFolder,
    deleteTemplateFolder,
    FOLDER_NAME_MAX,
    folderErrorMessage,
    folderNameError,
    renameTemplateFolder,
} from '../hooks/useTemplateFolders'
import { showToast } from './Toast'

type Props = {
    visible: boolean
    onClose: () => void
    ownerId: string
    folders: any[]
    /** The folder being edited, or null to create one. */
    folder?: any | null
    /** Ids of the Templates filed in `folder`, which move to Unfiled if it is deleted. */
    templateIds?: string[]
}

/**
 * Creating, renaming and deleting a Library folder (hooks/useTemplateFolders).
 *
 * Deleting asks once, in place, and says what happens to the folder's
 * Templates - they move to Unfiled - because "delete folder" next to a list of
 * workouts reads as deleting the workouts.
 */
const FolderSheet = ({ visible, onClose, ownerId, folders, folder, templateIds = [] }: Props) => {
    const [name, setName] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [confirmingDelete, setConfirmingDelete] = useState(false)
    const [busy, setBusy] = useState(false)
    const inputRef = useRef<TextInput>(null)

    useEffect(() => {
        if (!visible) return
        setName(folder?.name ?? '')
        setError(null)
        setConfirmingDelete(false)
        setBusy(false)
    }, [visible, folder])

    const save = async () => {
        const problem = folderNameError(name, folders, folder?.id)
        if (problem) {
            setError(problem)
            inputRef.current?.focus()
            return
        }
        setBusy(true)
        if (!folder) {
            try {
                await createTemplateFolder(ownerId, name)
                showToast(`Folder "${name.trim()}" created.`)
                onClose()
            } catch (err) {
                setError(folderErrorMessage(err))
                setBusy(false)
            }
            return
        }
        try {
            await renameTemplateFolder(folder.id, name)
            showToast('Folder renamed.')
            onClose()
        } catch (err) {
            setError(folderErrorMessage(err))
            setBusy(false)
        }
    }

    const remove = async () => {
        setBusy(true)
        try {
            await deleteTemplateFolder(folder.id, templateIds)
            showToast(templateIds.length ? 'Folder deleted. Its templates are in Unfiled.' : 'Folder deleted.')
            onClose()
        } catch (err) {
            setError(folderErrorMessage(err))
            setBusy(false)
        }
    }

    const count = templateIds.length

    return (
        <BottomSheet visible={visible} onClose={onClose}>
            <ThemedText variant="heading" tone="title">
                {folder ? 'Edit folder' : 'New folder'}
            </ThemedText>
            <Spacer height={Space.md} />
            <ThemedText variant="meta" tone="muted">
                Folder name
            </ThemedText>
            <Spacer height={Space.xs} />
            <ThemedTextInput
                ref={inputRef}
                value={name}
                onChangeText={(text) => {
                    setName(text)
                    if (error) setError(null)
                }}
                placeholder="e.g. Strength, Rehab, Bootcamp"
                maxLength={FOLDER_NAME_MAX}
                invalid={Boolean(error)}
                editable={!busy}
                autoFocus={!folder}
                onSubmitEditing={save}
                returnKeyType="done"
            />
            <FieldError>{error}</FieldError>
            <Spacer height={Space.lg} />

            {confirmingDelete ? (
                <>
                    <ThemedText variant="meta" tone="body">
                        {count
                            ? `Delete "${folder.name}"? Its ${count} template${count === 1 ? '' : 's'} move to Unfiled. No template is deleted and assignments stay.`
                            : `Delete "${folder.name}"? It's empty.`}
                    </ThemedText>
                    <Spacer height={Space.sm} />
                    <ThemedButton variant="destructive" onPress={remove} disabled={busy}>
                        <ThemedText variant="cardTitle" tone="onPrimary">
                            {busy ? 'Deleting...' : 'Yes, delete folder'}
                        </ThemedText>
                    </ThemedButton>
                    <Pressable onPress={() => setConfirmingDelete(false)} style={styles.cancel} disabled={busy}>
                        <ThemedText variant="body" tone="muted">
                            Keep it
                        </ThemedText>
                    </Pressable>
                </>
            ) : (
                <>
                    <ThemedButton onPress={save} disabled={busy}>
                        <ThemedText variant="cardTitle" tone="onPrimary">
                            {busy ? 'Saving...' : folder ? 'Save name' : 'Create folder'}
                        </ThemedText>
                    </ThemedButton>
                    {folder ? (
                        <>
                            <Spacer height={Space.sm} />
                            <ThemedButton variant="danger" onPress={() => setConfirmingDelete(true)} disabled={busy}>
                                <ThemedText variant="body" tone="danger">
                                    Delete folder
                                </ThemedText>
                            </ThemedButton>
                        </>
                    ) : null}
                    <Pressable onPress={onClose} style={styles.cancel} disabled={busy}>
                        <ThemedText variant="body" tone="muted">
                            Cancel
                        </ThemedText>
                    </Pressable>
                </>
            )}
        </BottomSheet>
    )
}

export default FolderSheet

const styles = StyleSheet.create({
    cancel: {
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
    },
})
