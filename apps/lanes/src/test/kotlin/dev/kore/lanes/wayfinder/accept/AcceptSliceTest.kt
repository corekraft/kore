package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.NoDatabaseChangeLog
import dev.kore.lanes.wayfinder.StoredChange
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class AcceptSliceTest {
    private val gate = mock(BearerGate::class.java)
    private val changes = InMemoryChangeLog(Clock.systemUTC())
    private val ownerToken = "Bearer owner-token"
    private val key = "accept-10074-1"

    private fun controller(rules: List<AcceptRule> = emptyList(), writes: AcceptWrites = FakeAcceptWrites(changes)) =
        AcceptSliceController(gate, { it == "lanes-wayfinder" }, AcceptSlice(AcceptRules(rules), writes))

    private fun admitOwner() {
        given(gate.check(ownerToken, "accept-work")).willReturn(GateVerdict.Admitted("owner/lead"))
        given(gate.check(ownerToken, "read")).willReturn(GateVerdict.Admitted("owner/lead"))
    }

    @Test
    fun `gives back the text of an accepted slice with the name of its caller`() {
        admitOwner()
        val controller = controller()

        controller.accept(ownerToken, key, sliceBody())
        val response = controller.copyOf(ownerToken, 10074)

        val copy = response.body as AcceptedSlice
        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(copy.text).isEqualTo("Give back the text of the call.")
        assertThat(copy.by).isEqualTo("owner/lead")
    }

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val controller = AcceptSliceController(gate, { false }, AcceptSlice(AcceptRules(emptyList()), FakeAcceptWrites(changes)))

        assertThat(controller.accept(ownerToken, key, sliceBody()).statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 403 and stores no slice when the token lacks accept-work`() {
        given(gate.check(ownerToken, "accept-work")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "m", "n")))

        assertThat(controller().accept(ownerToken, key, sliceBody()).statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(changes.lastVersion()).isEqualTo(0)
    }

    @Test
    fun `answers 400 and names the header when the Idempotency-Key header is missing`() {
        admitOwner()

        val response = controller().accept(ownerToken, null, sliceBody())

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).message).contains("Idempotency-Key")
        assertThat(changes.lastVersion()).isEqualTo(0)
    }

    @Test
    fun `answers 400 and names the field when the body has no title`() {
        admitOwner()

        val response = controller().accept(ownerToken, key, sliceBody(title = null))

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).message).contains("`title`")
        assertThat(changes.lastVersion()).isEqualTo(0)
    }

    @Test
    fun `answers 422 with the refusal of a rule and stores no slice`() {
        admitOwner()
        val refusal = ErrorBody("slice-no-files", "The slice has no files.", "Add a files list.")

        val response = controller(rules = listOf(AcceptRule { refusal })).accept(ownerToken, key, sliceBody())

        assertThat(response.statusCode).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(response.body).isEqualTo(refusal)
        assertThat(changes.lastVersion()).isEqualTo(0)
    }

    @Test
    fun `answers 409 with the code version-stale and stores no copy when another change lands first`() {
        admitOwner()
        val racing = RacingWrites(FakeAcceptWrites(changes)) { changes.append("goal-briefed", emptyMap(), "other/lead") }

        val response = controller(writes = racing).accept(ownerToken, key, sliceBody())

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("version-stale")
        assertThat(changes.read(changes.lastVersion()).none { it.kind == AcceptSlice.KIND }).isTrue()
    }

    @Test
    fun `gives the same receipt and stores no second copy when the same key is sent again`() {
        admitOwner()
        val controller = controller()

        val first = controller.accept(ownerToken, key, sliceBody())
        val again = controller.accept(ownerToken, key, sliceBody())

        assertThat(again.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(again.body).isEqualTo(first.body)
        assertThat(changes.lastVersion()).isEqualTo(1)
    }

    @Test
    fun `answers 503 with the code not-enabled when no Lanes database is set`() {
        admitOwner()

        val response = controller(writes = KeyedAcceptWrites(NoDatabaseChangeLog(), null)).accept(ownerToken, key, sliceBody())

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat((response.body as ErrorBody).code).isEqualTo("not-enabled")
    }

    @Test
    fun `answers 404 for the copy of an issue that no one accepted`() {
        admitOwner()

        assertThat(controller().copyOf(ownerToken, 10074).statusCode).isEqualTo(HttpStatus.NOT_FOUND)
    }

    private fun sliceBody(title: String? = "Accept a slice"): String {
        val titleField = title?.let { """"title":"$it",""" } ?: ""
        return """{"issue":10074,"goal":"goal-wayfinder",${titleField}"text":"Give back the text of the call.","files":["apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/accept/AcceptSlice.kt"],"blockers":[10070]}"""
    }
}

private class FakeAcceptWrites(private val log: InMemoryChangeLog) : AcceptWrites {
    private val stored = mutableMapOf<String, StoredChange>()

    override fun lastVersion(): Long = log.lastVersion()

    override fun read(upToVersion: Long): List<StoredChange> = log.read(upToVersion)

    override fun append(key: String, kind: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend {
        stored[key]?.let { return KeyedAppend.Replayed(it) }
        if (log.lastVersion() != expectedVersion) {
            return KeyedAppend.Refused(ErrorBody("version-stale", "The log moved past version $expectedVersion.", "Send the call again."))
        }
        return KeyedAppend.Stored(log.append(kind, body, caller).also { stored[key] = it })
    }
}

private class RacingWrites(private val inner: AcceptWrites, private val rival: () -> Unit) : AcceptWrites by inner {
    private var raced = false

    override fun lastVersion(): Long = inner.lastVersion().also {
        if (!raced) {
            raced = true
            rival()
        }
    }
}
