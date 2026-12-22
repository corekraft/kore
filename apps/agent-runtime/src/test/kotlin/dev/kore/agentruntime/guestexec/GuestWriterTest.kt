package dev.kore.agentruntime.guestexec

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.HexFormat
import kotlin.random.Random
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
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
        if (stdin.isNotEmpty() && stdinSizes.count { it > 0 } == damagedChunk) arrived = damage(arrived)
        val process = ProcessBuilder(command).redirectErrorStream(true).start()
        process.outputStream.use { it.write(arrived) }
        val output = process.inputStream.readBytes().decodeToString()
        return GuestExecResult(process.waitFor(), output)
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
            assertEquals(listOf(0) + chunks + 0, guest.stdinSizes)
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

        assertEquals(listOf(0, 4, 4, 2, 0), guest.stdinSizes)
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

        val received = Files.readAllBytes(Path.of(target))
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
        assertEquals(listOf(0, 60000, 60000, 30000, 0), guest.stdinSizes)
    }

    @Test
    fun `a changed byte with an equal size gives a mismatch`() {
        val guest =
            LocalGuest(damagedChunk = 1, damage = { it.copyOf().also { copy -> copy[0] = (copy[0] + 1).toByte() } })

        val mismatch =
            assertThrows(GuestWriteMismatch::class.java) {
                GuestWriter(guest, settings()).write(guestDir.resolve("target").toString(), payload(100))
            }

        assertEquals(100L, mismatch.expectedBytes)
        assertEquals(100L, mismatch.receivedBytes)
        assertEquals(listOf(0, 100, 0), guest.stdinSizes)
    }

    @Test
    fun `a command that fails in the guest stops the write and reports its output`() {
        val target = guestDir.resolve("no-such-directory/target").toString()
        val guest = LocalGuest()

        val failure =
            assertThrows(GuestWriteFailed::class.java) { GuestWriter(guest, settings()).write(target, payload(100)) }

        assertEquals(target, failure.target)
        assertEquals(listOf(0), guest.stdinSizes)
        assertEquals(
            "Write to $target in the guest failed with exit code ${failure.exitCode}: ${failure.output.trim()}. " +
                "The target is not verified. Correct the cause in the output before you write again.",
            failure.message,
        )
    }

    @Test
    fun `a check with output that cannot be read fails the write`() {
        val guest =
            object : GuestExec {
                override fun run(command: List<String>, stdin: ByteArray) = GuestExecResult(0, "")
            }

        val failure =
            assertThrows(GuestWriteFailed::class.java) {
                GuestWriter(guest, settings()).write("/tmp/target", payload(1))
            }

        assertEquals(0, failure.exitCode)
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
