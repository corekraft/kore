package dev.kore.lanes.wayfinder.blockers

import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.GateVerdict
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.ChangeLogUnavailable
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.StoredChange
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.http.HttpStatus

class AddBlockerTest {
    private val changes = mock(ChangeLog::class.java)
    private val keyed = mock(KeyedChangeWriter::class.java)
    private val blockers = AddBlocker(changes, keyed)
    private val link = mapOf("slice" to "write-example", "blocker" to "define-kinds")
    private val at = "2027-01-02T10:00:00Z"

    @Test
    fun `shows the link on both slices after slice 1 blocks slice 2`() {
        logOf(accepted("define-kinds", "write-example"))
        given(keyed.append("key-1", "blocker-added", link, "caller", 2L))
            .willReturn(KeyedAppend.Stored(StoredChange(3L, "blocker-added", link, "caller", at)))

        val added = blockers.add("write-example", "key-1", "define-kinds", 2L, "caller")
        logOf(accepted("define-kinds", "write-example") + StoredChange(3L, "blocker-added", link, "caller", at))

        assertThat(added).isEqualTo(AddOutcome.Added("write-example", "define-kinds", 3L))
        assertThat(blockers.linksOf("write-example"))
            .isEqualTo(LinksOutcome.Found(SliceLinks("write-example", 3L, listOf("define-kinds"), emptyList())))
        assertThat(blockers.linksOf("define-kinds"))
            .isEqualTo(LinksOutcome.Found(SliceLinks("define-kinds", 3L, emptyList(), listOf("write-example"))))
    }

    @Test
    fun `refuses a slice that no accepted change names, and sends nothing to the keyed writer`() {
        logOf(accepted("define-kinds"))

        val added = blockers.add("ghost", "key-1", "define-kinds", 1L, "caller") as AddOutcome.Refused

        assertThat(added.error.code).isEqualTo("unknown-slice")
        assertThat(added.error.message).contains("ghost")
        verifyNoInteractions(keyed)
    }

    @Test
    fun `refuses a blocker that no accepted change names, and sends nothing to the keyed writer`() {
        logOf(accepted("write-example"))

        val added = blockers.add("write-example", "key-1", "typo", 1L, "caller") as AddOutcome.Refused

        assertThat(added.error.message).contains("typo")
        verifyNoInteractions(keyed)
    }

    @Test
    fun `gives the version of the first link again when its key comes back`() {
        logOf(accepted("define-kinds", "write-example"))
        given(keyed.append("key-1", "blocker-added", link, "caller", 2L))
            .willReturn(KeyedAppend.Replayed(StoredChange(3L, "blocker-added", link, "caller", at)))

        val added = blockers.add("write-example", "key-1", "define-kinds", 2L, "caller")

        assertThat(added).isEqualTo(AddOutcome.Added("write-example", "define-kinds", 3L))
    }

    @Test
    fun `passes the key refusal of the keyed writer on unchanged`() {
        logOf(accepted("define-kinds", "write-example"))
        val refusal = ErrorBody(code = "key-reused", message = "m", next = "n")
        given(keyed.append("key-1", "blocker-added", link, "caller", 2L)).willReturn(KeyedAppend.Refused(refusal))

        assertThat(blockers.add("write-example", "key-1", "define-kinds", 2L, "caller")).isEqualTo(AddOutcome.Refused(refusal))
    }

    @Test
    fun `refuses to read the links of a slice that no accepted change names`() {
        logOf(accepted("define-kinds"))

        val links = blockers.linksOf("ghost") as LinksOutcome.UnknownSlice

        assertThat(links.error.code).isEqualTo("unknown-slice")
    }

    @Test
    fun `shows the blockers that an accepted slice carries, and the slice waiting for them`() {
        logOf(listOf(acceptedWith(1L, 10070), acceptedWith(2L, 10075, 10070)))

        assertThat(blockers.linksOf("10075")).isEqualTo(LinksOutcome.Found(SliceLinks("10075", 2L, listOf(10070), emptyList())))
        assertThat(blockers.linksOf("10070")).isEqualTo(LinksOutcome.Found(SliceLinks("10070", 2L, emptyList(), listOf(10075))))
    }

    @Test
    fun `lists a link once when the accepted slice and a blocker-added change both carry it`() {
        val added = StoredChange(3L, "blocker-added", mapOf("slice" to 10075, "blocker" to 10070), "caller", at)
        logOf(listOf(acceptedWith(1L, 10070), acceptedWith(2L, 10075, 10070), added))

        assertThat(blockers.linksOf("10075")).isEqualTo(LinksOutcome.Found(SliceLinks("10075", 3L, listOf(10070), emptyList())))
    }

    private fun acceptedWith(version: Long, slice: Int, vararg blockers: Int) =
        StoredChange(version, "slice-accepted", mapOf("slice" to slice, "goal" to "g", "blockers" to blockers.toList()), "owner", at)

    private fun accepted(vararg slices: String): List<StoredChange> =
        slices.mapIndexed { index, slice -> StoredChange(index + 1L, "slice-accepted", mapOf("slice" to slice, "goal" to "g"), "owner", at) }

    private fun logOf(entries: List<StoredChange>) {
        given(changes.lastVersion()).willReturn(entries.size.toLong())
        given(changes.read(entries.size.toLong())).willReturn(entries)
    }
}

class BlockersControllerTest {
    private val gate = mock(BearerGate::class.java)
    private val blockers = mock(AddBlocker::class.java)
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-wayfinder" }
    private val flagOff: FlagSource = { false }
    private val body = """{"blocker":"define-kinds","version":2}"""

    private fun admit(identity: String = "owner") = given(gate.check("Bearer t", "order-queue")).willReturn(GateVerdict.Admitted(identity))

    @Test
    fun `answers 404 and asks no gate while the lanes-wayfinder flag is off`() {
        val response = BlockersController(blockers, gate, flagOff).add("write-example", "Bearer t", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, blockers)
    }

    @Test
    fun `answers 403 with the code forbidden when the token lacks the scope order-queue`() {
        val refusal = ErrorBody(code = "forbidden", message = "m", next = "n")
        given(gate.check("Bearer t", "order-queue")).willReturn(GateVerdict.Refused(HttpStatus.FORBIDDEN, refusal))

        val response = BlockersController(blockers, gate, flagOn).add("write-example", "Bearer t", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.FORBIDDEN)
        assertThat(response.body).isEqualTo(refusal)
        verifyNoInteractions(blockers)
    }

    @Test
    fun `answers 400 with the code bad-request when the Idempotency-Key header is missing`() {
        admit()

        val response = BlockersController(blockers, gate, flagOn).add("write-example", "Bearer t", null, body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).code).isEqualTo("bad-request")
        assertThat((response.body as ErrorBody).message).contains("Idempotency-Key")
        verifyNoInteractions(blockers)
    }

    @Test
    fun `answers 400 and names the field blocker when the body has no blocker`() {
        admit()

        val response = BlockersController(blockers, gate, flagOn).add("write-example", "Bearer t", "key-1", """{"version":2}""")

        assertThat(response.statusCode).isEqualTo(HttpStatus.BAD_REQUEST)
        assertThat((response.body as ErrorBody).message).contains("blocker")
        verifyNoInteractions(blockers)
    }

    @Test
    fun `answers 200 with the new version and stores the link under the identity of the token`() {
        admit()
        given(blockers.add("write-example", "key-1", "define-kinds", 2L, "owner"))
            .willReturn(AddOutcome.Added("write-example", "define-kinds", 3L))

        val response = BlockersController(blockers, gate, flagOn).add("write-example", "Bearer t", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(BlockerAdded("write-example", "define-kinds", 3L))
    }

    @Test
    fun `answers 404 with the code unknown-slice when the slice is not in the change log`() {
        admit()
        given(blockers.add("ghost", "key-1", "define-kinds", 2L, "owner"))
            .willReturn(AddOutcome.Refused(ErrorBody(code = "unknown-slice", message = "m", next = "n")))

        val response = BlockersController(blockers, gate, flagOn).add("ghost", "Bearer t", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).code).isEqualTo("unknown-slice")
    }

    @Test
    fun `answers 409 with the code key-reused when the key was used for another link`() {
        admit()
        given(blockers.add("write-example", "key-1", "define-kinds", 2L, "owner"))
            .willReturn(AddOutcome.Refused(ErrorBody(code = "key-reused", message = "m", next = "n")))

        val response = BlockersController(blockers, gate, flagOn).add("write-example", "Bearer t", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.CONFLICT)
        assertThat((response.body as ErrorBody).code).isEqualTo("key-reused")
    }

    @Test
    fun `answers 503 with the code not-enabled when no database is set`() {
        admit()
        val unavailable = ErrorBody(code = "not-enabled", message = "m", next = "n")
        given(blockers.add("write-example", "key-1", "define-kinds", 2L, "owner")).willAnswer { throw ChangeLogUnavailable(unavailable) }

        val response = BlockersController(blockers, gate, flagOn).add("write-example", "Bearer t", "key-1", body)

        assertThat(response.statusCode).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE)
        assertThat(response.body).isEqualTo(unavailable)
    }

    @Test
    fun `answers 404 and asks no gate when the lanes-wayfinder flag is off on read`() {
        val response = BlockersController(blockers, gate, flagOff).links("write-example", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        verifyNoInteractions(gate, blockers)
    }

    @Test
    fun `answers 200 with the blockers and the slices that wait for the slice`() {
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("owner"))
        val links = SliceLinks("define-kinds", 3L, emptyList(), listOf("write-example"))
        given(blockers.linksOf("define-kinds")).willReturn(LinksOutcome.Found(links))

        val response = BlockersController(blockers, gate, flagOn).links("define-kinds", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.OK)
        assertThat(response.body).isEqualTo(links)
    }

    @Test
    fun `answers 404 with the code unknown-slice when the slice is not in the change log on read`() {
        given(gate.check("Bearer t", "read")).willReturn(GateVerdict.Admitted("owner"))
        given(blockers.linksOf("ghost")).willReturn(LinksOutcome.UnknownSlice(ErrorBody(code = "unknown-slice", message = "m", next = "n")))

        val response = BlockersController(blockers, gate, flagOn).links("ghost", "Bearer t")

        assertThat(response.statusCode).isEqualTo(HttpStatus.NOT_FOUND)
        assertThat((response.body as ErrorBody).code).isEqualTo("unknown-slice")
    }
}
