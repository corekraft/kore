package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.DeletedFile
import dev.kore.agentruntime.result.WrittenFile
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Base64
import java.util.HexFormat
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper

class StoredTicketWorkTest {
    @TempDir
    lateinit var volume: Path

    private val base = "a".repeat(40)
    private val archive = zip("docs/note.md", "docs/old.md")
    private val owner = "end the sandbox, then end the session in the account settings"
    private val warnings = mutableListOf<Pair<String, String>>()
    private val relay = FakeRelay()
    private val json = JsonMapper.builder().build()
    private var sourceReads = 0
    private val sources =
        TicketSources {
            sourceReads += 1
            TicketSource("Add the note", "Body text", base, archive)
        }

    private fun work(source: TicketSources = sources) =
        StoredTicketWork(volume, source, relay) { sandbox, text -> warnings += sandbox to text }

    private fun doc(
        path: String = "docs/note.md",
        text: String = "hello",
    ) = WrittenFile(path, "100644", text.toByteArray())

    private fun file(
        name: String,
        sandbox: String = "sb",
    ): Path = volume.resolve("work/$sandbox/$name")

    private fun sha(text: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))

    private fun zip(vararg names: String): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            names.forEach { name ->
                zip.putNextEntry(ZipEntry("top/$name"))
                zip.closeEntry()
            }
        }
        return bytes.toByteArray()
    }

    private class FakeRelay : WorkRelay {
        var startState: RelayState = RelayState.Working
        var readState: RelayState? = RelayState.Working
        var failStart = false
        val starts = mutableListOf<Triple<String, String, ByteArray>>()
        var reads = 0

        override fun start(
            sandbox: String,
            ticket: String,
            archive: ByteArray,
        ): RelayState {
            if (failStart) throw RelayFailed()
            starts += Triple(sandbox, ticket, archive)
            return startState
        }

        override fun read(sandbox: String): RelayState? {
            reads += 1
            return readState
        }
    }

    @Test
    fun `starts the relay once with the title, the body and the archive`() {
        assertEquals(WorkStatus(1234, WorkState.WORKING, null, null), work().call("sb", 1234))
        val start = relay.starts.single()
        assertEquals("sb", start.first)
        assertEquals("Add the note\n\nBody text", start.second)
        assertArrayEquals(archive, start.third)
    }

    @Test
    fun `answers the same ticket by reading and refuses another ticket with WorkBusy`() {
        work().call("sb", 1234)
        assertEquals(WorkState.WORKING, work().call("sb", 1234).state)
        assertThrows<WorkBusy> { work().call("sb", 5) }
        assertEquals(1, relay.starts.size)
        assertEquals(1, sourceReads)
    }

    @Test
    fun `leaves no work behind when the ticket or its source cannot be used`() {
        listOf(TicketNotUsable(), SourceUnreadable(), SourceTooLarge()).forEach { failure ->
            assertThrows<RuntimeException> { work(TicketSources { throw failure }).call("sb", 1) }
        }
        assertThrows<TicketNotUsable> {
            work(TicketSources { TicketSource("Title", "Body", "not-a-commit", archive) }).call("sb", 1)
        }
        assertFalse(Files.exists(volume.resolve("work")))
        assertEquals(0, relay.starts.size)
    }

    @Test
    fun `passes a relay failure to the caller`() {
        relay.failStart = true
        assertThrows<RelayFailed> { work().call("sb", 1) }
    }

    @Test
    fun `maps each relay state that starts the work to its status`() {
        val expected =
            listOf(
                RelayState.Waiting to WorkStatus(1, WorkState.WAITING, null, null),
                RelayState.NotStarted to WorkStatus(1, WorkState.FAILED, "WORK_NOT_STARTED", null),
                RelayState.Unreadable to WorkStatus(1, WorkState.REFUSED, "RESULT_UNREADABLE", null),
                RelayState.TooLarge to WorkStatus(1, WorkState.REFUSED, "RESULT_TOO_LARGE", null),
                RelayState.Ended(emptyList()) to WorkStatus(1, WorkState.FAILED, "WORK_EMPTY", null),
            )
        expected.forEachIndexed { index, (state, status) ->
            relay.startState = state
            assertEquals(status, work().call("sb$index", 1))
        }
    }

    @Test
    fun `reports work lost when the relay forgets it after a start`() {
        relay.startState = RelayState.Waiting
        assertEquals(WorkState.WAITING, work().call("sb", 1).state)
        relay.readState = null
        assertEquals(WorkStatus(1, WorkState.FAILED, "WORK_LOST", null), work().call("sb", 1))
        assertEquals(WorkStatus(1, WorkState.FAILED, "WORK_LOST", null), work().call("sb", 1))
        assertEquals(1, relay.reads)
    }

    @Test
    fun `checks an ended result and writes its digest to both files`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        val digest = sha("1234\n$base\ndocs/note.md\u0000100644\u0000${sha("hello")}\n")
        assertEquals(WorkStatus(1234, WorkState.CHECKED, null, digest), work().call("sb", 1234))
        val result = json.readTree(Files.readAllBytes(file("result.json")))
        assertEquals(digest, result.get("digest").asText())
        assertEquals("docs/note.md", result.get("files").get(0).get("path").asText())
        assertEquals(Base64.getEncoder().encodeToString("hello".toByteArray()), result.get("files").get(0).get("content").asText())
        val record = json.readTree(Files.readAllBytes(file("work.json")))
        assertEquals("checked", record.get("state").asText())
        assertEquals(sha("Add the note\nBody text"), record.get("ticketSha256").asText())
    }

    @Test
    fun `refuses a path outside docs, an agents folder, an agents file or a control character with RESULT_PATH`() {
        val paths =
            listOf(
                "README.md", "docs/x.txt", "docs/agents/x.md", "docs/Agents/x.md",
                "docs/AGENTS.md", "docs/claude.md", "docs/a\u0001.md", "docs/x.MD",
            )
        paths.forEachIndexed { index, path ->
            relay.startState = RelayState.Ended(listOf(doc(path)))
            assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null), work().call("path$index", 1), path)
        }
    }

    @Test
    fun `refuses a secret before the path rule, warns the owner once and refuses later tickets of the sandbox`() {
        val token = "gh" + "p_" + "A1b2".repeat(9)
        relay.startState = RelayState.Ended(listOf(WrittenFile("README.md", "100644", "token $token".toByteArray())))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_SECRET", null), work().call("sb", 1))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_SECRET", null), work().call("sb", 1))
        assertThrows<SandboxRefusesWork> { work().call("sb", 2) }
        assertEquals(listOf("sb" to owner), warnings)
    }

    @Test
    fun `keeps no result on the volume after a refusal or a failure`() {
        relay.startState = RelayState.Ended(listOf(doc("README.md")))
        work().call("refused", 1)
        relay.startState = RelayState.Ended(emptyList())
        work().call("failed", 1)
        assertFalse(Files.exists(file("result.json", "refused")))
        assertFalse(Files.exists(file("result.json", "failed")))
    }

    @Test
    fun `answers a final state from the volume after a restart without the relay`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        val first = work().call("sb", 1234)
        relay.readState = null
        assertEquals(first, work().call("sb", 1234))
        assertEquals(1, relay.starts.size)
        assertEquals(0, relay.reads)
    }

    @Test
    fun `reads work in flight after a restart and checks its ended result`() {
        relay.startState = RelayState.Waiting
        work().call("sb", 1234)
        relay.readState = RelayState.Ended(listOf(doc()))
        assertEquals(WorkState.CHECKED, work().call("sb", 1234).state)
        assertEquals(1, relay.starts.size)
    }

    @Test
    fun `starts no work when its work file cannot be read`() {
        Files.createDirectories(volume.resolve("work/sb"))
        Files.writeString(file("work.json"), "{not json")
        assertThrows<IllegalStateException> { work().call("sb", 1) }
        assertEquals(0, relay.starts.size)
    }

    @Test
    fun `keeps only its own files below the sandbox and no ticket or sandbox text in work json`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        work().call("agent-sandbox-7", 1234)
        val folder = volume.resolve("work/agent-sandbox-7")
        val names = Files.list(folder).use { stream -> stream.map { it.fileName.toString() }.sorted().toList() }
        assertEquals(listOf("result.json", "source-paths", "work.json"), names)
        val text = Files.readString(folder.resolve("work.json"))
        assertFalse(text.contains("Add the note") || text.contains("Body text") || text.contains("agent-sandbox-7"))
    }

    @Test
    fun `refuses a written file that is not valid UTF-8 with RESULT_TEXT`() {
        relay.startState = RelayState.Ended(listOf(WrittenFile("docs/x.md", "100644", byteArrayOf(0xC3.toByte(), 0x28))))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_TEXT", null), work().call("utf8", 1))
    }

    @Test
    fun `refuses a control character other than line feed and tab with RESULT_TEXT`() {
        relay.startState = RelayState.Ended(listOf(doc(text = "a\u0007b")))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_TEXT", null), work().call("control", 1))
    }

    @Test
    fun `refuses a zero width, bidi or byte order mark format character with RESULT_TEXT`() {
        listOf("\u200B", "\u202E", "\uFEFF").forEachIndexed { index, mark ->
            relay.startState = RelayState.Ended(listOf(doc(text = "a${mark}b")))
            assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_TEXT", null), work().call("format$index", 1), mark)
        }
    }

    @Test
    fun `refuses a written file with a mode other than 100644 with RESULT_MODE`() {
        listOf("100755", "120000").forEachIndexed { index, mode ->
            relay.startState = RelayState.Ended(listOf(WrittenFile("docs/x.md", mode, "hi".toByteArray())))
            assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_MODE", null), work().call("mode$index", 1), mode)
        }
    }

    @Test
    fun `refuses a deleted path that the source did not hold and accepts one it held`() {
        relay.startState = RelayState.Ended(listOf(DeletedFile("docs/missing.md")))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null), work().call("gone", 1))
        relay.startState = RelayState.Ended(listOf(DeletedFile("docs/old.md")))
        assertEquals(WorkState.CHECKED, work().call("held", 1).state)
    }

    @Test
    fun `leaves no work behind when the source archive is not a zip with one top folder`() {
        assertThrows<SourceUnreadable> {
            work(TicketSources { TicketSource("Title", "Body", base, byteArrayOf(1, 2, 3)) }).call("sb", 1)
        }
        assertFalse(Files.exists(volume.resolve("work")))
    }

    @Test
    fun `refuses a sandbox name with a slash before any work starts`() {
        assertThrows<IllegalArgumentException> { work().call("a/b", 1) }
        assertEquals(0, relay.starts.size)
    }
}
