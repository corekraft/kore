package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import kotlin.io.path.readText
import kotlin.io.path.writeText

class WorkFileTest {
    @TempDir
    lateinit var records: Path

    private val file get() = records.resolve("work/work.json")

    private val done =
        WorkRecord(
            suborg = "org",
            sandboxId = "s1",
            base = "b".repeat(40),
            view = WorkView(7, WorkPhase.DONE, link = "https://example.invalid/c"),
            startedAt = Instant.parse("2026-12-23T08:00:00Z"),
            updatedAt = Instant.parse("2026-12-23T09:00:00Z"),
            requestKey = "first",
        )

    @Test
    fun `keeps each work over a restart, and replaces the file as a whole`() {
        WorkFile(file).save(listOf(done, done.copy(sandboxId = "s2")))
        WorkFile(file).save(listOf(done))

        assertEquals(listOf(done), WorkFile(file).load())
        assertEquals(listOf("work.json"), Files.list(file.parent).map { it.fileName.toString() }.toList())
    }

    @Test
    fun `holds nothing but the ids, the request key, the ticket number, the state, the times and the link`() {
        WorkFile(file).save(listOf(done))

        val stored = JsonMapper.builder().build().readTree(file.readText()).path("works").single()

        assertEquals(
            setOf("suborg", "sandboxId", "ticket", "base", "state", "link", "refusal", "startedAt", "updatedAt", "requestKey"),
            stored.propertyNames().toSet(),
        )
    }

    @Test
    fun `is empty before the first work`() {
        assertEquals(emptyList<WorkRecord>(), WorkFile(file).load())
    }

    @Test
    fun `refuses a damaged file, leaves it in place and names it with the next step`() {
        Files.createDirectories(file.parent)
        listOf("{", "{}", """{"works":[{"ticket":7}]}""").forEach { damaged ->
            file.writeText(damaged)

            val error = assertThrows(WorkStateDamaged::class.java) { WorkFile(file).load() }

            assertTrue(file.toString() in error.message!! && "restart" in error.message!!, error.message)
            assertEquals(damaged, file.readText())
        }
    }
}
