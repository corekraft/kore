package dev.kore.flagger.holds

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import dev.kore.flagger.changes.ChangeLog
import dev.kore.flagger.changes.ChangeRow
import dev.kore.flagger.evaluation.percentageOf
import dev.kore.flagger.support.MutableClock
import dev.kore.flagger.support.TestClock
import dev.kore.flagger.support.TestDatabase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.core.io.ClassPathResource
import org.springframework.http.HttpMethod
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.context.WebApplicationContext
import org.yaml.snakeyaml.Yaml
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.security.MessageDigest
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

@SpringBootTest
@Import(TestClock::class)
class HoldAllTest {
    @Autowired private lateinit var context: WebApplicationContext
    @Autowired private lateinit var jdbc: JdbcClient
    @Autowired private lateinit var json: JsonMapper
    @Autowired private lateinit var changeLog: ChangeLog
    @Autowired private lateinit var holdAll: HoldAll
    @Autowired private lateinit var transactionManager: PlatformTransactionManager
    @Autowired private lateinit var clock: MutableClock

    private val mockMvc: MockMvc by lazy { MockMvcBuilders.webAppContextSetup(context).build() }

    private var app = ""

    @BeforeEach
    fun freshState() {
        app = "app-" + UUID.randomUUID().toString().take(8)
        jdbc.sql("DELETE FROM hold_ceilings").update()
        jdbc.sql("DELETE FROM hold_all_periods").update()
        jdbc.sql("DELETE FROM holds").update()
        holdAll(standing = false, since = SINCE)
    }

    @Test
    fun `a standing call opens one hold all period, and a repeat call writes no row`() {
        holdAll(standing = true, since = SINCE)
        holdAll(standing = true, since = SINCE)

        assertEquals(1, periodCount())
        assertNull(periodEnd())
    }

    @Test
    fun `a release ends the open period at the service time, not at the since of the body`() {
        holdAll(standing = true, since = Instant.now().minusSeconds(3600).toString())
        val before = Instant.now()

        val result = holdAll(standing = false, since = "2030-01-01T00:00:00Z")
        val after = Instant.now()

        assertEquals(200, result.status)
        val endedAt = periodEnd()!!.toInstant()
        assertTrue(!endedAt.isBefore(before.minusMillis(1)) && !endedAt.isAfter(after.plusMillis(1)), endedAt.toString())
        assertNotEquals(Instant.parse("2030-01-01T00:00:00Z"), endedAt)
    }

    @Test
    fun `a release with an earlier since still ends the open period at the service time`() {
        val begun = Instant.now().minusSeconds(3600)
        holdAll(standing = true, since = begun.toString())
        val before = Instant.now()

        holdAll(standing = false, since = begun.minusSeconds(600).toString())
        val after = Instant.now()

        val endedAt = periodEnd()!!.toInstant()
        assertTrue(!endedAt.isBefore(before.minusMillis(1)) && !endedAt.isAfter(after.plusMillis(1)), endedAt.toString())
    }

    @Test
    fun `a release ends the open period at its since when the service clock is earlier`() {
        clock.reset()
        holdAll(standing = true, since = "2099-01-01T00:00:00Z")

        holdAll(standing = false, since = SINCE)

        assertEquals(Instant.parse("2099-01-01T00:00:00Z"), periodEnd()!!.toInstant())
    }

    @Test
    fun `a release when no hold stands opens no period`() {
        holdAll(standing = false, since = SINCE)

        assertEquals(0, periodCount())
    }

    @Test
    fun `a flag at stage 2 gets ceiling 2 when hold all begins`() {
        declareFlag("screen")
        recordAdvance("screen", toStage = 2, at = "2026-12-17T09:00:00Z")

        val result = holdAll(standing = true, since = SINCE)

        assertEquals(200, result.status)
        assertEquals(2, ceilingOf("screen"))
    }

    @Test
    fun `a flag that was off gets ceiling 0 when hold all begins`() {
        declareFlag("screen")

        val result = holdAll(standing = true, since = SINCE)

        assertEquals(200, result.status)
        assertEquals(0, ceilingOf("screen"))
    }

    @Test
    fun `a negative stage ceiling refuses the call and leaves the hold and its ceilings as they were`() {
        val change = "2100-01-01T00:00:00Z"
        val since = "2100-01-02T00:00:00Z"
        declareFlag("screen")
        recordAdvance("screen", toStage = -1, at = change)

        val refusal = assertThrows(IllegalStateException::class.java) {
            holdAll.accept(HoldAllCall(standing = true, since = OffsetDateTime.parse(since), reason = URL))
        }

        assertTrue(refusal.message!!.contains("-1"), refusal.message)
        assertEquals(0, ceilingsAt(since))
        assertEquals(false, holdStanding())
        assertEquals(Instant.parse(SINCE), holdSince().toInstant())
    }

    @Test
    fun `a rollback of the call that begins hold all leaves no ceiling row and keeps the old row`() {
        declareFlag("screen")
        holdAll(standing = false, since = OLDER)

        TransactionTemplate(transactionManager).execute { status ->
            holdAll.accept(HoldAllCall(standing = true, since = OffsetDateTime.parse(SINCE), reason = URL))
            status.setRollbackOnly()
        }

        assertEquals(0, ceilingsAt(SINCE))
        assertEquals(0, periodCount())
        assertEquals(false, holdStanding())
        assertEquals(Instant.parse(OLDER), holdSince().toInstant())
    }

    @Test
    fun `a second hold all inside a standing one raises no ceiling`() {
        declareFlag("screen")
        holdAll(standing = true, since = SINCE)

        val second = holdAll(standing = true, since = LATER)

        assertEquals(200, second.status)
        assertEquals(0, ceilingsAt(LATER))
        assertNull(ceilingOf("screen", LATER))
        assertEquals(Instant.parse(SINCE), holdSince().toInstant())
    }

    @Test
    fun `the ceiling row of a flag holds the digest and the percentage that flags has when hold all begins`() {
        declareFlag("screen")
        setPercentage("screen", 50)

        val result = holdAll(standing = true, since = FUTURE)

        assertEquals(200, result.status)
        assertNotNull(ceilingOf("screen", FUTURE))
        assertEquals("sha256:aaa", digestOf("screen", FUTURE))
        assertEquals(50, percentageOf("screen", FUTURE))
    }

    @Test
    fun `a flag with no percentage gets a null percentage and keeps its digest`() {
        declareFlag("screen")

        holdAll(standing = true, since = FUTURE)

        assertNotNull(ceilingOf("screen", FUTURE))
        assertNull(percentageOf("screen", FUTURE))
        assertEquals("sha256:aaa", digestOf("screen", FUTURE))
    }

    @Test
    fun `a change newer than since leaves the ceiling row of that flag with no digest and no percentage`() {
        declareFlag("screen")
        declareFlag("other")
        setPercentage("screen", 50)
        recordAdvance("screen", toStage = 1, at = AFTER_FUTURE)

        holdAll(standing = true, since = FUTURE)

        assertNotNull(ceilingOf("screen", FUTURE))
        assertNull(digestOf("screen", FUTURE))
        assertNull(percentageOf("screen", FUTURE))
        assertEquals("sha256:aaa", digestOf("other", FUTURE))
    }

    @Test
    fun `a row written before the migration reads back with no digest and no percentage, and a hold all call with its since changes no row`() {
        declareFlag("screen")
        jdbc.sql("INSERT INTO hold_ceilings (since, app, flag, ceiling) VALUES (:since, :app, :flag, 0)")
            .param("since", OffsetDateTime.parse(EARLIER)).param("app", app).param("flag", "screen")
            .update()
        assertNotNull(ceilingOf("screen", EARLIER))
        assertNull(digestOf("screen", EARLIER))
        assertNull(percentageOf("screen", EARLIER))

        holdAll(standing = true, since = EARLIER)

        assertEquals(0, ceilingOf("screen", EARLIER))
        assertNull(digestOf("screen", EARLIER))
        assertNull(percentageOf("screen", EARLIER))
    }

    @Test
    fun `a second hold all inside a standing one changes no ceiling row, digest and percentage included`() {
        declareFlag("screen")
        setPercentage("screen", 50)
        holdAll(standing = true, since = FUTURE)
        setPercentage("screen", 80)

        holdAll(standing = true, since = LATER)

        assertEquals("sha256:aaa", digestOf("screen", FUTURE))
        assertEquals(50, percentageOf("screen", FUTURE))
        assertEquals(0, ceilingsAt(LATER))
    }

    @Test
    fun `two changes at the same time let the larger id decide the ceiling`() {
        declareFlag("screen")
        recordAdvance("screen", toStage = 3, at = "2026-12-17T09:00:00Z")
        recordAdvance("screen", toStage = 1, at = "2026-12-17T09:00:00Z")

        holdAll(standing = true, since = SINCE)

        assertEquals(1, ceilingOf("screen"))
    }

    @Test
    fun `a change exactly at since counts as before, so the ceiling uses it and the digest stays`() {
        declareFlag("screen")
        recordAdvance("screen", toStage = 2, at = FUTURE)

        holdAll(standing = true, since = FUTURE)

        assertEquals(2, ceilingOf("screen", FUTURE))
        assertEquals("sha256:aaa", digestOf("screen", FUTURE))
    }

    @Test
    fun `a change with no stage before since does not set the ceiling, which is 0`() {
        declareFlag("screen")
        setPercentage("screen", 50)
        recordChangeWithoutStage("screen", kind = "hold", at = "2098-12-31T00:00:00Z")

        holdAll(standing = true, since = FUTURE)

        assertEquals(0, ceilingOf("screen", FUTURE))
        assertEquals("sha256:aaa", digestOf("screen", FUTURE))
        assertEquals(50, percentageOf("screen", FUTURE))
    }

    @Test
    fun `a change with no stage after since gives a null digest and a null percentage`() {
        declareFlag("screen")
        setPercentage("screen", 50)
        recordChangeWithoutStage("screen", kind = "stage-record", at = AFTER_FUTURE)

        holdAll(standing = true, since = FUTURE)

        assertEquals(0, ceilingOf("screen", FUTURE))
        assertNull(digestOf("screen", FUTURE))
        assertNull(percentageOf("screen", FUTURE))
    }

    @Test
    fun `a flag with no change gets ceiling 0 and keeps its digest`() {
        jdbc.sql(
            "INSERT INTO flags (app, flag, kind, owner, safety_pattern, expires_on, digest, declared_at) " +
                "VALUES (:app, 'quiet', 'staged', 'undercurrent-lead', 'dark-launch', DATE '2099-01-01', 'sha256:quiet', :declaredAt)",
        ).param("app", app).param("declaredAt", OffsetDateTime.parse(EARLIER)).update()

        holdAll(standing = true, since = FUTURE)

        assertEquals(0, ceilingOf("quiet", FUTURE))
        assertEquals("sha256:quiet", digestOf("quiet", FUTURE))
    }

    @Test
    fun `a since with nanoseconds counts a change at the rounded microsecond as the database does`() {
        declareFlag("screen")
        recordChangeAt("screen", toStage = 2, at = "2099-01-01T00:00:00.123457Z")

        holdAll(standing = true, since = "2099-01-01T00:00:00.123456789Z")

        assertEquals(2, ceilingOf("screen", "2099-01-01T00:00:00.123456789Z"))
        assertEquals("sha256:aaa", digestOf("screen", "2099-01-01T00:00:00.123456789Z"))
    }

    @Test
    fun `refuses every role but hold-mirror and leaves the hold row as it was`() {
        listOf(PLATFORM_KEY, APP_KEY).forEach { key ->
            val result = holdAll(standing = true, since = SINCE, key = key)

            assertEquals(403, result.status)
            assertEquals("ROLE_REFUSED", result.code)
        }
        val missingKey = holdAll(standing = true, since = SINCE, key = null)

        assertEquals(401, missingKey.status)
        assertEquals("KEY_MISSING", missingKey.code)
        assertEquals(false, holdStands())
    }

    @Test
    fun `a call with no reason gives REASON_REQUIRED`() {
        val result = request(
            "PUT", "/api/v1/hold-all", MIRROR_KEY,
            """{"standing":true,"since":"$SINCE"}""",
            "hold-all-${UUID.randomUUID()}",
        )

        assertEquals(422, result.status)
        assertEquals("REASON_REQUIRED", result.code)
    }

    @Test
    fun `a call with no Idempotency-Key gives IDEMPOTENCY_KEY_REQUIRED`() {
        val result = request("PUT", "/api/v1/hold-all", MIRROR_KEY, """{"standing":true,"since":"$SINCE","reason":"$URL"}""")

        assertEquals(400, result.status)
        assertEquals("IDEMPOTENCY_KEY_REQUIRED", result.code)
    }

    @Test
    fun `the role list in roles yaml names every role of the enum`() {
        val document = ClassPathResource("roles.yaml").inputStream.use { Yaml().load<Map<String, Any?>>(it) }

        assertEquals(Role.entries.map { it.label }, document["roles"])
    }

    private fun declareFlag(flag: String) =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag", PLATFORM_KEY,
            """{"kind":"staged","source":"service","reason":"declare the flag from the release manifest","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","digest":"sha256:aaa"}""",
            "declare-$app-$flag",
        ).also { check(it.status == 201) { it.text } }

    private fun holdAll(standing: Boolean, since: String, key: String? = MIRROR_KEY, reason: String = URL): MvcResult =
        request(
            "PUT", "/api/v1/hold-all", key,
            """{"standing":$standing,"since":"$since","reason":"$reason"}""",
            "hold-all-${UUID.randomUUID()}",
        )

    private fun recordAdvance(flag: String, toStage: Int, at: String) {
        val row = ChangeRow(
            app, flag, "advance", OffsetDateTime.parse(at), Caller("lane-agent-test", Role.LANE_AGENT, null),
            "stage proof is green", null, null, 0, toStage, 2, "advance-$app-$flag-$toStage", "sha256:test", 200, "{}",
        )
        changeLog.append(row)
    }

    private fun recordChangeWithoutStage(flag: String, kind: String, at: String) {
        changeLog.append(
            ChangeRow(
                app, flag, kind, OffsetDateTime.parse(at), Caller("lane-agent-test", Role.LANE_AGENT, null),
                "change with no stage", null, null, null, null, 2, "$kind-$app-$flag-$at", "sha256:test", 200, "{}",
            ),
        )
    }

    private fun recordChangeAt(flag: String, toStage: Int, at: String) {
        val row = ChangeRow(
            app, flag, "advance", OffsetDateTime.parse(at), Caller("lane-agent-test", Role.LANE_AGENT, null),
            "stage proof is green", null, null, 0, toStage, 2, "advance-$app-$flag-$at", "sha256:test", 200, "{}",
        )
        val previous = jdbc.sql("SELECT row_hash FROM changes ORDER BY id DESC LIMIT 1")
            .query { rs, _ -> rs.getBytes(1) }.optional().orElse(null)
        jdbc.sql(
            """
            INSERT INTO changes (app, flag, kind, at, actor, role, reason, from_stage, to_stage, revision_after,
                idempotency_key, request_hash, response_status, response, prev_hash, row_hash)
            VALUES (:app, :flag, :kind, :at, :actor, :role, :reason, :fromStage, :toStage, :revision,
                :key, :requestHash, :status, :response, :prev, :hash)
            """.trimIndent(),
        )
            .param("app", row.app).param("flag", row.flag).param("kind", row.kind).param("at", row.at)
            .param("actor", row.caller.actor).param("role", row.caller.role.label).param("reason", row.reason)
            .param("fromStage", row.fromStage).param("toStage", row.toStage).param("revision", row.revisionAfter)
            .param("key", row.idempotencyKey).param("requestHash", row.requestHash)
            .param("status", row.responseStatus).param("response", row.responseJson)
            .param("prev", previous).param("hash", ChangeLog.rowHash(previous, row))
            .update()
    }

    private fun ceilingOf(flag: String, since: String = SINCE): Int? =
        jdbc.sql("SELECT ceiling FROM hold_ceilings WHERE app = :app AND flag = :flag AND since = :since")
            .param("app", app).param("flag", flag).param("since", OffsetDateTime.parse(since))
            .query(Int::class.java).optional().orElse(null)

    private fun digestOf(flag: String, since: String = SINCE): String? =
        jdbc.sql("SELECT digest FROM hold_ceilings WHERE app = :app AND flag = :flag AND since = :since")
            .param("app", app).param("flag", flag).param("since", OffsetDateTime.parse(since))
            .query(String::class.java).optional().orElse(null)

    private fun percentageOf(flag: String, since: String = SINCE): Int? =
        jdbc.sql("SELECT percentage FROM hold_ceilings WHERE app = :app AND flag = :flag AND since = :since")
            .param("app", app).param("flag", flag).param("since", OffsetDateTime.parse(since))
            .query(Int::class.java).optional().orElse(null)

    private fun setPercentage(flag: String, percentage: Int) {
        jdbc.sql("UPDATE flags SET percentage = :percentage WHERE app = :app AND flag = :flag")
            .param("percentage", percentage).param("app", app).param("flag", flag)
            .update()
    }

    private fun ceilingsAt(since: String): Int =
        jdbc.sql("SELECT count(*) FROM hold_ceilings WHERE since = :since")
            .param("since", OffsetDateTime.parse(since)).query(Int::class.java).single()

    private fun holdStands(): Boolean = jdbc.sql("SELECT standing FROM holds WHERE scope = 'all'").query(Boolean::class.java).single()

    private fun periodCount(): Int = jdbc.sql("SELECT count(*) FROM hold_all_periods").query(Int::class.java).single()

    private fun periodEnd(): OffsetDateTime? =
        jdbc.sql("SELECT ended_at FROM hold_all_periods").query(OffsetDateTime::class.java).optional().orElse(null)

    private fun holdStanding(): Boolean = jdbc.sql("SELECT standing FROM holds WHERE scope = 'all'").query(Boolean::class.java).single()

    private fun holdSince(): OffsetDateTime = jdbc.sql("SELECT since FROM holds WHERE scope = 'all'").query(OffsetDateTime::class.java).single()

    private fun request(
        method: String,
        path: String,
        key: String?,
        body: String? = null,
        idempotencyKey: String? = null,
    ): MvcResult {
        val builder = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), path)
        if (key != null) builder.header("Authorization", "Bearer $key")
        if (idempotencyKey != null) builder.header("Idempotency-Key", idempotencyKey)
        if (body != null) builder.contentType(MediaType.APPLICATION_JSON).content(body)
        return mockMvc.perform(builder).andReturn()
    }

    private val MvcResult.status: Int get() = response.status

    private val MvcResult.text: String get() = response.contentAsString

    private val MvcResult.code: String get() = json.readTree(text).path("code").stringValue("")

    companion object {
        const val PLATFORM_KEY = "platform-key-hold-all"
        const val APP_KEY = "app-key-hold-all"
        const val MIRROR_KEY = "hold-mirror-key"
        const val SINCE = "2026-12-17T10:00:00Z"
        const val LATER = "2026-12-17T10:30:00Z"
        const val OLDER = "2026-12-17T08:00:00Z"
        const val EARLIER = "2026-12-17T07:30:00Z"
        const val FUTURE = "2099-01-01T00:00:00Z"
        const val AFTER_FUTURE = "2099-01-02T00:00:00Z"
        const val URL = "https://github.com/corekraft/kore/issues/1923#issuecomment-1"

        private fun sha(key: String) =
            MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }

        private val rolesFile = Files.createTempFile("flag-service-hold-all-roles", ".yaml").also {
            Files.writeString(
                it,
                """
                rows:
                  - {actor: platform-agent-hold-all, role: platform-agent, key_sha256: ${sha(PLATFORM_KEY)}}
                  - {actor: hold-mirror-test, role: hold-mirror, key_sha256: ${sha(MIRROR_KEY)}}
                  - {actor: app-key-hold-all, role: app, app: hold-all-app, key_sha256: ${sha(APP_KEY)}}
                """.trimIndent(),
            )
        }

        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            check(TestDatabase.migrated)
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.datasource.username") { TestDatabase.username }
            registry.add("spring.datasource.password") { TestDatabase.password }
            registry.add("flag-service.roles-file") { "file:$rolesFile" }
            registry.add("flag-service.subject-key") { ApiTest.USER_KEY }
        }
    }
}
