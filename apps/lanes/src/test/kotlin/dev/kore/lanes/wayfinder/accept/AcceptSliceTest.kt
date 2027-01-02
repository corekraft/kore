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
    fun `answers 400 and names the field when the body has no title or no version`() {
        admitOwner()

        val noTitle = controller().accept(ownerToken, key, sliceBody(title = null))
        val noVersion = controller().accept(ownerToken, key, sliceBody(version = null))

        assertThat(noTitle.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((noTitle.body as ErrorBody).message).contains("`title`")
        assertThat((noVersion.body as ErrorBody).message).contains("`version`")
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
    fun `answers 409 with the code version-stale and stores no copy when the call names a version another change moved past`() {
        admitOwner()
        changes.append("goal-briefed", emptyMap(), "other/lead")

        val response = controller().accept(ownerToken, key, sliceBody(version = 0))

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("version-stale")
        assertThat(changes.read(changes.lastVersion()).none { it.kind == AcceptSlice.KIND }).isTrue()
    }

    @Test
    fun `gives the same receipt and stores no second copy when the same key and version are sent again`() {
        admitOwner()
        val controller = controller()

        val first = controller.accept(ownerToken, key, sliceBody(version = 0))
        val again = controller.accept(ownerToken, key, sliceBody(version = 0))

        assertThat(again.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(again.body).isEqualTo(first.body)
        assertThat(changes.lastVersion()).isEqualTo(1)
    }

    @Test
    fun `answers 400 with the code key-reused when the same key carries another slice`() {
        admitOwner()
        val controller = controller()
        controller.accept(ownerToken, key, sliceBody(version = 0))

        val response = controller.accept(ownerToken, key, sliceBody(title = "Another title", version = 0))

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("key-reused")
    }

    @Test
    fun `answers 403 with no copy when the token lacks read`() {
        given(gate.check(ownerToken, "read")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, ErrorBody("forbidden", "m", "n")))

        val response = controller().copyOf(ownerToken, 10074)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isInstanceOf(ErrorBody::class.java)
    }

    @Test
    fun `answers 404 and asks no gate for the copy while the lanes-wayfinder flag is off`() {
        val controller = AcceptSliceController(gate, { false }, AcceptSlice(AcceptRules(emptyList()), FakeAcceptWrites(changes)))

        assertThat(controller.copyOf(ownerToken, 10074).statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 404 with the code not-found for an issue that no one accepted`() {
        admitOwner()

        val response = controller().copyOf(ownerToken, 10074)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).code).isEqualTo("not-found")
    }

    @Test
    fun `gives the latest accepted copy of an issue, with its own version`() {
        admitOwner()
        val controller = controller()

        controller.accept(ownerToken, "accept-10074-1", sliceBody(version = 0, text = "First text."))
        controller.accept(ownerToken, "accept-10074-2", sliceBody(version = 1, text = "Second text."))
        val copy = controller.copyOf(ownerToken, 10074).body as AcceptedSlice

        assertThat(copy.text).isEqualTo("Second text.")
        assertThat(copy.version).isEqualTo(2)
    }

    @Test
    fun `answers 503 with the code not-enabled when no Lanes database is set`() {
        admitOwner()

        val response = controller(writes = KeyedAcceptWrites(NoDatabaseChangeLog(), null)).accept(ownerToken, key, sliceBody())

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat((response.body as ErrorBody).code).isEqualTo("not-enabled")
    }

    private fun sliceBody(title: String? = "Accept a slice", version: Int? = 0, text: String = "Give back the text of the call."): String {
        val titleField = title?.let { """"title":"$it",""" } ?: ""
        val versionField = version?.let { ""","version":$it""" } ?: ""
        return """{"issue":10074,"goal":"goal-wayfinder",${titleField}"text":"$text","files":["apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/accept/AcceptSlice.kt"],"blockers":[10070]$versionField}"""
    }
}

private class FakeAcceptWrites(private val log: InMemoryChangeLog) : AcceptWrites {
    private val sent = mutableMapOf<String, Pair<List<Any?>, StoredChange>>()

    override fun lastVersion(): Long = log.lastVersion()

    override fun read(upToVersion: Long): List<StoredChange> = log.read(upToVersion)

    override fun append(key: String, kind: String, body: Map<String, Any?>, caller: String, expectedVersion: Long): KeyedAppend {
        val fingerprint = listOf(kind, body, caller, expectedVersion)
        sent[key]?.let { (previous, change) ->
            return if (previous == fingerprint) KeyedAppend.Replayed(change) else KeyedAppend.Refused(ErrorBody("key-reused", "The key was used for another change.", "Send the change with a new key."))
        }
        if (log.lastVersion() != expectedVersion) return KeyedAppend.Refused(ErrorBody("version-stale", "Stale.", "Read GET /wayfinder, then send the call with the new version."))
        val change = log.append(kind, body, caller)
        sent[key] = fingerprint to change
        return KeyedAppend.Stored(change)
    }
}
