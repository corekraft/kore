package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SourceReaderTest {
    private val sent = mutableListOf<String>()
    private val answers = ArrayDeque<GitHubResponse>()

    private val reader =
        SourceReader { method, path, _ ->
            sent += "$method $path"
            answers.removeFirst()
        }

    private fun answer(
        body: String,
        status: Int = 200,
    ) = answers.add(GitHubResponse(status, body.toByteArray()))

    private val commit = "c".repeat(40)

    @Test
    fun `reads the head commit of main and the source of exactly that commit`() {
        answer("""{"sha":"$commit"}""")
        answer("the tarball")

        val source = reader.read()!!

        assertEquals(commit, source.commit)
        assertArrayEquals("the tarball".toByteArray(), source.tarGz)
        assertEquals(
            listOf("GET /repos/corekraft/kore/commits/main", "GET /repos/corekraft/kore/tarball/$commit"),
            sent,
        )
    }

    @Test
    fun `gives no source when GitHub limits the rate or answers with an error`() {
        answer("{}", 403)
        answer("""{"sha":"$commit"}""")
        answer("{}", 500)

        assertNull(reader.read())
        assertNull(reader.read())
    }

    @Test
    fun `reads one file of the source at the base commit, and nothing for a file that is new`() {
        answer("""{"encoding":"base64","content":"e30=\n"}""")
        answer("{}", 404)

        assertArrayEquals("{}".toByteArray(), reader.file(commit, "a/package.json"))
        assertNull(reader.file(commit, "new/package.json"))
        assertEquals("GET /repos/corekraft/kore/contents/a/package.json?ref=$commit", sent.first())
    }

    @Test
    fun `stops when a file of the source cannot be read, and tells the next step`() {
        answer("{}", 429)

        val error = assertThrows(SourceNotRead::class.java) { reader.file(commit, "a b/package.json") }

        assertEquals("GET /repos/corekraft/kore/contents/a%20b/package.json?ref=$commit", sent.single())
        assertEquals(
            "GitHub answered 429 for a file of the source, so the result is not checked. " +
                "Wait some minutes, then ask for the state again.",
            error.message,
        )
    }
}
