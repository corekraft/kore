package dev.kore.agentruntime.result

internal object SecretForms {
    private val forms =
        listOf(
            Regex("""sk-ant-[A-Za-z0-9_-]{20}"""),
            Regex("""claudeAiOauth\\?"\s*:\s*\{"""),
            Regex(""""(accessToken|refreshToken)"\s*:\s*"[^"\s]{20}"""),
            Regex("""gh[pousr]_[A-Za-z0-9]{36}"""),
            Regex("""github_pat_[A-Za-z0-9_]{50}"""),
            Regex("""AKIA[0-9A-Z]{16}"""),
            Regex("""-----BEGIN [A-Z ]*PRIVATE KEY-----(\\[rn]|\s)*[A-Za-z0-9+/]{40}"""),
        )

    fun foundIn(change: FileChange): Boolean {
        val content = if (change is WrittenFile) String(change.content, Charsets.ISO_8859_1) else ""
        return listOf(change.path, content).any { text -> forms.any { it.containsMatchIn(text) } }
    }
}
