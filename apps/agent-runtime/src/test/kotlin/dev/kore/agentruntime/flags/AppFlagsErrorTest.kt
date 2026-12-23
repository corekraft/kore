package dev.kore.agentruntime.flags

import dev.openfeature.contrib.providers.ofrep.OfrepProvider
import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ImmutableContext
import dev.openfeature.sdk.ProviderEvaluation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import java.time.Instant

class AppFlagsErrorTest {
    private val flag = "agent-runtime.sandbox-api"
    private val start: Instant = Instant.parse("2026-12-17T00:00:00Z")
    private val authenticationRefusal = "authentication/authorization error for flag: $flag"
    private val unavailable503 = "Unknown error while retrieving flag: $flag, status code: 503"
    private val transportFailure = "general error for flag: $flag; Connection refused"

    @Test
    fun `a 400 answer reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.INVALID_CONTEXT, "invalid context for flag: $flag"))
    }

    @Test
    fun `a 401 answer reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.GENERAL, authenticationRefusal))
    }

    @Test
    fun `a 403 answer reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.GENERAL, authenticationRefusal))
    }

    @Test
    fun `a 404 answer reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.FLAG_NOT_FOUND, "flag: $flag not found"))
    }

    @Test
    fun `a type mismatch reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.TYPE_MISMATCH, "Type mismatch: expected Boolean but got String"))
    }

    @Test
    fun `a missing targeting key reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.INVALID_CONTEXT, "invalid context for flag: $flag"))
    }

    @Test
    fun `a 429 rate limit reads off at once and drops the stored answer`() {
        readsOffAtOnceAndDropsTheAnswer(refusal(ErrorCode.GENERAL, "Rate limit exceeded for flag: $flag, retry after: 30"))
    }

    @Test
    fun `a transport error keeps the last good answer`() {
        val flags = answering(good(), refusal(ErrorCode.GENERAL, transportFailure))

        assertTrue(flags.isOn(flag, "user-1"))

        flags.refresh()

        assertTrue(flags.isOn(flag, "user-1"))
    }

    @Test
    fun `the pinned OFREP provider words a 401 and a 403 refusal as an authentication error`() {
        StubOfrepServer().use { stub ->
            val provider = OfrepProvider.constructProvider(AppFlags.ofrepOptions(stub.baseUrl, "key-1"))
            for (status in listOf(401, 403)) {
                stub.record(flag, status, "{}")

                val evaluation = provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1"))

                assertEquals(ErrorCode.GENERAL, evaluation.errorCode, "status $status")
                assertEquals(authenticationRefusal, evaluation.errorMessage, "status $status")
            }
        }
    }

    @Test
    fun `the pinned OFREP provider words a 503 with its status code`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 503, "{}")
            val provider = OfrepProvider.constructProvider(AppFlags.ofrepOptions(stub.baseUrl, "key-1"))

            val evaluation = provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1"))

            assertEquals(ErrorCode.GENERAL, evaluation.errorCode)
            assertEquals(unavailable503, evaluation.errorMessage)
        }
    }

    @Test
    fun `the pinned OFREP provider words a failed connection as a general error`() {
        val stub = StubOfrepServer()
        val provider = OfrepProvider.constructProvider(AppFlags.ofrepOptions(stub.baseUrl, "key-1"))
        stub.close()

        val evaluation = provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1"))

        assertEquals(ErrorCode.GENERAL, evaluation.errorCode)
        assertTrue(
            evaluation.errorMessage.startsWith("general error for flag: $flag; "),
            "message was ${evaluation.errorMessage}",
        )
    }

    @Test
    fun `the pinned OFREP provider words a 400 as an invalid context and a 404 as a missing flag`() {
        StubOfrepServer().use { stub ->
            val provider = OfrepProvider.constructProvider(AppFlags.ofrepOptions(stub.baseUrl, "key-1"))

            stub.record(flag, 400, "{}")
            assertEquals(ErrorCode.INVALID_CONTEXT, provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1")).errorCode)

            stub.record(flag, 404, StubOfrepServer.notFound(flag))
            assertEquals(ErrorCode.FLAG_NOT_FOUND, provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1")).errorCode)
        }
    }

    @Test
    fun `the pinned OFREP provider words a 429 as a rate limit`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 429, "{}")
            val provider = OfrepProvider.constructProvider(AppFlags.ofrepOptions(stub.baseUrl, "key-1"))

            val evaluation = provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1"))

            assertEquals(ErrorCode.GENERAL, evaluation.errorCode)
            assertTrue(
                evaluation.errorMessage.startsWith("Rate limit exceeded for flag: $flag"),
                "message was ${evaluation.errorMessage}",
            )
        }
    }

    @Test
    fun `the pinned OFREP provider words a non-boolean value as a type mismatch`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, "{\"key\":\"$flag\",\"value\":\"yes\",\"reason\":\"TARGETING_MATCH\",\"variant\":\"on\",\"metadata\":{}}")
            val provider = OfrepProvider.constructProvider(AppFlags.ofrepOptions(stub.baseUrl, "key-1"))

            val evaluation = provider.getBooleanEvaluation(flag, false, ImmutableContext("user-1"))

            assertEquals(ErrorCode.TYPE_MISMATCH, evaluation.errorCode)
        }
    }

    private fun readsOffAtOnceAndDropsTheAnswer(refused: ProviderEvaluation<Boolean>) {
        val flags = answering(good(), refused, refusal(ErrorCode.GENERAL, unavailable503))

        assertTrue(flags.isOn(flag, "user-1"))

        flags.refresh()

        assertFalse(flags.isOn(flag, "user-1"))

        flags.refresh()

        assertFalse(flags.isOn(flag, "user-1"))
    }

    private fun answering(vararg replies: ProviderEvaluation<Boolean>): AppFlags {
        val provider = Mockito.mock(FeatureProvider::class.java)
        Mockito.`when`(
            provider.getBooleanEvaluation(
                ArgumentMatchers.anyString(),
                ArgumentMatchers.anyBoolean(),
                ArgumentMatchers.any(),
            ),
        ).thenReturn(replies.first(), *replies.drop(1).toTypedArray())
        return AppFlags(provider) { start }
    }

    private fun good(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(true).variant("on").reason("TARGETING_MATCH").build()

    private fun refusal(code: ErrorCode, message: String): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(false).errorCode(code).errorMessage(message).build()
}
