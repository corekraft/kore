package dev.kore.lanes.consent

import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.io.File
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger

class ConsentCountTest {
    @Test
    fun `service store refuses with no durable store`() {
        val store = ConsentCountServiceStore()
        val config = mapOf(
            "1" to ConsentConfig(
                consentNumber = "1",
                clientIds = listOf("client-a"),
                highest = 10,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "1",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.NoDurableStore::class.java)
    }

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
    fun `100 threads with highest 25 get exactly 25 allowed`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "5" to ConsentConfig(
                consentNumber = "5",
                clientIds = listOf("client-a", "client-b", "client-c"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")
        val allowedCount = AtomicInteger(0)
        val threadCount = 100
        val latch = CountDownLatch(threadCount)

        val clientNames = listOf("client-a", "client-b", "client-c")
        val threads = (1..threadCount).map { i ->
            Thread {
                val result = count.checkAllowed(
                    consentNumber = "5",
                    clientId = clientNames[(i - 1) % 3],
                    requestId = "req-$i",
                    time = time
                )
                if (result is ConsentCheckResult.Allowed) {
                    allowedCount.incrementAndGet()
                }
                latch.countDown()
            }
        }

        threads.forEach { it.start() }
        latch.await()

        assertThat(allowedCount.get()).isEqualTo(25)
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

    @Test
    fun `config reader returns empty map for missing file`() {
        val config = ConsentConfigReader.read("/nonexistent/path/config.json")
        assertThat(config).isEmpty()
    }

    @Test
    fun `config reader returns empty map for unreadable file`() {
        val file = File.createTempFile("test", ".json")
        file.deleteOnExit()
        file.delete()
        file.mkdir()

        val config = ConsentConfigReader.read(file.absolutePath)
        assertThat(config).isEmpty()
        file.delete()
    }

    @Test
    fun `config reader rejects highest number above 25`() {
        val file = File.createTempFile("test", ".json")
        file.deleteOnExit()

        val objectMapper = ObjectMapper()
        val data = mapOf(
            "1" to mapOf(
                "clientIds" to listOf("client-a"),
                "highest" to 26,
                "startTime" to "2026-12-27T00:00:00Z",
                "endTime" to "2026-12-28T00:00:00Z"
            )
        )
        objectMapper.writeValue(file, data)

        val config = ConsentConfigReader.read(file.absolutePath)
        assertThat(config).isEmpty()
    }

    @Test
    fun `config reader rejects missing fields`() {
        val file = File.createTempFile("test", ".json")
        file.deleteOnExit()

        val objectMapper = ObjectMapper()
        val data = mapOf(
            "1" to mapOf(
                "clientIds" to listOf("client-a"),
                "startTime" to "2026-12-27T00:00:00Z"
            )
        )
        objectMapper.writeValue(file, data)

        val config = ConsentConfigReader.read(file.absolutePath)
        assertThat(config).isEmpty()
    }

    @Test
    fun `config reader accepts valid consent`() {
        val file = File.createTempFile("test", ".json")
        file.deleteOnExit()

        val objectMapper = ObjectMapper()
        val data = mapOf(
            "1" to mapOf(
                "clientIds" to listOf("client-a", "client-b"),
                "highest" to 10,
                "startTime" to "2026-12-27T00:00:00Z",
                "endTime" to "2026-12-28T00:00:00Z"
            )
        )
        objectMapper.writeValue(file, data)

        val config = ConsentConfigReader.read(file.absolutePath)
        assertThat(config).containsKey("1")
        assertThat(config["1"]?.highest).isEqualTo(10)
        assertThat(config["1"]?.clientIds).containsExactly("client-a", "client-b")
    }

    @Test
    fun `different client with same request id increments count`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "7" to ConsentConfig(
                consentNumber = "7",
                clientIds = listOf("client-a", "client-b"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result1 = count.checkAllowed(
            consentNumber = "7",
            clientId = "client-a",
            requestId = "req-100",
            time = time
        )
        assertThat(result1).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result2 = count.checkAllowed(
            consentNumber = "7",
            clientId = "client-b",
            requestId = "req-100",
            time = time
        )
        assertThat(result2).isInstanceOf(ConsentCheckResult.Allowed::class.java)
    }

    @Test
    fun `empty request id is refused`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "8" to ConsentConfig(
                consentNumber = "8",
                clientIds = listOf("client-a"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "8",
            clientId = "client-a",
            requestId = "",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.ClientNotNamed::class.java)
    }

    @Test
    fun `repeat of same request with same ticket returns AlreadyCounted`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "10" to ConsentConfig(
                consentNumber = "10",
                clientIds = listOf("client-a"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result1 = count.checkAllowed(
            consentNumber = "10",
            clientId = "client-a",
            requestId = "req-1",
            time = time,
            ticketNumber = "ticket-123"
        )
        assertThat(result1).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result2 = count.checkAllowed(
            consentNumber = "10",
            clientId = "client-a",
            requestId = "req-1",
            time = time,
            ticketNumber = "ticket-123"
        )
        assertThat(result2).isInstanceOf(ConsentCheckResult.AlreadyCounted::class.java)
    }

    @Test
    fun `same request with different ticket is refused`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "11" to ConsentConfig(
                consentNumber = "11",
                clientIds = listOf("client-a"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result1 = count.checkAllowed(
            consentNumber = "11",
            clientId = "client-a",
            requestId = "req-1",
            time = time,
            ticketNumber = "ticket-123"
        )
        assertThat(result1).isInstanceOf(ConsentCheckResult.Allowed::class.java)

        val result2 = count.checkAllowed(
            consentNumber = "11",
            clientId = "client-a",
            requestId = "req-1",
            time = time,
            ticketNumber = "ticket-456"
        )
        assertThat(result2).isInstanceOf(ConsentCheckResult.CountExceeded::class.java)
    }

    @Test
    fun `refuses consent with end time more than 7 days after start`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "12" to ConsentConfig(
                consentNumber = "12",
                clientIds = listOf("client-a"),
                highest = 25,
                endTime = Instant.parse("2026-12-35T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "12",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.NoConsent::class.java)
    }

    @Test
    fun `accepts consent with end time exactly 7 days after start`() {
        val store = ConsentCountMemoryStore()
        val startTime = Instant.parse("2026-12-27T00:00:00Z")
        val endTime = startTime.plusSeconds(7 * 24 * 60 * 60)
        val config = mapOf(
            "13" to ConsentConfig(
                consentNumber = "13",
                clientIds = listOf("client-a"),
                highest = 25,
                endTime = endTime,
                startTime = startTime
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "13",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.Allowed::class.java)
    }

    @Test
    fun `refuses consent with highest number below 1`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "14" to ConsentConfig(
                consentNumber = "14",
                clientIds = listOf("client-a"),
                highest = 0,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "14",
            clientId = "client-a",
            requestId = "req-1",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.NoConsent::class.java)
    }

    @Test
    fun `config reader rejects consent with end time more than 7 days after start`() {
        val file = File.createTempFile("test", ".json")
        file.deleteOnExit()

        val objectMapper = ObjectMapper()
        val startTime = "2026-12-27T00:00:00Z"
        val endTime = "2026-12-35T00:00:00Z"
        val data = mapOf(
            "1" to mapOf(
                "clientIds" to listOf("client-a"),
                "highest" to 10,
                "startTime" to startTime,
                "endTime" to endTime
            )
        )
        objectMapper.writeValue(file, data)

        val config = ConsentConfigReader.read(file.absolutePath)
        assertThat(config).isEmpty()
    }

    @Test
    fun `config reader rejects consent with highest number below 1`() {
        val file = File.createTempFile("test", ".json")
        file.deleteOnExit()

        val objectMapper = ObjectMapper()
        val data = mapOf(
            "1" to mapOf(
                "clientIds" to listOf("client-a"),
                "highest" to 0,
                "startTime" to "2026-12-27T00:00:00Z",
                "endTime" to "2026-12-28T00:00:00Z"
            )
        )
        objectMapper.writeValue(file, data)

        val config = ConsentConfigReader.read(file.absolutePath)
        assertThat(config).isEmpty()
    }

    @Test
    fun `blank request id is refused`() {
        val store = ConsentCountMemoryStore()
        val config = mapOf(
            "15" to ConsentConfig(
                consentNumber = "15",
                clientIds = listOf("client-a"),
                highest = 25,
                endTime = Instant.parse("2026-12-28T00:00:00Z"),
                startTime = Instant.parse("2026-12-27T00:00:00Z")
            )
        )
        val count = ConsentCount(store, config)

        val time = Instant.parse("2026-12-27T12:00:00Z")

        val result = count.checkAllowed(
            consentNumber = "15",
            clientId = "client-a",
            requestId = "   ",
            time = time
        )
        assertThat(result).isInstanceOf(ConsentCheckResult.ClientNotNamed::class.java)
    }

    @Test
    fun `service store stop throws error`() {
        val store = ConsentCountServiceStore()

        try {
            store.stop("1")
            assertThat(false).withFailMessage("Expected IllegalStateException to be thrown").isTrue()
        } catch (e: IllegalStateException) {
            assertThat(e.message).contains("Lanes did not record the stop")
        }
    }
}
