package dev.kore.flagger.changes

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.OffsetDateTime
import java.util.UUID

class ChangeKindsTest : ApiTest() {
    @Autowired
    private lateinit var log: ChangeLog

    private val operator = Caller("operator-main", Role.OPERATOR, null)

    private fun append(kind: String, flag: String = "screen") {
        log.append(
            ChangeRow(
                app = app,
                flag = flag,
                kind = kind,
                at = OffsetDateTime.now(),
                caller = operator,
                reason = "record the $kind of the change-kinds test",
                proofJson = null,
                audienceCount = null,
                fromStage = null,
                toStage = null,
                revisionAfter = 1,
                idempotencyKey = "$kind-${UUID.randomUUID()}",
                requestHash = "hash-$kind",
                responseStatus = 200,
                responseJson = "{}",
            ),
        )
    }

    private fun countOf(kind: String): Int =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = :kind")
            .param("app", app)
            .param("kind", kind)
            .query(Int::class.java)
            .single()

    @Test
    fun `changes takes a row of each new kind`() {
        append("hold", flag = "*")
        append("release")
        append("import")
        append("retry")
        append("restore")
        append("undo")

        listOf("hold", "release", "import", "retry", "restore", "undo").forEach { kind ->
            assertEquals(1, countOf(kind), kind)
        }
        assertEquals(
            "*",
            jdbc.sql("SELECT flag FROM changes WHERE app = :app AND kind = 'hold'")
                .param("app", app)
                .query(String::class.java)
                .single(),
        )
    }

    @Test
    fun `changes refuses a row of an unknown kind`() {
        val error = assertThrows(Exception::class.java) { append("rewind") }

        assertEquals(
            true,
            generateSequence<Throwable>(error) { it.cause }.any { it.message.orEmpty().contains("changes_kind_known") },
        )
        assertEquals(0, countOf("rewind"))
    }

    @Test
    fun `the hash chain checks clean after rows of all ten kinds`() {
        listOf(
            "declare", "audience", "advance", "return",
            "hold", "release", "import", "retry", "restore", "undo",
        ).forEach { append(it, flag = if (it == "hold") "*" else "screen") }

        assertNull(log.firstBrokenRow())
        assertEquals(
            10,
            jdbc.sql("SELECT count(DISTINCT kind) FROM changes WHERE app = :app")
                .param("app", app)
                .query(Int::class.java)
                .single(),
        )
    }
}
