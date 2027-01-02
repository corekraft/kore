package dev.kore.lanes.wayfinder.turns

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.InMemoryChangeLog
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.NoDatabaseChangeLog
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

private fun writeTo(changes: ChangeLog) = SliceWrite { _, kind, body, caller, expectedVersion ->
    if (changes.lastVersion() != expectedVersion) KeyedAppend.Refused(ErrorBody(code = "version-stale", message = "m", next = "n"))
    else KeyedAppend.Stored(changes.append(kind, body, caller))
}

class StartSliceTest {
    private val changes: ChangeLog = InMemoryChangeLog(Clock.systemUTC())
    private val starts = SliceStarts(changes, writeTo(changes))

    private fun start(slice: String, key: String, caller: String) = starts.start(slice, key, caller, changes.lastVersion())

    @Test
    fun `refuses a late retry that names a version before a newer change and stores nothing`() {
        accept(slice = "define-kinds", text = "first text")
        val asked = changes.lastVersion()
        accept(slice = "define-kinds", text = "changed text")
        val before = changes.lastVersion()

        val late = starts.start(slice = "define-kinds", key = "key-1", caller = "agent", version = asked) as StartOutcome.Refused

        assertThat(late.error.code).isEqualTo("version-stale")
        assertThat(startedChanges()).isEmpty()
        assertThat(changes.lastVersion()).isEqualTo(before)
        val current = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Started
        assertThat(current.text).isEqualTo("changed text")
    }

    @Test
    fun `keeps the started text when the accepted text changes after the start`() {
        accept(slice = "define-kinds", text = "first text")
        val started = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Started

        accept(slice = "define-kinds", text = "changed text")

        assertThat(started.text).isEqualTo("first text")
        assertThat(startedChanges().single().body["text"]).isEqualTo("first text")
    }

    @Test
    fun `starts a free slice with its accepted text and gives the new version`() {
        accept(slice = "define-kinds", text = "the text")

        val started = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Started

        assertThat(started.text).isEqualTo("the text")
        assertThat(started.version).isEqualTo(changes.lastVersion())
    }

    @Test
    fun `refuses a slice with an open blocker and appends no change`() {
        accept(slice = "write-example", text = "the text")
        blockerAdded(slice = "write-example", blocker = "define-kinds")
        val before = changes.lastVersion()

        val outcome = start(slice = "write-example", key = "key-1", caller = "agent") as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("open-blocker")
        assertThat(outcome.error.message).contains("define-kinds")
        assertThat(changes.lastVersion()).isEqualTo(before)
    }

    @Test
    fun `starts a slice whose blocker has finished`() {
        accept(slice = "write-example", text = "the text")
        blockerAdded(slice = "write-example", blocker = "define-kinds")
        finished(slice = "define-kinds")

        val outcome = start(slice = "write-example", key = "key-1", caller = "agent")

        assertThat(outcome).isInstanceOf(StartOutcome.Started::class.java)
    }

    @Test
    fun `starts a slice whose blocker was removed`() {
        accept(slice = "write-example", text = "the text")
        blockerAdded(slice = "write-example", blocker = "define-kinds")
        blockerRemoved(slice = "write-example", blocker = "define-kinds")

        val outcome = start(slice = "write-example", key = "key-1", caller = "agent")

        assertThat(outcome).isInstanceOf(StartOutcome.Started::class.java)
    }

    @Test
    fun `refuses a slice that already started under another key and appends no change`() {
        accept(slice = "define-kinds", text = "the text")
        start(slice = "define-kinds", key = "key-1", caller = "agent")
        val before = changes.lastVersion()

        val outcome = start(slice = "define-kinds", key = "key-2", caller = "agent") as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("slice-already-started")
        assertThat(changes.lastVersion()).isEqualTo(before)
    }

    @Test
    fun `gives the first start again for the same key and appends no change`() {
        accept(slice = "define-kinds", text = "the text")
        val first = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Started
        accept(slice = "define-kinds", text = "changed text")
        val before = changes.lastVersion()

        val again = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Replayed

        assertThat(again.version).isEqualTo(first.version)
        assertThat(again.text).isEqualTo("the text")
        assertThat(changes.lastVersion()).isEqualTo(before)
    }

    @Test
    fun `refuses a slice whose accepted text names an open blocker`() {
        accept(slice = "write-example", text = "the text", blockers = listOf("define-kinds"))
        val before = changes.lastVersion()

        val outcome = start(slice = "write-example", key = "key-1", caller = "agent") as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("open-blocker")
        assertThat(changes.lastVersion()).isEqualTo(before)
    }

    @Test
    fun `refuses the same key from another caller and gives no text`() {
        accept(slice = "define-kinds", text = "the text")
        start(slice = "define-kinds", key = "key-1", caller = "agent")
        val before = changes.lastVersion()

        val outcome = start(slice = "define-kinds", key = "key-1", caller = "other-agent") as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("slice-already-started")
        assertThat(outcome.error.message).doesNotContain("the text")
        assertThat(changes.lastVersion()).isEqualTo(before)
    }

    @Test
    fun `refuses a slice that has no accepted text`() {
        val outcome = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("slice-not-accepted")
        assertThat(startedChanges()).isEmpty()
    }

    @Test
    fun `refuses a slice whose accepted blockers are not a list and stores no slice-started`() {
        changes.append("slice-accepted", mapOf("slice" to "define-kinds", "text" to "the text", "blockers" to "write-example"), "owner")

        val outcome = start(slice = "define-kinds", key = "key-1", caller = "agent") as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("blockers-unreadable")
        assertThat(startedChanges()).isEmpty()
    }

    @Test
    fun `refuses a start that a racing change beat to the log version and stores no slice-started`() {
        accept(slice = "define-kinds", text = "the text")
        val racing = SliceWrite { key, kind, body, caller, expectedVersion ->
            changes.append("goal-briefed", mapOf("goal" to "g", "text" to "t"), "owner")
            writeTo(changes).append(key, kind, body, caller, expectedVersion)
        }

        val outcome = SliceStarts(changes, racing).start(slice = "define-kinds", key = "key-1", caller = "agent", version = changes.lastVersion()) as StartOutcome.Refused

        assertThat(outcome.error.code).isEqualTo("start-raced")
        assertThat(startedChanges()).isEmpty()

        val retried = SliceStarts(changes, writeTo(changes)).start(slice = "define-kinds", key = "key-1", caller = "agent", version = changes.lastVersion())

        assertThat(retried).isInstanceOf(StartOutcome.Started::class.java)
        assertThat(startedChanges()).hasSize(1)
    }

    private fun accept(slice: String, text: String, blockers: List<String> = emptyList()) {
        changes.append("slice-accepted", mapOf("slice" to slice, "text" to text, "goal" to "prove-the-example-goal", "title" to "t", "files" to listOf("a.kt"), "blockers" to blockers, "by" to "owner"), "owner")
    }

    private fun blockerAdded(slice: String, blocker: String) = record("blocker-added", "slice" to slice, "blocker" to blocker)
    private fun blockerRemoved(slice: String, blocker: String) = record("blocker-removed", "slice" to slice, "blocker" to blocker)
    private fun finished(slice: String) = record("slice-finished", "slice" to slice, "commit" to "abc123")

    private fun record(kind: String, vararg fields: Pair<String, Any>) {
        changes.append(kind, fields.toMap(), "owner")
    }

    private fun startedChanges() = changes.read(changes.lastVersion()).filter { it.kind == "slice-started" }
}

class StartSliceControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val changes: ChangeLog = InMemoryChangeLog(Clock.systemUTC())

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val controller = StartSliceController(gate, { false }, SliceStarts(changes, writeTo(changes)))

        val response = controller.start("define-kinds", "Bearer any-token", "key-1", 1L)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate)
    }

    @Test
    fun `answers 400 and names the Idempotency-Key header when the call has none`() {
        val controller = StartSliceController(gate, { flagName -> flagName == "lanes-wayfinder" }, SliceStarts(changes, writeTo(changes)))
        given(gate.check("Bearer any-token", "make-claim")).willReturn(GateVerdict.Admitted("agent"))

        val response = controller.start("define-kinds", "Bearer any-token", null, 1L)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).message).contains("Idempotency-Key")
    }

    @Test
    fun `answers 400 and names the version parameter when the call has no version`() {
        val controller = StartSliceController(gate, { flagName -> flagName == "lanes-wayfinder" }, SliceStarts(changes, writeTo(changes)))
        given(gate.check("Bearer any-token", "make-claim")).willReturn(GateVerdict.Admitted("agent"))

        val response = controller.start("define-kinds", "Bearer any-token", "key-1", null)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).message).contains("version")
    }

    @Test
    fun `gives the gate's refusal when the token lacks the make-claim scope`() {
        val controller = StartSliceController(gate, { flagName -> flagName == "lanes-wayfinder" }, SliceStarts(changes, writeTo(changes)))
        val error = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer any-token", "make-claim")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, error))

        val response = controller.start("define-kinds", "Bearer any-token", "key-1", 1L)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(error)
    }

    @Test
    fun `answers 201 with the text and the version of a new start`() {
        val controller = StartSliceController(gate, { flagName -> flagName == "lanes-wayfinder" }, SliceStarts(changes, writeTo(changes)))
        changes.append("slice-accepted", mapOf("slice" to "define-kinds", "text" to "the text", "blockers" to emptyList<String>()), "owner")
        given(gate.check("Bearer any-token", "make-claim")).willReturn(GateVerdict.Admitted("agent"))

        val response = controller.start("define-kinds", "Bearer any-token", "key-1", 1L)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CREATED)
        assertThat(response.body).isEqualTo(StartedSlice(slice = "define-kinds", text = "the text", version = 2))
    }

    @Test
    fun `answers 503 with the code not-enabled when no Lanes database is set`() {
        val controller = StartSliceController(gate, { flagName -> flagName == "lanes-wayfinder" }, SliceStarts(NoDatabaseChangeLog(), writeTo(changes)))
        given(gate.check("Bearer any-token", "make-claim")).willReturn(GateVerdict.Admitted("agent"))

        val response = controller.start("define-kinds", "Bearer any-token", "key-1", 1L)

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat((response.body as ErrorBody).code).isEqualTo("not-enabled")
    }
}
