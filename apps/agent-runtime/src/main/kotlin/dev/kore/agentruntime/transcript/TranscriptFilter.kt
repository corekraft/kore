package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.ClaudeCredentialForms

object TranscriptFilter {
    private const val SECRET_WORD = "(?:password|passwd|passphrase|secret|token|key|apikey|credential)"

    private val rules: List<Regex> = listOf(
        """(eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})""",
        """(?i)bearer\s+([A-Za-z0-9._~+/=-]{8,})""",
        """(?i)basic\s+([A-Za-z0-9+/=]{8,})""",
        """((?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,})""",
        """((?:AKIA|ASIA)[0-9A-Z]{16})""",
        """(AIza[0-9A-Za-z_-]{35})""",
        """(xox[abposr]-[A-Za-z0-9-]{10,})""",
        """(sk_(?:live|test)_[A-Za-z0-9]{16,})""",
        """(-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|\z))""",
        """(AGE-SECRET-KEY-1[A-Z0-9]{20,})""",
        """(?i)(?:set-)?cookie:[ \t]*([^\r\n]+)""",
        """://[^/\s:@]{0,64}:([^/\s@]+)@""",
        """(?i)$SECRET_WORD\w*\\?[\x22\x27]?(?:\s{0,8}[:=]\s{0,8}|\s+)\\?\x22((?:\\.|[^\x22\\\r\n])+)\\?\x22""",
        """(?i)$SECRET_WORD\w*\\?[\x22\x27]?(?:\s{0,8}[:=]\s{0,8}|\s+)\\?\x27((?:\\.|[^\x27\\\r\n])+)\\?\x27""",
        """(?i)$SECRET_WORD\w*\\?[\x22\x27]?\s{0,8}[:=]\s{0,8}([^\s\x22\x27,]+)""",
        """(?i)$SECRET_WORD\w*(?:\s{0,8}[:=]\s{0,8}|\s+)([A-Za-z0-9_\-+/=.]{24,})""",
    ).map { Regex(it) }

    fun mask(content: ByteArray): ByteArray {
        var text = ClaudeCredentialForms.redact(content).content.toString(Charsets.ISO_8859_1)
        for (rule in rules) text = rule.maskGroup(text)
        return text.toByteArray(Charsets.ISO_8859_1)
    }

    fun mask(text: String): String = mask(text.toByteArray(Charsets.UTF_8)).toString(Charsets.UTF_8)

    private fun Regex.maskGroup(text: String): String = replace(text) { match ->
        val secret = match.groups[1]!!
        val start = secret.range.first - match.range.first
        match.value.replaceRange(start, start + secret.value.length, "*".repeat(secret.value.length)).toString()
    }
}
