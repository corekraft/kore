package dev.kore.agentruntime.result

import java.util.TreeSet

sealed interface FileChange {
    val path: String
}

class WrittenFile(
    override val path: String,
    val mode: String,
    val content: ByteArray,
) : FileChange

data class DeletedFile(override val path: String) : FileChange

data class ResultLimits(
    val files: Int = 200,
    val fileBytes: Int = 1024 * 1024,
    val totalBytes: Int = 5 * 1024 * 1024,
)

enum class ResultRefusal {
    RESULT_SECRET,
    RESULT_PATH,
    RESULT_MODE,
    RESULT_PROTECTED_FILE,
    RESULT_TOO_LARGE,
}

sealed interface ResultVerdict {
    data class Accepted(val namedToReader: List<String>) : ResultVerdict

    data class Refused(val refusal: ResultRefusal) : ResultVerdict
}

class ResultCheck(private val limits: ResultLimits = ResultLimits()) {
    fun check(
        changes: List<FileChange>,
        base: (String) -> ByteArray? = { null },
    ): ResultVerdict {
        val refusal = refusalOf(changes, base)
        if (refusal != null) return ResultVerdict.Refused(refusal)
        val named = changes.filter { ReaderFiles.holds(it.path) || looksRandom(it) }
        return ResultVerdict.Accepted(named.map { it.path }.sorted())
    }

    private fun looksRandom(change: FileChange): Boolean {
        if (change !is WrittenFile) return false
        val text = String(change.content, Charsets.ISO_8859_1)
        return holdsEach(text, LONG_RUN, 'A'..'Z', 'a'..'z', '0'..'9') ||
            holdsEach(text, LONG_HEX, 'a'..'f', '0'..'9')
    }

    private fun holdsEach(
        text: String,
        form: Regex,
        vararg kinds: CharRange,
    ): Boolean = form.findAll(text).any { run -> kinds.all { kind -> run.value.any { it in kind } } }

    private fun refusalOf(
        changes: List<FileChange>,
        base: (String) -> ByteArray?,
    ): ResultRefusal? {
        val written = changes.filterIsInstance<WrittenFile>()
        val paths = changes.map { it.path }
        return when {
            changes.any(SecretForms::foundIn) -> ResultRefusal.RESULT_SECRET
            !paths.all(::staysInTheTree) ||
                paths.distinctBy { it.lowercase() }.size < paths.size ||
                holdsAFileThatIsAlsoAFolder(written) -> ResultRefusal.RESULT_PATH
            written.any { it.mode !in FILE_MODES } -> ResultRefusal.RESULT_MODE
            paths.any(ProtectedFiles::holds) || written.any { PackageKeys.runMore(it, base(it.path)) } ->
                ResultRefusal.RESULT_PROTECTED_FILE
            isTooLarge(changes.size, written) -> ResultRefusal.RESULT_TOO_LARGE
            else -> null
        }
    }

    private fun staysInTheTree(path: String): Boolean =
        path.all { it in PRINTABLE_ASCII } &&
            path.split('/').none { it in NO_NAMES || it.equals(".git", ignoreCase = true) }

    private fun holdsAFileThatIsAlsoAFolder(written: List<WrittenFile>): Boolean {
        val files = written.mapTo(TreeSet()) { it.path.lowercase() }
        return files.any { files.ceiling("$it/")?.startsWith("$it/") == true }
    }

    private fun isTooLarge(
        files: Int,
        written: List<WrittenFile>,
    ): Boolean =
        files > limits.files ||
            written.any { it.content.size > limits.fileBytes } ||
            written.sumOf { it.content.size.toLong() } > limits.totalBytes

    private companion object {
        val FILE_MODES = setOf("100644", "100755")
        val NO_NAMES = setOf("", ".", "..")
        val PRINTABLE_ASCII = ' '..'~'
        val LONG_RUN = Regex("""[A-Za-z0-9+/_-]{32,}""")
        val LONG_HEX = Regex("""[0-9a-f]{32,}""")
    }
}
