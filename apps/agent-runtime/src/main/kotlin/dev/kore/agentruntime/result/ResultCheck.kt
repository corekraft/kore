package dev.kore.agentruntime.result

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
    data class Accepted(
        val namedToReader: List<String>,
        val randomStrings: List<String> = emptyList(),
    ) : ResultVerdict

    data class Refused(val refusal: ResultRefusal) : ResultVerdict
}

class ResultCheck(private val limits: ResultLimits = ResultLimits()) {
    fun check(
        changes: List<FileChange>,
        base: (String) -> ByteArray? = { null },
    ): ResultVerdict {
        val refusal = refusalOf(changes, base)
        if (refusal != null) return ResultVerdict.Refused(refusal)
        return ResultVerdict.Accepted(
            changes.map { it.path }.filter(ReaderFiles::holds).sorted(),
            changes.filter(RandomStrings::heldBy).map { it.path }.sorted(),
        )
    }

    private fun refusalOf(
        changes: List<FileChange>,
        base: (String) -> ByteArray?,
    ): ResultRefusal? {
        val written = changes.filterIsInstance<WrittenFile>()
        val paths = changes.map { it.path }
        return when {
            changes.any(SecretForms::foundIn) -> ResultRefusal.RESULT_SECRET
            !paths.all(::staysInTheTree) || paths.toSet().size < paths.size -> ResultRefusal.RESULT_PATH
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
    }
}
