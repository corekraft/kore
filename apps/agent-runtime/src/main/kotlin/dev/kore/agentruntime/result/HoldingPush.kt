package dev.kore.agentruntime.result

import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.util.HexFormat

data class TreeEntry(
    val path: String,
    val mode: String,
    val blob: String,
)

interface HoldingRepository {
    fun head(branch: String): String?

    fun blob(content: ByteArray): String

    fun tree(entries: List<TreeEntry>): String

    fun treeOf(commit: String): String

    fun commit(
        message: String,
        tree: String,
        parent: String?,
    ): String

    fun createBranch(
        branch: String,
        commit: String,
    )

    fun advanceBranch(
        branch: String,
        commit: String,
    )
}

sealed interface PushOutcome {
    data class Pushed(
        val branch: String,
        val commit: String,
    ) : PushOutcome

    data class Refused(val refusal: ResultRefusal) : PushOutcome
}

class HoldingPush(
    private val repository: HoldingRepository,
    private val check: ResultCheck,
) {
    fun push(
        ticket: Int,
        base: String,
        changes: List<FileChange>,
        baseContent: (String) -> ByteArray? = { null },
    ): PushOutcome =
        when (val verdict = check.check(changes, baseContent)) {
            is ResultVerdict.Refused -> PushOutcome.Refused(verdict.refusal)
            is ResultVerdict.Accepted -> write(ticket, changes, manifest(ticket, base, changes, verdict))
        }

    private fun write(
        ticket: Int,
        changes: List<FileChange>,
        manifest: ByteArray,
    ): PushOutcome {
        val branch = "ticket/$ticket"
        val head = repository.head(branch)
        val files =
            changes.filterIsInstance<WrittenFile>().map {
                TreeEntry("files/${it.path}", it.mode, repository.blob(it.content))
            }
        val tree = repository.tree(files + TreeEntry("manifest.json", "100644", repository.blob(manifest)))
        if (head != null && repository.treeOf(head) == tree) return PushOutcome.Pushed(branch, head)
        val commit = repository.commit("ticket $ticket", tree, head)
        if (head == null) repository.createBranch(branch, commit) else repository.advanceBranch(branch, commit)
        return PushOutcome.Pushed(branch, commit)
    }

    private fun manifest(
        ticket: Int,
        base: String,
        changes: List<FileChange>,
        verdict: ResultVerdict.Accepted,
    ): ByteArray =
        mapper.writeValueAsBytes(
            mapOf(
                "ticket" to ticket,
                "base" to base,
                "files" to changes.sortedBy { it.path }.map(::entryOf),
                "namedToReader" to verdict.namedToReader,
                "randomStrings" to verdict.randomStrings,
            ),
        )

    private fun entryOf(change: FileChange): Map<String, Any> =
        when (change) {
            is DeletedFile -> mapOf("path" to change.path, "deleted" to true)
            is WrittenFile ->
                mapOf("path" to change.path, "mode" to change.mode, "sha256" to sha256(change.content))
        }

    private fun sha256(content: ByteArray): String =
        HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content))

    private companion object {
        val mapper: JsonMapper = JsonMapper.builder().build()
    }
}
