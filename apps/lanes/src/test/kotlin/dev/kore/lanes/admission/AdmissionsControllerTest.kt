package dev.kore.lanes.admission

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.dao.DataAccessResourceFailureException
import org.springframework.http.HttpStatus

class AdmissionsControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val ledger = mock(AdmissionLedger::class.java)
    private val controller = AdmissionsController(ledger, gate) { it == "lanes-weights" }

    private fun body(suborg: String = "factory") =
        """{"suborg":"$suborg","product":"lanes","lane":"routes","cpuMillis":1000,"memoryMiB":1024,"services":["db"],"attempt":1}"""

    private fun admitted() {
        given(gate.check("Bearer t", "admit")).willReturn(GateVerdict.Admitted("user-123"))
    }

    private fun ledgerAdmit() = ledger.admit("s", 1, "lanes", 1000, 1024, "routes", listOf("db"))

    private fun codeOf(body: Any?) = (body as ErrorBody).code

    @Test
    fun `answers 404 on each route and changes nothing while the lanes-weights flag is off`() {
        val off = AdmissionsController(ledger, gate) { false }

        listOf(off.admit("s", "Bearer t", body()), off.read("s", "Bearer t"), off.release("s", "Bearer t", "1"))
            .forEach { assertThat(it.statusCode).isEqualTo(HttpStatus.NOT_FOUND) }
        verifyNoInteractions(gate, ledger)
    }

    @Test
    fun `answers the refusal of the gate on each route and leaves the ledger alone`() {
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "admit")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        listOf(controller.admit("s", "Bearer t", body()), controller.read("s", "Bearer t"), controller.release("s", "Bearer t", "1"))
            .forEach {
                assertThat(it.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
                assertThat(it.body).isEqualTo(error)
            }
        verifyNoInteractions(ledger)
    }

    @Test
    fun `answers start with a reason when the ledger starts the sandbox`() {
        admitted()
        given(ledgerAdmit()).willReturn(Admission.Start)

        val response = controller.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        val answer = response.body as AdmissionAnswer
        assertThat(answer.admission).isEqualTo("start")
        assertThat(answer.reason).isNotBlank()
    }

    @Test
    fun `answers wait with a reason that names the full limit`() {
        admitted()
        listOf(
            FullLimit.CPU to "CPU",
            FullLimit.MEMORY to "memory",
            FullLimit.SANDBOXES to "count of sandboxes",
            FullLimit.LARGE_SANDBOXES to "count of large sandboxes",
        ).forEach { (limit, words) ->
            given(ledger.get("s")).willReturn(Admission.Wait(limit))

            val answer = controller.read("s", "Bearer t").body as AdmissionAnswer

            assertThat(answer.admission).isEqualTo("wait")
            assertThat(answer.reason).contains(words)
        }
    }

    @Test
    fun `answers 404 admission-not-found for an id that the ledger does not hold`() {
        admitted()

        val response = controller.read("s", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat(codeOf(response.body)).isEqualTo("admission-not-found")
        assertThat((response.body as ErrorBody).next).contains("PUT /admissions/s")
    }

    @Test
    fun `releases the sandbox and answers 204 with no body`() {
        admitted()

        val response = controller.release("s", "Bearer t", "1")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NO_CONTENT)
        assertThat(response.body).isNull()
        verify(ledger).release("s", 1)
    }

    @Test
    fun `answers 400 bad-request for a release without a whole-number attempt and releases nothing`() {
        admitted()

        listOf<String?>(null, "", "0", "one").forEach { attempt ->
            val response = controller.release("s", "Bearer t", attempt)

            assertThat(response.statusCode).describedAs("attempt $attempt").isEqualTo(HttpStatus.BAD_REQUEST)
            assertThat(codeOf(response.body)).isEqualTo("bad-request")
            assertThat((response.body as ErrorBody).next).contains("attempt=N")
        }
        verifyNoInteractions(ledger)
    }

    @Test
    fun `answers 400 bad-request for a bad body and admits nothing`() {
        admitted()

        val response = controller.admit("s", "Bearer t", "{}")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(codeOf(response.body)).isEqualTo("bad-request")
        verifyNoInteractions(ledger)
    }

    @Test
    fun `answers 400 suborg-unsupported for a suborg other than factory and admits nothing`() {
        admitted()

        val response = controller.admit("s", "Bearer t", body(suborg = "studio"))

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(codeOf(response.body)).isEqualTo("suborg-unsupported")
        verifyNoInteractions(ledger)
    }

    @Test
    fun `answers 400 shape-too-large with the cause from the ledger`() {
        admitted()
        given(ledgerAdmit()).willThrow(ShapeTooLarge("Sandbox `s` can never start. Ask for a smaller shape."))

        val response = controller.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat(codeOf(response.body)).isEqualTo("shape-too-large")
        assertThat((response.body as ErrorBody).message).contains("can never start")
    }

    @Test
    fun `answers 503 admission-store-unavailable when the store fails on the database`() {
        admitted()
        val failingStore = object : AdmissionStore {
            override fun load(): List<StoredAdmission> = emptyList()

            override fun save(admission: StoredAdmission) {
                throw DataAccessResourceFailureException("The database is down.")
            }

            override fun delete(sandboxId: String) {
                throw DataAccessResourceFailureException("The database is down.")
            }
        }
        val liveLedger = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = failingStore)
        val live = AdmissionsController(liveLedger, gate) { it == "lanes-weights" }

        val response = live.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(response.body).isEqualTo(
            ErrorBody(
                code = "admission-store-unavailable",
                message = "Lanes cannot reach the database that holds the admissions.",
                next = "Check `spring.datasource.url` and the database connection, then send the call again.",
            ),
        )
        assertThat(liveLedger.get("s")).isNull()
    }

    @Test
    fun `answers 409 attempt-stale and names the attempt above which the caller must retry`() {
        admitted()
        given(ledgerAdmit()).willThrow(StaleAttempt("s", attempt = 1, latest = 2))

        val response = controller.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(codeOf(response.body)).isEqualTo("attempt-stale")
        assertThat((response.body as ErrorBody).next).contains("attempt above 2")
    }

    @Test
    fun `answers 409 shape-conflict, tells the caller to delete the id first and names the attempt above which to retry`() {
        admitted()
        given(ledgerAdmit()).willThrow(ShapeConflict("held", heldAttempt = 3, highestRefusedAttempt = 4))

        val response = controller.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat(codeOf(response.body)).isEqualTo("shape-conflict")
        assertThat((response.body as ErrorBody).next).contains("DELETE /admissions/s?attempt=3", "an attempt above 4")
    }
}
