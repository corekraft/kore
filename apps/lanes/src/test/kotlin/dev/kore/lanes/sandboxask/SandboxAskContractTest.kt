package dev.kore.lanes.sandboxask

import java.io.File
import java.net.http.HttpClient
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class SandboxAskContractTest {
    private val document: JsonNode = JsonMapper.builder().build().readTree(contractFile.readText())
    private val schema: JsonNode = document.path("components").path("schemas").path("StartRequest")
    private val callerSource = FakeAgentRuntimeCallerSource("runtime-token", "caller", "factory")

    @Test
    fun `builds POST api v1 agent-sandboxes with the derived Idempotency-Key`() {
        val request = client().buildRequest(DERIVED_KEY, askRequest(), callerSource.caller())
        val idempotencyKey = request.headers().firstValue("Idempotency-Key").orElseThrow()
        val idempotencySchema = document.path("paths").path("/api/v1/agent-sandboxes").path("post")
            .path("parameters").first { it.path("name").asString() == "Idempotency-Key" }.path("schema")

        assertThat(request.method()).isEqualTo("POST")
        assertThat(request.uri().path).isEqualTo("/api/v1/agent-sandboxes")
        assertThat(idempotencyKey).isEqualTo(DERIVED_KEY)
        assertThat(idempotencyKey).hasSize(60)
        assertThat(idempotencyKey.length).isLessThanOrEqualTo(idempotencySchema.path("maxLength").asInt())
        assertThat(idempotencyKey).matches(idempotencySchema.path("pattern").asString())
        assertThat(request.headers().firstValue("Content-Type")).hasValue("application/json")
    }

    @Test
    fun `sends the bearer token, holder and suborg from the caller source`() {
        val caller = callerSource.caller()
        val request = client().buildRequest(DERIVED_KEY, askRequest(), caller)
        val body = bodyOf(request)

        assertThat(request.headers().firstValue("Authorization")).hasValue("Bearer ${caller.bearer}")
        assertThat(body.path("holder").asString()).isEqualTo(caller.callerId)
        assertThat(body.path("suborg").asString()).isEqualTo(caller.suborg)
    }

    @Test
    fun `builds a body that agrees with StartRequest of the published agent-runtime contract`() {
        val body = bodyOf(client().buildRequest(DERIVED_KEY, askRequest(), callerSource.caller()))
        val properties = schema.path("properties").properties().map { it.key }.toSet()
        val required = schema.path("required").values().map { it.asString() }.toSet()

        assertThat(body.properties().map { it.key }.toSet()).containsAll(required)
        assertThat(body.properties().map { it.key }.toSet()).isSubsetOf(properties)
        assertThat(required).containsExactlyInAnyOrder("suborg", "lane", "product", "idea", "holder", "live")
        assertThat(body.has("preset") && body.has("shape")).isFalse()
    }

    @Test
    fun `sends no work and no signIn and uses LabelValue text for the four labels`() {
        val caller = callerSource.caller()
        val body = bodyOf(client().buildRequest(DERIVED_KEY, askRequest(), caller))
        val label = Regex(document.path("components").path("schemas").path("LabelValue").path("pattern").asString())

        assertThat(body.has("work")).isFalse()
        assertThat(body.has("signIn")).isFalse()
        listOf("suborg", "lane", "product", "idea").forEach { field ->
            assertThat(label.matches(body.path(field).asString())).describedAs(field).isTrue()
        }
        assertThat(body.path("holder").asString()).isEqualTo(caller.callerId)
        assertThat(body.path("live").isBoolean).isTrue()
    }

    private fun client() =
        SandboxAskRestClient(
            "https://agent-runtime.test",
            mock(HttpClient::class.java),
            Duration.ofSeconds(10),
            callerSource,
        )

    private fun askRequest() =
        SandboxAskRequest(
            lane = "lanes",
            product = "lanes",
            idea = "leaf-31",
            live = false,
        )

    private fun bodyOf(request: java.net.http.HttpRequest): JsonNode {
        val publisher = request.bodyPublisher().orElseThrow()
        val captured = StringBuilder()
        val bytes = java.io.ByteArrayOutputStream()
        val done = java.util.concurrent.CompletableFuture<Unit>()
        publisher.subscribe(object : java.util.concurrent.Flow.Subscriber<java.nio.ByteBuffer> {
            override fun onSubscribe(subscription: java.util.concurrent.Flow.Subscription) {
                subscription.request(Long.MAX_VALUE)
            }

            override fun onNext(item: java.nio.ByteBuffer) {
                val copy = ByteArray(item.remaining())
                item.get(copy)
                bytes.write(copy)
            }

            override fun onError(throwable: Throwable) {
                done.completeExceptionally(throwable)
            }

            override fun onComplete() {
                captured.append(bytes.toString(Charsets.UTF_8))
                done.complete(Unit)
            }
        })
        done.get(5, java.util.concurrent.TimeUnit.SECONDS)
        return JsonMapper.builder().build().readTree(captured.toString())
    }

    private companion object {
        const val DERIVED_KEY = "lanes-claim-046a3a9c38a0573cddaac0a7fae27d9600c2c913dced9daa"
        val contractFile: File by lazy {
            listOf(
                File("../agent-runtime/openapi/agent-runtime.openapi.json"),
                File("apps/agent-runtime/openapi/agent-runtime.openapi.json"),
            ).first { it.exists() }
        }
    }
}
