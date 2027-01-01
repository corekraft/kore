package dev.kore.lanes.spend

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class RecordSpendParserTest {
    @Test
    fun `reads each field of a spend entry, with a leaf and an entry id`() {
        val draft =
            parseRecordSpend(
                """{"request":"lanes-1","leaf":11,"kind":"sandbox","amountCents":250,"currency":"USD","source":"sandbox run","entryId":"entry-1"}""",
            )

        assertThat(draft).isEqualTo(RecordSpendDraft("lanes-1", 11, "sandbox", 250L, "USD", "sandbox run", "entry-1"))
    }

    @Test
    fun `accepts a null leaf and an entry id, and a grilling entry of zero cents`() {
        val draft =
            parseRecordSpend(
                """{"request":"lanes-1","leaf":null,"kind":"grilling","amountCents":0,"currency":"CAD","source":"grilling","entryId":"entry-2"}""",
            )

        assertThat(draft).isEqualTo(RecordSpendDraft("lanes-1", null, "grilling", 0L, "CAD", "grilling", "entry-2"))
    }

    @Test
    fun `refuses a missing or null entryId with bad-request and names the field entryId`() {
        val missing = bodyWithout("entryId")
        val nullEntryId = bodyWithout("entryId").replaceFirst("}", ",\"entryId\":null}")

        for (json in listOf(missing, nullEntryId)) {
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(json) }

            assertThat(refusal.error.code).describedAs(json).isEqualTo("bad-request")
            assertThat(refusal.error.message).describedAs(json).contains("entryId")
            assertThat(refusal.error.next).describedAs(json).contains("entryId")
        }
    }

    @Test
    fun `refuses a missing body and a body that is not an object, with bad-request`() {
        assertThat(assertThrows<SpendRefused> { parseRecordSpend(null) }.error.code).isEqualTo("bad-request")
        assertThat(assertThrows<SpendRefused> { parseRecordSpend("[1]") }.error.message).contains("not a JSON object")
    }

    @Test
    fun `refuses a fractional amount and a negative amount with bad-request`() {
        for (amount in listOf("2.5", "-1")) {
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(amountCents = amount)) }

            assertThat(refusal.error.code).describedAs("amount $amount").isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("whole number")
        }
    }

    @Test
    fun `refuses a currency that is not three capital letters with bad-request`() {
        for (currency in listOf("usd", "US", "USDD")) {
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(currency = currency)) }

            assertThat(refusal.error.code).describedAs("currency $currency").isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("currency")
        }
    }

    @Test
    fun `refuses a kind other than sandbox or grilling with bad-request`() {
        val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(kind = "flight")) }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("kind")
    }

    @Test
    fun `refuses a zero leaf, a text leaf, and a missing leaf with bad-request`() {
        for (leaf in listOf("0", "\"11\"", null)) {
            val json = if (leaf == null) bodyWithout("leaf") else body(leaf = leaf)
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(json) }

            assertThat(refusal.error.code).describedAs("leaf $leaf").isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("leaf")
        }
    }

    @Test
    fun `refuses a request that is not a request key with bad-request`() {
        for (request in listOf("Alpha-1", "lanes", "lanes-", "lanes-one")) {
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(request = request)) }

            assertThat(refusal.error.code).describedAs("request $request").isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("request key")
        }
    }

    @Test
    fun `accepts a source of 1 character and of 100 characters`() {
        assertThat(parseRecordSpend(body(source = "x")).source).hasSize(1)
        assertThat(parseRecordSpend(body(source = "z".repeat(100))).source).hasSize(100)
    }

    @Test
    fun `refuses a source that is empty, longer than 100 characters, or holds a joined token`() {
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")

        for (source in listOf("", "z".repeat(101))) {
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(source = source)) }

            assertThat(refusal.error.code).isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("source")
        }
        val tokenRefusal = assertThrows<SpendRefused> { parseRecordSpend(body(source = "run with $token")) }

        assertThat(tokenRefusal.error.code).isEqualTo("bad-request")
        assertThat(tokenRefusal.error.message).contains("token-shape")
        assertThat(tokenRefusal.error.message).doesNotContain(token)
    }

    @Test
    fun `refuses an entryId that holds a joined token with bad-request`() {
        val token = listOf("ghp", "a".repeat(24)).joinToString("_")

        val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(entryId = token)) }

        assertThat(refusal.error.code).isEqualTo("bad-request")
        assertThat(refusal.error.message).contains("entryId")
        assertThat(refusal.error.message).contains("token-shape")
        assertThat(refusal.error.message).doesNotContain(token)
    }

    @Test
    fun `accepts an entry id of 64 characters and refuses an empty one or one of 65 characters`() {
        assertThat(parseRecordSpend(body(entryId = "g".repeat(64))).entryId).hasSize(64)
        for (entryId in listOf("", "g".repeat(65))) {
            val refusal = assertThrows<SpendRefused> { parseRecordSpend(body(entryId = entryId)) }

            assertThat(refusal.error.code).isEqualTo("bad-request")
            assertThat(refusal.error.message).contains("entryId")
            assertThat(refusal.error.next).contains("entryId")
        }
    }

    private fun body(
        request: String = "lanes-1",
        leaf: String = "11",
        kind: String = "sandbox",
        amountCents: String = "250",
        currency: String = "USD",
        source: String = "sandbox run",
        entryId: String = "entry-1",
    ) =
        """{"request":"$request","leaf":$leaf,"kind":"$kind","amountCents":$amountCents,"currency":"$currency","source":"$source","entryId":"$entryId"}"""

    private fun bodyWithout(field: String): String {
        val fields =
            linkedMapOf(
                "request" to "\"lanes-1\"",
                "leaf" to "11",
                "kind" to "\"sandbox\"",
                "amountCents" to "250",
                "currency" to "\"USD\"",
                "source" to "\"sandbox run\"",
                "entryId" to "\"entry-1\"",
            )
        fields.remove(field)
        return fields.entries.joinToString(",", "{", "}") { (key, value) -> "\"$key\":$value" }
    }
}
