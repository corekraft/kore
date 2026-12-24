package dev.kore.agentruntime.result

import java.util.Base64
import java.util.HexFormat

private val BLANKS_AND_BREAKS = Regex("""[ \t\r\n\\]++""")
private val PERCENT_CODE = Regex("""%([0-9A-Fa-f]{2})""")
private val BASE64_RUN = Regex("""[A-Za-z0-9+/]{16,}""")
private val BASE64URL_RUN = Regex("""[A-Za-z0-9_-]{16,}""")
private val HEX_RUN = Regex("""[0-9A-Fa-f]{16,}""")
private const val BASE64_GROUP = 4
private const val HEX_PAIR = 2

internal fun readings(content: ByteArray): Sequence<ByteArray> =
    sequence {
        val text = String(content, Charsets.ISO_8859_1)
        listOf(text, joinedLines(text)).distinct().forEach {
            yield(bytesOf(it))
            yieldAll(decodedOnce(it))
        }
    }

private fun joinedLines(text: String): String =
    BLANKS_AND_BREAKS.replace(text) { if ('\n' in it.value) "" else it.value }

private fun decodedOnce(text: String): Sequence<ByteArray> =
    sequence {
        if ('%' in text) {
            yield(bytesOf(PERCENT_CODE.replace(text) { it.groupValues[1].toInt(16).toChar().toString() }))
        }
        val urlSafe = runs(text, BASE64URL_RUN).filter { run -> '-' in run || '_' in run }
        yieldAll(fromEachStart(runs(text, BASE64_RUN), BASE64_GROUP) { base64(it, Base64.getDecoder()) })
        yieldAll(fromEachStart(urlSafe, BASE64_GROUP) { base64(it, Base64.getUrlDecoder()) })
        yieldAll(fromEachStart(runs(text, HEX_RUN), HEX_PAIR, ::hex))
    }

private fun runs(
    text: String,
    form: Regex,
): Sequence<String> = form.findAll(text).map { it.value }

private fun fromEachStart(
    runs: Sequence<String>,
    group: Int,
    decode: (String) -> ByteArray,
): Sequence<ByteArray> = runs.flatMap { run -> (0 until group).asSequence().map { decode(run.drop(it)) } }

private fun bytesOf(text: String): ByteArray = text.toByteArray(Charsets.ISO_8859_1)

private fun base64(
    run: String,
    decoder: Base64.Decoder,
): ByteArray = decoder.decode(if (run.length % BASE64_GROUP == 1) run.dropLast(1) else run)

private fun hex(run: String): ByteArray = HexFormat.of().parseHex(run, 0, run.length - run.length % HEX_PAIR)
