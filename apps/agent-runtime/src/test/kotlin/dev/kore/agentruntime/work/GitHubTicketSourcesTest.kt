package dev.kore.agentruntime.work

import dev.kore.agentruntime.result.GITHUB_ANSWER_BYTES
import dev.kore.agentruntime.result.GitHubResponse
import dev.kore.agentruntime.result.GitHubTransport
import dev.kore.agentruntime.result.GitHubUnreachable
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

private const val SHA = "0123456789abcdef0123456789abcdef01234567"
private const val TOP = "kore-main"
private const val MIB = 1024 * 1024

private fun issue(
    state: String = "open",
    extra: String = "",
    login: String = "made-up-login",
    type: String = "User",
) = """{"state":"$state","title":"Add a note","body":"Write the note.","user":{"login":"$login","type":"$type"}$extra}"""

private fun apiAnswer(
    path: String,
    issue: String,
    issueStatus: Int,
    ticket: Int = 7,
): GitHubResponse =
    when (path) {
        "/repos/corekraft/kore/issues/$ticket" -> GitHubResponse(issueStatus, issue.toByteArray())
        "/repos/corekraft/kore/commits/main" -> GitHubResponse(200, """{"sha":"$SHA"}""".toByteArray())
        else -> GitHubResponse(404, ByteArray(0))
    }

private fun sourceAnswer(
    path: String,
    archive: ByteArray,
): GitHubResponse = if (path == "/corekraft/kore/zip/$SHA") GitHubResponse(200, archive) else GitHubResponse(404, ByteArray(0))

private const val OWNER = "made-up-login"

private fun sources(
    issue: String = issue(),
    issueStatus: Int = 200,
    archive: ByteArray = zipOf(mapOf("$TOP/docs/a.md" to "a".toByteArray())),
    owner: String = OWNER,
    ticket: Int = 7,
): GitHubTicketSources =
    GitHubTicketSources(
        GitHubTransport { _, path, _ -> apiAnswer(path, issue, issueStatus, ticket) },
        GitHubTransport { _, path, _ -> sourceAnswer(path, archive) },
        owner,
    )

private fun zipOf(files: Map<String, ByteArray>): ByteArray {
    val out = ByteArrayOutputStream()
    ZipOutputStream(out).use { zip ->
        files.forEach { (name, bytes) ->
            zip.putNextEntry(ZipEntry(name))
            zip.write(bytes)
            zip.closeEntry()
        }
    }
    return out.toByteArray()
}

private fun namesIn(archive: ByteArray): List<String> =
    ZipInputStream(ByteArrayInputStream(archive)).use { zip ->
        generateSequence { zip.nextEntry }.map { it.name }.toList()
    }

class GitHubTicketSourcesTest {
    @Test
    fun `refuses a ticket that GitHub does not find as not usable, so the answer names WORK_TICKET`() {
        assertThrows(TicketNotUsable::class.java) { sources(issueStatus = 404).read(7) }
    }

    @Test
    fun `refuses a ticket read that does not end within its limit, and names the limit and the next action`() {
        val blocked = CountDownLatch(1)
        val reader = GitHubTicketSources(
            GitHubTransport { _, path, _ ->
                blocked.await(5, TimeUnit.SECONDS)
                apiAnswer(path, issue(), 200)
            },
            GitHubTransport { _, path, _ -> sourceAnswer(path, zipOf(mapOf("$TOP/docs/a.md" to "a".toByteArray()))) },
            OWNER,
            limit = Duration.ofMillis(200),
        )

        try {
            val refused = assertThrows(SourceUnreadable::class.java) { reader.read(7) }

            assertTrue("200 milliseconds" in refused.message.orEmpty(), "The refusal does not name the limit: ${refused.message}")
            assertTrue("Send the call again" in refused.message.orEmpty(), "The refusal does not name the next action: ${refused.message}")
        } finally {
            blocked.countDown()
        }
    }

    @Test
    fun `refuses a ticket read whose requests together take longer than its limit`() {
        val reader = GitHubTicketSources(
            GitHubTransport { _, path, _ ->
                Thread.sleep(100)
                apiAnswer(path, issue(), 200)
            },
            GitHubTransport { _, path, _ ->
                Thread.sleep(100)
                sourceAnswer(path, zipOf(mapOf("$TOP/docs/a.md" to "a".toByteArray())))
            },
            OWNER,
            limit = Duration.ofMillis(200),
        )

        assertThrows(SourceUnreadable::class.java) { reader.read(7) }
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `logs the status of a failed source answer and never the ticket text`(output: CapturedOutput) {
        assertThrows(SourceUnreadable::class.java) { sources(issueStatus = 500).read(7) }

        assertTrue("status 500" in output.toString(), output.toString())
        assertFalse("Write the note." in output.toString(), output.toString())
        assertFalse("Add a note" in output.toString(), output.toString())
    }

    @Test
    fun `gives the title, the body and the base of an open ticket of the owner`() {
        val source = sources().read(7)

        assertEquals("Add a note", source.title)
        assertEquals("Write the note.", source.body)
        assertEquals(SHA, source.base)
    }

    @Test
    fun `gives the names of the labels of the ticket, read in the same answer as its title and body`() {
        val source = sources(issue = issue(extra = ""","labels":[{"name":"made-up-queue"},{"name":"bug"}]""")).read(7)

        assertEquals(listOf("made-up-queue", "bug"), source.labels)
    }

    @Test
    fun `reads the issue and the commit from the API host and the zip from the source host`() {
        val archive = zipOf(mapOf("$TOP/docs/a.md" to ByteArray(1)))
        val asked = mutableListOf<String>()

        val source =
            GitHubTicketSources(
                GitHubTransport { _, path, _ ->
                    asked += "api $path"
                    apiAnswer(path, issue(), 200)
                },
                GitHubTransport { _, path, _ ->
                    asked += "source $path"
                    sourceAnswer(path, archive)
                },
                OWNER,
            ).read(7)

        assertEquals(
            listOf(
                "api /repos/corekraft/kore/issues/7",
                "api /repos/corekraft/kore/commits/main",
                "source /corekraft/kore/zip/$SHA",
            ),
            asked,
        )
        assertEquals(listOf("$TOP/docs/a.md"), namesIn(source.archive))
    }

    @Test
    fun `starts the work for a ticket of a kore app bot`() {
        val source = sources(issue = issue(login = "kore-writer[bot]", type = "Bot")).read(7)

        assertEquals("Add a note", source.title)
    }

    @Test
    fun `refuses a closed ticket`() {
        assertThrows(TicketNotUsable::class.java) { sources(issue = issue(state = "closed")).read(7) }
    }

    @Test
    fun `refuses a pull request`() {
        assertThrows(TicketNotUsable::class.java) {
            sources(issue = issue(extra = ",\"pull_request\":{}")).read(7)
        }
    }

    @Test
    fun `trusts the ticket of the login that the configuration names, and refuses the old owner`() {
        assertEquals("Add a note", sources(issue = issue(login = "other-owner"), owner = "other-owner").read(7).title)
        assertThrows(TicketNotUsable::class.java) {
            sources(issue = issue(login = OWNER), owner = "other-owner").read(7)
        }
    }

    @Test
    fun `refuses a ticket of a person with WORK_OWNER while no owner login is set, and starts no work`() {
        assertThrows(OwnerLoginNotSet::class.java) { sources(owner = "").read(7) }
    }

    @Test
    fun `refuses a ticket of an account that is not trusted`() {
        assertThrows(TicketNotUsable::class.java) { sources(issue = issue(login = "someone")).read(7) }
    }

    @Test
    fun `refuses a rate limit of GitHub`() {
        assertThrows(SourceUnreadable::class.java) { sources(issueStatus = 403).read(7) }
    }

    @Test
    fun `ends a host the network does not let through as SourceUnreadable, and the message names the host and the address`() {
        val unreachable =
            GitHubTicketSources(
                GitHubTransport { _, path, _ -> apiAnswer(path, issue(), 200) },
                GitHubTransport { _, _, _ ->
                    throw GitHubUnreachable("The service cannot connect to codeload.github.com port 443 at 140.82.121.9.")
                },
                OWNER,
            )

        val failed = assertThrows(SourceUnreadable::class.java) { unreachable.read(7) }

        assertTrue("codeload.github.com" in failed.message.orEmpty(), failed.message)
        assertTrue("140.82.121.9" in failed.message.orEmpty(), failed.message)
    }

    @Test
    fun `ends a download whose body stalls past its time limit as SourceUnreadable`() {
        val stalled =
            GitHubTicketSources(
                GitHubTransport { _, path, _ -> apiAnswer(path, issue(), 200) },
                GitHubTransport { _, _, _ ->
                    GitHubResponse(0, ByteArray(0), IOException("The answer of GitHub did not end in time."))
                },
                OWNER,
            )

        assertThrows(SourceUnreadable::class.java) { stalled.read(7) }
    }

    @Test
    fun `refuses a download over the size limit`() {
        assertThrows(SourceUnreadable::class.java) {
            sources(archive = ByteArray(GITHUB_ANSWER_BYTES + 1)).read(7)
        }
    }

    @Test
    fun `refuses an entry name with two dots`() {
        val archive = zipOf(mapOf("$TOP/docs/../a.md" to ByteArray(1)))

        assertThrows(SourceUnreadable::class.java) { sources(archive = archive).read(7) }
    }

    @Test
    fun `refuses an absolute entry name`() {
        val archive = zipOf(mapOf("/$TOP/docs/a.md" to ByteArray(1)))

        assertThrows(SourceUnreadable::class.java) { sources(archive = archive).read(7) }
    }

    @Test
    fun `refuses an entry name with a control character`() {
        val archive = zipOf(mapOf("$TOP/docs/a\u0001.md" to ByteArray(1)))

        assertThrows(SourceUnreadable::class.java) { sources(archive = archive).read(7) }
    }

    @Test
    fun `keeps the docs files under the top folder and drops the other files`() {
        val archive =
            zipOf(
                mapOf(
                    "$TOP/README.md" to ByteArray(1),
                    "$TOP/docs/a.md" to ByteArray(1),
                    "$TOP/src/Main.kt" to ByteArray(1),
                ),
            )

        assertEquals(listOf("$TOP/docs/a.md"), namesIn(sources(archive = archive).read(7).archive))
    }

    @Test
    fun `gives the relay ticket the files directly below the image folder, and no file below a folder of it`() {
        val archive =
            zipOf(
                mapOf(
                    "$TOP/docs/a.md" to ByteArray(1),
                    "$TOP/apps/agent-runtime/image/relay.py" to ByteArray(1),
                    "$TOP/apps/agent-runtime/image/test_relay.py" to ByteArray(1),
                    "$TOP/apps/agent-runtime/image/screens/x.txt" to ByteArray(1),
                    "$TOP/apps/agent-runtime/src/Main.kt" to ByteArray(1),
                ),
            )

        assertEquals(
            listOf(
                "$TOP/docs/a.md",
                "$TOP/apps/agent-runtime/image/relay.py",
                "$TOP/apps/agent-runtime/image/test_relay.py",
            ),
            namesIn(sources(archive = archive, ticket = 9304).read(9304).archive),
        )
    }

    @Test
    fun `gives ticket 7 no file of the image folder`() {
        val archive = zipOf(mapOf("$TOP/docs/a.md" to ByteArray(1), "$TOP/apps/agent-runtime/image/relay.py" to ByteArray(1)))

        assertEquals(listOf("$TOP/docs/a.md"), namesIn(sources(archive = archive).read(7).archive))
    }

    @Test
    fun `refuses a file of the image folder over 2 MiB for the relay ticket`() {
        val archive = zipOf(mapOf("$TOP/apps/agent-runtime/image/relay.py" to ByteArray(2 * MIB + 1)))

        assertThrows(SourceTooLarge::class.java) { sources(archive = archive, ticket = 9304).read(9304) }
    }

    @Test
    fun `refuses more than 1200 files below docs`() {
        val archive = zipOf((1..1201).associate { "$TOP/docs/f$it.md" to ByteArray(1) })

        assertThrows(SourceTooLarge::class.java) { sources(archive = archive).read(7) }
    }

    @Test
    fun `refuses a docs file over 2 MiB, and says that the section Files does not count`() {
        val archive = zipOf(mapOf("$TOP/docs/big.md" to ByteArray(2 * MIB + 1)))

        val error = assertThrows(SourceTooLarge::class.java) { sources(archive = archive).read(7) }

        assertFalse(error.files)
    }

    @Test
    fun `refuses more than 12 MiB of docs`() {
        val archive = zipOf((1..7).associate { "$TOP/docs/f$it.md" to ByteArray(2 * MIB) })

        assertThrows(SourceTooLarge::class.java) { sources(archive = archive).read(7) }
    }

    @Test
    fun `keeps the file that the section Files names only for the source read with the flag, and reads no other file below the top folder`() {
        val named = """{"state":"open","title":"Add a note","body":"## Files\n\n- `apps/agent-runtime/src/Main.kt`\n","user":{"login":"made-up-login","type":"User"}}"""
        val archive =
            zipOf(
                mapOf(
                    "$TOP/docs/a.md" to ByteArray(1),
                    "$TOP/apps/agent-runtime/src/Main.kt" to ByteArray(1),
                    "$TOP/apps/agent-runtime/other/Side.kt" to ByteArray(1),
                ),
            )
        val source = sources(issue = named, archive = archive)

        assertEquals(listOf("$TOP/docs/a.md", "$TOP/apps/agent-runtime/src/Main.kt"), namesIn(source.readFromTicketFiles(7).archive))
        assertEquals(listOf("$TOP/docs/a.md"), namesIn(source.read(7).archive))
    }

    @Test
    fun `a named file over 2 MiB, read with the flag, is too large and says that the section Files counts`() {
        val named = """{"state":"open","title":"Add a note","body":"## Files\n\n- `apps/agent-runtime/src/Main.kt`\n","user":{"login":"made-up-login","type":"User"}}"""
        val archive = zipOf(mapOf("$TOP/apps/agent-runtime/src/Main.kt" to ByteArray(2 * MIB + 1)))

        val error = assertThrows(SourceTooLarge::class.java) { sources(issue = named, archive = archive).readFromTicketFiles(7) }

        assertTrue(error.files)
    }

}
