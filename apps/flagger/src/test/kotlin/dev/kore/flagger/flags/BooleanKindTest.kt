package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.evaluation.Evaluation
import dev.kore.flagger.evaluation.Evaluator
import dev.kore.flagger.evaluation.FlagReader
import dev.kore.flagger.evaluation.Snapshot
import dev.kore.flagger.evaluation.Subjects
import dev.kore.flagger.support.MutableClock
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

class BooleanReadTest {
    private val reader = mock(FlagReader::class.java)
    private val clock = MutableClock()
    private val evaluator = Evaluator(reader, Subjects("0123456789abcdef0123456789abcdef"), clock)

    private fun serve(stage: Int) =
        doReturn(Snapshot("service", "boolean", stage, emptyMap())).`when`(reader).snapshot("app", "flag")

    @Test
    fun `a boolean flag at stage 0 reads off with a targeting key`() {
        serve(0)

        assertEquals(Evaluation.Answer(false, "DEFAULT"), evaluator.evaluate("app", "flag", "user-b"))
    }

    @Test
    fun `a boolean flag at stage 0 reads off with no targeting key`() {
        serve(0)

        assertEquals(Evaluation.Answer(false, "DEFAULT"), evaluator.evaluate("app", "flag", null))
    }

    @Test
    fun `a boolean flag at stage 1 reads on for a key that no audience holds`() {
        serve(1)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "flag", "user-b"))
    }

    @Test
    fun `a boolean flag at stage 1 reads on with no targeting key`() {
        serve(1)

        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "flag", null))
    }

    @Test
    fun `a failed read keeps the last good stage 1 answer of a boolean flag for 15 minutes as STALE, then gives no answer`() {
        serve(1)
        assertEquals(Evaluation.Answer(true, "TARGETING_MATCH"), evaluator.evaluate("app", "flag", null))
        doThrow(IllegalStateException("database is gone")).`when`(reader).snapshot("app", "flag")

        clock.advance(Duration.ofMinutes(14))
        assertEquals(Evaluation.Answer(true, "STALE"), evaluator.evaluate("app", "flag", null))

        clock.advance(Duration.ofMinutes(2))
        assertEquals(Evaluation.Unreadable, evaluator.evaluate("app", "flag", null))
    }
}

class BooleanKindTest : ApiTest() {
    @MockitoSpyBean
    private lateinit var reader: FlagReader

    private val flag = "bool-" + UUID.randomUUID().toString().take(8)

    private fun declareBoolean(flag: String = this.flag, app: String = this.app, stage: Int = 0, source: String = "service") {
        val startedAt = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC).plusSeconds(FlagService.READ_LAG_SECONDS)
        jdbc.sql(
            "INSERT INTO flags (app, flag, kind, source, owner, safety_pattern, expires_on, digest, stage, revision, declared_at, stage_clock_starts_at, max_percentage) " +
                "VALUES (:app, :flag, 'boolean', :source, 'undercurrent-lead', 'feature-flagged', '2099-01-01', 'sha256:aaa', :stage, 1, :at, :clock, 100)",
        )
            .param("app", app).param("flag", flag).param("source", source).param("stage", stage)
            .param("at", startedAt).param("clock", startedAt)
            .update()
    }

    private fun stageOf(flag: String = this.flag) =
        jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun changesOf(kind: String) =
        jdbc.sql("SELECT count(*) FROM changes WHERE app = :app AND kind = :kind").param("app", app).param("kind", kind).query(Int::class.java).single()

    private fun audiencesOf(flag: String = this.flag) =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app AND flag = :flag").param("app", app).param("flag", flag).query(Int::class.java).single()

    private fun answer(result: org.springframework.test.web.servlet.MvcResult) =
        Triple(result.json().path("value").asBoolean(), result.json().path("reason").stringValue(), result.json().path("variant").stringValue())

    private fun nameGroup(flag: String = this.flag, revision: Long = 1) =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the group of the test","group":"pilot","members":[{"user":"user-a","ends_at":"${clock.instant().plusSeconds(3600)}"}]}""",
            "group-$app-$flag-$revision",
        )

    private fun namePercentage(flag: String = this.flag, revision: Long = 1) =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"set the percentage of the test","percentage":10}""",
            "percentage-$app-$flag-$revision",
        )

    @Test
    fun `a boolean flag at stage 1 reads on for a key that no audience holds`() {
        declareBoolean(app = EVALUATED_APP, stage = 1)

        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, "user-b")))
    }

    @Test
    fun `a boolean flag at stage 1 reads on when the request has no targeting key`() {
        declareBoolean(app = EVALUATED_APP, stage = 1)

        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, null)))
    }

    @Test
    fun `a boolean flag at stage 0 reads off with a targeting key and with none`() {
        declareBoolean(app = EVALUATED_APP, stage = 0)

        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, "user-b")))
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, null)))
    }

    @Test
    fun `a failed read keeps the last good stage 1 answer of a boolean flag for 15 minutes as STALE`() {
        declareBoolean(app = EVALUATED_APP, stage = 1)
        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, null)))
        doThrow(IllegalStateException("database is gone")).`when`(reader).snapshot(EVALUATED_APP, flag)

        moveClock(Duration.ofMinutes(14))

        assertEquals(Triple(true, "STALE", "on"), answer(evaluate(flag, null)))
    }

    @Test
    fun `advance of a boolean flag at stage 0 gives 200 and stage 1 with no named user`() {
        declareBoolean()
        passTheStageMinimum()

        val result = advance(flag, 1)

        assertEquals(200, result.status(), result.text())
        assertEquals(1, result.json().path("stage").asInt())
        assertEquals(1, stageOf())
        assertEquals(0, audiencesOf())
    }

    @Test
    fun `the advance row of a boolean flag holds kind advance, 0 to 1, the proof and a null audience_count`() {
        declareBoolean()
        passTheStageMinimum()

        advance(flag, 1)

        val row =
            jdbc.sql("SELECT from_stage, to_stage, audience_count, proof FROM changes WHERE app = :app AND kind = 'advance'")
                .param("app", app)
                .query { rs, _ -> Triple(rs.getInt(1), rs.getInt(2), rs.getObject(3) as Int?) to rs.getString(4) }
                .single()
        assertEquals(Triple(0, 1, null), row.first)
        assertEquals(
            mapper.readTree("""{"source":"live-run","reference":"run-0001","digest":"sha256:aaa","record_id":${recordIdOf()}}"""),
            mapper.readTree(row.second),
        )
    }

    private fun recordIdOf() =
        jdbc.sql("SELECT id FROM stage_records WHERE app = :app").param("app", app).query(Long::class.java).single()

    @Test
    fun `advance of a boolean flag with no confirmed stage record gives NO_CONFIRMED_RECORD and writes no change`() {
        declareBoolean()
        passTheStageMinimum()

        val result = advance(flag, 1, record = false)

        assertEquals(422, result.status())
        assertEquals("NO_CONFIRMED_RECORD", result.code())
        assertEquals(0, stageOf())
        assertEquals(0, changesOf("advance"))
    }

    @Test
    fun `advance of a boolean flag with a platform-window record gives SOURCE_REFUSED`() {
        declareBoolean()
        passTheStageMinimum()

        val result = advance(flag, 1, source = "platform-window")

        assertEquals(422, result.status())
        assertEquals("SOURCE_REFUSED", result.code())
        assertEquals(0, stageOf())
    }

    @Test
    fun `advance of a boolean flag before 24 hours at stage 0 gives STAGE_TOO_SHORT`() {
        declareBoolean()

        val result = advance(flag, 1)

        assertEquals(422, result.status())
        assertEquals("STAGE_TOO_SHORT", result.code())
        assertEquals(0, stageOf())
    }

    @Test
    fun `advance of a boolean flag under a standing hold all gives HOLD_ALL`() {
        declareBoolean()
        passTheStageMinimum()
        mirrorChecksIn(standing = true)

        val result = advance(flag, 1)

        assertEquals(409, result.status())
        assertEquals("HOLD_ALL", result.code())
        assertEquals(0, stageOf())
    }

    @Test
    fun `advance of a boolean flag at stage 1 gives STAGE_NOT_NEXT, writes no change and keeps the revision`() {
        declareBoolean()
        passTheStageMinimum()
        check(advance(flag, 1).status() == 200)

        val result = advance(flag, 2, record = false)

        assertEquals(422, result.status())
        assertEquals("STAGE_NOT_NEXT", result.code())
        assertEquals(1, changesOf("advance"))
        assertEquals(2, read(flag).json().path("revision").asInt())
    }

    @Test
    fun `advance of a boolean flag at stage 0 with to_stage 2 gives STAGE_NOT_NEXT`() {
        declareBoolean()
        passTheStageMinimum()

        val result = advance(flag, 1, record = false, extra = ",\"to_stage\":2")

        assertEquals(422, result.status())
        assertEquals("STAGE_NOT_NEXT", result.code())
        assertEquals(0, stageOf())
        assertEquals(0, changesOf("advance"))
    }

    @Test
    fun `a return to stage 0 from stage 1 turns a boolean flag off, and a new advance needs a new stage 0 record`() {
        declareBoolean(app = EVALUATED_APP)
        passTheStageMinimum()
        check(advance(flag, 1, app = EVALUATED_APP).status() == 200)

        val returned = returnFlag(flag, 2, 0, app = EVALUATED_APP)

        assertEquals(200, returned.status(), returned.text())
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, null)))
        assertEquals("NO_CONFIRMED_RECORD", advance(flag, 3, record = false, app = EVALUATED_APP).code())
    }

    @Test
    fun `a boolean flag declared through the API reads on after its one advance, and a second advance gives STAGE_NOT_NEXT`() {
        val declaration =
            """{"kind":"boolean","source":"service","reason":"declare the flag from the release manifest","owner":"undercurrent-lead","safety_pattern":"feature-flagged","expires_on":"2099-01-01","digest":"sha256:aaa"}"""
        val declared = request("PUT", "/api/v1/apps/$EVALUATED_APP/flags/$flag", PLATFORM, declaration, "declare-$flag")
        assertEquals(201, declared.status(), declared.text())
        assertEquals(false, evaluate(flag, "user-1").json().path("value").asBoolean())
        passTheStageMinimum()

        val first = advance(flag, 1, app = EVALUATED_APP)
        assertEquals(200, first.status(), first.text())
        val on = evaluate(flag, "user-1").json()
        assertEquals(true, on.path("value").asBoolean())
        assertEquals("TARGETING_MATCH", on.path("reason").stringValue())

        val second = advance(flag, 2, app = EVALUATED_APP)
        assertEquals(422, second.status(), second.text())
        assertEquals("STAGE_NOT_NEXT", second.code())
    }

    @Test
    fun `a PUT of a user on a boolean flag gives KIND_NOT_BUILT and stores nothing`() {
        declareBoolean()

        val result = nameUser(flag, "user-a", 1)

        assertEquals(422, result.status())
        assertEquals("KIND_NOT_BUILT", result.code())
        assertEquals(0, audiencesOf())
        assertEquals(0, changesOf("audience"))
        assertEquals(1, read(flag).json().path("revision").asInt())
    }

    @Test
    fun `a PUT of a group on a boolean flag gives KIND_NOT_BUILT and stores nothing`() {
        declareBoolean()

        val result = nameGroup()

        assertEquals(422, result.status())
        assertEquals("KIND_NOT_BUILT", result.code())
        assertEquals(0, audiencesOf())
        assertEquals(0, changesOf("audience"))
        assertEquals(1, read(flag).json().path("revision").asInt())
    }

    @Test
    fun `a PUT of a percentage on a boolean flag gives KIND_NOT_BUILT and stores nothing`() {
        declareBoolean()

        val result = namePercentage()

        assertEquals(422, result.status())
        assertEquals("KIND_NOT_BUILT", result.code())
        assertEquals(0, changesOf("audience"))
        assertEquals(1, read(flag).json().path("revision").asInt())
    }
}
