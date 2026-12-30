package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.credentials.ClaudeCredentialForms

object TranscriptFilter {
    private const val SECRET_WORD = "(?:password|passwd|passphrase|secret|token|key|apikey|credential)"

    internal val formStarts: List<String> = listOf(
        "eyj", "bearer", "basic", "ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_",
        "akia", "asia", "aiza", "xox", "sk_live", "sk_test", "-----begin", "age-secret-key-1",
        "cookie", "://", "password", "passwd", "passphrase", "secret", "token", "key", "credential",
        "sk-ant", "claudeaioauth", "accesstoken", "refreshtoken",
    )

    private val beforeQuoted: List<Regex> = listOf(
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
        """://[^/\s:@]*+:([^/\s@]+)@""",
    ).map { Regex(it) }

    private val doubleQuotedOpener =
        Regex("""(?i)$SECRET_WORD\w*\\?[\x22\x27]?(?:\s*+[:=]\s*+|\s+)(\\?)\x22""")

    private val singleQuotedOpener =
        Regex("""(?i)$SECRET_WORD\w*\\?[\x22\x27]?(?:\s*+[:=]\s*+|\s+)(\\?)\x27""")

    internal val apostropheForms: List<String> = listOf("''", "'\\''")

    private val afterQuoted: List<Regex> = listOf(
        """(?i)$SECRET_WORD\w*\\?[\x22\x27]?\s*+[:=]\s*+(?!\\[\x22\x27])([^\s\x22\x27,]+)""",
        """(?i)$SECRET_WORD\w*(?:\s*+[:=]\s*+|\s+)([A-Za-z0-9_\-+/=.]{24,})""",
    ).map { Regex(it) }

    fun mask(content: ByteArray): ByteArray {
        var text = ClaudeCredentialForms.redact(content).content.toString(Charsets.ISO_8859_1)
        for (rule in beforeQuoted) text = rule.maskGroup(text)
        text = maskQuoted(text, doubleQuotedOpener, '"', emptyList())
        text = maskQuoted(text, singleQuotedOpener, '\'', apostropheForms)
        for (rule in afterQuoted) text = rule.maskGroup(text)
        return text.toByteArray(Charsets.ISO_8859_1)
    }

    fun mask(text: String): String = mask(text.toByteArray(Charsets.UTF_8)).toString(Charsets.UTF_8)

    private fun Regex.maskGroup(text: String): String = replace(text) { match ->
        val secret = match.groups[1]!!
        val start = secret.range.first - match.range.first
        match.value.replaceRange(start, start + secret.value.length, "*".repeat(secret.value.length)).toString()
    }

    private fun maskQuoted(text: String, opener: Regex, quote: Char, forms: List<String>): String {
        val masked = BooleanArray(text.length)
        var position = 0
        while (true) {
            val match = opener.find(text, position) ?: break
            val valueStart = match.range.last + 1
            val escaped = match.groupValues[1].isNotEmpty()
            val valueEnd = closingIndex(text, valueStart, quote, escaped, if (escaped) layered(forms, quote) else forms)
            for (index in valueStart until valueEnd) masked[index] = true
            position = valueStart
        }
        return text.mapIndexed { index, character -> if (masked[index]) '*' else character }.joinToString("")
    }

    private fun layered(forms: List<String>, quote: Char): List<String> = forms.map { form ->
        form.map { character -> if (character == quote || character == '\\') "\\$character" else character.toString() }
            .joinToString("")
    }

    private fun closingIndex(text: String, from: Int, quote: Char, escaped: Boolean, forms: List<String>): Int {
        var index = from
        while (index < text.length) {
            val form = forms.firstOrNull { text.startsWith(it, index) }
            if (form != null) {
                index += form.length
                continue
            }
            if (text[index] == quote && closes(text, from, index, escaped)) return if (escaped) index - 1 else index
            index++
        }
        return text.length
    }

    private fun closes(text: String, from: Int, quoteIndex: Int, escaped: Boolean): Boolean {
        var backslashes = 0
        var before = quoteIndex - 1
        while (before >= from && text[before] == '\\') {
            backslashes++
            before--
        }
        return if (escaped) backslashes == 1 else backslashes % 2 == 0
    }
}
