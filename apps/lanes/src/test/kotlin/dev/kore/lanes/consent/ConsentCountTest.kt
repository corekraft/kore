package dev.kore.lanes.consent

import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ConsentCountTest {
    @Test
    fun `two clients under one consent share one count`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "1" to ConsentConfig(
                consentNumber = "1",
                clientIds = listOf("client-a", "client-b"),
                highest = 2,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result1 = count.checkAllowed(
            consentNumber = "1",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result1).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result2 = count.checkAllowed(
            consentNumber = "1",
            clientId = "client-b",
            requestId = "req-2",
            time = time
        )
        assertThat(result2).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result3 = count.checkAllowed(
            consentNumber = "1",
            clientId = "client-a",
            requestId = "req-3",
            time = time
        )
        assertThat(result3).isInstanceOf(ConsentCheckResult.CountExceeded::class.java)
    }

    @Test
    fun `refuses the 26th give whichever client calls`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "2" to ConsentConfig(
                consentNumber = "2",
                clientIds = listOf("client-a", "client-b"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        for (i in 1..25) {
            val result = count.checkAllowed(
                consentNumber = "2",
                clientId = if (i % 2 == 0) "client-b" else "client-a",
                requestId = "req-$i",
                time = time
            )
            assertThat(result).isInstanceOf(ConsentCheckResult.Allowed::class.java)
        }

        val result26 = count.checkAllowed(
            consentNumber = "2",
            clientId = "client-a",
            requestId = "req-26",
            time = time
        )
        assertThat(result26).isInstanceOf(ConsentCheckResult.CountExceeded::class.java)
    }

    @Test
    fun `refuses a client that the consent does not name`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "3" to ConsentConfig(
                consentNumber = "3",
                clientIds = listOf("client-a", "client-b"),
                highest = 10,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "3",
            clientId = "client-unknown",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.ClientNotNamed::class.java)
    }

    @Test
    fun `after a stop both named clients are refused`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "4" to ConsentConfig(
                consentNumber = "4",
                clientIds = listOf("client-a", "client-b"),
                highest = 10,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result1 = count.checkAllowed(
            consentNumber = "4",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result1).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        store.stop("4")

        val result2 = count.checkAllowed(
            consentNumber = "4",
            clientId = "client-a",
            requestId = "req-2",
            time = time
        )
        assertThat(result2).isInstanceOf(ConsentCheckResult.Stopped::class.java)

        val result3 = count.checkAllowed(
            consentNumber = "4",
            clientId = "client-b",
            requestId = "req-3",
            time = time
        )
        assertThat(result3).isInstanceOf(ConsentCheckResult.Stopped::class.java)
    }

    @Test
    fun `two calls at the same time must not pass the highest number`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "5" to ConsentConfig(
                consentNumber = "5",
                clientIds = listOf("client-a", "client-b"),
                highest = 2,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val results = mutableListOf<ConsentCheckResult>()

        val threads = listOf(
            Thread {
                val result = count.checkAllowed(
                    consentNumber = "5",
                    clientId = "client-a",
                    requestId = "req-1",
                    time = time
                )
                synchronized(results) {
                    results.add(result)
                }
            },
            Thread {
                val result = count.checkAllowed(
                    consentNumber = "5",
                    clientId = "client-b",
                    requestId = "req-2",
                    time = time
                )
                synchronized(results) {
                    results.add(result)
                }
            },
            Thread {
                val result = count.checkAllowed(
                    consentNumber = "5",
                    clientId = "client-a",
                    requestId = "req-3",
                    time = time
                )
                synchronized(results) {
                    results.add(result)
                }
            }
        )

        threads.forEach { it.start() }
        threads.forEach { it.join() }

        val allowedCount = results.count { it is ConsentCheckResult.Allowed }
        assertThat(allowedCount).isEqualTo(2)
    }

    @Test
    fun `a repeat of the same request does not count twice`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "6" to ConsentConfig(
                consentNumber = "6",
                clientIds = listOf("client-a", "client-b"),
                highest = 2,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result1 = count.checkAllowed(
            consentNumber = "6",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result1).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result2 = count.checkAllowed(
            consentNumber = "6",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result2).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result3 = count.checkAllowed(
            consentNumber = "6",
            clientId = "client-b",
            requestId = "req-2",
            time = time
        )
        assertThat(result3).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result4 = count.checkAllowed(
            consentNumber = "6",
            clientId = "client-a",
            requestId = "req-3",
            time = time
        )
        assertThat(result4).isInstanceOf(ConsentCheckResult.CountExceeded::class.java)
    }

    @Test
    fun `with no consent refuses the give`() {
        val store = ConsentCountMemoryStore()
        val config = emptyMap<String, ConsentConfig>()
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "unknown",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.NoConsent::class.java)
    }

    @Test
    fun `with passed end time refuses the give`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "7" to ConsentConfig(
                consentNumber = "7",
                clientIds = listOf("client-a"),
                highest = 10,
                endTime = Instant.parse("2026-12-27T00:00:00Z"),
                startTime = Instant.parse("2026-12-26T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "7",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.EndTimePassed::class.java)
    }

    @Test
    fun `with start time not yet reached refuses the give`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "8" to ConsentConfig(
                consentNumber = "8",
                clientIds = listOf("client-a"),
                highest = 10,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-28T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "8",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.NotStarted::class.java)
    }

    @Test
    fun `refuses highest number above 25`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "9" to ConsentConfig(
                consentNumber = "9",
                clientIds = listOf("client-a"),
                highest = 26,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "9",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.HighestNumberTooLarge::class.java)
    }
}
