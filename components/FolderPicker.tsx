import { useState } from 'react'
import { StyleSheet, useColorScheme, View } from 'react-native'

import Pressable from './Touchable'
import ThemedText from './ThemedText'
import { showToast } from './Toast'
import { Colors } from '../constants/Colors'
import { Radius, Space } from '../constants/Layout'
import { moveTemplateToFolder } from '../hooks/useTemplateFolders'

type Props = {
    templateId: string
    /** The Template's current folderId, absent when Unfiled. */
    folderId?: string | null
    folders: any[]
    disabled?: boolean
}

/**
 * Which Library folder a Template sits in, on the Template's editor.
 *
 * A tap files it straight away, apart from the Save button: filing is not an
 * edit to the workout, publishes no Version (hooks/useTemplateFolders), and
 * shouldn't be lost because the Trainer backed out of unrelated changes.
 * Drawn only once the Trainer has a folder - with none, there is nothing to pick.
 */
const FolderPicker = ({ templateId, folderId, folders, disabled }: Props) => {
    const colorScheme = useColorScheme()
    const theme = Colors[colorScheme] ?? Colors.light
    // Shown at once rather than waiting for the snapshot, so the pill moves on
    // the tap even on poor signal.
    const [pending, setPending] = useState<string | null | undefined>(undefined)

    if (folders.length === 0) return null

    const known = folders.some((f) => f.id === folderId)
    const current = pending !== undefined ? pending : known ? folderId : null

    const pick = (id: string | null) => {
        if (id === current) return
        setPending(id)
        moveTemplateToFolder(templateId, id)
            .then(() => showToast(id ? `Moved to ${folders.find((f) => f.id === id)?.name}.` : 'Moved to Unfiled.'))
            .catch(() => {
                setPending(undefined)
                showToast('Could not move this template. Try again.')
            })
    }

    const options = [{ id: null, name: 'Unfiled' }, ...folders.map((f) => ({ id: f.id, name: f.name }))]

    return (
        <View>
            <ThemedText variant="meta" tone="muted" style={styles.label}>
                Folder
            </ThemedText>
            <View style={styles.pills}>
                {options.map((o) => {
                    const on = o.id === current
                    return (
                        <Pressable
                            key={o.id ?? 'unfiled'}
                            onPress={() => pick(o.id)}
                            disabled={disabled}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: on }}
                            style={[
                                styles.pill,
                                on
                                    ? { borderColor: theme.iconColorFocused, backgroundColor: theme.accentTint }
                                    : { borderColor: theme.line },
                            ]}
                        >
                            <ThemedText variant="small" tone={on ? 'accent' : 'muted'}>
                                {o.name}
                            </ThemedText>
                        </Pressable>
                    )
                })}
            </View>
        </View>
    )
}

export default FolderPicker

const styles = StyleSheet.create({
    label: {
        marginBottom: Space.sm,
    },
    pills: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Space.sm,
    },
    pill: {
        minHeight: 36,
        justifyContent: 'center',
        borderWidth: 1,
        borderRadius: Radius.pill,
        paddingHorizontal: Space.md,
    },
})
