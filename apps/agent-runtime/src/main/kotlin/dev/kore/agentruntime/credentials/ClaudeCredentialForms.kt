package dev.kore.agentruntime.credentials

class Redaction(val content: ByteArray, val hits: Int)

object ClaudeCredentialForms {
    val prefix: String = listOf("sk", "ant", "").joinToString("-")

    private val forms = listOf(
        "$prefix[A-Za-z0-9_-]{20,}",
        """claudeAiOauth\\?"\s*:\s*\{""",
        """(?<=(?:accessToken|refreshToken)\\?"\s{0,8}:\s{0,8}\\?")[^"\\\s]{20,}""",
    )

    private val form = Regex(forms.joinToString("|"))

    private val marks = listOf(prefix, "claudeAiOauth", "accessToken", "refreshToken")

    fun foundIn(content: ByteArray): Boolean {
        val text = content.toString(Charsets.ISO_8859_1)
        return marks.any { it in text } && form.containsMatchIn(text)
    }

    fun redact(content: ByteArray): Redaction {
        var hits = 0
        val masked = form.replace(content.toString(Charsets.ISO_8859_1)) {
            hits++
            "*".repeat(it.value.length)
        }
        return Redaction(masked.toByteArray(Charsets.ISO_8859_1), hits)
    }
}

class CredentialFound(val places: List<String>) : RuntimeException(
    "blocked: a Claude credential is in ${places.joinToString(", ")}, so nothing is sent; stop the lane and " +
        "ask the owner to end that session in the account settings",
)

object ClaudeCredentialScan {
    fun requireCleanPush(files: Map<String, ByteArray>) = refuseAny(
        files.flatMap { (path, content) ->
            val name = ClaudeCredentialForms.redact(path.toByteArray())
            val shown = name.content.decodeToString()
            listOfNotNull(
                "the path $shown".takeIf { name.hits > 0 },
                "the content of $shown".takeIf { ClaudeCredentialForms.foundIn(content) },
            )
        },
    )

    fun requireCleanComment(text: String) =
        refuseAny(listOfNotNull("the comment".takeIf { ClaudeCredentialForms.foundIn(text.toByteArray()) }))

    private fun refuseAny(places: List<String>) {
        if (places.isNotEmpty()) throw CredentialFound(places)
    }
}
