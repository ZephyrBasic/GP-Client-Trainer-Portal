import {
    collection,
    deleteField,
    doc,
    query,
    serverTimestamp,
    setDoc,
    updateDoc,
    where,
    writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { useFirestoreQuery } from './useFirestoreSnapshot'

// A folder is how a Trainer organises their Library, and nothing else. It is
// not a Program (ADR 0001): it carries no order, no schedule and no Client, and
// a Client never sees one. One level deep, and a Template sits in at most one.
//
//   templateFolders/{folderId}   ownerId, name, createdAt
//   workoutTemplates/{id}.folderId   absent means Unfiled
//
// The pointer lives on the Template's identity document, not on a Version:
// filing a workout is not progressing it, so moving one publishes nothing and
// every Session's citation stays exactly where it was (ADR 0002).
//
// Its own collection rather than a list on the Trainer's profile, because a
// Trainer's profile is readable by each of their Clients, and a folder called
// "Rehab - knee" names someone.
export const FOLDERS = 'templateFolders'
const TEMPLATES = 'workoutTemplates'

export const FOLDER_NAME_MAX = 40

/** Sorted by name, so the Library reads the same every time it opens. */
export const useTemplateFolders = (ownerId?: string | null) => {
    const { data, loading, offline, error, retry } = useFirestoreQuery(
        () => (ownerId ? query(collection(db, FOLDERS), where('ownerId', '==', ownerId)) : null),
        [ownerId],
        { sort: (a, b) => (a.name ?? '').localeCompare(b.name ?? '') }
    )

    return { folders: data, loading, offline, error, retry }
}

/** The name a folder would be saved under, or why it can't be. */
export const folderNameError = (name: string, folders: any[], exceptId?: string | null): string | null => {
    const trimmed = name.trim()
    if (!trimmed) return 'Name the folder.'
    if (trimmed.length > FOLDER_NAME_MAX) return `Keep it under ${FOLDER_NAME_MAX} characters.`
    const clash = folders.some((f) => f.id !== exceptId && (f.name ?? '').toLowerCase() === trimmed.toLowerCase())
    return clash ? 'There is already a folder with that name.' : null
}

/**
 * Creates a folder, resolving once the server accepts it or after a short wait.
 *
 * Not a plain await: a Firestore write's promise resolves only on the server's
 * acknowledgement, which offline is never, and a sheet stuck on "Saving..." in
 * a gym basement is worse than an optimistic close - the local cache already
 * shows the folder. But a write the rules *refuse* comes back within a round
 * trip, and swallowing that is how "Create folder" came to do nothing visible
 * at all: the sheet closed, the toast said created, and the folder never
 * appeared (review feedback, 2026-11). So a refusal inside the window throws;
 * silence past it is taken as offline and treated as success.
 */
export const createTemplateFolder = async (ownerId: string, name: string): Promise<string> => {
    const ref = doc(collection(db, FOLDERS))
    const write = setDoc(ref, { ownerId, name: name.trim(), createdAt: serverTimestamp() })
    await Promise.race([write, new Promise((resolve) => setTimeout(resolve, WRITE_WAIT_MS))])
    // A refusal after the window has nobody left to tell; log it rather than
    // leave an unhandled rejection.
    write.catch((err) => console.warn('[folders] create was not accepted:', err))
    return ref.id
}

// How long to wait for the server before assuming offline. A refusal from the
// rules arrives well inside this on any working connection.
const WRITE_WAIT_MS = 2500

/** A folder error said in words, so a rules refusal isn't a bare error code. */
export const folderErrorMessage = (err: any): string =>
    err?.code === 'permission-denied'
        ? "Folders aren't available on this account yet. Nothing was saved."
        : err?.message || 'That did not save. Try again.'

export const renameTemplateFolder = (folderId: string, name: string): Promise<void> =>
    updateDoc(doc(db, FOLDERS, folderId), { name: name.trim() })

/**
 * Deletes the folder and moves its Templates to Unfiled, in one batch.
 *
 * One batch so a half-done delete can't leave Templates pointing at a folder
 * that no longer exists. The Library would still show those under Unfiled (it
 * treats an unknown folderId as none), but the pointer would come back to life
 * if a folder with that id were ever created, which a batch rules out.
 * Nothing about a Template's contents, Versions or Assignments changes.
 */
export const deleteTemplateFolder = async (folderId: string, templateIds: string[]): Promise<void> => {
    const batch = writeBatch(db)
    templateIds.forEach((id) => batch.update(doc(db, TEMPLATES, id), { folderId: deleteField() }))
    batch.delete(doc(db, FOLDERS, folderId))
    await batch.commit()
}

/** Files a Template, or unfiles it with null. Publishes no Version. */
export const moveTemplateToFolder = (templateId: string, folderId: string | null): Promise<void> =>
    updateDoc(doc(db, TEMPLATES, templateId), { folderId: folderId ?? deleteField() })
