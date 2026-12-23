package dev.kore.agentruntime.result

import dev.kore.agentruntime.credentials.ClaudeCredentialForms
import java.util.Base64
import java.util.HexFormat

internal object SecretForms {
    private val otherForms =
        listOf(
            Regex("""gh[pousr]_[A-Za-z0-9]{36}"""),
            Regex("""github_pat_[A-Za-z0-9_]{50}"""),
            Regex("""AKIA[0-9A-Z]{16}"""),
            Regex("""-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\\[rn]|\s)*+[A-Za-z0-9+/]{40}"""),
        )
    private val lineBreak = Regex("""\\?\r?\n[ \t]*""")
    private val percentByte = Regex("%[0-9A-Fa-f]{2}")
    private val base64Run = Regex("[A-Za-z0-9+/]{20,}")
    private val base64UrlRun = Regex("[A-Za-z0-9_-]{20,}")
    private val hexRun = Regex("[0-9A-Fa-f]{32,}")

    fun foundIn(change: FileChange): Boolean {
        val content = if (change is WrittenFile) change.content else ByteArray(0)
        return listOf(change.path.toByteArray(), content).any(::foundIn)
    }

    fun foundIn(bytes: ByteArray): Boolean =
        holds(bytes) || decodedOnce(String(bytes, Charsets.ISO_8859_1)).any(::holds)

    private fun holds(bytes: ByteArray): Boolean {
        val text = String(bytes, Charsets.ISO_8859_1)
        return ClaudeCredentialForms.foundIn(bytes) || otherForms.any { it.containsMatchIn(text) }
    }

    private fun decodedOnce(text: String): Sequence<ByteArray> {
        val joined = lineBreak.replace(text, "")
        val percent = percentByte.replace(text) { it.value.drop(1).toInt(16).toChar().toString() }
        return sequenceOf(joined, percent).map { it.toByteArray(Charsets.ISO_8859_1) } +
            sequenceOf(text, joined).distinct().flatMap { read ->
                decodedRuns(read, base64Run, BASE64_GROUP) { decodeBase64(Base64.getDecoder(), it) } +
                    decodedRuns(read, base64UrlRun, BASE64_GROUP) { decodeBase64(Base64.getUrlDecoder(), it) } +
                    decodedRuns(read, hexRun, HEX_PAIR) { HexFormat.of().parseHex(it.dropLast(it.length % HEX_PAIR)) }
            }
    }

    private fun decodedRuns(
        text: String,
        form: Regex,
        group: Int,
        decode: (String) -> ByteArray,
    ): Sequence<ByteArray> =
        form.findAll(text).flatMap { run -> (0 until group).asSequence().map { decode(run.value.substring(it)) } }

    private fun decodeBase64(
        decoder: Base64.Decoder,
        run: String,
    ): ByteArray = decoder.decode(if (run.length % BASE64_GROUP == 1) run.dropLast(1) else run)

    private const val BASE64_GROUP = 4
    private const val HEX_PAIR = 2
}
