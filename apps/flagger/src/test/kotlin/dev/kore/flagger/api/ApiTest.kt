package dev.kore.flagger.api

import dev.kore.flagger.flags.FlagService
import dev.kore.flagger.support.MutableClock
import dev.kore.flagger.support.TestClock
import dev.kore.flagger.support.TestDatabase
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.nio.file.Files
import java.security.MessageDigest
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

@SpringBootTest
@org.springframework.context.annotation.Import(TestClock::class)
abstract class ApiTest {
    @Autowired
    protected lateinit var context: WebApplicationContext

    @Autowired
    protected lateinit var jdbc: JdbcClient

    protected val mockMvc: MockMvc by lazy { MockMvcBuilders.webAppContextSetup(context).build() }

    @Autowired
    protected lateinit var mapper: tools.jackson.databind.json.JsonMapper

    @Autowired
    protected lateinit var clock: MutableClock

    protected lateinit var app: String

    @BeforeEach
    fun freshApp() {
        app = "app-" + UUID.randomUUID().toString().take(8)
        jdbc.sql("DELETE FROM hold_all_periods").update()
        jdbc.sql("DELETE FROM holds").update()
        mirrorChecksIn(standing = false)
    }

    protected fun request(
        method: String,
        path: String,
        key: String?,
        body: String? = null,
        idempotencyKey: String? = null,
    ): MvcResult {
        val builder = MockMvcRequestBuilders.request(org.springframework.http.HttpMethod.valueOf(method), path)
        if (key != null) builder.header("Authorization", "Bearer $key")
        if (idempotencyKey != null) builder.header("Idempotency-Key", idempotencyKey)
        if (body != null) builder.contentType(MediaType.APPLICATION_JSON).content(body)
        return mockMvc.perform(builder).andReturn()
    }

    protected fun mirrorChecksIn(standing: Boolean): MvcResult =
        request(
            "PUT", "/api/v1/hold-all", HOLD_MIRROR,
            """{"standing":$standing,"since":"${clock.instant()}","reason":"$HOLD_SOURCE"}""",
            "mirror-$standing-${UUID.randomUUID()}",
        ).also { check(it.status() == 200) { it.text() } }

    protected fun moveClock(by: Duration) {
        clock.advance(by)
        jdbc.sql("UPDATE holds SET checked_at = :now WHERE scope = 'all'")
            .param("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
            .update()
    }

    protected fun passTheStageMinimum() = moveClock(Duration.ofHours(24).plusSeconds(FlagService.READ_LAG_SECONDS))

    @AfterEach
    fun resetClock() {
        clock.reset()
    }

    protected fun MvcResult.json(): tools.jackson.databind.JsonNode = mapper.readTree(text())

    protected fun MvcResult.code(): String = json().path("code").stringValue("")

    protected fun declareRequest(flag: String, source: String = "service", app: String = this.app, digest: String = "sha256:aaa") =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag", PLATFORM,
            """{"kind":"staged","source":"$source","reason":"declare the flag from the release manifest","owner":"undercurrent-lead","safety_pattern":"dark-launch","expires_on":"2099-01-01","digest":"$digest"}""",
            "declare-$app-$flag",
        )

    protected fun declareFlag(flag: String, source: String = "service", app: String = this.app, digest: String = "sha256:aaa") =
        declareRequest(flag, source, app, digest).also { check(it.status() == 201) { it.text() } }

    protected fun nameUser(flag: String, user: String, revision: Long, app: String = this.app, endsAt: String = clock.instant().plusSeconds(3600).toString()) =
        request(
            "PUT", "/api/v1/apps/$app/flags/$flag/audience", PLATFORM,
            """{"base_revision":$revision,"reason":"name the user of the first proof","user":"$user","ends_at":"$endsAt"}""",
            "audience-$app-$flag-$revision-${user.hashCode()}",
        )

    protected fun postStageRecord(
        flag: String,
        revision: Long,
        stage: Int = 0,
        verdict: String = "confirmed",
        source: String = "live-run",
        app: String = this.app,
    ) = request(
        "POST", "/api/v1/apps/$app/flags/$flag/stage-records", PLATFORM,
        """{"stage":$stage,"digest":"sha256:aaa","verdict":"$verdict","treated_users":40,"treated_bad_users":0,"control_users":38,"control_bad_users":1,"source":"$source","reference":"run-0001","reason":"stage $stage record for the advance","evaluation_errors":[]}""",
        "stage-record-$app-$flag-$revision-$stage-$source-$verdict",
    )

    protected fun advance(flag: String, revision: Long, source: String = "live-run", record: Boolean = true, app: String = this.app, key: String = PLATFORM, extra: String = ""): MvcResult {
        if (record) postStageRecord(flag, revision, source = source, app = app)
        return request(
            "POST", "/api/v1/apps/$app/flags/$flag/advance", key,
            """{"base_revision":$revision,"reason":"stage 1 proof is green"$extra}""",
            "advance-$app-$flag-$revision-${key.take(4)}",
        )
    }

    protected fun returnFlag(flag: String, revision: Long, toStage: Int, key: String = LANE, reason: String = "the signal went red", app: String = this.app) =
        request(
            "POST", "/api/v1/apps/$app/flags/$flag/return", key,
            """{"base_revision":$revision,"to_stage":$toStage,"reason":"$reason"}""",
            "return-$app-$flag-$revision-$toStage-${key.take(4)}",
        )

    protected fun read(flag: String, key: String = OPERATOR, app: String = this.app) = request("GET", "/api/v1/apps/$app/flags/$flag", key)

    protected fun evaluate(flag: String, targetingKey: String?, key: String = APP_KEY): MvcResult =
        request(
            "POST", "/ofrep/v1/evaluate/flags/$flag", key,
            if (targetingKey == null) """{"context":{}}""" else """{"context":{"targetingKey":"$targetingKey"}}""",
        )

    protected fun MvcResult.status(): Int = response.status

    protected fun MvcResult.text(): String = response.contentAsString

    companion object {
        const val PLATFORM = "platform-key"
        const val LANE = "lane-key"
        const val OPERATOR = "operator-key"
        const val APP_KEY = "app-key"
        const val STRANGER_KEY = "stranger-key"
        const val READER_KEY = "reader-key"
        const val HOLD_MIRROR = "hold-mirror-key"
        const val EVALUATED_APP = "evaluated-app"
        const val USER_KEY = "test-subject-key-0123456789abcdef0123456789abcdef"
        const val HOLD_SOURCE = "https://github.com/corekraft/kore/issues/1923#issuecomment-1"

        private fun sha(key: String) =
            MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }

        private val rolesFile = Files.createTempFile("flag-service-roles", ".yaml").also {
            Files.writeString(
                it,
                """
                rows:
                  - {actor: platform-agent-test, role: platform-agent, key_sha256: ${sha(PLATFORM)}}
                  - {actor: lane-agent-test, role: lane-agent, key_sha256: ${sha(LANE)}}
                  - {actor: operator-test, role: operator, key_sha256: ${sha(OPERATOR)}}
                  - {actor: app-key-test, role: app, app: $EVALUATED_APP, key_sha256: ${sha(APP_KEY)}}
                  - {actor: stranger-key-test, role: app, app: stranger-app, key_sha256: ${sha(STRANGER_KEY)}}
                  - {actor: reader-test, role: reader, key_sha256: ${sha(READER_KEY)}}
                  - {actor: hold-mirror-test, role: hold-mirror, key_sha256: ${sha(HOLD_MIRROR)}}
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
            registry.add("flag-service.subject-key") { USER_KEY }
        }
    }
}
