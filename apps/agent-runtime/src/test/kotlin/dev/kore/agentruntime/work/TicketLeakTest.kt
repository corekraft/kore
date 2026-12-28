package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.FileChange
import dev.kore.agentruntime.result.WrittenFile
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class TicketLeakTest {
    @TempDir
    lateinit var volume: Path

    private val token = listOf("ghp", "_").joinToString("") + "a1B2c3D4e5F6g7H8i9J0".repeat(2).take(36)

    private val fixedWarning = "end the sandbox, then end the session in the account settings"

    private val source =
        TicketSource(
            title = "TITLE-MARK",
            body = "BODY-MARK",
            base = "0123456789abcdef0123456789abcdef01234567",
            archive = zipOf("docs/a.md"),
        )

    private val warnings = mutableListOf<Pair<String, String>>()

    private class FakeRelay(private val answer: RelayState) : WorkRelay {
        override fun start(
            sandbox: String,
            ticket: String,
            archive: ByteArray,
            run: Int,
        ): RelayState = answer

        override fun read(sandbox: String, run: Int): RelayState? = answer

        override fun close(sandbox: String, run: Int) {}
    }

    private fun work(answer: RelayState): StoredTicketWork =
        StoredTicketWork(volume, TicketSources { source }, FakeRelay(answer)) { sandbox, text ->
            warnings += sandbox to text
        }

    private fun ended(vararg changes: FileChange): RelayState = RelayState.Ended(changes.toList())

    private fun written(
        path: String,
        text: String,
    ): WrittenFile = WrittenFile(path, "100644", text.toByteArray())

    private fun textOf(file: Path): String = Files.readString(file, Charsets.ISO_8859_1)

    private fun textOfSandbox(sandbox: String): String =
        Files.walk(volume.resolve("work/$sandbox")).use { paths ->
            paths.filter(Files::isRegularFile).toList().joinToString("\n", transform = ::textOf)
        }

    @Test
    fun `refuses a secret in a file or a path and keeps no byte of the result`() {
        val cases = listOf(written("docs/note.md", "key $token end"), written("docs/$token.md", "text"))
        cases.forEachIndexed { index, change ->
            val sandbox = "secret$index"
            val status = work(ended(change)).call(sandbox, 1234)

            assertEquals(WorkState.REFUSED, status.state)
            assertEquals("RESULT_SECRET", status.code)
            assertFalse(Files.exists(volume.resolve("work/$sandbox/result.json")))
            assertFalse(textOfSandbox(sandbox).contains(token))
        }
    }

    @Test
    fun `warns the owner once with the fixed text and refuses later tickets of that sandbox`() {
        val work = work(ended(written("docs/note.md", "key $token")))

        work.call("owner", 1234)

        assertThrows(SecretInResult::class.java) { work.call("owner", 1235) }
        assertEquals(listOf("owner" to fixedWarning), warnings)
    }

    @Test
    fun `refuses a path that is not a markdown file under docs, or is an agent file, with RESULT_PATH`() {
        val paths =
            listOf(
                "src/main.kt",
                "README.md",
                "docs/note.txt",
                "docs/agents/guide.md",
                "docs/AGENTS.md",
                "docs/agents.md",
                "docs/Claude.md",
                "docs/note\u0001.md",
                "docs/tab\tname.md",
                "docs/new\nline.md",
            )
        paths.forEachIndexed { index, path ->
            val sandbox = "path$index"
            val status = work(ended(written(path, "text"))).call(sandbox, 1234)

            assertEquals(WorkState.REFUSED, status.state, path)
            assertEquals("RESULT_PATH", status.code, path)
            assertFalse(Files.exists(volume.resolve("work/$sandbox/result.json")), path)
        }
    }

    @Test
    fun `refuses a result too large to pass, from the relay or from the check, and keeps no byte of it`() {
        val manyFiles = (1..201).map { written("docs/f$it.md", "x") }
        val answers =
            mapOf(
                "relay" to RelayState.TooLarge,
                "files" to ended(*manyFiles.toTypedArray()),
                "file" to ended(written("docs/big.md", "x".repeat(1024 * 1024 + 1))),
            )
        answers.forEach { (sandbox, answer) ->
            val status = work(answer).call(sandbox, 1234)

            assertEquals(WorkState.REFUSED, status.state, sandbox)
            assertEquals("RESULT_TOO_LARGE", status.code, sandbox)
            assertFalse(Files.exists(volume.resolve("work/$sandbox/result.json")), sandbox)
        }
    }

    private fun zipOf(vararg paths: String): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            paths.forEach { path ->
                zip.putNextEntry(ZipEntry("repo/$path"))
                zip.closeEntry()
            }
        }
        return bytes.toByteArray()
    }

    @Test
    fun `refuses a deleted path that the source archive does not hold, with RESULT_PATH`() {
        val archived = zipOf("docs/a.md")
        val sources = TicketSources { TicketSource(source.title, source.body, source.base, archived) }

        val status = StoredTicketWork(volume, sources, FakeRelay(ended(DeletedFile("docs/gone.md")))) { _, _ -> }
            .call("base", 1234)

        assertEquals(WorkState.REFUSED, status.state)
        assertEquals("RESULT_PATH", status.code)
    }

    @Test
    fun `refuses a written file that is not valid UTF-8 with RESULT_TEXT`()= refusesText(byteArrayOf(0xC3.toByte(), 0x28))

    @Test
    fun `refuses a control character other than line feed and tab with RESULT_TEXT`() = refusesText("a\u0007b".toByteArray())

    @Test
    fun `refuses a zero width character with RESULT_TEXT`() = refusesText("a\u200Bb".toByteArray())

    @Test
    fun `refuses a bidi control character with RESULT_TEXT`() = refusesText("a\u202Eb".toByteArray())

    @Test
    fun `refuses a byte order mark with RESULT_TEXT`() = refusesText("\uFEFFa".toByteArray())

    @Test
    fun `refuses a format character above U+FFFF, such as a tag or a musical symbol, with RESULT_TEXT`() {
        listOf(0xE0041, 0x1D173).forEachIndexed { index, code ->
            val text = "a${String(Character.toChars(code))}b"
            val status = work(ended(WrittenFile("docs/note.md", "100644", text.toByteArray()))).call("format$index", 1234)

            assertEquals(WorkState.REFUSED, status.state, text)
            assertEquals("RESULT_TEXT", status.code, text)
        }
    }

    @Test
    fun `refuses a path with a bidi control character with RESULT_PATH`() {
        val status = work(ended(written("docs/\u202Enote.md", "text"))).call("bidi-path", 1234)

        assertEquals(WorkState.REFUSED, status.state)
        assertEquals("RESULT_PATH", status.code)
    }

    private fun refusesText(content: ByteArray) {
        val status = work(ended(WrittenFile("docs/note.md", "100644", content))).call("text", 1234)

        assertEquals(WorkState.REFUSED, status.state)
        assertEquals("RESULT_TEXT", status.code)
    }

    @Test
    fun `refuses each mode other than 100644 with RESULT_MODE`() {
        listOf("100755", "120000", "040000").forEachIndexed { index, mode ->
            val status = work(ended(WrittenFile("docs/note.md", mode, "text".toByteArray()))).call("mode$index", 1234)

            assertEquals("RESULT_MODE", status.code, mode)
        }
    }

    @Test
    fun `keeps the ticket text, the sandbox text and the sandbox name out of work json and the answer`() {
        val sandbox = "SANDBOX-MARK"
        val status = work(ended(written("docs/note.md", "CONTENT-MARK"))).call(sandbox, 1234)
        val workJson = textOf(volume.resolve("work/$sandbox/work.json"))

        listOf(source.title, source.body, sandbox, "CONTENT-MARK", "docs/note.md").forEach { text ->
            assertFalse(workJson.contains(text), text)
            assertFalse(status.toString().contains(text), text)
        }
    }

    @Test
    fun `writes result json only when checked, naming to the reader each file the check names`() {
        val status =
            work(ended(written("docs/random.md", "Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56Qr78St90"), written("docs/note.md", "text")))
                .call("reader", 1234)
        val result = textOf(volume.resolve("work/reader/result.json"))

        assertEquals(WorkState.CHECKED, status.state)
        assertTrue(Regex(""""named"\s*:\s*\[\s*"docs/random\.md"\s*]""").containsMatchIn(result))
        assertEquals(status.digest, Regex(""""digest"\s*:\s*"([0-9a-f]{64})"""").find(result)?.groupValues?.get(1))
    }
}
