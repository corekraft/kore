package dev.kore.lanes.admission

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.dao.DataAccessResourceFailureException
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.dao.TransientDataAccessResourceException
import org.springframework.http.HttpStatus
import org.springframework.jdbc.BadSqlGrammarException
import java.sql.SQLException

@ExtendWith(OutputCaptureExtension::class)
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
    fun `answers 503 on the first call when the store fails to load, then admits with the stored rows`() {
        admitted()
        val held = StoredAdmission(
            sandboxId = "held",
            attempt = 1,
            refusedAttempt = null,
            state = AdmissionState.RUNNING,
            order = 1L,
            shape = AdmissionShape("lanes", 2000, 1024, "routes", listOf("db")),
        )
        val flaky = FlakyLoadStore(held)
        val live = AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = flaky)
        val liveController = AdmissionsController(live, gate) { it == "lanes-weights" }

        val first = liveController.admit("late", "Bearer t", body())

        assertThat(first.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(codeOf(first.body)).isEqualTo("admission-store-unavailable")

        val second = liveController.admit("late", "Bearer t", body())

        assertThat(second.statusCode).isEqualTo(HttpStatus.OK)
        assertThat((second.body as AdmissionAnswer).admission).isEqualTo("wait")
        assertThat(live.get("held")).isEqualTo(Admission.Start)
    }

    @Test
    fun `never reads the store while the lanes-weights flag is off`() {
        val counting = CountingStore()
        val off = AdmissionsController(AdmissionLedger(nodeCpuMillis = 2000, nodeMemoryMiB = 21280, store = counting), gate) { false }

        listOf(off.admit("s", "Bearer t", body()), off.read("s", "Bearer t"), off.release("s", "Bearer t", "1"))
            .forEach { assertThat(it.statusCode).isEqualTo(HttpStatus.NOT_FOUND) }
        assertThat(counting.loads).isZero()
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
    fun `answers 503 and logs the cause when the database connection fails on a call`(output: CapturedOutput) {
        admitted()
        given(ledgerAdmit()).willThrow(DataAccessResourceFailureException("The connection to the database was refused."))

        val response = controller.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(codeOf(response.body)).isEqualTo("admission-store-unavailable")
        assertThat(output.out).contains("The connection to the database was refused.")
    }

    @Test
    fun `answers 503 and logs the cause when the database fails transiently on a call`(output: CapturedOutput) {
        admitted()
        given(ledgerAdmit()).willThrow(TransientDataAccessResourceException("The database timed out."))

        val response = controller.admit("s", "Bearer t", body())

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(codeOf(response.body)).isEqualTo("admission-store-unavailable")
        assertThat(output.out).contains("The database timed out.")
    }

    @Test
    fun `lets a constraint violation pass on with no 503 and keeps its cause`() {
        admitted()
        val violation = DataIntegrityViolationException("The value of lane violates a constraint.")
        given(ledgerAdmit()).willThrow(violation)

        assertThatThrownBy { controller.admit("s", "Bearer t", body()) }.isSameAs(violation)
    }

    @Test
    fun `lets bad SQL pass on with no 503 and keeps its cause`() {
        admitted()
        val badSql = BadSqlGrammarException("admit", "select", SQLException("syntax error at or near select"))
        given(ledgerAdmit()).willThrow(badSql)

        assertThatThrownBy { controller.admit("s", "Bearer t", body()) }.isSameAs(badSql)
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

    private class FlakyLoadStore(private val stored: StoredAdmission) : AdmissionStore {
        private var loads = 0

        override fun load(): List<StoredAdmission> {
            loads++
            if (loads == 1) throw DataAccessResourceFailureException("The database that holds the admissions is down.")
            return listOf(stored)
        }

        override fun save(admission: StoredAdmission) = Unit

        override fun delete(sandboxId: String) = Unit
    }

    private class CountingStore : AdmissionStore {
        var loads = 0
            private set

        override fun load(): List<StoredAdmission> {
            loads++
            return emptyList()
        }

        override fun save(admission: StoredAdmission) = Unit

        override fun delete(sandboxId: String) = Unit
    }
}
