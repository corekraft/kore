package dev.kore.agentruntime.result

import dev.kore.agentruntime.credentials.ClaudeCredentialForms

internal object SecretForms {
    private val otherForms =
        listOf(
            Regex("""gh[pousr]_[A-Za-z0-9]{36}"""),
            Regex("""github_pat_[A-Za-z0-9_]{50}"""),
            Regex("""AKIA[0-9A-Z]{16}"""),
            Regex("""-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\\[rn]|\s)*+[A-Za-z0-9+/]{40}"""),
        )

    fun foundIn(change: FileChange): Boolean {
        val content = if (change is WrittenFile) change.content else ByteArray(0)
        return listOf(change.path.toByteArray(), content).any { bytes ->
            val text = String(bytes, Charsets.ISO_8859_1)
            ClaudeCredentialForms.foundIn(bytes) || otherForms.any { it.containsMatchIn(text) }
        }
    }
}
