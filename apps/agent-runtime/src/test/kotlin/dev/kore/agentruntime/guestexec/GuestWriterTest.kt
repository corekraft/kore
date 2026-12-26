package dev.kore.agentruntime.guestexec

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.util.HexFormat
import kotlin.random.Random
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.core.io.ClassPathResource

private class LocalGuest(
    private val cutAt: Int? = null,
    private val damagedChunk: Int? = null,
    private val damage: (ByteArray) -> ByteArray = { it },
    private val failedChunk: Int? = null,
) : GuestExec {
    val stdinSizes = mutableListOf<Int>()
    var cuts = 0
        private set

    override fun run(command: List<String>, stdin: ByteArray): GuestExecResult {
        stdinSizes += stdin.size
        var arrived = stdin
        if (cutAt != null && stdin.size > cutAt) {
            cuts++
            arrived = stdin.copyOf(cutAt)
        }
        val chunk = if (stdin.isEmpty()) null else stdinSizes.count { it > 0 }
        if (chunk != null && chunk == damagedChunk) arrived = damage(arrived)
        val process = ProcessBuilder(command).redirectErrorStream(true).start()
        process.outputStream.use { it.write(arrived) }
        val output = process.inputStream.readBytes().decodeToString()
        val exitCode = process.waitFor()
        if (chunk != null && chunk == failedChunk) return GuestExecResult(1, "cat: write error")
        return GuestExecResult(exitCode, output)
    }
}

class GuestWriterTest {
    @TempDir
    lateinit var guestDir: Path

    private fun settings(vararg overrides: Pair<String, String>): AgentRuntimeSettings {
        val defaults =
            ConfigurationPropertySources
                .from(YamlPropertySourceLoader().load("application", ClassPathResource("application.yaml")))
                .toList()
        return Binder(listOf(MapConfigurationPropertySource(overrides.toMap())) + defaults)
            .bind("agent-runtime", AgentRuntimeSettings::class.java)
            .get()
    }

    private fun payload(size: Int): ByteArray = Random(size).nextBytes(size)

    private fun sha256(bytes: ByteArray): String =
        HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))

    private fun assertArrivesComplete(size: Int, chunks: List<Int>) {
        for (cutAt in listOf(65536, null)) {
            val guest = LocalGuest(cutAt = cutAt)
            val target = guestDir.resolve("target-$size-$cutAt")

            GuestWriter(guest, settings()).write(target.toString(), payload(size))

            assertArrayEquals(payload(size), Files.readAllBytes(target))
            assertEquals(listOf(0) + chunks + 0 + 0, guest.stdinSizes)
            assertEquals(0, guest.cuts)
        }
    }

    @Test
    fun `0 bytes arrive as an empty target`() {
        assertArrivesComplete(0, emptyList())
    }

    @Test
    fun `1 byte arrives complete`() {
        assertArrivesComplete(1, listOf(1))
    }

    @Test
    fun `60000 bytes arrive complete in one chunk`() {
        assertArrivesComplete(60000, listOf(60000))
    }

    @Test
    fun `60001 bytes arrive complete in two chunks`() {
        assertArrivesComplete(60001, listOf(60000, 1))
    }

    @Test
    fun `1000000 bytes arrive complete and no exec stdin holds more than 60000 bytes`() {
        assertArrivesComplete(1000000, List(16) { 60000 } + 40000)
    }

    @Test
    fun `the chunk size follows the setting`() {
        val guest = LocalGuest()
        val settings = settings("agent-runtime.guest-exec-stdin-chunk-bytes" to "4")

        GuestWriter(guest, settings).write(guestDir.resolve("target").toString(), payload(10))

        assertEquals(listOf(0, 4, 4, 2, 0, 0), guest.stdinSizes)
    }

    @Test
    fun `a write replaces what the target held before`() {
        val target = guestDir.resolve("target")
        Files.write(target, payload(500))

        GuestWriter(LocalGuest(), settings()).write(target.toString(), payload(20))

        assertArrayEquals(payload(20), Files.readAllBytes(target))
    }

    @Test
    fun `a target name with shell characters is one file name`() {
        val target = guestDir.resolve("a b;touch injected \$(x) 'q'")

        GuestWriter(LocalGuest(), settings()).write(target.toString(), payload(20))

        assertEquals(listOf(target), Files.list(guestDir).use { it.toList() })
        assertArrayEquals(payload(20), Files.readAllBytes(target))
    }

    @Test
    fun `one dropped byte gives a mismatch with the byte counts and no second attempt`() {
        val guest = LocalGuest(damagedChunk = 2, damage = { it.copyOf(it.size - 1) })
        val target = guestDir.resolve("target").toString()
        val sent = payload(150000)

        val mismatch =
            assertThrows(GuestWriteMismatch::class.java) { GuestWriter(guest, settings()).write(target, sent) }

        val received = sent.copyOf(119999) + sent.copyOfRange(120000, 150000)
        assertEquals(target, mismatch.target)
        assertEquals(150000L, mismatch.expectedBytes)
        assertEquals(149999L, mismatch.receivedBytes)
        assertEquals(sha256(sent), mismatch.expectedSha256)
        assertEquals(sha256(received), mismatch.receivedSha256)
        assertEquals(
            "Write to $target in the guest does not match: expected 150000 bytes with sha256 ${sha256(sent)}, " +
                "received 149999 bytes with sha256 ${sha256(received)}. " +
                "The guest received fewer bytes than the runtime sent. Do not retry this write in a loop. " +
                "Report the runtime class and the byte counts.",
            mismatch.message,
        )
        assertEquals(listOf(0, 60000, 60000, 30000, 0, 0), guest.stdinSizes)
    }

    private fun assertMismatchMessage(received: ByteArray, cause: String) {
        val guest = LocalGuest(damagedChunk = 1, damage = { received })
        val target = guestDir.resolve("target").toString()
        val sent = payload(100)

        val mismatch =
            assertThrows(GuestWriteMismatch::class.java) { GuestWriter(guest, settings()).write(target, sent) }

        assertEquals(
            "Write to $target in the guest does not match: expected 100 bytes with sha256 ${sha256(sent)}, " +
                "received ${received.size} bytes with sha256 ${sha256(received)}. " +
                "$cause Do not retry this write in a loop. Report the runtime class and the byte counts.",
            mismatch.message,
        )
        assertEquals(listOf(0, 100, 0, 0), guest.stdinSizes)
    }

    @Test
    fun `a changed byte with an equal size gives a mismatch that names different content`() {
        assertMismatchMessage(
            payload(100).also { it[0] = (it[0] + 1).toByte() },
            "The guest received as many bytes as the runtime sent, but their content is different.",
        )
    }

    @Test
    fun `an added byte gives a mismatch that names more bytes`() {
        assertMismatchMessage(payload(100) + 0, "The guest received more bytes than the runtime sent.")
    }

    @Test
    fun `a command that fails in the guest stops the write and reports its output`() {
        val target = guestDir.resolve("no-such-directory/target").toString()
        val guest = LocalGuest()

        val failure =
            assertThrows(GuestWriteFailed::class.java) { GuestWriter(guest, settings(), marked = false).write(target, payload(100)) }

        assertEquals(target, failure.target)
        assertEquals(listOf(0, 0), guest.stdinSizes)
        assertEquals(
            "Write to $target in the guest failed with exit code ${failure.exitCode}: ${failure.output.trim()}. " +
                "The target is not changed. Correct the cause in the output before you write again.",
            failure.message,
        )
    }

    private fun silentFailure(): GuestWriteFailed {
        val guest =
            object : GuestExec {
                override fun run(command: List<String>, stdin: ByteArray) = GuestExecResult(1, "")
            }

        return assertThrows(GuestWriteFailed::class.java) {
            GuestWriter(guest, settings(), marked = false).write("/tmp/target", payload(1))
        }
    }

    @Test
    fun `a command that fails with no output says so and what to check`() {
        assertEquals(
            "Write to /tmp/target in the guest failed with exit code 1 and no output. The target is not changed. " +
                "Make sure that the guest runs and has `sh`, `cp`, `cat`, `wc`, `sha256sum` and `mv`, " +
                "then write again.",
            silentFailure().message,
        )
    }

    @Test
    fun `a temporary file that cannot be removed is reported with the failure`() {
        val left = silentFailure().suppressed.single() as GuestWriteLeftTemporaryFile

        val file = left.temporaryFile
        assertTrue(file.startsWith("/tmp/target.") && file.endsWith(".part"), file)
        assertEquals(
            "The temporary file $file can still be in the guest: `rm` failed with exit code 1. " +
                "The output is empty. Make sure that the guest runs and that the directory of the file is " +
                "writable, then run `rm -f` on that file in the guest.",
            left.message,
        )
    }

    @Test
    fun `a failed removal with output says to correct that cause before the removal`() {
        val guest =
            object : GuestExec {
                override fun run(command: List<String>, stdin: ByteArray) =
                    GuestExecResult(1, "read-only file system\n")
            }

        val failure =
            assertThrows(GuestWriteFailed::class.java) {
                GuestWriter(guest, settings(), marked = false).write("/tmp/target", payload(1))
            }

        val left = failure.suppressed.single() as GuestWriteLeftTemporaryFile
        assertEquals(
            "The temporary file ${left.temporaryFile} can still be in the guest: `rm` failed with exit code 1. " +
                "The output is: read-only file system. Correct the cause in the output, " +
                "then run `rm -f` on that file in the guest.",
            left.message,
        )
    }

    @Test
    fun `a failed write to a marked agent sandbox names the checks in the guest and no guest output`() {
        val guest = object : GuestExec {
            override fun run(command: List<String>, stdin: ByteArray) =
                GuestExecResult(1, "made-up-marker rpc error: code = NoSuchCode\n")
        }

        val failure =
            assertThrows(GuestWriteFailed::class.java) { GuestWriter(guest, settings()).write("/tmp/target", payload(1)) }

        val left = failure.suppressed.single() as GuestWriteLeftTemporaryFile
        assertTrue("guest-write-failed" in failure.message.orEmpty(), failure.message)
        assertTrue("guest-temp-file-left" in left.message.orEmpty(), left.message)
        assertTrue("`sh`, `cp`, `cat`, `wc`, `sha256sum` and `mv`" in failure.message.orEmpty(), failure.message)
        assertTrue("is writable" in left.message.orEmpty(), left.message)
        for (text in listOf(failure.message.orEmpty(), left.message.orEmpty())) {
            assertFalse("made-up-marker" in text || "NoSuchCode" in text, text)
        }
    }

    @Test
    fun `a failed write to a marked agent sandbox names no guest output in its errors`() {
        val guest = object : GuestExec {
            override fun run(command: List<String>, stdin: ByteArray) = GuestExecResult(1, "made-up-guest-output\n")
        }

        val failure =
            assertThrows(GuestWriteFailed::class.java) { GuestWriter(guest, settings()).write("/tmp/target", payload(1)) }

        val left = failure.suppressed.single() as GuestWriteLeftTemporaryFile
        assertFalse("made-up-guest-output" in failure.message.orEmpty(), failure.message)
        assertFalse("made-up-guest-output" in left.message.orEmpty(), left.message)
    }

    @Test
    fun `a check of a marked agent sandbox that cannot be read names no guest output`() {
        val guest = object : GuestExec {
            override fun run(command: List<String>, stdin: ByteArray) = GuestExecResult(0, "made-up-guest-output\n")
        }

        val failure = assertThrows(GuestWriteCheckUnreadable::class.java) {
            GuestWriter(guest, settings()).write("/tmp/target", payload(1))
        }

        assertTrue("guest-check-unreadable" in failure.message.orEmpty(), failure.message)
        assertFalse("made-up-guest-output" in failure.message.orEmpty(), failure.message)
    }

    @Test
    fun `the guest output of an unmarked write is cut at 300 characters in its error`() {
        val long = "x".repeat(1000)
        val guest = object : GuestExec {
            override fun run(command: List<String>, stdin: ByteArray) = GuestExecResult(1, long)
        }

        val failure = assertThrows(GuestWriteFailed::class.java) {
            GuestWriter(guest, settings(), marked = false).write("/tmp/target", payload(1))
        }

        assertTrue("x".repeat(300) + "." in failure.message.orEmpty(), failure.message)
        assertFalse("x".repeat(301) in failure.message.orEmpty(), failure.message)
    }

    private fun assertUnreadableCheck(output: String, shown: String) {
        val guest =
            object : GuestExec {
                override fun run(command: List<String>, stdin: ByteArray) = GuestExecResult(0, output)
            }

        val failure =
            assertThrows(GuestWriteCheckUnreadable::class.java) {
                GuestWriter(guest, settings(), marked = false).write("/tmp/target", payload(1))
            }

        assertEquals("/tmp/target", failure.target)
        assertEquals(output, failure.output)
        assertEquals(
            "Write to /tmp/target in the guest is not verified: the size and sha256 check gave output " +
                "that cannot be read. $shown The target is not changed. Make sure that `wc -c` and " +
                "`sha256sum` run in the guest and that the exec returns their output, then write again.",
            failure.message,
        )
    }

    @Test
    fun `a check with empty output says that the output is empty`() {
        assertUnreadableCheck("", "The output is empty.")
    }

    @Test
    fun `a check with output that holds no byte count shows the output`() {
        assertUnreadableCheck("wc: not found\n", "The output is: wc: not found.")
    }

    @Test
    fun `a check with output that holds no sha256 shows the output`() {
        assertUnreadableCheck("1 sha256sum", "The output is: 1 sha256sum.")
    }

    private fun assertKeepsEarlierContent(guest: GuestExec) {
        val target = Files.write(guestDir.resolve("target"), payload(7))

        assertThrows(RuntimeException::class.java) {
            GuestWriter(guest, settings()).write(target.toString(), payload(150000))
        }

        assertArrayEquals(payload(7), Files.readAllBytes(target))
        assertEquals(listOf(target), Files.list(guestDir).use { it.toList() })
    }

    @Test
    fun `a mismatched write keeps the earlier content and leaves no temporary file`() {
        assertKeepsEarlierContent(LocalGuest(damagedChunk = 2, damage = { it.copyOf(it.size - 1) }))
    }

    @Test
    fun `a failed chunk keeps the earlier content and leaves no temporary file`() {
        assertKeepsEarlierContent(LocalGuest(failedChunk = 2))
    }

    @Test
    fun `a lost exec connection keeps the earlier content and leaves no temporary file`() {
        assertKeepsEarlierContent(
            LocalGuest(damagedChunk = 2, damage = { throw IllegalStateException("connection lost") })
        )
    }

    @Test
    fun `a write over an executable target keeps its mode`() {
        val target = Files.write(guestDir.resolve("target"), payload(7))
        Files.setPosixFilePermissions(target, PosixFilePermissions.fromString("rwxr-x---"))

        GuestWriter(LocalGuest(), settings()).write(target.toString(), payload(20))

        assertArrayEquals(payload(20), Files.readAllBytes(target))
        assertEquals("rwxr-x---", PosixFilePermissions.toString(Files.getPosixFilePermissions(target)))
    }

    @Test
    fun `a target that is a directory fails the write and nothing moves into it`() {
        val target = Files.createDirectory(guestDir.resolve("target"))

        assertThrows(GuestWriteFailed::class.java) {
            GuestWriter(LocalGuest(), settings()).write(target.toString(), payload(20))
        }

        assertEquals(emptyList<Path>(), Files.list(target).use { it.toList() })
        assertEquals(listOf(target), Files.list(guestDir).use { it.toList() })
    }

    private fun startService(vararg arguments: String): ConfigurableApplicationContext =
        SpringApplicationBuilder(Application::class.java).run("--server.port=0", *arguments)

    private fun startFailure(chunkBytes: Int): String {
        val failure =
            assertThrows(Exception::class.java) {
                startService("--agent-runtime.guest-exec-stdin-chunk-bytes=$chunkBytes").close()
            }
        return generateSequence<Throwable>(failure) { it.cause }.last().message.orEmpty()
    }

    @Test
    fun `the chunk size is 60000 bytes by default`() {
        startService().use {
            assertEquals(60000, it.getBean(AgentRuntimeSettings::class.java).guestExecStdinChunkBytes)
        }
    }

    @Test
    fun `the service starts with a chunk size of 65535 bytes`() {
        startService("--agent-runtime.guest-exec-stdin-chunk-bytes=65535").use {
            assertEquals(65535, it.getBean(AgentRuntimeSettings::class.java).guestExecStdinChunkBytes)
        }
    }

    @Test
    fun `a chunk size of 65536 bytes fails the start of the service and names the limit`() {
        assertEquals(
            "agent-runtime.guest-exec-stdin-chunk-bytes is 65536. Set it from 1 to 65535.",
            startFailure(65536),
        )
    }

    @Test
    fun `a chunk size of 0 bytes fails the start of the service`() {
        assertEquals(
            "agent-runtime.guest-exec-stdin-chunk-bytes is 0. Set it from 1 to 65535.",
            startFailure(0),
        )
    }
}
