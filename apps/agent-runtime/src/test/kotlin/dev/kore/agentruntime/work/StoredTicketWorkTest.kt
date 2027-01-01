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
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper

class StoredTicketWorkTest {
    @TempDir
    lateinit var volume: Path

    private val base = "a".repeat(40)
    private val relayPath = "apps/agent-runtime/image/relay.py"
    private val testRelayPath = "apps/agent-runtime/image/test_relay.py"
    private val archive = zip("docs/note.md", "docs/old.md")
    private val owner = "end the sandbox, then end the session in the account settings"
    private val warnings = mutableListOf<Pair<String, String>>()
    private val relay = FakeRelay()
    private val runs = RunNumberRelay()
    private fun furtherWork() = StoredTicketWork(volume, sources, runs) { sandbox, text -> warnings += sandbox to text }
    private val json = JsonMapper.builder().build()
    private var sourceReads = 0
    private val sources =
        TicketSources {
            sourceReads += 1
            TicketSource("Add the note", "Body text", base, archive)
        }

    private fun work(source: TicketSources = sources) =
        StoredTicketWork(volume, source, relay) { sandbox, text -> warnings += sandbox to text }

    private fun codeWork() =
        work(
            TicketSources {
                TicketSource("Change the relay", "Body text", base, zip("apps/agent-runtime/image/relay.py", "apps/agent-runtime/image/test_relay.py"))
            },
        )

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
        var startFailure: RuntimeException? = null
        var readFailure: RuntimeException? = null
        val starts = mutableListOf<Triple<String, String, ByteArray>>()
        var reads = 0

        override fun start(
            sandbox: String,
            ticket: String,
            archive: ByteArray,
            run: Int,
        ): RelayState {
            startFailure?.let { throw it }
            starts += Triple(sandbox, ticket, archive)
            return startState
        }

        override fun read(sandbox: String, run: Int): RelayState? {
            reads += 1
            readFailure?.let { throw it }
            return readState
        }

        override fun close(sandbox: String, run: Int) {}
    }

    @Test
    fun `answers a call for a ticket the sandbox already holds, and runs neither the admit nor the before-start`() {
        val stored = work()
        stored.call("sb", 1234)
        var hooks = 0

        val status = stored.call("sb", 1234, admit = { hooks += 1 }, beforeStart = { hooks += 1 })

        assertEquals(WorkState.WORKING, status.state)
        assertEquals(0, hooks, "A ticket the sandbox already holds ran a hook that counts or checks the give.")
        assertEquals(1, relay.starts.size, "The relay started the ticket twice.")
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
        relay.startFailure = RelayFailed()
        assertThrows<RelayFailed> { work().call("sb", 1) }
    }

    @Test
    fun `a start the relay refuses with 409 answers WorkRefused with the wait text and keeps no work file`() {
        relay.startFailure = RelayRefused(409)
        assertEquals(WorkRefusal.CLAUDE_NOT_WAITING, assertThrows<WorkRefused> { work().call("sb", 1) }.reason)
        assertFalse(Files.exists(file("work.json")))
        assertFalse(Files.exists(file("source-paths")))
    }

    @Test
    fun `a start the relay refuses with 400 or 413 answers WorkRefused with the source text`() {
        listOf(400, 413).forEachIndexed { index, status ->
            relay.startFailure = RelayRefused(status)
            val refused = assertThrows<WorkRefused> { work().call("source$index", 1) }
            assertEquals(WorkRefusal.SOURCE_REFUSED, refused.reason, "status $status")
            assertFalse(Files.exists(file("work.json", "source$index")))
        }
    }

    @Test
    fun `a start the relay refuses with 403 answers WorkRefused with the relay text, not the source text`() {
        relay.startFailure = RelayRefused(403)
        assertEquals(WorkRefusal.RELAY_NOT_STARTED, assertThrows<WorkRefused> { work().call("sb", 1) }.reason)
        assertFalse(Files.exists(file("work.json")))
    }

    private fun workWithCodes() =
        StoredTicketWork(volume, sources, relay, refusedCodesOn = { true }) { sandbox, text -> warnings += sandbox to text }

    @Test
    fun `with the flag of the refused codes off, a start refused with 409 names no cause and does not retry`() {
        relay.startFailure = RelayRefused(409, "CLAUDE_WORKING")
        val refused = assertThrows<WorkRefused> { work().call("sb", 1) }
        assertEquals(WorkRefusal.CLAUDE_NOT_WAITING, refused.reason)
        assertNull(refused.causeCode)
        assertFalse(refused.retry)
    }

    @Test
    fun `with the flag of the refused codes on, a 409 names its known code as the cause, and only two codes retry`() {
        listOf(
            "CLAUDE_WORKING",
            "INPUT_LINE_NOT_EMPTY",
            "OPEN_DIALOG",
            "NO_CLAUDE_CODE",
            "WRONG_FOLDER",
            "FOLDER_UNREADABLE",
            "TERMINAL_NO_ANSWER",
            "RUN_OPEN",
            "RUN_REPLACED",
            "RUN_TAKEN",
        ).forEachIndexed { index, code ->
            relay.startFailure = RelayRefused(409, code)
            val refused = assertThrows<WorkRefused> { workWithCodes().call("known$index", 1) }
            assertEquals(WorkRefusal.CLAUDE_NOT_WAITING, refused.reason, code)
            assertEquals(code, refused.causeCode, code)
            assertEquals(code == "CLAUDE_WORKING" || code == "INPUT_LINE_NOT_EMPTY", refused.retry, code)
        }
    }

    @Test
    fun `with the flag of the refused codes on, a 409 with a missing or unknown code names RELAY_CAUSE_UNKNOWN and does not retry`() {
        listOf<String?>(null, "MADE_UP_CODE").forEachIndexed { index, code ->
            relay.startFailure = RelayRefused(409, code)
            val refused = assertThrows<WorkRefused> { workWithCodes().call("unknown$index", 1) }
            assertEquals(WorkRefusal.CLAUDE_NOT_WAITING, refused.reason, "code $code")
            assertEquals("RELAY_CAUSE_UNKNOWN", refused.causeCode, "code $code")
            assertFalse(refused.retry, "code $code")
        }
    }

    @Test
    fun `with the flag of the refused codes on, a start refused with 400 or 413 names SOURCE_REFUSED as the cause and does not retry`() {
        listOf(400, 413).forEachIndexed { index, status ->
            relay.startFailure = RelayRefused(status)
            val refused = assertThrows<WorkRefused> { workWithCodes().call("source$index", 1) }
            assertEquals(WorkRefusal.SOURCE_REFUSED, refused.reason, "status $status")
            assertEquals("SOURCE_REFUSED", refused.causeCode, "status $status")
            assertFalse(refused.retry, "status $status")
        }
    }

    @Test
    fun `with the flag of the refused codes on, another refused status names RELAY_NOT_STARTED as the cause and does not retry`() {
        relay.startFailure = RelayRefused(403)
        val refused = assertThrows<WorkRefused> { workWithCodes().call("sb", 1) }
        assertEquals(WorkRefusal.RELAY_NOT_STARTED, refused.reason)
        assertEquals("RELAY_NOT_STARTED", refused.causeCode)
        assertFalse(refused.retry)
    }

    @Test
    fun `with the flag of the refused codes on, a start answered with 500 whose read answers 404 names RELAY_NOT_STARTED as the cause`() {
        relay.startFailure = RelayErrored()
        relay.readState = null
        val refused = assertThrows<WorkRefused> { workWithCodes().call("sb", 1) }
        assertEquals(WorkRefusal.RELAY_NOT_STARTED, refused.reason)
        assertEquals("RELAY_NOT_STARTED", refused.causeCode)
        assertFalse(refused.retry)
        assertFalse(Files.exists(file("work.json")))
    }

    @Test
    fun `a start that gets no answer keeps its work file, and the next call starts the same ticket when the relay holds no run`() {
        relay.startFailure = RelayFailed()
        assertThrows<RelayFailed> { work().call("sb", 1) }
        val kept = json.readTree(Files.readAllBytes(file("work.json")))
        assertEquals("working", kept.get("state").asText())
        assertFalse(kept.get("confirmed").asBoolean())
        relay.startFailure = null
        relay.readState = null
        assertEquals(WorkStatus(1, WorkState.WORKING, null, null), work().call("sb", 1))
        assertEquals(1, relay.reads)
        assertEquals(1, relay.starts.size)
    }

    @Test
    fun `reads a work file without confirmed as not confirmed, so a read of 404 starts the ticket again`() {
        Files.createDirectories(volume.resolve("work/sb"))
        Files.writeString(
            file("work.json"),
            """{"ticket":1,"base":"$base","ticketSha256":"x","state":"working","code":null,"digest":null}""",
        )
        relay.readState = null
        assertEquals(WorkStatus(1, WorkState.WORKING, null, null), work().call("sb", 1))
        assertEquals(1, relay.starts.size)
    }

    @Test
    fun `records a start that got a state as confirmed`() {
        relay.startState = RelayState.Waiting
        work().call("sb", 1)
        assertTrue(json.readTree(Files.readAllBytes(file("work.json"))).get("confirmed").asBoolean())
    }

    @Test
    fun `a not started ticket is not settled, so the same ticket starts again only when its read finds no work, and another ticket gets WorkBusy`() {
        relay.startState = RelayState.NotStarted
        assertEquals(WorkStatus(1, WorkState.FAILED, "WORK_NOT_STARTED", null), work().call("sb", 1))
        assertThrows<WorkBusy> { work().call("sb", 5) }
        relay.readState = null
        relay.startState = RelayState.Working
        assertEquals(WorkStatus(1, WorkState.WORKING, null, null), work().call("sb", 1))
        assertEquals(2, relay.starts.size)
    }

    @Test
    fun `a not started ticket is read before any new start, and a read that gives work settles the first base`() {
        val moved = "b".repeat(40)
        val bases = ArrayDeque(listOf(base, moved))
        val source =
            TicketSources {
                sourceReads += 1
                TicketSource("Add the note", "Body text", bases.removeFirst(), archive)
            }
        relay.startState = RelayState.NotStarted
        assertEquals(WorkStatus(1, WorkState.FAILED, "WORK_NOT_STARTED", null), work(source).call("sb", 1))
        relay.readState = RelayState.Working
        assertEquals(WorkStatus(1, WorkState.WORKING, null, null), work(source).call("sb", 1))
        relay.readState = RelayState.Ended(listOf(doc()))
        assertEquals(WorkState.CHECKED, work(source).call("sb", 1).state)
        assertEquals(1, relay.starts.size)
        assertEquals(1, sourceReads)
        assertEquals(base, json.readTree(Files.readAllBytes(file("result.json"))).get("base").asText())
    }

    @Test
    fun `a refused start of a not started ticket keeps its confirmed record`() {
        relay.startState = RelayState.NotStarted
        work().call("sb", 1)
        relay.readState = RelayState.NotStarted
        relay.startFailure = RelayRefused(409)
        assertThrows<WorkRefused> { work().call("sb", 1) }
        val kept = json.readTree(Files.readAllBytes(file("work.json")))
        assertEquals("WORK_NOT_STARTED", kept.get("code").asText())
        assertTrue(kept.get("confirmed").asBoolean())
    }

    @Test
    fun `a start answered with 500 whose read answers 404 answers WorkRefused with the relay text and keeps no work file`() {
        relay.startFailure = RelayErrored()
        relay.readState = null
        assertEquals(WorkRefusal.RELAY_NOT_STARTED, assertThrows<WorkRefused> { work().call("sb", 1) }.reason)
        assertFalse(Files.exists(file("work.json")))
    }

    @Test
    fun `a start answered with 500 takes the state that its read gives`() {
        relay.startFailure = RelayErrored()
        relay.readState = RelayState.Waiting
        assertEquals(WorkStatus(1, WorkState.WAITING, null, null), work().call("sb", 1))
        assertTrue(json.readTree(Files.readAllBytes(file("work.json"))).get("confirmed").asBoolean())
    }

    @Test
    fun `a start answered with 500 whose read fails keeps its work file and throws RelayFailed`() {
        relay.startFailure = RelayErrored()
        relay.readFailure = RelayFailed()
        assertThrows<RelayFailed> { work().call("sb", 1) }
        assertTrue(Files.exists(file("work.json")))
    }

    @Test
    fun `refuses a line or paragraph separator, a hangul filler, a private use or an unassigned character with RESULT_TEXT`() {
        listOf(0x2028, 0x2029, 0x115F, 0x1160, 0x3164, 0xFFA0, 0xE0100, 0xE01EF, 0xE000, 0xF0000, 0x0378).forEachIndexed { index, code ->
            relay.startState = RelayState.Ended(listOf(doc(text = "a${String(Character.toChars(code))}b")))
            assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_TEXT", null), work().call("char$index", 1), "U+%04X".format(code))
        }
    }

    @Test
    fun `accepts a variation selector 16 in a written file`() {
        relay.startState = RelayState.Ended(listOf(doc(text = "a\uFE0Fb")))
        assertEquals(WorkState.CHECKED, work().call("selector", 1).state)
    }

    @Test
    fun `refuses a path with a line separator with RESULT_PATH`() {
        relay.startState = RelayState.Ended(listOf(doc("docs/a\u2028.md")))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null), work().call("separator", 1))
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
    fun `refuses a secret before the path rule, warns the owner once and refuses a later ticket of the sandbox with its own refusal`() {
        val token = "gh" + "p_" + "A1b2".repeat(9)
        relay.startState = RelayState.Ended(listOf(WrittenFile("README.md", "100644", "token $token".toByteArray())))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_SECRET", null), work().call("sb", 1))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_SECRET", null), work().call("sb", 1))
        assertThrows<SecretInResult> { work().call("sb", 2) }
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
        assertThrows<WorkRecordUnreadable> { work().call("sb", 1) }
        assertEquals(0, relay.starts.size)
    }

    @Test
    fun `refuses when source paths file cannot be read`() {
        Files.createDirectories(volume.resolve("work/sb"))
        Files.writeString(file("work.json"), """{"ticket":1,"base":"$base","ticketSha256":"x","state":"waiting","code":null,"digest":null,"confirmed":true}""")
        relay.readState = RelayState.Ended(listOf(doc()))
        assertThrows<WorkRecordUnreadable> { work().call("sb", 1) }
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
    fun `checks an ended result of the relay ticket that changes its two image files`() {
        relay.startState =
            RelayState.Ended(listOf(WrittenFile(relayPath, "100644", "x".toByteArray()), WrittenFile(testRelayPath, "100644", "y".toByteArray())))

        assertEquals(WorkState.CHECKED, codeWork().call("code", 9304).state)
    }

    @Test
    fun `refuses any other file for the relay ticket with RESULT_PATH, the docs too`() {
        val paths = listOf("apps/agent-runtime/image/work.py", "apps/agent-runtime/image/new.py", "apps/agent-runtime/image/screens/x.txt", "docs/note.md")
        paths.forEachIndexed { index, path ->
            relay.startState = RelayState.Ended(listOf(WrittenFile(path, "100644", "x".toByteArray())))
            assertEquals(WorkStatus(9304, WorkState.REFUSED, "RESULT_PATH", null), codeWork().call("other$index", 9304), path)
        }
    }

    @Test
    fun `refuses a deletion of a file of the relay ticket with RESULT_PATH, even one the source held`() {
        relay.startState = RelayState.Ended(listOf(DeletedFile(relayPath)))

        assertEquals(WorkStatus(9304, WorkState.REFUSED, "RESULT_PATH", null), codeWork().call("gone", 9304))
    }

    @Test
    fun `refuses the two image files for any other ticket with RESULT_PATH`() {
        relay.startState = RelayState.Ended(listOf(WrittenFile(relayPath, "100644", "x".toByteArray())))

        assertEquals(WorkStatus(7, WorkState.REFUSED, "RESULT_PATH", null), codeWork().call("other", 7))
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

    @Test
    fun `resultBytes of a checked record answers exactly the bytes of result json`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        work().call("sb", 1234)
        val result = work().resultBytes("sb")
        assertArrayEquals(Files.readAllBytes(file("result.json")), result)
    }

    @Test
    fun `resultBytes checks the consent on the ticket of the record whose bytes it reads`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        work().call("sb", 1234)
        val checked = mutableListOf<Int>()

        val result = work().resultBytes("sb") { ticket -> checked += ticket }

        assertEquals(listOf(1234), checked)
        assertArrayEquals(Files.readAllBytes(file("result.json")), result)
    }

    @Test
    fun `resultBytes whose consent check refuses returns no bytes and leaves the ticket untaken`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        work().call("sb", 1234)

        assertThrows<IllegalStateException> { work().resultBytes("sb") { throw IllegalStateException("made-up refusal") } }

        val record = json.readTree(Files.readString(file("work.json")))
        assertEquals(0, record.path("takenTickets").size(), "The refused result was marked as taken.")
    }

    @Test
    fun `resultBytes of a working state throws WorkNoResult`() {
        relay.startState = RelayState.Working
        work().call("sb", 1234)
        assertThrows<WorkNoResult> { work().resultBytes("sb") }
    }

    @Test
    fun `resultBytes of a waiting state throws WorkNoResult`() {
        relay.startState = RelayState.Waiting
        work().call("sb", 1234)
        assertThrows<WorkNoResult> { work().resultBytes("sb") }
    }

    @Test
    fun `resultBytes of a refused state throws WorkNoResult`() {
        relay.startState = RelayState.Ended(listOf(doc("README.md")))
        work().call("sb", 1234)
        assertThrows<WorkNoResult> { work().resultBytes("sb") }
    }

    @Test
    fun `resultBytes of a failed state throws WorkNoResult`() {
        relay.startState = RelayState.Ended(emptyList())
        work().call("sb", 1234)
        assertThrows<WorkNoResult> { work().resultBytes("sb") }
    }

    @Test
    fun `resultBytes with no record throws WorkNotStarted`() {
        assertThrows<WorkNotStarted> { work().resultBytes("sb") }
    }

    @Test
    fun `resultBytes with a missing result file throws WorkNoResult`() {
        relay.startState = RelayState.Waiting
        work().call("sb", 1234)
        Files.writeString(
            file("work.json"),
            """{"ticket":1234,"base":"$base","ticketSha256":"x","state":"checked","code":null,"digest":"y","confirmed":true}""",
        )
        assertThrows<WorkNoResult> { work().resultBytes("sb") }
    }

    @Test
    fun `resultBytes with an unreadable record throws WorkRecordUnreadable`() {
        Files.createDirectories(volume.resolve("work/sb"))
        Files.writeString(file("work.json"), "{not json")
        assertThrows<WorkRecordUnreadable> { work().resultBytes("sb") }
    }

    private val namedBody = "Change the file.\n\n## Files\n\n- `apps/web/src/x.kt`\n"

    private fun namedWork(body: String) =
        StoredTicketWork(
            volume,
            TicketSources { TicketSource("Change the file", body, base, zip("docs/note.md", "apps/web/src/x.kt", "apps/web/src/y.kt")) },
            relay,
        ) { sandbox, text -> warnings += sandbox to text }

    @Test
    fun `a change of a file that the section Files names comes out as a checked result`() {
        relay.startState = RelayState.Ended(listOf(WrittenFile("apps/web/src/x.kt", "100644", "text".toByteArray())))
        assertEquals(WorkState.CHECKED, namedWork(namedBody).call("sb", 1, files = true).state)
        assertTrue(Files.exists(file("result.json")))
    }

    @Test
    fun `a change of a file that the section Files does not name refuses the whole result and names that path, also on a later call`() {
        relay.startState =
            RelayState.Ended(
                listOf(
                    WrittenFile("apps/web/src/x.kt", "100644", "a".toByteArray()),
                    WrittenFile("apps/web/src/y.kt", "100644", "b".toByteArray()),
                ),
            )
        val refused = WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null, "apps/web/src/y.kt")
        assertEquals(refused, namedWork(namedBody).call("sb", 1, files = true))
        assertEquals(refused, namedWork(namedBody).call("sb", 1, files = true))
        assertFalse(Files.exists(file("result.json")))
        assertThrows<WorkNoResult> { namedWork(namedBody).resultBytes("sb") }
    }

    @Test
    fun `a section Files that names a guard is refused at the start, names the entry and starts no relay`() {
        val failure = assertThrows<WorkFilesRefused> { namedWork("## Files\n\n- `.github/workflows/ci.yml`\n").call("sb", 1, files = true) }
        assertTrue(failure.message.orEmpty().contains(".github/workflows/ci.yml"))
        assertEquals(0, relay.starts.size)
        assertFalse(Files.exists(volume.resolve("work")))
    }

    @Test
    fun `with the flag off the section Files is ignored, so a file outside docs is refused without a path`() {
        relay.startState = RelayState.Ended(listOf(WrittenFile("apps/web/src/x.kt", "100644", "text".toByteArray())))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null), namedWork(namedBody).call("sb", 1))
    }

    @Test
    fun `a named file that no allowed form permits is refused at the start, and no relay starts`() {
        assertThrows<WorkFilesRefused> { namedWork("## Files\n\n- `apps/agent-runtime/flags.yaml`\n").call("sb", 1, files = true) }
        assertEquals(0, relay.starts.size)
    }

    @Test
    fun `with the flag on and no section Files, a document below docs comes out as it does with the flag off`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        assertEquals(WorkState.CHECKED, namedWork("No section here.").call("sb", 1, files = true).state)
    }

    @Test
    fun `a deletion of a named file that the source holds comes out`() {
        relay.startState = RelayState.Ended(listOf(DeletedFile("apps/web/src/x.kt")))
        assertEquals(WorkState.CHECKED, namedWork(namedBody).call("sb", 1, files = true).state)
    }

    @Test
    fun `a rename counts for both names, so an old name the section does not name refuses the whole result`() {
        relay.startState =
            RelayState.Ended(
                listOf(DeletedFile("apps/web/src/y.kt"), WrittenFile("apps/web/src/x.kt", "100644", "a".toByteArray())),
            )
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null, "apps/web/src/y.kt"), namedWork(namedBody).call("sb", 1, files = true))
    }

    @Test
    fun `a section Files that names a folder of grants is refused at the start`() {
        assertThrows<WorkFilesRefused> { namedWork("## Files\n\n- `apps/grants/src/`\n").call("sb", 1, files = true) }
        assertEquals(0, relay.starts.size)
    }

    @Test
    fun `a work that started with the flag on takes the document rule when the flag is off at its end`() {
        relay.startState = RelayState.Working
        namedWork(namedBody).call("sb", 1, files = true)
        relay.readState = RelayState.Ended(listOf(WrittenFile("apps/web/src/x.kt", "100644", "text".toByteArray())))
        assertEquals(WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null), namedWork(namedBody).call("sb", 1, files = false))
    }

    @Test
    fun `a close with the flag on refuses an ended path outside the section Files with RESULT_PATH and closes the ticket`() {
        namedWork(namedBody).call("sb", 1, files = true)
        relay.readState = RelayState.Ended(listOf(WrittenFile("apps/web/src/y.kt", "100644", "text".toByteArray())))
        assertEquals(
            WorkStatus(1, WorkState.REFUSED, "RESULT_PATH", null, "apps/web/src/y.kt"),
            namedWork(namedBody).close("sb", 1, files = true),
        )
    }

    @Test
    fun `a further ticket is refused with WorkBusy while the ticket before runs`() {
        work().call("sb", 1234)
        assertThrows<WorkBusy> { work().call("sb", 5678, furtherTickets = true) }
        assertEquals(1, relay.starts.size)
    }

    @Test
    fun `a further ticket is refused while the checked result of the ticket before waits for its take`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        work().call("sb", 1234)
        assertThrows<WorkBusy> { work().call("sb", 5678, furtherTickets = true) }
        assertEquals(1, relay.starts.size)
    }

    @Test
    fun `a further ticket after a refused ticket is refused with WorkBusy, since no result was taken`() {
        relay.startState = RelayState.Ended(listOf(doc("AGENTS.md")))
        assertEquals(WorkState.REFUSED, work().call("sb", 1234).state)
        assertThrows<WorkBusy> { work().call("sb", 5678, furtherTickets = true) }
        assertEquals(1, relay.starts.size)
    }

    @Test
    fun `a further ticket starts run two once the checked result of the ticket before was taken, and holds no change of that ticket`() {
        runs.changes = listOf(doc())
        furtherWork().call("sb", 1234)
        furtherWork().resultBytes("sb")
        runs.changes = listOf(doc("docs/next.md", "second"))
        assertEquals(WorkState.CHECKED, furtherWork().call("sb", 5678, furtherTickets = true).state)
        assertEquals(listOf(1, 2), runs.starts.map { it.first })
        val result = json.readTree(furtherWork().resultBytes("sb"))
        assertEquals(5678, result.get("ticket").asInt())
        assertEquals(1, result.get("files").size())
        assertEquals("docs/next.md", result.get("files").get(0).get("path").asText())
    }

    @Test
    fun `a late repeat of a ticket whose result was taken is refused with WorkTicketTaken and starts no work`() {
        runs.changes = listOf(doc())
        furtherWork().call("sb", 1234)
        furtherWork().resultBytes("sb")
        runs.changes = listOf(doc("docs/next.md", "second"))
        furtherWork().call("sb", 5678, furtherTickets = true)
        furtherWork().resultBytes("sb")
        assertThrows<WorkTicketTaken> { furtherWork().call("sb", 1234, furtherTickets = true) }
        assertEquals(2, runs.starts.size)
        assertEquals(5678, json.readTree(furtherWork().resultBytes("sb")).get("ticket").asInt())
    }

    @Test
    fun `a refused further ticket keeps the taken result of the ticket before`() {
        relay.startState = RelayState.Ended(listOf(doc()))
        work().call("sb", 1234)
        val taken = work().resultBytes("sb")
        relay.startFailure = RelayRefused(409)
        assertThrows<WorkRefused> { work().call("sb", 5678, furtherTickets = true) }
        assertArrayEquals(taken, work().resultBytes("sb"))
    }

    @Test
    fun `a refused retry of a further start keeps the taken tickets, so a late repeat is refused and the next start is run two`() {
        runs.changes = listOf(doc())
        furtherWork().call("sb", 1234)
        furtherWork().resultBytes("sb")
        runs.changes = listOf(doc("docs/next.md", "second"))
        runs.failure = RelayFailed()
        assertThrows<RelayFailed> { furtherWork().call("sb", 5678, furtherTickets = true) }
        runs.failure = RelayRefused(409)
        assertThrows<WorkRefused> { furtherWork().call("sb", 5678) }
        assertThrows<WorkTicketTaken> { furtherWork().call("sb", 1234, furtherTickets = true) }
        assertEquals(WorkState.CHECKED, furtherWork().call("sb", 5678).state)
        assertEquals(listOf(1, 2), runs.starts.map { it.first })
    }

    @Test
    fun `the state of a ticket that the work record does not hold refuses with WorkNotHeld, and names the ticket it holds`() {
        work().call("sb", 1234)

        val failure = assertThrows<WorkNotHeld> { work().state("sb", 5678) }

        assertTrue(checkNotNull(failure.message).contains("1234"), "The message does not name the held ticket: ${failure.message}")
    }

    @Test
    fun `the state of a ticket that the work record no longer holds says it is gone, cannot be given again, and names the step that goes on`() {
        work().call("sb", 1234)

        val message = checkNotNull(assertThrows<WorkNotHeld> { work().state("sb", 5678) }.message)

        assertTrue(message.contains("no longer available"), "The message does not say the state is gone: $message")
        assertTrue(message.contains("cannot be given again in this sandbox"), "The message does not say the ticket is closed to a give: $message")
        assertTrue(message.contains("go on with the next ticket of the queue"), "The message names no step that goes on: $message")
        assertFalse(message.contains("Idempotency-Key"), "The message proposes a give that is always refused: $message")
        assertFalse(message.contains("Read the state"), "The message proposes a read that is always refused: $message")
    }

    @Test
    fun `the state of a confirmed record whose relay forgets the work answers WORK_LOST`() {
        work().call("sb", 1234)
        relay.readState = null

        val status = work().state("sb", 1234)

        assertEquals(WorkState.FAILED, status.state)
        assertEquals("WORK_LOST", status.code)
    }

    @Test
    fun `a ticket refused by the admit check starts no work and writes no work record`() {
        assertThrows<IllegalStateException> {
            work().call("sb", 1234, admit = { throw IllegalStateException("made-up refusal") })
        }

        assertEquals(0, relay.starts.size)
        assertFalse(Files.exists(file("work.json")), "The admit check refused, but a work record was written.")
    }

    @Test
    fun `the admit check sees the ticket before the work record is written`() {
        var seen: TicketSource? = null
        work().call("sb", 1234, admit = { seen = it })

        assertEquals("Add the note", seen?.title)
    }

    @Test
    fun `the current ticket is the ticket of the work record, and null with no record`() {
        assertNull(work().currentTicket("sb"))

        work().call("sb", 1234)

        assertEquals(1234, work().currentTicket("sb"))
    }

    @Test
    fun `closes a failed ticket, and a repeat of the close answers the same state and code, even after a restart`() {
        runs.changes = emptyList()
        assertEquals(WorkStatus(1234, WorkState.FAILED, "WORK_EMPTY", null), furtherWork().call("sb", 1234))
        assertEquals(WorkStatus(1234, WorkState.FAILED, "WORK_EMPTY", null), furtherWork().close("sb", 1234))
        assertEquals(WorkStatus(1234, WorkState.FAILED, "WORK_EMPTY", null), furtherWork().close("sb", 1234))
        assertEquals(emptyList<Int>(), runs.closes)
    }

    @Test
    fun `a further ticket starts run two after a close, and a late give of the closed ticket is refused with WorkTicketTaken`() {
        runs.changes = emptyList()
        furtherWork().call("sb", 1234)
        furtherWork().close("sb", 1234)
        runs.changes = listOf(doc("docs/next.md", "second"))
        assertEquals(WorkState.CHECKED, furtherWork().call("sb", 5678, furtherTickets = true).state)
        assertThrows<WorkTicketTaken> { furtherWork().call("sb", 1234, furtherTickets = true) }
        assertEquals(listOf(1, 2), runs.starts.map { it.first })
    }

    @Test
    fun `refuses to close a running ticket with WorkRuns and closes nothing`() {
        runs.holds = RelayState.Working
        furtherWork().call("sb", 1234)
        assertThrows<WorkRuns> { furtherWork().close("sb", 1234) }
        assertEquals(emptyList<Int>(), runs.closes)
    }

    @Test
    fun `refuses to close a checked result that nobody took with WorkResultUntaken`() {
        runs.changes = listOf(doc())
        furtherWork().call("sb", 1234)
        assertThrows<WorkResultUntaken> { furtherWork().close("sb", 1234) }
    }

    @Test
    fun `closes a waiting ticket after the relay closes its run, and keeps its state`() {
        runs.holds = RelayState.Waiting
        furtherWork().call("sb", 1234)
        assertEquals(WorkStatus(1234, WorkState.WAITING, null, null), furtherWork().close("sb", 1234))
        assertEquals(listOf(1), runs.closes)
    }

    @Test
    fun `refuses to close a ticket whose result holds a secret with SecretInResult`() {
        val token = "gh" + "p_" + "A1b2".repeat(9)
        runs.changes = listOf(doc("docs/note.md", "token $token"))
        furtherWork().call("sb", 1234)
        assertThrows<SecretInResult> { furtherWork().close("sb", 1234) }
        assertEquals(emptyList<Int>(), runs.closes)
    }

    @Test
    fun `a close that reads a secret in the result refuses it with SecretInResult, closes nothing, and answers the same on a second send`() {
        val token = "gh" + "p_" + "A1b2".repeat(9)
        runs.holds = RelayState.Working
        furtherWork().call("sb", 1234)
        runs.holds = RelayState.Ended(listOf(doc("docs/note.md", "token $token")))
        assertThrows<SecretInResult> { furtherWork().close("sb", 1234) }
        assertThrows<SecretInResult> { furtherWork().close("sb", 1234) }
        assertEquals(emptyList<Int>(), runs.closes)
    }

    @Test
    fun `refuses to close a ticket whose checked result was taken with WorkResultTaken, and closes nothing`() {
        runs.changes = listOf(doc())
        furtherWork().call("sb", 1234)
        furtherWork().resultBytes("sb")
        assertThrows<WorkResultTaken> { furtherWork().close("sb", 1234) }
        assertEquals(emptyList<Int>(), runs.closes)
    }

    @Test
    fun `refuses to close with WorkRecordUnreadable when the work record cannot be read`() {
        Files.createDirectories(volume.resolve("work/sb"))
        Files.writeString(file("work.json"), "{not json")
        assertThrows<WorkRecordUnreadable> { work().close("sb", 1234) }
    }

    @Test
    fun `refuses to close a ticket that is not the ticket of the work with WorkOtherTicket`() {
        runs.changes = emptyList()
        furtherWork().call("sb", 1234)
        assertThrows<WorkOtherTicket> { furtherWork().close("sb", 9999) }
    }
}
