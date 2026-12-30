package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

class UndercurrentLaneSubjectAdapterTest {
    private val credential = "lanes-" + UUID.randomUUID()
    private val flagOn: (String) -> Boolean = { name -> name == "lanes-undercurrent-push" }

    @TempDir
    lateinit var directory: Path

    private val logLines = mutableListOf<String>()

    private fun tokenFile(value: String = credential): String {
        val file = directory.resolve("token")
        Files.writeString(file, value)
        return file.toString()
    }

    private fun adapter(
        baseUrl: String,
        tokenFile: String = tokenFile(),
        flags: (String) -> Boolean = flagOn,
    ) = UndercurrentLaneSubjectAdapter(baseUrl, tokenFile, flags, log = { logLines += it })

    @Test
    fun `posts the subject to the registration route and accepts the answer 202`() {
        UndercurrentStub(status = 202).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat(result).isEqualTo(PushResult.Accepted)
            assertThat(stub.requests.single().method).isEqualTo("POST")
            assertThat(stub.requests.single().path).isEqualTo("/api/registration/subjects")
        }
    }

    @Test
    fun `sends the token as a bearer token and in no other place`() {
        UndercurrentStub(status = 401).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat(stub.requests.single().authorization).isEqualTo("Bearer $credential")
            assertThat(stub.requests.single().body).doesNotContain(credential)
            assertThat(stub.requests.single().path).doesNotContain(credential)
            assertThat(result.toString()).doesNotContain(credential)
            assertThat(logLines.joinToString("\n")).doesNotContain(credential)
        }
    }

    @Test
    fun `refuses a push that names the token setting when the token file holds two lines`() {
        val result = adapter(UndercurrentStub().baseUrl, tokenFile = tokenFile("first\nsecond")).push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.token-file").doesNotContain("first")
    }

    @Test
    fun `refuses a push that names the token setting when the token holds a character outside visible ASCII`() {
        val result = adapter(UndercurrentStub().baseUrl, tokenFile = tokenFile("\uFEFFtoken")).push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.token-file")
    }

    @Test
    fun `refuses a push that names the base setting when the base address is not a web address`() {
        val result = adapter(baseUrl = "http://not a host").push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.base")
    }

    @Test
    fun `refuses a push that names the base setting when Undercurrent does not answer`() {
        val stub = UndercurrentStub()
        val baseUrl = stub.baseUrl
        stub.close()

        val result = adapter(baseUrl).push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.base")
    }

    @Test
    fun `sends a body that matches the lane subject schema, with spend and currency null`() {
        UndercurrentStub().use { stub ->
            adapter(stub.baseUrl).push(sampleSubject(spendCents = null, currency = null))

            assertThat(LaneSubjectSchemaCheck.problems(stub.requests.single().body)).isEmpty()
            assertThat(stub.requests.single().body).contains("\"spendCents\":null", "\"currency\":null")
        }
    }

    @Test
    fun `logs undercurrent-refused 401 with no token and no body text when Undercurrent refuses the token`() {
        UndercurrentStub(status = 401).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat(result).isInstanceOf(PushResult.Failed::class.java)
            assertThat(logLines).containsExactly("undercurrent-refused 401")
            assertThat(logLines.joinToString("\n")).doesNotContain("refused text")
        }
    }

    @Test
    fun `names the base setting and its route when Undercurrent answers 404`() {
        UndercurrentStub(status = 404).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat((result as PushResult.Failed).message)
                .contains("lanes.undercurrent.base", "/api/registration/subjects")
        }
    }

    @Test
    fun `names the product and the subjects entry to add when Undercurrent answers 403`() {
        UndercurrentStub(status = 403).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat((result as PushResult.Failed).message)
                .contains("the subject of the token may not write this product")
                .contains("Add subject=product to UNDERCURRENT_REGISTRATION_SUBJECTS")
        }
    }

    @Test
    fun `gives a fix for a status that the message does not name`() {
        UndercurrentStub(status = 500).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat((result as PushResult.Failed).message).contains("the Undercurrent log", "500")
        }
    }

    @Test
    fun `fails without a crash when Undercurrent answers 500`() {
        UndercurrentStub(status = 500).use { stub ->
            val result = adapter(stub.baseUrl).push(sampleSubject())

            assertThat(result).isInstanceOf(PushResult.Failed::class.java)
            assertThat(logLines).containsExactly("undercurrent-refused 500")
        }
    }

    @Test
    fun `makes no call while the flag lanes-undercurrent-push is off`() {
        UndercurrentStub().use { stub ->
            val result = adapter(stub.baseUrl, flags = { false }).push(sampleSubject())

            assertThat(stub.requests).isEmpty()
            assertThat((result as PushResult.Failed).message).contains("lanes-undercurrent-push")
        }
    }

    @Test
    fun `refuses a push that names the base setting when the base address is unset`() {
        val result = adapter(baseUrl = "").push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.base")
    }

    @Test
    fun `sends nothing when the flag is on and the base address is unset, and names the base setting and its fix`() {
        var tokenReads = 0
        val adapter =
            UndercurrentLaneSubjectAdapter(
                baseUrl = "",
                tokenFile = tokenFile(),
                flags = flagOn,
                log = { logLines += it },
                readTokenFile = {
                    tokenReads++
                    credential
                },
            )

        val result = adapter.push(sampleSubject())

        assertThat(tokenReads).isZero()
        assertThat((result as PushResult.Failed).message)
            .contains("lanes.undercurrent.base")
            .contains("Set lanes.undercurrent.base to the base address of Undercurrent")
    }

    @Test
    fun `refuses a push that names the token setting when the token file is unset`() {
        val result = adapter(UndercurrentStub().baseUrl, tokenFile = "").push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.token-file")
    }

    @Test
    fun `refuses a push that names the token setting when the token file is missing`() {
        val missing = directory.resolve("missing-token").toString()
        val result = adapter(UndercurrentStub().baseUrl, tokenFile = missing).push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.token-file")
        assertThat(result.message).doesNotContain(missing)
    }

    @Test
    fun `refuses a push that names the token setting when the token file is blank`() {
        val result = adapter(UndercurrentStub().baseUrl, tokenFile = tokenFile("  \n")).push(sampleSubject())

        assertThat((result as PushResult.Failed).message).contains("lanes.undercurrent.token-file")
    }

    @Test
    fun `reads the token file at each call, so a rotated token is sent on the next push`() {
        UndercurrentStub().use { stub ->
            val file = tokenFile("first-token")
            val push = adapter(stub.baseUrl, tokenFile = file)

            push.push(sampleSubject())
            Files.writeString(Path.of(file), "second-token")
            push.push(sampleSubject())

            assertThat(stub.requests.map { it.authorization })
                .containsExactly("Bearer first-token", "Bearer second-token")
        }
    }
}
